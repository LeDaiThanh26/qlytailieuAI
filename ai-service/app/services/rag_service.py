import json
import logging
import re
from typing import List

from fastapi.responses import StreamingResponse

from app.schemas import (
    AiRagRequest,
    AiRagResponse,
    AiRagSourceResponse,
    AiSemanticSearchResult,
)
from app.services.deps import moderator, searcher

logger = logging.getLogger(__name__)

# ==========================================
# 3. RAG HỎI ĐÁP TÀI LIỆU (Ask Question with Context)
# ==========================================
def _contextualize_query_with_history(question: str, history: list) -> str:
    """Viết lại câu hỏi nối tiếp thành câu truy vấn độc lập dựa trên lịch sử hội thoại gần nhất."""
    if not history or not moderator.gemini_client:
        return question

    recent = history[-6:]
    hist_lines = []
    for turn in recent:
        role_label = "Người dùng" if (turn.role or "").upper() == "USER" else "Trợ lý"
        content = (turn.content or "").strip()
        if content:
            hist_lines.append(f"{role_label}: {content[:500]}")
    if not hist_lines:
        return question

    prompt = (
        "Dựa vào lịch sử hội thoại sau, hãy viết lại CÂU HỎI HIỆN TẠI thành một câu truy vấn tìm kiếm tài liệu độc lập, rõ nghĩa bằng tiếng Việt "
        "(thay thế đại từ như 'nó', 'cái đó', 'mục trên', 'phần vừa nêu' bằng đúng chủ thể từ lịch sử nếu cần). "
        "Nếu câu hỏi hiện tại đã rõ nghĩa và độc lập, giữ nguyên câu hỏi.\n"
        "Chỉ trả về duy nhất câu truy vấn đã viết lại, không giải thích.\n\n"
        "=== LỊCH SỬ HỘI THOẠI ===\n"
        + "\n".join(hist_lines)
        + f"\n\n=== CÂU HỎI HIỆN TẠI ===\n{question}"
    )
    try:
        resp = moderator.gemini_client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
        )
        rewritten = (resp.text or "").strip().strip('"').strip("'")
        if rewritten and len(rewritten) <= 400:
            logger.info(f"RAG contextualized query: '{question}' -> '{rewritten}'")
            return rewritten
    except Exception as e:
        logger.warning(f"RAG: Không thể viết lại truy vấn theo lịch sử: {e}")
    return question


_RAG_BASE_RULES = (
    "Bạn là trợ lý AI chuyên nghiệp phân tích tài liệu (DocAI Assistant).\n"
    "Nhiệm vụ của bạn là giải đáp câu hỏi của người dùng DỰA TRÊN các đoạn thông tin trích xuất từ tài liệu dưới đây.\n\n"
    "CÁC NGUYÊN TẮC BẮT BUỘC:\n"
    "1. Diễn giải lại nội dung cho người dùng cuối thật dễ hiểu, tự nhiên bằng Tiếng Việt, đi thẳng vào trọng tâm (tránh chép nguyên văn cụt lủn hoặc thuật ngữ thô khó hiểu mà không giải thích ngắn gọn).\n"
    "2. Trình bày bố cục rõ ràng, dễ đọc:\n"
    "   - Khi có nhiều nhóm ý, đánh số mục và in đậm tiêu đề theo mẫu: `1. **Tên đề mục:**`\n"
    "   - Mọi ý chi tiết bên dưới BẮT BUỘC bắt đầu bằng dấu gạch đầu dòng `- ` (có thể in đậm từ khóa chính, ví dụ: `- **Tên file Controller:** ...`).\n"
    "   - Không dùng tiêu đề `###` hay đường kẻ `---`.\n"
    "3. KHÔNG chèn thẻ `[Trang ...]`, `[Slide ...]` rải rác trong nội dung, và TUYỆT ĐỐI KHÔNG tự bịa số trang hoặc gọi số thứ tự `[Đoạn trích X]` là `Trang X` hay viết `Đoạn trích 1, 2...` trong phần Nguồn gốc.\n"
    "4. Ở cuối câu trả lời (khi có dùng thông tin từ tài liệu), LUÔN ghi phần `Nguồn gốc:` bằng chữ thuần, ngắn gọn, dễ đọc cho người dùng cuối (chỉ nêu vị trí CÓ THẬT trong tài liệu):\n"
    "   - Nếu chỉ có 1 nguồn chính: viết gọn trên 1 dòng, ví dụ `Nguồn gốc: Chương 6 (標準画面仕様), Mục 1 (画面構成).` hoặc `Nguồn gốc: <Tên tài liệu>.`\n"
    "   - Nếu có từ 2 chương/mục trở lên: KHÔNG dồn tất cả vào 1 dòng dài dính liền nhau; hãy tách thành các gạch đầu dòng ngắn gọn ngay dưới chữ `Nguồn gốc:` (tối đa 3 dòng, gộp các mục cùng chương và giải thích ngắn bằng tiếng Việt nếu tiêu đề là tiếng Nhật), ví dụ:\n"
    "     Nguồn gốc:\n"
    "     - Chương 7 (Modelについて): Mục 1–3 (Quy tắc đặt tên Model, thuộc tính, hằng số)\n"
    "     - Chương 10 (Controllerについて): Mục 1, 3 (Quy tắc đặt tên Controller, Action/Method)\n"
    "5. Nếu ngữ cảnh tài liệu không có đủ thông tin để trả lời câu hỏi, hãy giải thích lịch sự rằng tài liệu hiện tại không đề cập đến thông tin này, tuyệt đối KHÔNG tự bịa đặt hay suy diễn ngoài tài liệu.\n"
)


