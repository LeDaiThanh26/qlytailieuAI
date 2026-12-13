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
# 5. TÓM TẮT TÀI LIỆU & GỢI Ý CÂU HỎI (AI Summary)
# ==========================================
def summarize_document(request: AiSummaryRequest):
    title = (request.title or "Tài liệu").strip()
    clean_text = (request.content or "").strip()
    if not clean_text:
        return AiSummaryResponse(
            summary="Tài liệu chưa có nội dung văn bản để tóm tắt.",
            keyPoints=[],
            suggestedQuestions=[],
        )

    sample = clean_text[:12000]
    if moderator.gemini_client:
        from google.genai import types
        prompt = (
            f"Bạn là trợ lý AI phân tích tài liệu chuyên nghiệp (DocAI).\n"
            f"Hãy đọc kỹ tài liệu '{title}' dưới đây và tóm tắt bằng tiếng Việt tự nhiên, súc tích:\n\n"
            f"=== NỘI DUNG TÀI LIỆU ===\n{sample}\n\n"
            f"Hãy trả về JSON hợp lệ gồm 3 trường:\n"
            f"- `summary`: Đoạn tóm tắt tổng quan (2-4 câu) nêu rõ mục đích, nội dung chính và giá trị của tài liệu.\n"
            f"- `keyPoints`: Mảng 3-5 gạch đầu dòng ngắn gọn nêu các ý/số liệu/quy định quan trọng nhất.\n"
            f"- `suggestedQuestions`: Mảng 3 câu hỏi hay bằng tiếng Việt mà người dùng nên hỏi tiếp về tài liệu này."
        )
        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            data = json.loads((resp.text or "").strip())
            summary = str(data.get("summary") or "").strip()
            key_points = [str(x).strip() for x in (data.get("keyPoints") or []) if str(x).strip()][:5]
            suggested = [str(x).strip() for x in (data.get("suggestedQuestions") or []) if str(x).strip()][:4]
            if summary:
                return AiSummaryResponse(
                    summary=summary,
                    keyPoints=key_points,
                    suggestedQuestions=suggested,
                )
        except Exception as e:
            logger.warning(f"LLM tóm tắt tài liệu '{title}' thất bại: {e}")

    # Extractive fallback nếu chưa cấu hình Gemini hoặc API quá tải
    lines = [ln.strip() for ln in clean_text.splitlines() if len(ln.strip()) > 20]
    fallback_summary = " ".join(lines[:3])[:450].strip()
    if len(fallback_summary) >= 440:
        fallback_summary += "..."
    return AiSummaryResponse(
        summary=fallback_summary or clean_text[:350],
        keyPoints=lines[1:4] if len(lines) > 1 else [],
        suggestedQuestions=[
            f"Nội dung chính của tài liệu “{title}” là gì?",
            f"Những điểm quan trọng cần lưu ý trong “{title}”?",
            f"Tóm tắt các số liệu hoặc quy định chính trong “{title}”",
        ],
    )
