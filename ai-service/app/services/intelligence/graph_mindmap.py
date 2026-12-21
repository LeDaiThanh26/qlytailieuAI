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