def _prepare_rag_inputs(request: AiRagRequest):
    history_turns = request.history or []
    clean_question = request.question.strip()
    retrieval_query = _contextualize_query_with_history(clean_question, history_turns)
    retrieved_chunks: List[AiSemanticSearchResult] = []
    if request.chunks:
        requested_k = request.topK if (request.topK and request.topK > 0) else 5
        top_k = max(requested_k, 10)
        try:
            retrieved_chunks = searcher.search(
                query=retrieval_query,
                candidates=request.chunks,
                top_k=top_k,
            )
        except Exception as e:
            logger.error(f"Lỗi khi truy xuất chunk cho RAG: {e}", exc_info=True)
            retrieved_chunks = []

    if retrieved_chunks:
        context_parts = []
        for i, c in enumerate(retrieved_chunks, start=1):
            doc_title = c.documentTitle or "Tài liệu"
            context_parts.append(
                f"[Đoạn trích {i} - Tài liệu: \"{doc_title}\"]:\n{c.content.strip()}"
            )
        context_text = "\n\n".join(context_parts)
    else:
        context_text = "Không có đoạn trích tài liệu nào phù hợp được cung cấp."

    history_block = ""
    if history_turns:
        formatted_turns = []
        for turn in history_turns[-8:]:
            role_label = "Người dùng" if (turn.role or "").upper() == "USER" else "Trợ lý"
            content = (turn.content or "").strip()
            if content:
                formatted_turns.append(f"- {role_label}: {content[:900]}")
        if formatted_turns:
            history_block = (
                "=== LỊCH SỬ HỘI THOẠI TRƯỚC ĐÓ (tham khảo ngữ cảnh nối tiếp) ===\n"
                + "\n".join(formatted_turns)
                + "\n\n"
            )

    return clean_question, retrieved_chunks, context_text, history_block


def _select_rag_sources(
    retrieved_chunks: List[AiSemanticSearchResult],
    used_indices: List[int] | None,
    answer: str | None,
    requested_top_k: int | None,
) -> List[AiRagSourceResponse]:
    selected_chunks: List[AiSemanticSearchResult] = []
    if retrieved_chunks:
        if used_indices is not None:
            seen_idx = set()
            for idx in used_indices:
                if 1 <= idx <= len(retrieved_chunks) and idx not in seen_idx:
                    seen_idx.add(idx)
                    selected_chunks.append(retrieved_chunks[idx - 1])
        else:
            top_score = retrieved_chunks[0].score
            min_keep = max(0.45, top_score * 0.78)
            cap = requested_top_k if (requested_top_k and requested_top_k > 0) else 5
            selected_chunks = [c for c in retrieved_chunks if c.score >= min_keep][:cap]
            if not selected_chunks and answer:
                selected_chunks = retrieved_chunks[:1]

    sources: List[AiRagSourceResponse] = []
    for c in selected_chunks:
        snippet_text = c.content[:300] + "..." if len(c.content) > 300 else c.content
        sources.append(
            AiRagSourceResponse(
                chunkId=c.chunkId,
                documentId=c.documentId,
                documentTitle=c.documentTitle or "Tài liệu",
                page=c.page or 1,
                score=round(float(c.score), 4),
                snippet=snippet_text,
            )
        )
    return sources
