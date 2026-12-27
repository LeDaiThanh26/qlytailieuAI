"""Lấy / đẩy file tài liệu trên Cloudinary (khi STORAGE_TYPE=cloudinary).

Không dùng thư viện Cloudinary, chỉ gọi REST API có ký (SHA-1) bằng thư viện chuẩn.
File được lưu dạng "raw", type "authenticated" (không có link công khai), public_id = <folder>/<tên file>.
"""
import hashlib
import json
import os
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

from app import config

API_BASE = "https://api.cloudinary.com/v1_1"
CACHE_TTL_SECONDS = 24 * 3600


def enabled() -> bool:
    return (
        bool(config.CLOUDINARY_CLOUD_NAME)
        and bool(config.CLOUDINARY_API_KEY)
        and bool(config.CLOUDINARY_API_SECRET)
    )


def public_id(filename: str) -> str:
    folder = config.CLOUDINARY_FOLDER.strip("/")
    return f"{folder}/{filename}" if folder else filename


def sign(params: dict, secret: str) -> str:
    """Chữ ký Cloudinary: sắp xếp tham số theo tên, nối 'k=v' bằng '&', cộng secret rồi SHA-1."""
    joined = "&".join(f"{k}={v}" for k, v in sorted(params.items()) if v not in (None, ""))
    return hashlib.sha1((joined + secret).encode("utf-8")).hexdigest()


def download_url(filename: str, timestamp: int | None = None) -> str:
    params = {
        "timestamp": str(timestamp or int(time.time())),
        "public_id": public_id(filename),
        "type": "authenticated",
    }
    signature = sign(params, config.CLOUDINARY_API_SECRET)
    query = urllib.parse.urlencode({**params, "signature": signature, "api_key": config.CLOUDINARY_API_KEY})
    return f"{API_BASE}/{config.CLOUDINARY_CLOUD_NAME}/raw/download?{query}"


def _cache_dir() -> str:
    path = os.path.join(tempfile.gettempdir(), "docai_remote")
    os.makedirs(path, exist_ok=True)
    return path


def _prune(cache_dir: str) -> None:
    now = time.time()
    for name in os.listdir(cache_dir):
        full = os.path.join(cache_dir, name)
        try:
            if now - os.path.getmtime(full) > CACHE_TTL_SECONDS:
                os.remove(full)
        except OSError:
            pass


def fetch(filename: str) -> str:
    """Tải file về thư mục tạm (có cache 24 giờ) và trả về đường dẫn cục bộ."""
    cache_dir = _cache_dir()
    target = os.path.join(cache_dir, filename)
    if os.path.exists(target):
        return target
    _prune(cache_dir)
    tmp = f"{target}.{uuid.uuid4().hex}.part"
    try:
        with urllib.request.urlopen(download_url(filename), timeout=60) as resp, open(tmp, "wb") as out:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                out.write(chunk)
        os.replace(tmp, target)
        return target
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise FileNotFoundError(f"Không tìm thấy '{filename}' trên Cloudinary") from e
        raise RuntimeError(f"Cloudinary trả lỗi HTTP {e.code} khi tải '{filename}'") from e
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def upload(local_path: str, filename: str) -> None:
    """Đẩy một file cục bộ lên Cloudinary với public_id = <folder>/<filename>."""
    folder = config.CLOUDINARY_FOLDER.strip("/")
    params = {
        "public_id": public_id(filename),
        "timestamp": str(int(time.time())),
        "type": "authenticated",
    }
    if folder:
        params["asset_folder"] = folder
    fields = {**params, "api_key": config.CLOUDINARY_API_KEY, "signature": sign(params, config.CLOUDINARY_API_SECRET)}
    boundary = uuid.uuid4().hex
    body = bytearray()
    for key, value in fields.items():
        body += f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode()
    with open(local_path, "rb") as f:
        content = f.read()
    body += (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        "Content-Type: application/octet-stream\r\n\r\n"
    ).encode()
    body += content + f"\r\n--{boundary}--\r\n".encode()
    request = urllib.request.Request(
        f"{API_BASE}/{config.CLOUDINARY_CLOUD_NAME}/raw/upload",
        data=bytes(body),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as resp:
            json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "ignore")[:300]
        raise RuntimeError(f"Cloudinary từ chối upload '{filename}' (HTTP {e.code}): {detail}") from e