# ==========================================
# 6. SO SÁNH 2 TÀI LIỆU SONG SONG (AI Document Compare)
# ==========================================
def compare_documents(request: AiCompareRequest):
    title_a = (request.docA.title or "Tài liệu A").strip()
    title_b = (request.docB.title or "Tài liệu B").strip()
    text_a = (request.docA.content or "").strip()
    text_b = (request.docB.content or "").strip()
    focus = (request.focus or "").strip()

    if not text_a or not text_b:
        return AiCompareResponse(
            overview="Cần cả hai tài liệu đều có nội dung văn bản đã trích xuất để thực hiện so sánh.",
            similarities=[],
            keyDifferences=[],
            criteriaTable=[],
            recommendation="",
        )

    sample_a = text_a[:10000]
    sample_b = text_b[:10000]
    focus_clause = f"\nTrọng tâm người dùng muốn so sánh: {focus}\n" if focus else ""

    if moderator.gemini_client:
        from google.genai import types
        prompt = (
            f"Bạn là chuyên gia phân tích và đối chiếu tài liệu (DocAI).\n"
            f"Hãy so sánh song song 2 tài liệu dưới đây bằng tiếng Việt rõ ràng, khách quan và chi tiết.\n"
            f"{focus_clause}\n"
            f"=== TÀI LIỆU A: \"{title_a}\" ===\n{sample_a}\n\n"
            f"=== TÀI LIỆU B: \"{title_b}\" ===\n{sample_b}\n\n"
            f"Hãy trả về JSON hợp lệ theo đúng cấu trúc sau:\n"
            f"{{\n"
            f"  \"overview\": \"Đoạn tổng quan (2-3 câu) đánh giá mức độ liên quan và bức tranh chung giữa 2 tài liệu\",\n"
            f"  \"similarities\": [\"Điểm giống nhau 1\", \"Điểm giống nhau 2\"],\n"
            f"  \"keyDifferences\": [\"Điểm khác biệt quan trọng 1\", \"Điểm khác biệt quan trọng 2\"],\n"
            f"  \"criteriaTable\": [\n"
            f"    {{\n"
            f"      \"criterion\": \"Tên tiêu chí đối chiếu (VD: Phạm vi, Chi phí, Thời hạn, Yêu cầu kỹ thuật...)\",\n"
            f"      \"docAValue\": \"Nội dung/giá trị trong Tài liệu A (hoặc 'Không đề cập')\",\n"
            f"      \"docBValue\": \"Nội dung/giá trị trong Tài liệu B (hoặc 'Không đề cập')\",\n"
            f"      \"difference\": \"Nhận xét ngắn về sự giống/khác ở tiêu chí này\",\n"
            f"      \"status\": \"SAME hoặc DIFF hoặc ONLY_A hoặc ONLY_B\"\n"
            f"    }}\n"
            f"  ],\n"
            f"  \"recommendation\": \"Kết luận/khuyến nghị ngắn gọn giúp người đọc ra quyết định hoặc lưu ý rủi ro\"\n"
            f"}}\n"
            f"Lưu ý: `criteriaTable` nên có 4-8 tiêu chí thực chất nhất; `status` chỉ dùng đúng 1 trong 4 giá trị: SAME, DIFF, ONLY_A, ONLY_B."
        )
        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            data = json.loads((resp.text or "").strip())
            overview = str(data.get("overview") or "").strip()
            sims = [str(x).strip() for x in (data.get("similarities") or []) if str(x).strip()][:6]
            diffs = [str(x).strip() for x in (data.get("keyDifferences") or []) if str(x).strip()][:6]
            rec = str(data.get("recommendation") or "").strip()
            allowed_status = {"SAME", "DIFF", "ONLY_A", "ONLY_B"}
            criteria: List[AiCompareCriterion] = []
            for row in (data.get("criteriaTable") or [])[:10]:
                if not isinstance(row, dict):
                    continue
                st = str(row.get("status") or "DIFF").strip().upper()
                if st not in allowed_status:
                    st = "DIFF"
                criteria.append(
                    AiCompareCriterion(
                        criterion=str(row.get("criterion") or "Tiêu chí").strip(),
                        docAValue=str(row.get("docAValue") or "Không đề cập").strip(),
                        docBValue=str(row.get("docBValue") or "Không đề cập").strip(),
                        difference=str(row.get("difference") or "").strip(),
                        status=st,
                    )
                )
            if overview:
                return AiCompareResponse(
                    overview=overview,
                    similarities=sims,
                    keyDifferences=diffs,
                    criteriaTable=criteria,
                    recommendation=rec,
                )
        except Exception as e:
            logger.warning(f"LLM so sánh tài liệu '{title_a}' vs '{title_b}' thất bại: {e}")

    # Fallback đối chiếu dòng văn bản cơ bản khi Gemini không khả dụng
    lines_a = [ln.strip() for ln in text_a.splitlines() if len(ln.strip()) > 15]
    lines_b = [ln.strip() for ln in text_b.splitlines() if len(ln.strip()) > 15]
    set_a = set(lines_a)
    set_b = set(lines_b)
    common = [ln for ln in lines_a if ln in set_b][:4]
    only_a = [ln for ln in lines_a if ln not in set_b][:3]
    only_b = [ln for ln in lines_b if ln not in set_a][:3]

    return AiCompareResponse(
        overview=f"Đối chiếu cơ bản giữa “{title_a}” ({len(text_a)} ký tự) và “{title_b}” ({len(text_b)} ký tự).",
        similarities=common or ["Hai tài liệu chưa có câu trùng khớp hoàn toàn."],
        keyDifferences=[
            *[f"Chỉ có ở {title_a}: {x[:120]}" for x in only_a[:2]],
            *[f"Chỉ có ở {title_b}: {x[:120]}" for x in only_b[:2]],
        ],
        criteriaTable=[
            AiCompareCriterion(
                criterion="Độ dài nội dung trích xuất",
                docAValue=f"{len(text_a)} ký tự ({len(lines_a)} dòng)",
                docBValue=f"{len(text_b)} ký tự ({len(lines_b)} dòng)",
                difference="Chênh lệch độ dài văn bản giữa hai tài liệu",
                status="SAME" if len(text_a) == len(text_b) else "DIFF",
            )
        ],
        recommendation="Hãy cấu hình GEMINI_API_KEY để nhận phân tích đối chiếu ngữ nghĩa chi tiết hơn.",
    )
# ==========================================
# 7. TRỢ LÝ ĐỌC TẠI CHỖ (Inline Reading Copilot)
# ==========================================
def _find_surrounding_context(document_content: str, selected_text: str, max_chars: int = 4500) -> str:
    """Trích ngữ cảnh xung quanh đoạn được bôi đen trong tài liệu để AI hiểu đầy đủ thuật ngữ và mạch văn."""
    full = (document_content or "").strip()
    if not full:
        return ""
    if len(full) <= max_chars:
        return full

    probe = " ".join((selected_text or "").split())[:90].strip()
    if len(probe) >= 12:
        idx = full.lower().find(probe.lower())
        if idx != -1:
            half = max_chars // 2
            start = max(0, idx - half)
            end = min(len(full), idx + len(probe) + half)
            prefix = "...\n" if start > 0 else ""
            suffix = "\n..." if end < len(full) else ""
            return f"{prefix}{full[start:end]}{suffix}"

    return full[:max_chars] + "\n..."


