"""Kho lưu vector embedding của các đoạn văn bản (chunk).

Hai cài đặt cùng một giao diện:
- QdrantVectorStore: lưu vector ở Qdrant (cơ sở dữ liệu vector), tìm theo cosine trong Qdrant.
- LocalVectorStore: từ điển trong RAM + file pickle (cách cũ), dùng khi chưa cấu hình QDRANT_URL.

Khoá của một vector là `{chunkId}_{md5(nội dung)[:12]}` nên sửa nội dung chunk thì tự thành vector mới.
"""
from __future__ import annotations

import logging
import os
import pickle
import threading
import uuid
from typing import Dict, Iterable, List, Sequence, Set, Tuple

import numpy as np

logger = logging.getLogger(__name__)

# (khoá, chunkId, documentId, vector đã chuẩn hoá L2)
VectorItem = Tuple[str, int, int, np.ndarray]

_BATCH = 256
_NAMESPACE = uuid.UUID("5b0f6f4e-6d2e-4a52-9f0e-5a3c1c1d0a11")


def point_id(key: str) -> str:
    """Qdrant chỉ nhận ID là số nguyên hoặc UUID -> sinh UUID cố định từ khoá chunk."""
    return str(uuid.uuid5(_NAMESPACE, key))


def _chunks(seq: Sequence, size: int = _BATCH):
    for i in range(0, len(seq), size):
        yield seq[i:i + size]


class LocalVectorStore:
    """Cách lưu cũ: RAM + file pickle trong thư mục uploads."""

    backend = "local"

    def __init__(self, cache_path: str):
        self._path = cache_path
        self._lock = threading.Lock()
        self._vectors: Dict[str, np.ndarray] = {}
        try:
            if os.path.exists(cache_path):
                with open(cache_path, "rb") as f:
                    loaded = pickle.load(f)
                if isinstance(loaded, dict):
                    self._vectors = loaded
                    logger.info("LocalVectorStore: nạp %d vector từ cache.", len(loaded))
        except Exception as e:
            logger.warning("LocalVectorStore: không nạp được cache: %s", e)

    def existing_keys(self, keys: Iterable[str]) -> Set[str]:
        return {k for k in keys if k in self._vectors}

    def upsert(self, items: List[VectorItem]) -> None:
        for key, _chunk_id, _doc_id, vec in items:
            self._vectors[key] = vec
        try:
            with self._lock:
                os.makedirs(os.path.dirname(self._path), exist_ok=True)
                tmp = f"{self._path}.tmp"
                with open(tmp, "wb") as f:
                    pickle.dump(dict(self._vectors), f)
                os.replace(tmp, self._path)
        except Exception as e:
            logger.warning("LocalVectorStore: không lưu được cache: %s", e)

    def similarities(self, query_vector: np.ndarray, keys: Sequence[str]) -> Dict[str, float]:
        out: Dict[str, float] = {}
        for k in keys:
            vec = self._vectors.get(k)
            if vec is not None:
                out[k] = float(np.dot(query_vector, vec))
        return out

    def delete_by_document(self, document_id: int) -> None:
        return None

    def count(self) -> int:
        return len(self._vectors)

    def info(self) -> dict:
        return {"backend": self.backend, "vectors": self.count()}


