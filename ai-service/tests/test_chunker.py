import json
from app.services.chunker import TextChunker


def test_keeps_heading_context_across_chunks():
    long_body = ("Đây là nội dung chi tiết về quy định thử việc tại công ty. " * 25).strip()
    text = f"# Chương 1: Quy định chung\n\n## 1.1 Thời gian thử việc\n{long_body}"
    chunks = TextChunker.create_chunks(text, document_id=1)
    assert len(chunks) >= 2
    assert "Chương 1: Quy định chung > 1.1 Thời gian thử việc" in chunks[-1].content
    meta = json.loads(chunks[-1].metadata)
    assert meta["section"] == "Chương 1: Quy định chung > 1.1 Thời gian thử việc"


def test_keeps_markdown_table_intact_and_repeats_header_when_split():
    header = "| STT | Hạng mục | Chi phí |\n| --- | --- | --- |"
    rows = "\n".join(f"| {i} | Công việc số {i} với mô tả khá dài để thử nghiệm tách bảng | {i * 100}k |" for i in range(1, 35))
    text = f"# Bảng chi phí\n\n{header}\n{rows}"
    chunks = TextChunker.create_chunks(text, document_id=2)
    table_chunks = [c for c in chunks if "| STT | Hạng mục | Chi phí |" in c.content]
    assert len(table_chunks) >= 2
    for tc in table_chunks:
        assert "| --- | --- | --- |" in tc.content