def _build_copilot_prompt(
    action: str,
    title: str,
    selected_text: str,
    surrounding_context: str,
    question: str,
    target_lang: str,
    history_block: str,
) -> str:
    """Xây dựng prompt chuyên biệt cho từng thao tác Inline Reading Copilot."""
    context_section = (
        f"=== NGỮ CẢNH XUNG QUANH TRONG TÀI LIỆU \"{title}\" ===\n{surrounding_context}\n\n"
        if surrounding_context
        else f"=== TÊN TÀI LIỆU ===\n{title}\n\n"
    )
    selected_section = f"=== ĐOẠN VĂN BẢN ĐƯỢC BÔI ĐEN ===\n{selected_text}\n\n"

    if action == "TRANSLATE":
        lang_map = {
            "vi": "Tiếng Việt",
            "en": "Tiếng Anh",
            "ja": "Tiếng Nhật",
        }
        if target_lang in lang_map:
            lang_rule = f"Hãy dịch chính xác và tự nhiên đoạn văn bản được bôi đen sang **{lang_map[target_lang]}**."
        else:
            lang_rule = (
                "Tự nhận diện ngôn ngữ của đoạn được bôi đen: "
                "nếu đoạn gốc chủ yếu là Tiếng Việt hãy dịch sang **Tiếng Anh** chuẩn chuyên ngành; "
                "nếu là ngôn ngữ khác (Tiếng Anh, Tiếng Nhật, Tiếng Trung, Tiếng Hàn...) hãy dịch sang **Tiếng Việt** tự nhiên, chuẩn xác."
            )
        task_instruction = (
            f"{lang_rule}\n"
            f"- Dựa vào ngữ cảnh tài liệu để dịch đúng thuật ngữ chuyên ngành (nếu có thuật ngữ quan trọng có thể giữ nguyên từ gốc trong ngoặc đơn).\n"
            f"- Trình bày bản dịch rõ ràng; nếu có nhiều thuật ngữ khó, thêm 2-3 gạch đầu dòng ngắn ở dưới giải thích thuật ngữ."
        )
    elif action == "ASK":
        task_instruction = (
            f"Trả lời câu hỏi sau của người đọc xoay quanh đoạn văn bản được bôi đen (có tham khảo ngữ cảnh tài liệu và lịch sử hội thoại nếu là câu hỏi nối tiếp):\n"
            f"**Câu hỏi:** {question}\n"
            f"- Trả lời thẳng trọng tâm bằng Tiếng Việt rõ ràng, dễ đọc (dùng gạch đầu dòng nếu có nhiều ý).\n"
            f"- Nếu câu hỏi vượt ngoài thông tin trong đoạn trích và ngữ cảnh tài liệu, nêu rõ phần nào có trong tài liệu và phần nào là giải thích bổ sung."
        )
    else:  # EXPLAIN
        task_instruction = (
            "Giải thích đoạn văn bản được bôi đen bằng **Tiếng Việt dễ hiểu, thực tế** cho người đọc:\n"
            "1. **Ý chính:** Tóm gọn đoạn này đang nói gì trong 1-2 câu đời thường.\n"
            "2. **Giải nghĩa thuật ngữ / chi tiết quan trọng:** Diễn giải các thuật ngữ pháp lý, kỹ thuật, viết tắt hoặc con số đáng chú ý bằng gạch đầu dòng.\n"
            "3. **Lưu ý / Ý nghĩa áp dụng:** Nêu ngắn gọn tác động hoặc điểm người đọc cần lưu ý (nếu có)."
        )

    return (
        "Bạn là Trợ lý đọc tài liệu tại chỗ (DocAI Reading Copilot).\n"
        "Hãy phản hồi ngắn gọn, sắc nét, dễ đọc ngay ở thanh bên cạnh màn hình đọc tài liệu.\n\n"
        f"{context_section}"
        f"{selected_section}"
        f"{history_block}"
        f"=== NHIỆM VỤ ===\n{task_instruction}\n\n"
        "Trả về JSON hợp lệ theo đúng cấu trúc:\n"
        "{\n"
        '  "answer": "Nội dung trả lời định dạng Markdown gọn gàng",\n'
        '  "detectedLanguage": "Mã ngôn ngữ đoạn gốc (VD: vi, en, ja)",\n'
        '  "targetLanguage": "Mã ngôn ngữ câu trả lời/bản dịch (VD: vi, en, ja)",\n'
        '  "suggestedFollowUps": ["Câu hỏi gợi ý ngắn 1", "Câu hỏi gợi ý ngắn 2"]\n'
        "}"
    )


def reading_copilot(request: AiCopilotRequest):
    selected_text = (request.selectedText or "").strip()
    if not selected_text:
        return AiCopilotResponse(
            answer="Vui lòng bôi đen hoặc dán một đoạn văn bản để trợ lý phân tích.",
            suggestedFollowUps=[],
        )

    action = (request.action or "EXPLAIN").strip().upper()
    if action not in {"EXPLAIN", "TRANSLATE", "ASK"}:
        action = "EXPLAIN"

    title = (request.title or "Tài liệu").strip()
    question = (request.question or "").strip()
    target_lang = (request.targetLang or "auto").strip().lower()
    if action == "ASK" and not question:
        action = "EXPLAIN"

    surrounding = _find_surrounding_context(request.documentContent or "", selected_text)

    history_block = ""
    if request.history:
        turns = []
        for turn in request.history[-6:]:
            role_label = "Người đọc" if (turn.role or "").upper() == "USER" else "Copilot"
            content = (turn.content or "").strip()
            if content:
                turns.append(f"- {role_label}: {content[:600]}")
        if turns:
            history_block = "=== HỘI THOẠI TRƯỚC ĐÓ VỀ ĐOẠN NÀY ===\n" + "\n".join(turns) + "\n\n"

    if moderator.gemini_client:
        from google.genai import types

        prompt = _build_copilot_prompt(
            action=action,
            title=title,
            selected_text=selected_text[:5000],
            surrounding_context=surrounding,
            question=question,
            target_lang=target_lang,
            history_block=history_block,
        )
        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            raw = (resp.text or "").strip()
            data = json.loads(raw)
            answer = str(data.get("answer") or "").strip()
            if answer:
                follow_ups = [
                    str(x).strip()
                    for x in (data.get("suggestedFollowUps") or [])
                    if str(x).strip()
                ][:3]
                return AiCopilotResponse(
                    answer=answer,
                    detectedLanguage=str(data.get("detectedLanguage") or "").strip() or None,
                    targetLanguage=str(data.get("targetLanguage") or "").strip() or None,
                    suggestedFollowUps=follow_ups,
                )
        except Exception as e:
            logger.warning(f"Reading copilot LLM lỗi ({action}): {e}")

    # Fallback khi chưa cấu hình Gemini hoặc API quá tải
    preview_snippet = selected_text[:260] + ("..." if len(selected_text) > 260 else "")
    if action == "TRANSLATE":
        fallback_answer = (
            f"Chưa thể kết nối Gemini để dịch đoạn văn bản sau:\n\n> {preview_snippet}\n\n"
            "Vui lòng kiểm tra cấu hình `GEMINI_API_KEY` trong `ai-service`."
        )
    elif action == "ASK":
        fallback_answer = (
            f"Đã ghi nhận câu hỏi **\"{question}\"** cho đoạn trích:\n\n> {preview_snippet}\n\n"
            "Hiện chưa gọi được mô hình Gemini để trả lời chi tiết."
        )
    else:
        fallback_answer = (
            f"Đoạn bạn đã chọn trong **{title}** ({len(selected_text)} ký tự):\n\n> {preview_snippet}\n\n"
            "Hãy cấu hình `GEMINI_API_KEY` để nhận giải thích chi tiết bằng ngôn ngữ tự nhiên."
        )

    return AiCopilotResponse(
        answer=fallback_answer,
        suggestedFollowUps=[
            "Tóm tắt ngắn gọn ý chính của đoạn này?",
            "Có điểm rủi ro hoặc lưu ý gì trong đoạn này?",
        ],
    )
