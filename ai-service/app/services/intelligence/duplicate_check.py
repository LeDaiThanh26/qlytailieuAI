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
# 11. KIỂM TRA TRÙNG LẶP NỘI DUNG KHI UPLOAD MỚI (MinHash LSH)
# ==========================================
def _build_minhash(text: str, num_perm: int = 128):
    from datasketch import MinHash

    tokens = re.findall(r"\w{2,}", (text or "").lower())
    shingles = set(tokens)
    if len(tokens) >= 3:
        shingles.update(" ".join(tokens[i:i + 3]) for i in range(len(tokens) - 2))
    mh = MinHash(num_perm=num_perm)
    for sh in shingles:
        mh.update(sh.encode("utf-8"))
    return mh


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

    from difflib import SequenceMatcher
    from datasketch import MinHashLSH

    new_sample = clean_new[:4000].lower()
    m_new = _build_minhash(new_sample)

    chunks_by_doc = {}
    for c in request.chunks:
        if c.documentId:
            chunks_by_doc.setdefault(c.documentId, []).append(c)

    lsh = MinHashLSH(threshold=0.30, num_perm=128)
    doc_data = {}
    for did, doc_chunks in chunks_by_doc.items():
        ordered = sorted(doc_chunks, key=lambda x: x.sequenceNumber or 0)
        doc_sample = " ".join(" ".join((c.content or "") for c in ordered[:6]).split())[:4000].lower()
        if len(doc_sample) < 30:
            continue
        m_doc = _build_minhash(doc_sample)
        key = str(did)
        lsh.insert(key, m_doc)
        doc_data[key] = (ordered[0], doc_sample, m_doc)

    candidate_keys = lsh.query(m_new)
    if not candidate_keys:
        return AiCheckDuplicateResponse(isSimilar=False, similarity=0.0)

    best_score = 0.0
    best_chunk = None
    for key in candidate_keys:
        first_chunk, doc_sample, m_doc = doc_data[key]
        mh_sim = float(m_new.jaccard(m_doc))
        seq_ratio = SequenceMatcher(None, new_sample[:1500], doc_sample[:1500]).ratio()
        combined_sim = max(mh_sim, seq_ratio, 0.55 * mh_sim + 0.45 * seq_ratio)
        if combined_sim > best_score:
            best_score = combined_sim
            best_chunk = first_chunk

    if best_chunk and best_score >= 0.76:
        snippet = (best_chunk.content or "").strip()
        if len(snippet) > 260:
            snippet = snippet[:260] + "..."
        return AiCheckDuplicateResponse(
            isSimilar=True,
            similarity=round(min(0.99, best_score), 2),
            matchedDocumentId=best_chunk.documentId,
            matchedDocumentTitle=best_chunk.documentTitle or "Tài liệu",
            matchedSnippet=snippet,
        )

    return AiCheckDuplicateResponse(isSimilar=False, similarity=round(best_score, 2))
