import json
import logging
import os
import re
from typing import List

from app.extractors import DocumentParser
from app.schemas import (
    AiCheckDuplicateRequest,
    AiCheckDuplicateResponse,
    AiCompareCriterion,
    AiCompareRequest,
    AiCompareResponse,
    AiCopilotRequest,
    AiCopilotResponse,
    AiCrossSearchMatch,
    AiCrossSearchRequest,
    AiCrossSearchResponse,
    AiDiffLine,
    AiKnowledgeGraphRequest,
    AiKnowledgeGraphResponse,
    AiGraphCluster,
    AiGraphConcept,
    AiGraphRelation,
    AiMindMapNode,
    AiMindMapRequest,
    AiMindMapResponse,
    AiSummaryRequest,
    AiSummaryResponse,
    AiSemanticSearchResult,
    AiVersionDiffRequest,
    AiVersionDiffResponse,
    AiVersionDiffStats,
)
from app.services.deps import moderator, searcher

logger = logging.getLogger(__name__)


# ==========================================
# 10. TÌM CHÉO TÀI LIỆU CÓ KIỂM CHỨNG AI (Verified Cross-Search)
# ==========================================
def cross_search_documents(request: AiCrossSearchRequest):
    selected_text = (request.selectedText or "").strip()
    if len(selected_text) < 2:
        return AiCrossSearchResponse(
            summary="Đoạn được chọn quá ngắn để tìm chéo tài liệu.",
            matches=[],
        )

    other_chunks = [
        c for c in (request.chunks or [])
        if request.sourceDocumentId is None or c.documentId != request.sourceDocumentId
    ]
    if not other_chunks:
        return AiCrossSearchResponse(
            summary="Hiện chưa có tài liệu khác trong kho để đối chiếu.",
            matches=[],
        )

    top_k = max(1, min(10, request.topK or 6))

    # 1. Truy xuất ứng viên từ các tài liệu khác KHÔNG mở rộng từ đồng nghĩa nhiễu
    # Giữ ngưỡng lọc mềm ở bước recall để Gemini ở bước 2 đọc kiểm chứng kỹ càng
    raw_hits = searcher.search(
        query=selected_text[:500],
        candidates=other_chunks,
        top_k=36,
        expand_with_llm=False,
        min_score=0.15,
    )

    # Bổ sung thêm các đoạn chứa chính xác chuỗi con (kể cả khi vector cache chưa phủ hết)
    probe = " ".join(selected_text.split()).lower()
    seen_chunk_ids = set()
    diverse_candidates = []
    per_doc_counts = {}

    if len(probe) >= 4:
        for c in other_chunks:
            if probe in " ".join((c.content or "").split()).lower():
                cid = c.chunkId or id(c)
                if cid in seen_chunk_ids:
                    continue
                if per_doc_counts.get(c.documentId, 0) >= 2:
                    continue
                seen_chunk_ids.add(cid)
                per_doc_counts[c.documentId] = per_doc_counts.get(c.documentId, 0) + 1
                diverse_candidates.append(
                    AiSemanticSearchResult(
                        documentId=c.documentId,
                        documentTitle=c.documentTitle or "Tài liệu",
                        versionId=c.versionId,
                        chunkId=c.chunkId,
                        content=c.content,
                        score=0.9,
                        page=c.page or 1,
                    )
                )
                if len(diverse_candidates) >= 8:
                    break

    for h in raw_hits:
        cid = h.chunkId
        if cid in seen_chunk_ids:
            continue
        did = h.documentId or 0
        if per_doc_counts.get(did, 0) >= 2:
            continue
        seen_chunk_ids.add(cid)
        per_doc_counts[did] = per_doc_counts.get(did, 0) + 1
        diverse_candidates.append(h)
        if len(diverse_candidates) >= 14:
            break

    if not diverse_candidates:
        return AiCrossSearchResponse(
            summary="Không tìm thấy tài liệu khác trong kho đề cập tới nội dung tương tự.",
            matches=[],
        )

    # 2. Dùng Gemini đọc kiểm chứng từng đoạn ứng viên để loại bỏ kết quả rác/lệch ngữ cảnh
    if moderator.gemini_client:
        from google.genai import types

        source_title = (request.sourceTitle or "Tài liệu hiện tại").strip()
        surrounding = (request.surroundingContext or "").strip()[:1200]
        cand_blocks = []
        for idx, cand in enumerate(diverse_candidates, start=1):
            cand_blocks.append(
                f"[Ứng viên {idx}] Tài liệu: \"{cand.documentTitle}\" (Trang {cand.page or 1}):\n{(cand.content or '').strip()[:700]}"
            )

        prompt = (
            "Bạn là chuyên gia đối chiếu tài liệu (Cross-Document Fact & Concept Verifier).\n"
            f"Người dùng đang đọc tài liệu \"{source_title}\" và bôi đen một đoạn để tìm xem **các tài liệu KHÁC** trong kho có nhắc tới cùng chủ đề, khái niệm, quy định hay thông tin liên quan thực sự hay không.\n\n"
            f"=== ĐOẠN NGƯỜI DÙNG BÔI ĐEN ===\n{selected_text[:1500]}\n\n"
            + (f"=== NGỮ CẢNH XUNG QUANH TRONG TÀI LIỆU ĐANG ĐỌC ===\n{surrounding}\n\n" if surrounding else "")
            + "=== CÁC ĐOẠN ỨNG VIÊN TỪ TÀI LIỆU KHÁC ===\n"
            + "\n\n".join(cand_blocks)
            + "\n\n"
            "NHIỆM VỤ & TIÊU CHÍ CHẶT CHẼ:\n"
            "1. Đọc kỹ từng ứng viên và đánh giá xem nó có **THỰC SỰ liên quan về mặt nội dung/chủ đề/nghiệp vụ** tới đoạn được bôi đen hay không.\n"
            "2. **LOẠI BỎ NGAY** những ứng viên chỉ trùng ngẫu nhiên từ phổ thông (như 'ngày nay', 'hiện tại', 'chi tiết', 'tinh xảo', 'quy trình', 'kỹ thuật'...) nhưng nói về lĩnh vực/nội dung hoàn toàn không ăn nhập.\n"
            "3. Nếu KHÔNG có ứng viên nào thực sự liên quan, trả về `matches: []` và nêu rõ trong `summary`.\n"
            "4. Với mỗi ứng viên đạt ngưỡng liên quan thực sự (`relevance >= 60`), chấm điểm `relevance` (60-99) và viết `reason` ngắn (1 câu Tiếng Việt) giải thích rõ tài liệu đó liên quan gì tới đoạn đang chọn.\n"
            "5. Trả về JSON hợp lệ theo đúng mẫu:\n"
            "{\n"
            '  "summary": "Nhận xét ngắn gọn 1-2 câu về kết quả đối chiếu",\n'
            '  "matches": [\n'
            "    {\n"
            '      "candidateIndex": 1,\n'
            '      "relevance": 88,\n'
            '      "reason": "Giải thích ngắn gọn lý do liên quan"\n'
            "    }\n"
            "  ]\n"
            "}"
        )

        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            data = json.loads((resp.text or "").strip())
            summary = str(data.get("summary") or "").strip()
            verified_matches: List[AiCrossSearchMatch] = []
            seen_docs = set()

            for item in data.get("matches") or []:
                if not isinstance(item, dict):
                    continue
                c_idx = item.get("candidateIndex")
                rel_score = item.get("relevance")
                if not isinstance(c_idx, (int, float)) or not isinstance(rel_score, (int, float)):
                    continue
                idx_int = int(c_idx)
                score_int = int(rel_score)
                if idx_int < 1 or idx_int > len(diverse_candidates) or score_int < 60:
                    continue
                cand = diverse_candidates[idx_int - 1]
                doc_id = cand.documentId or 0
                if doc_id in seen_docs:
                    continue
                seen_docs.add(doc_id)
                reason = str(item.get("reason") or "Đề cập nội dung liên quan.").strip()
                content_str = (cand.content or "").strip()
                snippet = content_str[:320] + ("..." if len(content_str) > 320 else "")
                verified_matches.append(
                    AiCrossSearchMatch(
                        chunkId=cand.chunkId,
                        documentId=doc_id,
                        documentTitle=cand.documentTitle or "Tài liệu",
                        versionId=cand.versionId,
                        page=cand.page or 1,
                        snippet=snippet,
                        score=round(min(0.99, score_int / 100.0), 2),
                        reason=reason,
                    )
                )
                if len(verified_matches) >= top_k:
                    break

            verified_matches.sort(key=lambda m: m.score, reverse=True)
            if not summary:
                summary = (
                    f"Tìm thấy {len(verified_matches)} tài liệu khác thực sự liên quan đến đoạn bạn chọn."
                    if verified_matches
                    else "Không tìm thấy tài liệu khác đề cập trực tiếp tới nội dung này."
                )
            return AiCrossSearchResponse(summary=summary, matches=verified_matches)
        except Exception as e:
            logger.warning(f"Cross-search LLM verification lỗi: {e}")

    # Fallback an toàn khi không có Gemini: chỉ giữ ứng viên có điểm rất cao
    strict_matches: List[AiCrossSearchMatch] = []
    seen_docs = set()
    for cand in diverse_candidates:
        if cand.score < 0.72:
            continue
        doc_id = cand.documentId or 0
        if doc_id in seen_docs:
            continue
        seen_docs.add(doc_id)
        content_str = (cand.content or "").strip()
        strict_matches.append(
            AiCrossSearchMatch(
                chunkId=cand.chunkId,
                documentId=doc_id,
                documentTitle=cand.documentTitle or "Tài liệu",
                versionId=cand.versionId,
                page=cand.page or 1,
                snippet=content_str[:320] + ("..." if len(content_str) > 320 else ""),
                score=round(float(cand.score), 2),
                reason="Khớp từ khóa/ngữ nghĩa trực tiếp với đoạn đã chọn.",
            )
        )
        if len(strict_matches) >= top_k:
            break

    return AiCrossSearchResponse(
        summary=(
            f"Tìm thấy {len(strict_matches)} tài liệu khác có độ tương đồng cao."
            if strict_matches
            else "Không tìm thấy tài liệu khác có nội dung khớp đủ tin cậy."
        ),
        matches=strict_matches,
    )