# ==========================================
# 8. BẢN ĐỒ TRI THỨC TOÀN KHO (Knowledge Graph)
# ==========================================
_CLUSTER_PALETTE = [
    "#4f46e5",
    "#0284c7",
    "#059669",
    "#d97706",
    "#db2777",
    "#7c3aed",
]


def _fallback_knowledge_graph(docs) -> AiKnowledgeGraphResponse:
    """Xây dựng bản đồ tri thức cơ bản dựa trên danh mục và tên tài liệu khi Gemini không khả dụng."""
    cat_map = {}
    for d in docs:
        cats = d.categories or ["Tài liệu chung"]
        for c in cats[:2]:
            cat_map.setdefault(c, []).append(d.documentId)

    clusters: List[AiGraphCluster] = []
    concepts: List[AiGraphConcept] = []
    for i, (cat_name, doc_ids) in enumerate(list(cat_map.items())[:6]):
        color = _CLUSTER_PALETTE[i % len(_CLUSTER_PALETTE)]
        clusters.append(
            AiGraphCluster(
                id=f"cluster-{i + 1}",
                label=cat_name,
                color=color,
                documentIds=sorted(set(doc_ids)),
            )
        )
        concepts.append(
            AiGraphConcept(
                id=f"concept-{i + 1}",
                label=cat_name,
                type="CONCEPT",
                description=f"Nhóm chủ đề chứa {len(set(doc_ids))} tài liệu thuộc danh mục {cat_name}.",
                importance=min(5, max(2, len(set(doc_ids)) + 1)),
                documentIds=sorted(set(doc_ids)),
            )
        )

    relations: List[AiGraphRelation] = []
    for cl in clusters:
        ids = cl.documentIds
        for idx in range(len(ids) - 1):
            if len(relations) >= 16:
                break
            relations.append(
                AiGraphRelation(
                    sourceDocId=ids[idx],
                    targetDocId=ids[idx + 1],
                    label=f"Cùng chủ đề {cl.label}",
                    strength=1,
                )
            )

    return AiKnowledgeGraphResponse(
        overview=f"Bản đồ tri thức tổng hợp từ {len(docs)} tài liệu hiện có, phân nhóm theo {len(clusters)} cụm chủ đề chính.",
        clusters=clusters,
        concepts=concepts,
        relations=relations,
    )


