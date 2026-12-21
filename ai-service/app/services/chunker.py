import json
import re
from typing import List, Optional, Tuple
from app.schemas import AiTextChunkResponse

_MD_HEADING_RE = re.compile(r"^(#{1,4})\s+(.+?)\s*$")
_VI_CHAPTER_RE = re.compile(r"^(?:chương|phần)\s+(?:[ivxlcdm]+|\d+)(?:[.:]\s*.*|\s+.*)?$", re.IGNORECASE)
_VI_SECTION_RE = re.compile(r"^(?:điều|mục)\s+\d+(?:[.:]\s*.*|\s+.*)?$", re.IGNORECASE)
_NUMBERED_HEADING_RE = re.compile(r"^(\d+(?:\.\d+){0,3})[.)]?\s+([^\d\s].+)$")


def _detect_heading(line: str) -> Optional[Tuple[int, str]]:
    """Nhận diện dòng tiêu đề / chương mục để gắn ngữ cảnh vào chunk."""
    s = line.strip()
    if not s or len(s) > 110 or s.startswith("|") or s.endswith((",", ";")):
        return None

    m_md = _MD_HEADING_RE.match(s)
    if m_md:
        return len(m_md.group(1)), m_md.group(2).strip()

    if _VI_CHAPTER_RE.match(s):
        return 1, s

    if _VI_SECTION_RE.match(s):
        return 2, s

    m_num = _NUMBERED_HEADING_RE.match(s)
    if m_num and not s.endswith("."):
        title_part = m_num.group(2).strip()
        if title_part and (title_part[0].isupper() or title_part.isupper()):
            level = min(3, m_num.group(1).count(".") + 1)
            return level, s

    words = s.split()
    if 2 <= len(words) <= 10 and s.isupper() and any(ch.isalpha() for ch in s):
        return 1, s

    return None


def _is_table_line(line: str) -> bool:
    s = line.strip()
    return s.startswith("|") and s.count("|") >= 2


