"""
Pool nhiều Gemini API key: xoay vòng đều và tự chuyển key khi hết hạn mức.

Đối tượng `GeminiPool` có cùng giao diện với client của thư viện google-genai
(`pool.models.generate_content(...)`, `.embed_content(...)`, `.generate_content_stream(...)`),
nên các chức năng hiện có không cần đổi cách gọi.

Quy tắc:
- Mỗi lần gọi bắt đầu từ một key khác nhau (round-robin) để dàn đều tải.
- Gặp lỗi 429 / RESOURCE_EXHAUSTED: chặn cặp (key, model) đó trong một khoảng thời gian rồi thử key kế tiếp.
  Hạn mức của Gemini tính theo model, nên lỗi của model sinh chữ không chặn model embedding của cùng key.
- Gặp lỗi tạm thời (500/502/503/504): thử key kế tiếp, không chặn.
- Key sai hoặc bị từ chối (API_KEY_INVALID, 403): tắt key đó một giờ.
- Lỗi khác (ví dụ 400 do prompt): ném lại ngay, không đổi key.
- Hết mọi key: ném `AllKeysExhausted` (thông báo có chứa "RESOURCE_EXHAUSTED" để mã hiện có xử lý như cũ).
"""

import logging
import re
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Iterator, List, Optional

logger = logging.getLogger(__name__)

QUOTA_COOLDOWN_DEFAULT = 65.0     # hạn mức theo phút: chờ hết phút kèm một chút dư
QUOTA_COOLDOWN_DAILY = 3600.0     # hết hạn mức theo ngày: thử lại sau một giờ
INVALID_KEY_COOLDOWN = 3600.0
MIN_COOLDOWN = 5.0
MAX_COOLDOWN = 3600.0

_RETRY_PATTERNS = (
    re.compile(r"retry in (\d+(?:\.\d+)?)\s*s", re.IGNORECASE),
    re.compile(r"retryDelay['\"]?\s*:\s*['\"](\d+(?:\.\d+)?)s", re.IGNORECASE),
)


class AllKeysExhausted(RuntimeError):
    """Mọi key đều đang bị chặn hoặc hết hạn mức."""


def mask_key(key: str) -> str:
    return f"…{key[-4:]}" if len(key) >= 4 else "…"


def _error_code(exc: Exception) -> Optional[int]:
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        return code
    status_code = getattr(exc, "status_code", None)
    return status_code if isinstance(status_code, int) else None


def classify_error(exc: Exception) -> str:
    """Trả về: 'quota', 'invalid_key', 'transient' hoặc 'fatal'."""
    text = str(exc)
    code = _error_code(exc)
    if code == 429 or "RESOURCE_EXHAUSTED" in text:
        return "quota"
    if "API_KEY_INVALID" in text or "API key not valid" in text or code == 403:
        return "invalid_key"
    if code in (500, 502, 503, 504) or "UNAVAILABLE" in text or "overloaded" in text.lower():
        return "transient"
    return "fatal"


def quota_cooldown_seconds(exc: Exception) -> float:
    text = str(exc)
    lowered = text.lower()
    if "perday" in lowered or "per day" in lowered or "requestsperday" in lowered:
        return QUOTA_COOLDOWN_DAILY
    for pattern in _RETRY_PATTERNS:
        m = pattern.search(text)
        if m:
            try:
                return min(MAX_COOLDOWN, max(MIN_COOLDOWN, float(m.group(1)) + 1.0))
            except ValueError:
                break
    return QUOTA_COOLDOWN_DEFAULT


@dataclass
class _Slot:
    index: int
    key: str
    client: Any = None
    disabled_until: float = 0.0
    blocked_until: Dict[str, float] = field(default_factory=dict)  # model -> thời điểm được dùng lại
    requests: int = 0
    successes: int = 0
    quota_errors: int = 0
    last_error: str = ""


class _Models:
    """Giao diện `.models` giống client của google-genai."""

    def __init__(self, pool: "GeminiPool"):
        self._pool = pool

    def generate_content(self, *args, **kwargs):
        return self._pool.call("generate_content", *args, **kwargs)

    def embed_content(self, *args, **kwargs):
        return self._pool.call("embed_content", *args, **kwargs)

    def generate_content_stream(self, *args, **kwargs):
        return self._pool.stream("generate_content_stream", *args, **kwargs)

    def __getattr__(self, name: str):
        if name.startswith("_"):
            raise AttributeError(name)
        return lambda *a, **kw: self._pool.call(name, *a, **kw)