def build_knowledge_graph(request: AiKnowledgeGraphRequest):
    docs = (request.documents or [])[:25]
    if not docs:
        return AiKnowledgeGraphResponse(
            overview="Chưa có tài liệu nào đã trích xuất nội dung để dựng bản đồ tri thức.",
            clusters=[],
            concepts=[],
            relations=[],
        )

    valid_doc_ids = {d.documentId for d in docs}
    doc_blocks = []
    for d in docs:
        cats = ", ".join(d.categories) if d.categories else "Chưa phân loại"
        summary_part = (d.summary or "").strip()
        excerpt_part = (d.excerpt or "").strip()[:1100]
        body = summary_part if summary_part else excerpt_part
        if summary_part and excerpt_part:
            body = f"Tóm tắt: {summary_part}\nTrích đoạn: {excerpt_part[:700]}"
        doc_blocks.append(
            f"- [DOC_ID={d.documentId}] Tiêu đề: \"{d.title}\" | Định dạng: {d.format or 'N/A'} | Danh mục: {cats}\n  Nội dung: {body or '(Chưa có nội dung)'}"
        )

    if moderator.gemini_client:
        from google.genai import types

        prompt = (
            "Bạn là chuyên gia kiến trúc tri thức (Knowledge Graph Architect).\n"
            "Hãy phân tích tập tài liệu dưới đây và trích xuất thành một Bản đồ Tri thức (Knowledge Graph) trực quan bằng Tiếng Việt.\n\n"
            "=== DANH SÁCH TÀI LIỆU ===\n"
            + "\n".join(doc_blocks)
            + "\n\n"
            "Hãy trả về JSON hợp lệ theo đúng cấu trúc:\n"
            "{\n"
            '  "overview": "Đoạn nhận xét tổng quan (2-3 câu) về bức tranh tri thức chung và các mối liên kết nổi bật trong kho tài liệu",\n'
            '  "clusters": [\n'
            "    {\n"
            '      "id": "c1",\n'
            '      "label": "Tên cụm chủ đề ngắn gọn (2-5 từ)",\n'
            '      "color": "#4f46e5",\n'
            '      "documentIds": [1, 2]\n'
            "    }\n"
            "  ],\n"
            '  "concepts": [\n'
            "    {\n"
            '      "id": "k1",\n'
            '      "label": "Tên khái niệm / công nghệ / thực thể / quy định (2-5 từ)",\n'
            '      "type": "CONCEPT | TECHNOLOGY | ENTITY | POLICY | METRIC",\n'
            '      "description": "Mô tả ngắn 1-2 câu về vai trò của khái niệm này trong kho tài liệu",\n'
            '      "importance": 4,\n'
            '      "documentIds": [1, 3]\n'
            "    }\n"
            "  ],\n"
            '  "relations": [\n'
            "    {\n"
            '      "sourceDocId": 1,\n'
            '      "targetDocId": 2,\n'
            '      "label": "Mối quan hệ cụ thể (VD: quy định chuẩn cho, triển khai từ, bổ sung cho)",\n'
            '      "strength": 2\n'
            "    }\n"
            "  ]\n"
            "}\n\n"
            "NGUYÊN TẮC BẮT BUỘC:\n"
            "- `clusters`: tạo 2-6 cụm chủ đề bao phủ toàn bộ các DOC_ID hợp lệ, dùng màu hex đa dạng dễ nhìn.\n"
            "- `concepts`: tạo 6-14 khái niệm/thực thể cốt lõi nhất (ưu tiên các khái niệm xuất hiện hoặc kết nối nhiều tài liệu). `importance` từ 1 đến 5.\n"
            "- `relations`: tạo các liên kết thực chất giữa các cặp tài liệu có liên quan đến nhau (`sourceDocId != targetDocId`).\n"
            "- Mọi ID tài liệu PHẢI nằm đúng trong danh sách DOC_ID đã cung cấp, tuyệt đối không bịa ID."
        )
        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            data = json.loads((resp.text or "").strip())
            overview = str(data.get("overview") or "").strip()

            clusters: List[AiGraphCluster] = []
            for idx, c in enumerate((data.get("clusters") or [])[:8]):
                if not isinstance(c, dict):
                    continue
                doc_ids = [
                    int(x) for x in (c.get("documentIds") or [])
                    if str(x).isdigit() and int(x) in valid_doc_ids
                ]
                if not doc_ids:
                    continue
                color = str(c.get("color") or "").strip()
                if not color.startswith("#"):
                    color = _CLUSTER_PALETTE[idx % len(_CLUSTER_PALETTE)]
                clusters.append(
                    AiGraphCluster(
                        id=str(c.get("id") or f"c-{idx + 1}"),
                        label=str(c.get("label") or f"Chủ đề {idx + 1}").strip(),
                        color=color,
                        documentIds=sorted(set(doc_ids)),
                    )
                )

            allowed_types = {"CONCEPT", "TECHNOLOGY", "ENTITY", "POLICY", "METRIC"}
            concepts: List[AiGraphConcept] = []
            for idx, k in enumerate((data.get("concepts") or [])[:16]):
                if not isinstance(k, dict):
                    continue
                doc_ids = [
                    int(x) for x in (k.get("documentIds") or [])
                    if str(x).isdigit() and int(x) in valid_doc_ids
                ]
                if not doc_ids:
                    continue
                ctype = str(k.get("type") or "CONCEPT").strip().upper()
                if ctype not in allowed_types:
                    ctype = "CONCEPT"
                imp = int(k.get("importance") or 3)
                imp = max(1, min(5, imp))
                concepts.append(
                    AiGraphConcept(
                        id=str(k.get("id") or f"k-{idx + 1}"),
                        label=str(k.get("label") or "Khái niệm").strip(),
                        type=ctype,
                        description=str(k.get("description") or "").strip(),
                        importance=imp,
                        documentIds=sorted(set(doc_ids)),
                    )
                )

            relations: List[AiGraphRelation] = []
            seen_pairs = set()
            for r in (data.get("relations") or [])[:24]:
                if not isinstance(r, dict):
                    continue
                s_id = r.get("sourceDocId")
                t_id = r.get("targetDocId")
                if not (str(s_id).isdigit() and str(t_id).isdigit()):
                    continue
                s_int, t_int = int(s_id), int(t_id)
                if s_int == t_int or s_int not in valid_doc_ids or t_int not in valid_doc_ids:
                    continue
                pair_key = tuple(sorted((s_int, t_int)))
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)
                strength = max(1, min(3, int(r.get("strength") or 2)))
                relations.append(
                    AiGraphRelation(
                        sourceDocId=s_int,
                        targetDocId=t_int,
                        label=str(r.get("label") or "Liên quan").strip(),
                        strength=strength,
                    )
                )

            if overview and (clusters or concepts):
                return AiKnowledgeGraphResponse(
                    overview=overview,
                    clusters=clusters,
                    concepts=concepts,
                    relations=relations,
                )
        except Exception as e:
            logger.warning(f"Knowledge graph LLM lỗi: {e}")

    return _fallback_knowledge_graph(docs)
