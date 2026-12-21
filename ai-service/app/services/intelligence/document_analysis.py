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