def _split_table_block(table_lines: List[str], max_chars: int) -> List[str]:
    """Giữ nguyên bảng Markdown; nếu quá dài thì tách theo nhóm dòng và lặp lại header."""
    full = "\n".join(table_lines).strip()
    if len(full) <= max_chars:
        return [full] if full else []

    has_sep = len(table_lines) >= 2 and set(table_lines[1].replace("|", "").replace("-", "").replace(":", "").strip()) == set()
    header = table_lines[:2] if has_sep else table_lines[:1]
    body = table_lines[len(header):]
    if not body:
        return [full]

    header_str = "\n".join(header)
    parts: List[str] = []
    cur_rows: List[str] = []
    cur_len = len(header_str)

    for row in body:
        add_len = len(row) + 1
        if cur_rows and cur_len + add_len > max_chars:
            parts.append(header_str + "\n" + "\n".join(cur_rows))
            cur_rows = [row]
            cur_len = len(header_str) + add_len
        else:
            cur_rows.append(row)
            cur_len += add_len

    if cur_rows:
        parts.append(header_str + "\n" + "\n".join(cur_rows))
    return parts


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

            if end < text_len:
                min_cut = start + max(chunk_overlap + 1, chunk_size // 2)
                cut_point = cleaned_text.rfind("\n\n", min_cut, end)
                if cut_point == -1:
                    cut_point = cleaned_text.rfind("\n", min_cut, end)
                if cut_point == -1:
                    cut_point = cleaned_text.rfind(". ", min_cut, end)
                    if cut_point != -1:
                        cut_point += 1
                if cut_point == -1:
                    cut_point = cleaned_text.rfind(" ", min_cut, end)

                if cut_point > start:
                    end = cut_point + 1

            chunk = cleaned_text[start:end].strip()
            if chunk:
                chunks.append(chunk)

            if end >= text_len:
                break

            raw_start = max(start + max(1, (end - start) // 2), end - chunk_overlap)
            sentence_break = cleaned_text.find(". ", raw_start, end)
            if sentence_break != -1 and (sentence_break + 2) < end:
                start = sentence_break + 2
            else:
                line_break = cleaned_text.find("\n", raw_start, end)
                if line_break != -1 and (line_break + 1) < end:
                    start = line_break + 1
                else:
                    word_break = cleaned_text.find(" ", raw_start, end)
                    if word_break != -1 and (word_break + 1) < end:
                        start = word_break + 1
                    else:
                        start = end

        return chunks

    @classmethod
    def _split_structure_aware(
        cls,
        text: str,
        heading_stack: List[Tuple[int, str]],
        chunk_size: int = 800,
        chunk_overlap: int = 100,
    ) -> List[Tuple[str, str]]:
        """
        Tách văn bản theo cấu trúc (giữ nguyên bảng Markdown, nhận diện tiêu đề mục)
        và gắn ngữ cảnh heading vào đầu mỗi chunk. Trả về [(nội_dung_chunk, section_path)].
        """
        lines = text.splitlines()
        segments: List[Tuple[str, str, bool]] = []  # (text, section_path, is_table)
        para_buf: List[str] = []
        i = 0

        def _flush_para():
            if para_buf:
                block = "\n".join(para_buf).strip()
                para_buf.clear()
                if block:
                    sec = " > ".join(t for _, t in heading_stack)
                    segments.append((block, sec, False))

        while i < len(lines):
            line = lines[i]
            if _is_table_line(line):
                _flush_para()
                tbl: List[str] = []
                while i < len(lines) and _is_table_line(lines[i]):
                    tbl.append(lines[i].strip())
                    i += 1
                sec = " > ".join(t for _, t in heading_stack)
                for tbl_part in _split_table_block(tbl, max_chars=max(chunk_size, 1100)):
                    segments.append((tbl_part, sec, True))
                continue

            heading = _detect_heading(line)
            if heading:
                _flush_para()
                lvl, title = heading
                while heading_stack and heading_stack[-1][0] >= lvl:
                    heading_stack.pop()
                heading_stack.append((lvl, title))
                para_buf.append(line.strip())
                i += 1
                continue

            if not line.strip():
                _flush_para()
            else:
                para_buf.append(line)
            i += 1

        _flush_para()

        # Gom các đoạn văn ngắn cùng section vào 1 chunk (<= chunk_size), đoạn dài dùng split_text
        raw_items: List[Tuple[str, str]] = []
        cur_text = ""
        cur_sec = ""

        for seg_text, seg_sec, is_table in segments:
            if is_table:
                if cur_text:
                    raw_items.append((cur_text, cur_sec))
                    cur_text, cur_sec = "", ""
                raw_items.append((seg_text, seg_sec))
                continue

            if len(seg_text) > chunk_size:
                if cur_text:
                    raw_items.append((cur_text, cur_sec))
                    cur_text, cur_sec = "", ""
                for piece in cls.split_text(seg_text, chunk_size=chunk_size, chunk_overlap=chunk_overlap):
                    raw_items.append((piece, seg_sec))
                continue

            if cur_text and (seg_sec != cur_sec or len(cur_text) + 2 + len(seg_text) > chunk_size):
                raw_items.append((cur_text, cur_sec))
                cur_text, cur_sec = seg_text, seg_sec
            else:
                cur_text = f"{cur_text}\n\n{seg_text}" if cur_text else seg_text
                cur_sec = seg_sec

        if cur_text:
            raw_items.append((cur_text, cur_sec))

        # Gắn prefix ngữ cảnh [Heading1 > Heading2] nếu chunk chưa bắt đầu bằng tiêu đề đó
        out: List[Tuple[str, str]] = []
        for body, sec in raw_items:
            if sec:
                leaf = sec.split(" > ")[-1]
                first_line = body.lstrip().splitlines()[0].strip() if body.strip() else ""
                if not first_line.startswith(leaf):
                    body = f"[{sec}]\n{body}"
            out.append((body, sec))
        return out

    @classmethod
    def create_chunks(
        cls,
        text: str,
        document_id: int,
        spans: Optional[List[dict]] = None,
    ) -> List[AiTextChunkResponse]:
        """
        Tạo danh sách AiTextChunkResponse từ nội dung text kèm metadata page/sheet/section nếu có.
        """
        cleaned_text = (text or "").strip()
        if not cleaned_text:
            return []

        result: List[AiTextChunkResponse] = []
        heading_stack: List[Tuple[int, str]] = []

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

                for content, section in cls._split_structure_aware(span_text, heading_stack):
                    seq += 1
                    meta: dict = {"documentId": document_id, "chunk": seq}
                    if sp.get("page") is not None:
                        meta["page"] = int(sp["page"])
                    if sp.get("sheet"):
                        meta["sheet"] = str(sp["sheet"])
                    if section:
                        meta["section"] = section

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

        for idx, (content, section) in enumerate(cls._split_structure_aware(cleaned_text, heading_stack), start=1):
            meta = {"documentId": document_id, "chunk": idx}
            if section:
                meta["section"] = section
            result.append(
                AiTextChunkResponse(
                    sequenceNumber=idx,
                    content=content,
                    vectorId=f"doc_{document_id}_chunk_{idx}",
                    metadata=json.dumps(meta, ensure_ascii=False),
                )
            )
        return result