class GeminiPool:
    def __init__(
        self,
        api_keys: List[str],
        client_factory: Optional[Callable[[str], Any]] = None,
        clock: Callable[[], float] = time.monotonic,
    ):
        keys: List[str] = []
        for k in api_keys:
            k = (k or "").strip()
            if k and k not in keys:
                keys.append(k)
        if not keys:
            raise ValueError("GeminiPool cần ít nhất một API key.")
        self._slots = [_Slot(index=i, key=k) for i, k in enumerate(keys)]
        self._client_factory = client_factory or self._default_factory
        self._clock = clock
        self._lock = threading.Lock()
        self._cursor = 0
        self.models = _Models(self)

    # ------------------------------------------------------------------ tiện ích
    @staticmethod
    def _default_factory(key: str):
        from google import genai
        return genai.Client(api_key=key)

    @property
    def key_count(self) -> int:
        return len(self._slots)

    def _client_for(self, slot: _Slot):
        if slot.client is None:
            slot.client = self._client_factory(slot.key)
        return slot.client

    @staticmethod
    def _model_of(kwargs: Dict[str, Any]) -> str:
        return str(kwargs.get("model") or "*")

    def _candidates(self, model: str) -> List[_Slot]:
        """Các key đang dùng được cho model này, bắt đầu từ vị trí xoay vòng kế tiếp."""
        now = self._clock()
        with self._lock:
            n = len(self._slots)
            start = self._cursor % n
            self._cursor += 1
            ordered = self._slots[start:] + self._slots[:start]
            return [
                s for s in ordered
                if s.disabled_until <= now and s.blocked_until.get(model, 0.0) <= now
            ]

    def _shortest_wait(self, model: str) -> float:
        now = self._clock()
        waits = []
        with self._lock:
            for s in self._slots:
                until = max(s.disabled_until, s.blocked_until.get(model, 0.0))
                waits.append(max(0.0, until - now))
        return min(waits) if waits else 0.0

    def _exhausted(self, model: str, last_exc: Optional[Exception]) -> AllKeysExhausted:
        wait = self._shortest_wait(model)
        detail = f" Lỗi gần nhất: {last_exc}" if last_exc else ""
        return AllKeysExhausted(
            f"RESOURCE_EXHAUSTED: cả {self.key_count} Gemini API key đều hết hạn mức hoặc đang bị chặn "
            f"(model {model}); thử lại sau khoảng {int(wait)} giây.{detail}"
        )

    def _handle_error(self, slot: _Slot, model: str, exc: Exception) -> bool:
        """Trả True nếu nên thử key khác; False nếu phải ném lỗi ra ngoài."""
        kind = classify_error(exc)
        with self._lock:
            slot.last_error = f"{kind}: {str(exc)[:160]}"
            if kind == "quota":
                seconds = quota_cooldown_seconds(exc)
                slot.quota_errors += 1
                slot.blocked_until[model] = self._clock() + seconds
                logger.warning(
                    "Gemini key %s (#%d) hết hạn mức cho model %s, chặn %.0fs rồi chuyển key khác.",
                    mask_key(slot.key), slot.index + 1, model, seconds,
                )
                return True
            if kind == "invalid_key":
                slot.disabled_until = self._clock() + INVALID_KEY_COOLDOWN
                logger.error(
                    "Gemini key %s (#%d) bị từ chối (%s). Tắt key này %.0fs.",
                    mask_key(slot.key), slot.index + 1, str(exc)[:120], INVALID_KEY_COOLDOWN,
                )
                return True
            if kind == "transient":
                logger.warning(
                    "Gemini key %s (#%d) gặp lỗi tạm thời (%s), thử key khác.",
                    mask_key(slot.key), slot.index + 1, str(exc)[:120],
                )
                return True
        return False

    # ------------------------------------------------------------------ gọi API
    def call(self, method: str, *args, **kwargs):
        model = self._model_of(kwargs)
        candidates = self._candidates(model)
        if not candidates:
            raise self._exhausted(model, None)
        last_exc: Optional[Exception] = None
        for slot in candidates:
            with self._lock:
                slot.requests += 1
            try:
                result = getattr(self._client_for(slot).models, method)(*args, **kwargs)
            except Exception as exc:  # noqa: BLE001 - phân loại bên dưới
                if not self._handle_error(slot, model, exc):
                    raise
                last_exc = exc
                continue
            with self._lock:
                slot.successes += 1
            return result
        raise self._exhausted(model, last_exc)

    def stream(self, method: str, *args, **kwargs) -> Iterator[Any]:
        """Chuyển key chỉ được khi chưa nhận chunk nào; đã nhận một phần thì ném lỗi ra như bình thường."""
        model = self._model_of(kwargs)
        candidates = self._candidates(model)
        if not candidates:
            raise self._exhausted(model, None)
        last_exc: Optional[Exception] = None
        for slot in candidates:
            with self._lock:
                slot.requests += 1
            started = False
            try:
                iterator = getattr(self._client_for(slot).models, method)(*args, **kwargs)
                for chunk in iterator:
                    started = True
                    yield chunk
            except Exception as exc:  # noqa: BLE001
                if started or not self._handle_error(slot, model, exc):
                    raise
                last_exc = exc
                continue
            with self._lock:
                slot.successes += 1
            return
        raise self._exhausted(model, last_exc)

    # ------------------------------------------------------------------ trạng thái
    def status(self) -> List[Dict[str, Any]]:
        """Trạng thái từng key (đã che key) để hiển thị ở /health."""
        now = self._clock()
        with self._lock:
            out = []
            for s in self._slots:
                blocked = {
                    m: int(until - now) for m, until in s.blocked_until.items() if until > now
                }
                out.append({
                    "key": mask_key(s.key),
                    "requests": s.requests,
                    "successes": s.successes,
                    "quotaErrors": s.quota_errors,
                    "disabledSeconds": max(0, int(s.disabled_until - now)),
                    "blockedModels": blocked,
                    "lastError": s.last_error,
                })
            return out


_pool: Optional[GeminiPool] = None
_pool_lock = threading.Lock()


def get_gemini_pool() -> Optional[GeminiPool]:
    """Pool dùng chung cho cả service (None nếu chưa cấu hình key nào)."""
    global _pool
    from app.config import GEMINI_API_KEYS

    if not GEMINI_API_KEYS:
        return None
    with _pool_lock:
        if _pool is None:
            _pool = GeminiPool(GEMINI_API_KEYS)
            logger.info("Khởi tạo GeminiPool với %d API key.", _pool.key_count)
        return _pool
