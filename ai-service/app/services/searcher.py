from difflib import SequenceMatcher
import hashlib
import json
import logging
import os
import pickle
import re
import threading
import time
import unicodedata
from typing import List, Dict, Tuple, Set
import numpy as np
from app.config import GEMINI_API_KEY, UPLOAD_DIR
from app.services.gemini_pool import get_gemini_pool
from app.schemas import AiChunkCandidate, AiSemanticSearchResult

logger = logging.getLogger(__name__)


def _strip_accents(text: str) -> str:
    """Chuyển tiếng Việt có dấu thành không dấu (bao gồm đ/Đ -> d) để khớp linh hoạt."""
    if not text:
        return ""
    s = text.replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFD", s)
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


class SemanticSearcher:
    """
    Dịch vụ tìm kiếm ngữ nghĩa thông minh kết hợp LLM:
    1. LLM (gemini-3.5-flash-lite) phân tích ngữ nghĩa câu truy vấn: sửa lỗi chính tả, thêm dấu tiếng Việt,
       hiểu từ viết tắt & mở rộng từ đồng nghĩa Việt-Anh theo ngữ cảnh tài liệu.
    2. Vector Cosine Similarity (gemini-embedding-001) + Embedding Cache lưu đĩa.
    3. Khớp toàn từ, bỏ dấu và khớp gần đúng trên câu gốc lẫn các khái niệm LLM đã mở rộng.
    """

    _QUESTION_FILLERS = {
        "tìm", "giúp", "tôi", "cho", "hỏi", "xem", "biết", "nào", "gì", "sao",
        "nhỉ", "nhé", "ạ", "vậy", "thế", "là", "của", "về", "được", "có", "ko",
        "không", "hay", "với", "trong", "những", "các", "một", "này", "kia", "đó",
        "tim", "giup", "toi", "hoi", "nao", "gi", "nhi", "nhe", "vay", "the",
        "la", "cua", "ve", "duoc", "co", "khong", "voi", "nhung", "cac", "mot", "nay", "do",
    }

    _MAX_EMBED_PER_CALL = 75

    def __init__(self):
        self.gemini_client = None
        self._cache_lock = threading.Lock()
        self._embedding_cache: Dict[str, np.ndarray] = {}
        self._query_expansion_cache: Dict[str, Tuple[str, List[str]]] = {}
        self._embed_cooldown_until: float = 0.0
        self._cache_path = os.path.join(UPLOAD_DIR or "/tmp", ".embedding_cache.pkl")
        self._load_cache()

        if GEMINI_API_KEY:
            try:
                self.gemini_client = get_gemini_pool()
                logger.info("SemanticSearcher: Khởi tạo Gemini (pool %d key) thành công.",
                            self.gemini_client.key_count)
            except Exception as e:
                logger.warning(f"SemanticSearcher: Không thể khởi tạo Gemini Client: {e}")

    def _load_cache(self):
        try:
            if os.path.exists(self._cache_path):
                with open(self._cache_path, "rb") as f:
                    loaded = pickle.load(f)
                if isinstance(loaded, dict):
                    self._embedding_cache = loaded
                    logger.info(f"SemanticSearcher: Đã nạp {len(loaded)} vector embedding từ cache.")
        except Exception as e:
            logger.warning(f"SemanticSearcher: Không thể nạp embedding cache: {e}")

    def _save_cache(self):
        try:
            with self._cache_lock:
                os.makedirs(os.path.dirname(self._cache_path), exist_ok=True)
                tmp_path = f"{self._cache_path}.tmp"
                with open(tmp_path, "wb") as f:
                    pickle.dump(dict(self._embedding_cache), f)
                os.replace(tmp_path, self._cache_path)
        except Exception as e:
            logger.warning(f"SemanticSearcher: Không thể lưu embedding cache: {e}")

    def _understand_query_with_llm(self, clean_query: str, doc_titles: List[str]) -> Tuple[str, List[str]]:
        """Dùng LLM hiểu ý định tìm kiếm: sửa chính tả/dấu tiếng Việt và sinh từ khóa đồng nghĩa Việt-Anh."""
        if not self.gemini_client:
            return clean_query, []

        titles_key = "|".join(sorted(doc_titles[:20]))
        cache_key = f"{clean_query.lower()}::{hashlib.md5(titles_key.encode('utf-8')).hexdigest()[:8]}"
        if cache_key in self._query_expansion_cache:
            return self._query_expansion_cache[cache_key]

        titles_hint = ", ".join(doc_titles[:20]) if doc_titles else "tài liệu nội bộ"
        prompt = (
            f"Bạn là bộ hiểu truy vấn tìm kiếm tài liệu thông minh (tiếng Việt & tiếng Anh).\n"
            f"Danh sách tên tài liệu hiện có: {titles_hint}\n"
            f"Truy vấn của người dùng: \"{clean_query}\"\n\n"
            f"Hãy phân tích ý định tìm kiếm của người dùng:\n"
            f"1. `corrected`: Chuẩn hóa lại truy vấn nếu người dùng gõ thiếu dấu tiếng Việt, gõ sai chính tả/thiếu chữ (ví dụ: 'da nang' -> 'Đà Nẵng', 'conventio' -> 'Convention'), hoặc viết tắt (ví dụ: 'IT' -> 'Công nghệ thông tin').\n"
            f"2. `terms`: Liệt kê 6-10 từ khóa hoặc cụm từ ngắn đồng nghĩa, viết tắt, dịch Việt-Anh liên quan sát nhất để tìm trong nội dung và tên tài liệu (giữ cả bản có dấu và từ khóa gốc nếu cần).\n\n"
            f"Chỉ trả về JSON hợp lệ dạng: {{\"corrected\": \"...\", \"terms\": [\"...\"]}}"
        )

        try:
            from google.genai import types
            resp = self.gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw_text = (resp.text or "").strip()
            data = json.loads(raw_text)
            corrected = str(data.get("corrected") or clean_query).strip()
            raw_terms = data.get("terms") or []
            terms = [str(t).strip() for t in raw_terms if str(t).strip()]
            result = (corrected, terms[:10])
            self._query_expansion_cache[cache_key] = result
            logger.info(f"LLM hiểu truy vấn '{clean_query}' -> corrected='{corrected}', terms={result[1]}")
            return result
        except Exception as e:
            logger.warning(f"LLM mở rộng truy vấn '{clean_query}' thất bại: {e}")
            return clean_query, []

    def search(
        self,
        query: str,
        candidates: List[AiChunkCandidate],
        top_k: int = 10,
        expand_with_llm: bool = True,
        min_score: float | None = None,
    ) -> List[AiSemanticSearchResult]:
        if not candidates or not query.strip():
            return []

        clean_query = query.strip()
        doc_titles = list(dict.fromkeys((c.documentTitle or "").strip() for c in candidates if c.documentTitle))
        if expand_with_llm:
            corrected_query, expanded_terms = self._understand_query_with_llm(clean_query, doc_titles)
        else:
            corrected_query, expanded_terms = clean_query, []

        query_tokens = self._tokenize(clean_query)
        folded_tokens = self._tokenize(_strip_accents(clean_query))
        content_tokens = [t for t in query_tokens if t not in self._QUESTION_FILLERS] or query_tokens
        content_folded = [t for t in folded_tokens if t not in self._QUESTION_FILLERS] or folded_tokens

        corrected_tokens = self._tokenize(corrected_query)
        corrected_folded = self._tokenize(_strip_accents(corrected_query))

        # Tính điểm khớp cho toàn bộ candidates (trên câu gốc + câu LLM đã chuẩn hóa + cụm từ LLM mở rộng)
        lexical_scores = [
            self._compute_lexical_score(
                query_tokens=query_tokens,
                folded_tokens=folded_tokens,
                content_tokens=content_tokens,
                content_folded=content_folded,
                corrected_tokens=corrected_tokens,
                corrected_folded=corrected_folded,
                expanded_terms=expanded_terms,
                chunk_text=c.content,
                doc_title=c.documentTitle or "",
            )
            for c in candidates
        ]

        # 1. Tính toán vector embedding cho query (dùng thêm câu đã chuẩn hóa từ LLM)
        query_vector = None
        if self.gemini_client and time.time() >= self._embed_cooldown_until:
            try:
                embed_text = clean_query
                if corrected_query.lower() != clean_query.lower() or expanded_terms:
                    extra = ", ".join([corrected_query] + expanded_terms[:4])
                    embed_text = f"{clean_query} ({extra})"
                res_q = self.gemini_client.models.embed_content(
                    model="gemini-embedding-001",
                    contents=embed_text
                )
                query_vector = np.array(res_q.embeddings[0].values, dtype=np.float32)
                q_norm = np.linalg.norm(query_vector)
                if q_norm > 0:
                    query_vector = query_vector / q_norm
            except Exception as e:
                if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                    self._embed_cooldown_until = time.time() + 120
                logger.warning(f"Lỗi khi embed query '{clean_query}': {e}. Sẽ dùng kết quả phân tích từ LLM & lexical.")
                query_vector = None

        # 2. Embed các chunks chưa có trong cache (giới hạn <= 75 chunks/lần để không vượt quota)
        if query_vector is not None and time.time() >= self._embed_cooldown_until:
            uncached: List[Tuple[int, str, float]] = []
            for idx, c in enumerate(candidates):
                content_digest = hashlib.md5(c.content.encode("utf-8")).hexdigest()[:12]
                cache_key = f"{c.chunkId}_{content_digest}"
                if cache_key not in self._embedding_cache:
                    uncached.append((idx, cache_key, lexical_scores[idx]))

            if uncached:
                uncached.sort(key=lambda x: (-x[2], x[0]))
                to_embed = uncached[:self._MAX_EMBED_PER_CALL]
                try:
                    batch_size = 50
                    cache_updated = False
                    for b_start in range(0, len(to_embed), batch_size):
                        batch_items = to_embed[b_start:b_start + batch_size]
                        b_texts = [candidates[idx].content[:2048] for idx, _, _ in batch_items]
                        res_chunks = self.gemini_client.models.embed_content(
                            model="gemini-embedding-001",
                            contents=b_texts
                        )
                        for (_, c_key, _), emb_obj in zip(batch_items, res_chunks.embeddings):
                            vec = np.array(emb_obj.values, dtype=np.float32)
                            v_norm = np.linalg.norm(vec)
                            if v_norm > 0:
                                vec = vec / v_norm
                            self._embedding_cache[c_key] = vec
                            cache_updated = True
                    if cache_updated:
                        self._save_cache()
                except Exception as e:
                    if "429" in str(e) or "RESOURCE_EXHAUSTED" in str(e):
                        self._embed_cooldown_until = time.time() + 120
                    logger.warning(f"Lỗi khi embed batch chunks: {e}. Sẽ dùng kết quả phân tích từ LLM & lexical.")

        # 3. Tính điểm cho từng chunk
        scored_results: List[AiSemanticSearchResult] = []
        for idx, c in enumerate(candidates):
            content_digest = hashlib.md5(c.content.encode("utf-8")).hexdigest()[:12]
            cache_key = f"{c.chunkId}_{content_digest}"
            vec = self._embedding_cache.get(cache_key)

            vector_score = 0.0
            if query_vector is not None and vec is not None:
                vector_score = max(0.0, min(1.0, float(np.dot(query_vector, vec))))

            lexical_score = lexical_scores[idx]

            if query_vector is not None and vec is not None:
                blended = 0.70 * vector_score + 0.30 * lexical_score
                final_score = max(blended, lexical_score, vector_score * 0.92)
            else:
                final_score = lexical_score

            default_threshold = 0.28 if lexical_score >= 0.20 else 0.62
            threshold = default_threshold if min_score is None else min_score
            if final_score >= threshold:
                scored_results.append(
                    AiSemanticSearchResult(
                        documentId=c.documentId,
                        documentTitle=c.documentTitle or "Tài liệu",
                        versionId=c.versionId,
                        chunkId=c.chunkId,
                        content=c.content,
                        score=round(min(1.0, final_score), 4),
                        page=c.page or 1
                    )
                )

        # 4. Sắp xếp kết quả giảm dần theo độ liên quan
        scored_results.sort(key=lambda r: r.score, reverse=True)
        return scored_results[:top_k]

    def _tokenize(self, text: str) -> List[str]:
        words = re.findall(r"\w+", text.replace("_", " ").lower())
        return [w for w in words if len(w) > 1]

    @staticmethod
    def _fuzzy_match_word(target: str, word_pool: Set[str]) -> float:
        """Khớp tiền tố hoặc lỗi chính tả nhỏ cho từ >= 4 ký tự (VD: conventio -> convention)."""
        t_len = len(target)
        if t_len < 4:
            return 0.0
        best = 0.0
        for w in word_pool:
            w_len = len(w)
            if w_len < 4:
                continue
            if (w.startswith(target) or target.startswith(w)) and (min(t_len, w_len) / max(t_len, w_len)) >= 0.70:
                return 0.85
            elif t_len >= 5 and abs(w_len - t_len) <= 2:
                ratio = SequenceMatcher(None, target, w).ratio()
                if ratio >= 0.80:
                    best = max(best, 0.78)
        return best

    def _score_phrase_list(
        self,
        terms: List[str],
        exact_word_set: Set[str],
        exact_stream: str,
        folded_word_set: Set[str],
        folded_stream: str,
        title_words: Set[str],
        title_compact: str,
    ) -> float:
        """Tính điểm khớp của danh sách cụm từ do LLM sinh ra trên nội dung và tên file."""
        if not terms:
            return 0.0
        matched_scores: List[float] = []
        for term in terms:
            t_tokens = self._tokenize(term)
            t_folded = self._tokenize(_strip_accents(term))
            if not t_tokens:
                continue
            if len(t_tokens) == 1:
                tok, f_tok = t_tokens[0], t_folded[0]
                if tok in exact_word_set or tok in title_words:
                    matched_scores.append(0.68)
                elif len(f_tok) > 2 and (f_tok in folded_word_set or f_tok in title_words):
                    matched_scores.append(0.62)
                elif len(f_tok) >= 4 and self._fuzzy_match_word(f_tok, folded_word_set | title_words) > 0:
                    matched_scores.append(0.55)
            else:
                exact_p = " ".join(t_tokens)
                folded_p = " ".join(t_folded)
                compact_p = "".join(t_folded)
                if f" {exact_p} " in f" {exact_stream} ":
                    matched_scores.append(0.84)
                elif f" {folded_p} " in f" {folded_stream} " or (len(compact_p) >= 4 and compact_p in title_compact):
                    matched_scores.append(0.78)
                elif all((tok in exact_word_set if len(f_tok) <= 2 else f_tok in folded_word_set) for tok, f_tok in zip(t_tokens, t_folded)):
                    matched_scores.append(0.64)

        if not matched_scores:
            return 0.0
        # Khớp 1 khái niệm LLM đơn lẻ -> ~0.62-0.68; khớp nhiều khái niệm hoặc cụm nhiều từ -> cao hơn
        top_score = max(matched_scores)
        bonus = min(0.14, 0.04 * (len(matched_scores) - 1))
        return min(0.90, top_score + bonus)

    def _compute_lexical_score(
        self,
        query_tokens: List[str],
        folded_tokens: List[str],
        content_tokens: List[str],
        content_folded: List[str],
        corrected_tokens: List[str],
        corrected_folded: List[str],
        expanded_terms: List[str],
        chunk_text: str,
        doc_title: str = "",
    ) -> float:
        if not query_tokens:
            return 0.0

        exact_words = re.findall(r"\w+", chunk_text.replace("_", " ").lower())
        exact_word_set: Set[str] = set(exact_words)
        exact_stream = " ".join(exact_words)

        folded_text = _strip_accents(chunk_text.replace("_", " ").lower())
        folded_words = re.findall(r"\w+", folded_text)
        folded_word_set: Set[str] = set(folded_words)
        folded_stream = " ".join(folded_words)

        title_folded = _strip_accents(doc_title.replace("_", " ").lower())
        title_words = set(re.findall(r"\w+", title_folded))
        title_compact = "".join(re.findall(r"\w+", title_folded))
        combined_word_pool = folded_word_set | title_words

        # 1. Khớp câu gốc (toàn từ, bỏ dấu với từ >= 3 ký tự, tiền tố/lỗi chính tả)
        token_hits = 0.0
        max_matched_len = 0
        for tok, f_tok in zip(content_tokens, content_folded):
            if tok in exact_word_set:
                token_hits += 1.0
                max_matched_len = max(max_matched_len, len(f_tok))
            elif len(f_tok) > 2 and f_tok in folded_word_set:
                token_hits += 0.90
                max_matched_len = max(max_matched_len, len(f_tok))
            else:
                fuzzy_score = self._fuzzy_match_word(f_tok, combined_word_pool)
                if fuzzy_score > 0:
                    token_hits += fuzzy_score
                    max_matched_len = max(max_matched_len, len(f_tok))

        token_ratio = token_hits / max(1, len(content_tokens))

        # 2. Khớp cụm từ liên tiếp (2-gram / 3-gram) trên câu gốc và câu LLM đã chuẩn hóa
        phrase_score = 0.0
        for q_toks, q_fold in ((query_tokens, folded_tokens), (corrected_tokens, corrected_folded)):
            if len(q_fold) < 2:
                continue
            n = 3 if len(q_fold) >= 3 else 2
            exact_ngrams = [" ".join(q_toks[i:i + n]) for i in range(len(q_toks) - n + 1)]
            folded_ngrams = [" ".join(q_fold[i:i + n]) for i in range(len(q_fold) - n + 1)]
            matched_exact = sum(1 for ng in exact_ngrams if f" {ng} " in f" {exact_stream} ")
            matched_folded = sum(1 for ng in folded_ngrams if f" {ng} " in f" {folded_stream} ")
            if matched_exact > 0:
                phrase_score = max(phrase_score, min(1.0, 0.65 + 0.35 * (matched_exact / max(1, len(exact_ngrams) * 0.5))))
            elif matched_folded > 0:
                phrase_score = max(phrase_score, min(0.95, 0.60 + 0.35 * (matched_folded / max(1, len(folded_ngrams) * 0.5))))

        # 3. Khớp từ khóa & đồng nghĩa do LLM hiểu từ ngữ cảnh
        llm_terms_to_check = list(expanded_terms)
        if corrected_tokens:
            llm_terms_to_check.insert(0, " ".join(corrected_tokens))
        llm_score = self._score_phrase_list(
            terms=llm_terms_to_check,
            exact_word_set=exact_word_set,
            exact_stream=exact_stream,
            folded_word_set=folded_word_set,
            folded_stream=folded_stream,
            title_words=title_words,
            title_compact=title_compact,
        )

        # 4. Thưởng nếu tên file chứa từ khóa (kể cả viết dính hoặc gõ thiếu chữ cuối)
        title_bonus = 0.0
        query_compact = "".join(content_folded)
        corrected_compact = "".join(corrected_folded)
        if (len(query_compact) >= 4 and query_compact in title_compact) or (len(corrected_compact) >= 4 and corrected_compact in title_compact):
            title_bonus = 0.25
        elif any(
            (ft in title_words) or (len(ft) >= 4 and self._fuzzy_match_word(ft, title_words) > 0)
            for ft in content_folded
            if len(ft) > 2
        ):
            title_bonus = 0.18

        if len(content_tokens) >= 2 and phrase_score == 0.0:
            weight = 0.82 if (max_matched_len >= 5 or title_bonus > 0) else 0.55
            effective_token_score = token_ratio * weight
        else:
            effective_token_score = token_ratio

        best_lexical = max(effective_token_score, phrase_score, llm_score)
        if best_lexical > 0:
            best_lexical = min(1.0, best_lexical + title_bonus)
        elif title_bonus > 0:
            best_lexical = title_bonus

        return round(best_lexical, 4)