# ==========================================
# 9. SƠ ĐỒ TƯ DUY TÀI LIỆU (Document Mind Map)
# ==========================================
def _sanitize_mind_map_node(raw: dict, prefix: str, depth: int = 0) -> AiMindMapNode:
    label = str(raw.get("label") or "Mục nội dung").strip()[:90]
    summary = str(raw.get("summary") or "").strip()[:320]
    page_hint = raw.get("pageHint")
    parsed_page = int(page_hint) if isinstance(page_hint, (int, float)) and int(page_hint) > 0 else None

    children: List[AiMindMapNode] = []
    if depth < 2 and isinstance(raw.get("children"), list):
        max_kids = 7 if depth == 0 else 5
        for idx, child in enumerate(raw["children"][:max_kids]):
            if isinstance(child, dict):
                children.append(_sanitize_mind_map_node(child, f"{prefix}-{idx + 1}", depth + 1))

    return AiMindMapNode(
        id=str(raw.get("id") or prefix),
        label=label,
        summary=summary,
        pageHint=parsed_page,
        children=children,
    )


def _fallback_mind_map(title: str, content: str) -> AiMindMapResponse:
    lines = [ln.strip() for ln in (content or "").splitlines() if ln.strip()]
    branches: List[AiMindMapNode] = []
    current_branch: AiMindMapNode | None = None

    for idx, ln in enumerate(lines[:120]):
        if ln.startswith("#") or (len(ln) <= 65 and (ln.endswith(":") or ln[:2].isdigit())):
            clean_lbl = ln.lstrip("#").strip().rstrip(":")[:60]
            if clean_lbl and len(branches) < 6:
                current_branch = AiMindMapNode(
                    id=f"b-{len(branches) + 1}",
                    label=clean_lbl,
                    summary="",
                    children=[],
                )
                branches.append(current_branch)
        elif current_branch is not None and len(current_branch.children) < 4 and len(ln) > 15:
            current_branch.children.append(
                AiMindMapNode(
                    id=f"{current_branch.id}-c-{len(current_branch.children) + 1}",
                    label=ln[:55] + ("..." if len(ln) > 55 else ""),
                    summary=ln[:200],
                    children=[],
                )
            )

    if not branches:
        chunks = [lines[i : i + 3] for i in range(0, min(len(lines), 12), 3)]
        for i, grp in enumerate(chunks):
            joined = " ".join(grp)
            branches.append(
                AiMindMapNode(
                    id=f"b-{i + 1}",
                    label=f"Phần {i + 1}",
                    summary=joined[:200],
                    children=[],
                )
            )

    return AiMindMapResponse(
        root=AiMindMapNode(
            id="root",
            label=title,
            summary=f"Sơ đồ cấu trúc tổng quan của tài liệu “{title}”.",
            children=branches,
        )
    )


def build_mind_map(request: AiMindMapRequest):
    title = (request.title or "Tài liệu").strip()
    clean_text = (request.content or "").strip()
    if not clean_text:
        return AiMindMapResponse(
            root=AiMindMapNode(
                id="root",
                label=title,
                summary="Tài liệu chưa có nội dung văn bản để tạo sơ đồ tư duy.",
                children=[],
            )
        )

    sample = clean_text[:15000]
    if moderator.gemini_client:
        from google.genai import types

        prompt = (
            f"Bạn là chuyên gia hệ thống hóa kiến thức (Mind Map Architect).\n"
            f"Hãy chuyển nội dung tài liệu \"{title}\" dưới đây thành một **Sơ đồ tư duy (Mind Map)** phân cấp 3 tầng bằng Tiếng Việt dễ hiểu, mạch lạc.\n\n"
            f"=== NỘI DUNG TÀI LIỆU ===\n{sample}\n\n"
            "Hãy trả về JSON hợp lệ theo đúng cấu trúc cây đệ quy:\n"
            "{\n"
            '  "root": {\n'
            '    "id": "root",\n'
            f'    "label": "{title}",\n'
            '    "summary": "Tóm tắt cốt lõi tài liệu trong 1-2 câu",\n'
            '    "children": [\n'
            "      {\n"
            '        "id": "n1",\n'
            '        "label": "Nhánh chính 1 (tối đa 6 từ)",\n'
            '        "summary": "Mô tả ngắn ý nghĩa của nhánh này (1-2 câu)",\n'
            '        "pageHint": 1,\n'
            '        "children": [\n'
            "          {\n"
            '            "id": "n1-1",\n'
            '            "label": "Ý chi tiết (tối đa 7 từ)",\n'
            '            "summary": "Giải thích cụ thể số liệu/quy định/nội dung ở mục này",\n'
            '            "pageHint": 2,\n'
            '            "children": []\n'
            "          }\n"
            "        ]\n"
            "      }\n"
            "    ]\n"
            "  }\n"
            "}\n\n"
            "NGUYÊN TẮC:\n"
            "- Tầng 1 (`children` của root): 4-7 nhánh chính bao phủ toàn bộ cấu trúc tài liệu.\n"
            "- Tầng 2 (`children` của mỗi nhánh chính): 2-4 ý chi tiết trọng tâm.\n"
            "- `label` ngắn gọn súc tích để vẽ lên sơ đồ; `summary` giải thích rõ nội dung khi người dùng bấm vào node.\n"
            "- `pageHint`: số trang/slide ước lượng (nếu thấy dấu hiệu `[Trang X]` / `## Slide X` trong văn bản, ngược lại đặt `null`)."
        )
        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            data = json.loads((resp.text or "").strip())
            raw_root = data.get("root") if isinstance(data, dict) else None
            if isinstance(raw_root, dict) and raw_root.get("children"):
                return AiMindMapResponse(root=_sanitize_mind_map_node(raw_root, "root", 0))
        except Exception as e:
            logger.warning(f"Mind map LLM lỗi cho '{title}': {e}")

    return _fallback_mind_map(title, clean_text)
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
# ==========================================
# 11. KIỂM TRA TRÙNG LẶP NỘI DUNG KHI UPLOAD MỚI
# ==========================================
def check_duplicate_content(request: AiCheckDuplicateRequest):
    if not request.chunks:
        return AiCheckDuplicateResponse(isSimilar=False, similarity=0.0)

    try:
        extracted_text, _, _ = DocumentParser.extract_text_with_spans(request.storagePath)
    except Exception as e:
        logger.warning(f"check-duplicate: Không thể trích xuất file tạm '{request.originalFilename}': {e}")
        return AiCheckDuplicateResponse(isSimilar=False, similarity=0.0)

    clean_new = " ".join((extracted_text or "").split())
    if len(clean_new) < 30:
        return AiCheckDuplicateResponse(isSimilar=False, similarity=0.0)

    hits = searcher.search(
        query=clean_new[:700],
        candidates=request.chunks,
        top_k=8,
        expand_with_llm=False,
        min_score=0.55,
    )
    if not hits:
        return AiCheckDuplicateResponse(isSimilar=False, similarity=0.0)

    from difflib import SequenceMatcher

    # Gom chunk theo từng tài liệu để tính độ tương đồng thực chất trên phần mở đầu/nội dung
    new_sample = clean_new[:2200].lower()
    new_words = set(re.findall(r"\w{3,}", new_sample))

    best_score = 0.0
    best_hit = None
    chunks_by_doc = {}
    for c in request.chunks:
        chunks_by_doc.setdefault(c.documentId, []).append(c)

    seen_doc_ids = set()
    for h in hits:
        did = h.documentId
        if not did or did in seen_doc_ids:
            continue
        seen_doc_ids.add(did)
        doc_chunks = sorted(chunks_by_doc.get(did, []), key=lambda x: x.sequenceNumber or 0)
        doc_sample = " ".join(" ".join((c.content or "") for c in doc_chunks[:4]).split())[:2200].lower()
        if not doc_sample:
            continue

        doc_words = set(re.findall(r"\w{3,}", doc_sample))
        jaccard = (len(new_words & doc_words) / max(1, len(new_words | doc_words))) if new_words and doc_words else 0.0
        seq_ratio = SequenceMatcher(None, new_sample[:1200], doc_sample[:1200]).ratio()
        combined_sim = max(seq_ratio, 0.45 * jaccard + 0.55 * float(h.score or 0.0))

        if combined_sim > best_score:
            best_score = combined_sim
            best_hit = h

    if best_hit and best_score >= 0.76:
        snippet = (best_hit.content or "").strip()
        if len(snippet) > 260:
            snippet = snippet[:260] + "..."
        return AiCheckDuplicateResponse(
            isSimilar=True,
            similarity=round(min(0.99, best_score), 2),
            matchedDocumentId=best_hit.documentId,
            matchedDocumentTitle=best_hit.documentTitle or "Tài liệu",
            matchedSnippet=snippet,
        )

    return AiCheckDuplicateResponse(isSimilar=False, similarity=round(best_score, 2))
