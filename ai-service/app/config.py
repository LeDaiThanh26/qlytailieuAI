import os
from dotenv import load_dotenv

load_dotenv()

import re


def _load_gemini_keys() -> list[str]:
    """Đọc danh sách key từ GEMINI_API_KEYS (cách nhau bằng dấu phẩy, chấm phẩy hoặc xuống dòng).
    Vẫn nhận GEMINI_API_KEY (một key) và GEMINI_API_KEY_2, _3, ... để tương thích cấu hình cũ."""
    raw: list[str] = []
    raw += re.split(r"[,;\s]+", os.getenv("GEMINI_API_KEYS", ""))
    raw.append(os.getenv("GEMINI_API_KEY", ""))
    for i in range(2, 11):
        raw.append(os.getenv(f"GEMINI_API_KEY_{i}", ""))
    keys: list[str] = []
    for k in raw:
        k = k.strip().strip("\"'")
        if k and k not in keys:
            keys.append(k)
    return keys


GEMINI_API_KEYS = _load_gemini_keys()
# Giữ tên cũ để các kiểm tra `if GEMINI_API_KEY:` hiện có vẫn chạy đúng
GEMINI_API_KEY = GEMINI_API_KEYS[0] if GEMINI_API_KEYS else ""
PORT = int(os.getenv("PORT", "8000"))
HOST = os.getenv("HOST", "0.0.0.0")

# Qdrant (cơ sở dữ liệu vector). Để trống QDRANT_URL thì dùng TiDB Vector (nếu có TIDB_HOST) hoặc LocalVectorStore.
QDRANT_URL = os.getenv("QDRANT_URL", "").strip()
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY", "").strip()
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "doc_chunks").strip() or "doc_chunks"

# TiDB Cloud Vector (thay thế Qdrant khi deploy cloud không cần thêm dịch vụ ngoài)
TIDB_HOST = os.getenv("TIDB_HOST", "").strip()
TIDB_PORT = int(os.getenv("TIDB_PORT", "4000") or "4000")
TIDB_DATABASE = os.getenv("TIDB_DATABASE", "").strip()
TIDB_USERNAME = os.getenv("TIDB_USERNAME", "").strip()
TIDB_PASSWORD = os.getenv("TIDB_PASSWORD", "").strip()
TIDB_VECTOR_TABLE = os.getenv("TIDB_VECTOR_TABLE", "doc_chunk_vectors").strip() or "doc_chunk_vectors"

# Cấu hình lưu trữ file trên Cloudinary.
CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "").strip()
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "").strip()
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "").strip()
CLOUDINARY_FOLDER = os.getenv("CLOUDINARY_FOLDER", "docai").strip()
