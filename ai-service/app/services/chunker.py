import json
from typing import List, Optional
from app.schemas import AiTextChunkResponse

class TextChunker:

    @staticmethod
    def split_text(text: str, chunk_size: int = 800, chunk_overlap: int = 100) -> List[str]:
        """
        Chia văn bản thành các đoạn nhỏ hơn với overlap để tối ưu RAG.
        Đảm bảo cả điểm kết thúc (end) và điểm bắt đầu (start) đều nằm ở ranh giới câu/từ hoàn chỉnh,
        không bao giờ cắt cụt từ giữa chừng.
        """
        if not text:
            return []

        cleaned_text = text.strip()
        text_len = len(cleaned_text)

        if text_len <= chunk_size:
            return [cleaned_text]

        chunks = []
        start = 0

        while start < text_len:
            end = min(start + chunk_size, text_len)

            # Nếu chưa tới cuối văn bản, tìm điểm ngắt tự nhiên ở nửa sau chunk để không tạo chunk quá nhỏ
            if end < text_len:
                min_cut = start + max(chunk_overlap + 1, chunk_size // 2)
                cut_point = cleaned_text.rfind("\n\n", min_cut, end)
                if cut_point == -1:
                    cut_point = cleaned_text.rfind("\n", min_cut, end)
                if cut_point == -1:
                    cut_point = cleaned_text.rfind(". ", min_cut, end)
                    if cut_point != -1:
                        cut_point += 1  # Lấy cả dấu chấm
                if cut_point == -1:
                    cut_point = cleaned_text.rfind(" ", min_cut, end)

                if cut_point > start:
                    end = cut_point + 1

            chunk = cleaned_text[start:end].strip()
            if chunk:
                chunks.append(chunk)

            if end >= text_len:
                break

            # Dịch chuyển con trỏ cho đoạn tiếp theo có tính đến overlap, bảo đảm luôn tiến lên rõ rệt
            raw_start = max(start + max(1, (end - start) // 2), end - chunk_overlap)

            # Căn chỉnh raw_start về đầu câu hoặc đầu từ hoàn chỉnh gần nhất trong vùng overlap
            # 1. Thử tìm đầu câu mới trong khoảng [raw_start, end)
            sentence_break = cleaned_text.find(". ", raw_start, end)
            if sentence_break != -1 and (sentence_break + 2) < end:
                start = sentence_break + 2
            else:
                # 2. Thử tìm xuống dòng
                line_break = cleaned_text.find("\n", raw_start, end)
                if line_break != -1 and (line_break + 1) < end:
                    start = line_break + 1
                else:
                    # 3. Tìm khoảng trắng kế tiếp để bắt đầu từ một từ trọn vẹn
                    word_break = cleaned_text.find(" ", raw_start, end)
                    if word_break != -1 and (word_break + 1) < end:
                        start = word_break + 1
                    else:
                        start = end

        return chunks

    @classmethod
    def create_chunks(
        cls,
        text: str,
        document_id: int,
        spans: Optional[List[dict]] = None,
    ) -> List[AiTextChunkResponse]:
        """
        Tạo danh sách AiTextChunkResponse từ nội dung text kèm metadata page/sheet nếu có.
        Khi có spans (PDF theo trang, PPTX theo slide, Excel theo sheet), chia nhỏ độc lập trong từng span
        để mỗi chunk luôn thuộc đúng 1 trang / slide / sheet duy nhất.
        """
        cleaned_text = (text or "").strip()
        if not cleaned_text:
            return []

        result: List[AiTextChunkResponse] = []

        if spans:
            seq = 0
            for sp in spans:
                s_start = max(0, int(sp.get("start", 0)))
                s_end = min(len(cleaned_text), int(sp.get("end", 0)))
                if s_end <= s_start:
                    continue
                span_text = cleaned_text[s_start:s_end].strip()
                if not span_text:
                    continue

                for content in cls.split_text(span_text):
                    seq += 1
                    meta: dict = {"documentId": document_id, "chunk": seq}
                    if sp.get("page") is not None:
                        meta["page"] = int(sp["page"])
                    if sp.get("sheet"):
                        meta["sheet"] = str(sp["sheet"])

                    result.append(
                        AiTextChunkResponse(
                            sequenceNumber=seq,
                            content=content,
                            vectorId=f"doc_{document_id}_chunk_{seq}",
                            metadata=json.dumps(meta, ensure_ascii=False),
                        )
                    )
            if result:
                return result

        raw_chunks = cls.split_text(cleaned_text)
        for idx, content in enumerate(raw_chunks):
            seq = idx + 1
            meta = {"documentId": document_id, "chunk": seq}
            result.append(
                AiTextChunkResponse(
                    sequenceNumber=seq,
                    content=content,
                    vectorId=f"doc_{document_id}_chunk_{seq}",
                    metadata=json.dumps(meta, ensure_ascii=False),
                )
            )
        return result