# ==========================================
# 10. SO SÁNH PHIÊN BẢN TÀI LIỆU + AI CHANGELOG
# ==========================================
def _resolve_version_text(side) -> str:
    txt = (side.content or "").strip()
    if txt:
        return txt
    sp = (side.storagePath or "").strip()
    if sp and os.path.exists(sp):
        try:
            extracted, _, _ = DocumentParser.extract_text_with_spans(sp)
            return (extracted or "").strip()
        except Exception as e:
            logger.warning(f"version-diff: Không thể trích xuất versionId={side.versionId}: {e}")
    return ""


def _split_diff_units(text: str) -> List[str]:
    units: List[str] = []
    for raw_line in (text or "").replace("\r\n", "\n").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if len(line) > 180:
            parts = [p.strip() for p in re.split(r"(?<=[.!?;:])\s+", line) if p.strip()]
            units.extend(parts if parts else [line])
        else:
            units.append(line)
    return units


def diff_document_versions(request: AiVersionDiffRequest):
    from difflib import SequenceMatcher

    old_v = request.oldVersion
    new_v = request.newVersion
    doc_title = (request.documentTitle or "Tài liệu").strip()

    old_text = _resolve_version_text(old_v)
    new_text = _resolve_version_text(new_v)

    if not old_text and not new_text:
        return AiVersionDiffResponse(
            changelogSummary=f"Chưa trích xuất được văn bản ở cả v{old_v.versionNumber} và v{new_v.versionNumber} (có thể là tệp nhị phân hoặc ảnh chưa OCR).",
            keyChanges=[],
            impactLevel="NONE",
            oldTextLength=0,
            newTextLength=0,
            stats=AiVersionDiffStats(addedLines=0, removedLines=0, unchangedLines=0, similarityPercent=100),
            diffLines=[],
        )

    old_units = _split_diff_units(old_text)
    new_units = _split_diff_units(new_text)

    matcher = SequenceMatcher(None, old_units, new_units, autojunk=False)
    similarity_pct = int(round(matcher.ratio() * 100))

    raw_diff: List[AiDiffLine] = []
    added_count = 0
    removed_count = 0
    unchanged_count = 0
    diff_hunks_for_llm: List[str] = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                unchanged_count += 1
                raw_diff.append(
                    AiDiffLine(
                        op="equal",
                        oldLine=i1 + offset + 1,
                        newLine=j1 + offset + 1,
                        text=old_units[i1 + offset],
                    )
                )
        elif tag in ("replace", "delete", "insert"):
            if i2 > i1:
                for offset in range(i2 - i1):
                    removed_count += 1
                    line_text = old_units[i1 + offset]
                    raw_diff.append(
                        AiDiffLine(
                            op="remove",
                            oldLine=i1 + offset + 1,
                            newLine=None,
                            text=line_text,
                        )
                    )
                    diff_hunks_for_llm.append(f"- [v{old_v.versionNumber} dòng {i1 + offset + 1}] {line_text}")
            if j2 > j1:
                for offset in range(j2 - j1):
                    added_count += 1
                    line_text = new_units[j1 + offset]
                    raw_diff.append(
                        AiDiffLine(
                            op="add",
                            oldLine=None,
                            newLine=j1 + offset + 1,
                            text=line_text,
                        )
                    )
                    diff_hunks_for_llm.append(f"+ [v{new_v.versionNumber} dòng {j1 + offset + 1}] {line_text}")

    # Rút gọn các đoạn dài hoàn toàn giống nhau ở tài liệu lớn nhưng giữ ngữ cảnh 3 dòng quanh chỗ sửa
    compact_diff: List[AiDiffLine] = []
    idx = 0
    n_raw = len(raw_diff)
    while idx < n_raw:
        if raw_diff[idx].op == "equal":
            end = idx
            while end < n_raw and raw_diff[end].op == "equal":
                end += 1
            run_len = end - idx
            if run_len > 10 and n_raw > 40:
                compact_diff.extend(raw_diff[idx : idx + 3])
                compact_diff.append(
                    AiDiffLine(
                        op="skip",
                        oldLine=None,
                        newLine=None,
                        text=f"Ẩn {run_len - 6} dòng không thay đổi",
                    )
                )
                compact_diff.extend(raw_diff[end - 3 : end])
            else:
                compact_diff.extend(raw_diff[idx:end])
            idx = end
        else:
            compact_diff.append(raw_diff[idx])
            idx += 1

    if len(compact_diff) > 600:
        compact_diff = compact_diff[:600] + [
            AiDiffLine(
                op="skip",
                oldLine=None,
                newLine=None,
                text="Đã rút gọn phần còn lại do tài liệu quá dài...",
            )
        ]

    stats = AiVersionDiffStats(
        addedLines=added_count,
        removedLines=removed_count,
        unchangedLines=unchanged_count,
        similarityPercent=similarity_pct,
    )

    if added_count == 0 and removed_count == 0:
        return AiVersionDiffResponse(
            changelogSummary=f"Nội dung văn bản giữa v{old_v.versionNumber} và v{new_v.versionNumber} giống nhau 100% (không phát hiện khác biệt về chữ viết).",
            keyChanges=[],
            impactLevel="NONE",
            oldTextLength=len(old_text),
            newTextLength=len(new_text),
            stats=stats,
            diffLines=compact_diff,
        )

    changelog_summary = ""
    key_changes: List[str] = []
    impact_level = "MAJOR" if similarity_pct < 60 else ("MODERATE" if similarity_pct < 85 else "MINOR")

    if moderator.gemini_client:
        from google.genai import types

        hunks_block = "\n".join(diff_hunks_for_llm)[:6500]
        prompt = (
            f"Bạn là trợ lý phân tích thay đổi phiên bản tài liệu (DocAI).\n"
            f"Tài liệu: \"{doc_title}\" — so sánh từ Phiên bản v{old_v.versionNumber} sang Phiên bản v{new_v.versionNumber}.\n"
            f"Thống kê: thêm {added_count} đoạn, xóa {removed_count} đoạn, độ tương đồng {similarity_pct}%.\n\n"
            f"Các đoạn thay đổi thực tế (- là nội dung cũ ở v{old_v.versionNumber}, + là nội dung mới ở v{new_v.versionNumber}):\n"
            f"{hunks_block}\n\n"
            f"Hãy viết bản tóm tắt thay đổi (Changelog) bằng tiếng Việt chính xác theo các đoạn diff trên, trả về JSON:\n"
            f"{{\n"
            f"  \"changelogSummary\": \"1-2 câu tóm tắt bản chất thay đổi chính từ v{old_v.versionNumber} sang v{new_v.versionNumber}\",\n"
            f"  \"keyChanges\": [\"Thay đổi cụ thể 1 (nêu rõ số liệu/mục đã sửa, thêm hoặc bỏ)\", \"Thay đổi cụ thể 2\"],\n"
            f"  \"impactLevel\": \"MINOR hoặc MODERATE hoặc MAJOR\"\n"
            f"}}\n"
            f"Lưu ý: Chỉ nêu đúng thông tin có trong diff, tối đa 6 gạch đầu dòng trong keyChanges."
        )
        try:
            resp = moderator.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            parsed = json.loads((resp.text or "").strip())
            changelog_summary = str(parsed.get("changelogSummary") or "").strip()
            key_changes = [str(x).strip() for x in (parsed.get("keyChanges") or []) if str(x).strip()][:7]
            raw_impact = str(parsed.get("impactLevel") or impact_level).strip().upper()
            if raw_impact in {"MINOR", "MODERATE", "MAJOR"}:
                impact_level = raw_impact
        except Exception as e:
            logger.warning(f"LLM version-diff thất bại cho '{doc_title}': {e}")

    if not changelog_summary:
        changelog_summary = (
            f"Phiên bản v{new_v.versionNumber} có {added_count} đoạn thêm mới và {removed_count} đoạn bị xóa/thay thế "
            f"so với v{old_v.versionNumber} (độ tương đồng văn bản đạt {similarity_pct}%)."
        )
    if not key_changes:
        for h in diff_hunks_for_llm[:5]:
            key_changes.append(h[:180] + ("..." if len(h) > 180 else ""))

    return AiVersionDiffResponse(
        changelogSummary=changelog_summary,
        keyChanges=key_changes,
        impactLevel=impact_level,
        oldTextLength=len(old_text),
        newTextLength=len(new_text),
        stats=stats,
        diffLines=compact_diff,
    )