def ask_question(request: AiRagRequest):
    history_turns = request.history or []
    logger.info(
        f"Yêu cầu hỏi đáp RAG: question='{request.question}', chunks={len(request.chunks or [])}, history={len(history_turns)}"
    )

    if not request.question.strip():
        return AiRagResponse(answer="Vui lòng nhập câu hỏi của bạn.", sources=[])

    clean_question, retrieved_chunks, context_text, history_block = _prepare_rag_inputs(request)

    system_instruction = (
        _RAG_BASE_RULES
        + "6. ĐỊNH DẠNG ĐẦU RA JSON BẮT BUỘC:\n"
        "   Trả về JSON hợp lệ gồm 2 trường:\n"
        "   - `answer`: Chuỗi Markdown chứa câu trả lời hoàn chỉnh cho người dùng.\n"
        "   - `used_chunk_indices`: Mảng số nguyên (1-based) liệt kê CHÍNH XÁC các `[Đoạn trích X]` mà bạn THỰC SỰ đã dùng thông tin để viết câu trả lời (ví dụ `[1, 3]`). "
        "CHỈ liệt kê các đoạn trích thực sự chứa thông tin trả lời cho câu hỏi; KHÔNG đưa vào các đoạn trích không liên quan hoặc bị dư thừa. "
        "Nếu tài liệu không đề cập thông tin để trả lời, đặt `used_chunk_indices` là `[]`."
    )

    user_prompt = (
        f"=== THÔNG TIN TÀI LIỆU THAM KHẢO ===\n"
        f"{context_text}\n\n"
        f"{history_block}"
        f"=== CÂU HỎI CỦA NGƯỜI DÙNG ===\n"
        f"{clean_question}\n\n"
        f"Hãy trả lời câu hỏi trên dựa trên các đoạn trích tài liệu được cung cấp (có xét ngữ cảnh từ lịch sử hội thoại nếu là câu hỏi nối tiếp) và trả về JSON hợp lệ:"
    )

    answer = None
    used_indices: List[int] | None = None
    if moderator.gemini_client:
        from google.genai import types
        models_to_try = ["gemini-3.5-flash-lite"]
        for model_name in models_to_try:
            try:
                resp = moderator.gemini_client.models.generate_content(
                    model=model_name,
                    contents=f"{system_instruction}\n\n{user_prompt}",
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.2,
                    ),
                )
                raw_text = (resp.text or "").strip()
                if raw_text:
                    try:
                        parsed = json.loads(raw_text)
                        if isinstance(parsed, dict) and str(parsed.get("answer") or "").strip():
                            answer = str(parsed["answer"]).strip()
                            raw_indices = parsed.get("used_chunk_indices")
                            if isinstance(raw_indices, list):
                                used_indices = [
                                    int(x) for x in raw_indices
                                    if isinstance(x, (int, float)) or (isinstance(x, str) and x.strip().isdigit())
                                ]
                            logger.info(f"RAG: Sinh câu trả lời thành công với model {model_name}, used_indices={used_indices}")
                            break
                    except Exception:
                        answer = raw_text
                        logger.info(f"RAG: Sinh câu trả lời (plain text fallback) với model {model_name}")
                        break
            except Exception as e:
                logger.warning(f"RAG: Thử model {model_name} thất bại: {e}")

    sources = _select_rag_sources(retrieved_chunks, used_indices, answer, request.topK)

    if not answer:
        if retrieved_chunks:
            top_hit = retrieved_chunks[0]
            answer = (
                f"Nội dung liên quan nhất tìm thấy trong tài liệu:\n\n"
                f"{top_hit.content[:400]}...\n\n"
                f"Nguồn gốc: {top_hit.documentTitle}."
            )
            sources = _select_rag_sources([top_hit], [1], answer, 1)
        else:
            answer = (
                "Rất tiếc, hệ thống không tìm thấy đoạn văn bản nào trong tài liệu đã chọn phù hợp với câu hỏi của bạn. "
                "Vui lòng thử diễn đạt lại câu hỏi hoặc chọn thêm tài liệu liên quan."
            )
            sources = []

    return AiRagResponse(answer=answer, sources=sources)