class QdrantVectorStore:
    """Lưu vector ở Qdrant. Collection tạo lười ở lần ghi đầu tiên (lấy số chiều từ vector thật)."""

    backend = "qdrant"

    def __init__(self, url: str = "", collection: str = "doc_chunks", api_key: str = "", client=None):
        from qdrant_client import QdrantClient

        self.collection = collection
        self._lock = threading.Lock()
        self._ready = False
        self._dim = 0
        if client is not None:
            self._client = client
        else:
            self._client = QdrantClient(
                url=url, api_key=api_key or None, timeout=30
            )

    # ---- hạ tầng -------------------------------------------------
    def _ensure_collection(self, dim: int) -> None:
        if self._ready:
            return
        from qdrant_client import models

        with self._lock:
            if self._ready:
                return
            if not self._client.collection_exists(self.collection):
                self._client.create_collection(
                    collection_name=self.collection,
                    vectors_config=models.VectorParams(size=dim, distance=models.Distance.COSINE),
                )
                try:
                    self._client.create_payload_index(
                        self.collection, field_name="chunk_id",
                        field_schema=models.PayloadSchemaType.INTEGER,
                    )
                    self._client.create_payload_index(
                        self.collection, field_name="document_id",
                        field_schema=models.PayloadSchemaType.INTEGER,
                    )
                except Exception as e:  # index chỉ để tăng tốc, thiếu cũng chạy được
                    logger.warning("Qdrant: không tạo được payload index: %s", e)
                logger.info("Qdrant: đã tạo collection '%s' (dim=%d, cosine).", self.collection, dim)
            else:
                existing = self._client.get_collection(self.collection).config.params.vectors
                size = getattr(existing, "size", None)
                if size and size != dim:
                    raise RuntimeError(
                        f"Collection '{self.collection}' có dim={size} nhưng vector mới có dim={dim}. "
                        f"Đổi QDRANT_COLLECTION hoặc xoá collection cũ."
                    )
            self._dim = dim
            self._ready = True

    def _collection_exists(self) -> bool:
        return bool(self._client.collection_exists(self.collection))

    # ---- giao diện chung -----------------------------------------
    def existing_keys(self, keys: Iterable[str]) -> Set[str]:
        keys = list(keys)
        if not keys or not self._collection_exists():
            return set()
        id_to_key = {point_id(k): k for k in keys}
        found: Set[str] = set()
        ids = list(id_to_key)
        for part in _chunks(ids):
            recs = self._client.retrieve(
                self.collection, ids=part, with_payload=False, with_vectors=False
            )
            for r in recs:
                key = id_to_key.get(str(r.id))
                if key:
                    found.add(key)
        return found

    def upsert(self, items: List[VectorItem]) -> None:
        if not items:
            return
        from qdrant_client import models

        self._ensure_collection(len(items[0][3]))
        # Xoá các vector cũ của cùng chunk (nội dung đã đổi -> khoá mới) để không phình dữ liệu
        chunk_ids = sorted({int(it[1]) for it in items})
        for part in _chunks(chunk_ids):
            self._client.delete(
                self.collection,
                points_selector=models.FilterSelector(
                    filter=models.Filter(must=[
                        models.FieldCondition(key="chunk_id", match=models.MatchAny(any=part))
                    ])
                ),
            )
        points = [
            models.PointStruct(
                id=point_id(key), vector=[float(x) for x in vec],
                payload={"key": key, "chunk_id": int(chunk_id), "document_id": int(doc_id)},
            )
            for key, chunk_id, doc_id, vec in items
        ]
        for part in _chunks(points, 100):
            self._client.upsert(self.collection, points=part, wait=True)

    def similarities(self, query_vector: np.ndarray, keys: Sequence[str]) -> Dict[str, float]:
        """Cosine giữa query và đúng các chunk ứng viên (lọc theo ID -> không lộ chunk ngoài quyền)."""
        if not keys or not self._collection_exists():
            return {}
        from qdrant_client import models

        id_to_key = {point_id(k): k for k in keys}
        qv = [float(x) for x in query_vector]
        out: Dict[str, float] = {}
        for part in _chunks(list(id_to_key)):
            res = self._client.query_points(
                self.collection,
                query=qv,
                query_filter=models.Filter(must=[models.HasIdCondition(has_id=part)]),
                limit=len(part),
                with_payload=False,
                with_vectors=False,
            )
            for p in res.points:
                key = id_to_key.get(str(p.id))
                if key:
                    out[key] = float(p.score)
        return out

    def count(self) -> int:
        if not self._collection_exists():
            return 0
        return int(self._client.count(self.collection, exact=True).count)

    def delete_by_document(self, document_id: int) -> None:
        if not self._collection_exists():
            return
        from qdrant_client import models

        self._client.delete(
            self.collection,
            points_selector=models.FilterSelector(
                filter=models.Filter(must=[
                    models.FieldCondition(key="document_id", match=models.MatchValue(value=int(document_id)))
                ])
            ),
            wait=True,
        )

    def info(self) -> dict:
        return {"backend": self.backend, "collection": self.collection, "vectors": self.count()}


def migrate_pickle_to_store(pickle_path: str, store) -> int:
    """Chuyển cache pickle cũ sang store mới (một lần) để khỏi phải embed lại, tiết kiệm quota Gemini."""
    if not os.path.exists(pickle_path):
        return 0
    try:
        with open(pickle_path, "rb") as f:
            old = pickle.load(f)
        if not isinstance(old, dict) or not old:
            return 0
        items: List[VectorItem] = []
        for key, vec in old.items():
            try:
                chunk_id = int(str(key).split("_", 1)[0])
            except ValueError:
                continue
            items.append((str(key), chunk_id, 0, np.asarray(vec, dtype=np.float32)))
        for part in _chunks(items, 500):
            store.upsert(part)
        os.replace(pickle_path, pickle_path + ".migrated")
        logger.info("Đã chuyển %d vector từ pickle sang %s.", len(items), store.backend)
        return len(items)
    except Exception as e:
        logger.warning("Không chuyển được cache pickle sang Qdrant: %s", e)
        return 0


def build_vector_store(cache_path: str):
    from app.config import QDRANT_API_KEY, QDRANT_COLLECTION, QDRANT_URL

    if not QDRANT_URL:
        logger.info("Chưa đặt QDRANT_URL -> lưu vector ở RAM + file pickle (cách cũ).")
        return LocalVectorStore(cache_path)
    try:
        store = QdrantVectorStore(QDRANT_URL, QDRANT_COLLECTION, QDRANT_API_KEY)
        logger.info("Dùng Qdrant tại %s, collection '%s'.", QDRANT_URL, QDRANT_COLLECTION)
        return store
    except Exception as e:
        logger.warning("Không khởi tạo được Qdrant (%s) -> dùng lưu cục bộ.", e)
        return LocalVectorStore(cache_path)
