"""Facade giữ tương thích ngược cho các endpoint gọi từ app.main.

Các chức năng đã được tách gọn theo từng module trong `app.services.intelligence`:
- `document_analysis`: tóm tắt, so sánh, copilot đọc tài liệu, so sánh phiên bản.
- `graph_mindmap`: knowledge graph và mind map.
- `cross_search`: tìm kiếm chéo đa tài liệu.
- `duplicate_check`: kiểm tra trùng lặp nội dung bằng MinHash LSH.
"""

from app.services.intelligence import (
    _build_minhash,
    build_knowledge_graph,
    build_mind_map,
    check_duplicate_content,
    compare_documents,
    cross_search_documents,
    diff_document_versions,
    reading_copilot,
    summarize_document,
)

__all__ = [
    "summarize_document",
    "compare_documents",
    "reading_copilot",
    "diff_document_versions",
    "build_knowledge_graph",
    "build_mind_map",
    "cross_search_documents",
    "check_duplicate_content",
    "_build_minhash",
]