def _sse_event(event_name: str, payload: dict) -> str:
    return f"event: {event_name}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def ask_question_stream(request: AiRagRequest):
    """Stream câu trả lời RAG theo thời gian thực qua Server-Sent Events (SSE)."""
    logger.info(
        f"Yêu cầu hỏi đáp RAG (SSE stream): question='{request.question}', chunks={len(request.chunks or [])}"
    )

    def event_generator():
        clean_q = (request.question or "").strip()
        if not clean_q:
            msg = "Vui lòng nhập câu hỏi của bạn."
            yield _sse_event("delta", {"text": msg})
            yield _sse_event("done", {"answer": msg, "sources": []})
            return

        yield _sse_event("status", {"phase": "search", "label": "Đang tìm kiếm thông tin trong tài liệu..."})
        _, retrieved_chunks, context_text, history_block = _prepare_rag_inputs(request)

        doc_titles = list(
            dict.fromkeys(
                (c.documentTitle or "Tài liệu")
                for c in retrieved_chunks[:4]
                if c.documentTitle
            )
        )
        yield _sse_event(
            "status",
            {
                "phase": "read",
                "label": f"Đã tìm thấy {len(retrieved_chunks)} đoạn trích liên quan",
                "docs": doc_titles,
            },
        )
        yield _sse_event("status", {"phase": "think", "label": "Đang tổng hợp câu trả lời..."})

        stream_instruction = (
            _RAG_BASE_RULES
            + "6. ĐỊNH DẠNG STREAMING:\n"
            "   - Trả lời trực tiếp bằng văn bản Markdown hoàn chỉnh (KHÔNG bọc trong JSON).\n"
            "   - Ở dòng cuối cùng của phản hồi, BẮT BUỘC thêm đúng 1 thẻ ẩn theo mẫu `<!--SOURCES:[1, 3]-->` liệt kê các chỉ số `[Đoạn trích X]` (1-based) mà bạn THỰC SỰ đã dùng để viết câu trả lời (hoặc `<!--SOURCES:[]-->` nếu tài liệu không đề cập)."
        )
        user_prompt = (
            f"=== THÔNG TIN TÀI LIỆU THAM KHẢO ===\n"
            f"{context_text}\n\n"
            f"{history_block}"
            f"=== CÂU HỎI CỦA NGƯỜI DÙNG ===\n"
            f"{clean_q}\n\n"
            f"Hãy trả lời câu hỏi trên dựa trên các đoạn trích tài liệu được cung cấp:"
        )

        full_raw = ""
        emitted_len = 0
        marker_prefix = "<!--SOURCES:"
        stream_ok = False

        if moderator.gemini_client:
            from google.genai import types
            try:
                stream = moderator.gemini_client.models.generate_content_stream(
                    model="gemini-3.5-flash-lite",
                    contents=f"{stream_instruction}\n\n{user_prompt}",
                    config=types.GenerateContentConfig(temperature=0.2),
                )
                for chunk in stream:
                    piece = chunk.text or ""
                    if not piece:
                        continue
                    full_raw += piece
                    # Giữ lại phần đuôi nếu có khả năng là thẻ <!--SOURCES:...-->
                    marker_idx = full_raw.find("<!--")
                    safe_end = marker_idx if marker_idx != -1 else max(0, len(full_raw) - len(marker_prefix))
                    if safe_end > emitted_len:
                        delta_text = full_raw[emitted_len:safe_end]
                        if delta_text:
                            yield _sse_event("delta", {"text": delta_text})
                            emitted_len = safe_end
                stream_ok = bool(full_raw.strip())
            except Exception as e:
                logger.warning(f"RAG SSE stream thất bại: {e}")

        if stream_ok:
            used_indices: List[int] | None = None
            m = re.search(r"<!--\s*SOURCES\s*:\s*(\[[^\]]*\])\s*-->", full_raw)
            if m:
                try:
                    raw_arr = json.loads(m.group(1))
                    if isinstance(raw_arr, list):
                        used_indices = [
                            int(x) for x in raw_arr
                            if isinstance(x, (int, float)) or (isinstance(x, str) and x.strip().isdigit())
                        ]
                except Exception:
                    used_indices = None

            clean_full = re.sub(r"\s*<!--\s*SOURCES\s*:[\s\S]*?-->\s*$", "", full_raw).rstrip()
            if len(clean_full) > emitted_len:
                yield _sse_event("delta", {"text": clean_full[emitted_len:]})

            sources = _select_rag_sources(retrieved_chunks, used_indices, clean_full, request.topK)
            yield _sse_event(
                "done",
                {
                    "answer": clean_full,
                    "sources": [s.model_dump() for s in sources],
                },
            )
            return

        # Fallback nếu Gemini stream lỗi hoặc chưa cấu hình
        if retrieved_chunks:
            top_hit = retrieved_chunks[0]
            fallback_ans = (
                f"Nội dung liên quan nhất tìm thấy trong tài liệu:\n\n"
                f"{top_hit.content[:400]}...\n\n"
                f"Nguồn gốc: {top_hit.documentTitle}."
            )
            sources = _select_rag_sources([top_hit], [1], fallback_ans, 1)
        else:
            fallback_ans = (
                "Rất tiếc, hệ thống không tìm thấy đoạn văn bản nào trong tài liệu đã chọn phù hợp với câu hỏi của bạn. "
                "Vui lòng thử diễn đạt lại câu hỏi hoặc chọn thêm tài liệu liên quan."
            )
            sources = []

        if not full_raw:
            yield _sse_event("delta", {"text": fallback_ans})
        yield _sse_event(
            "done",
            {
                "answer": fallback_ans,
                "sources": [s.model_dump() for s in sources],
            },
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
