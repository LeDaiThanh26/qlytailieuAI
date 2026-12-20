import json
import logging
from typing import Tuple, List
from app.config import GEMINI_API_KEY
from app.services.gemini_pool import get_gemini_pool

logger = logging.getLogger(__name__)

class DocumentModerator:

    def __init__(self):
        self.gemini_client = None
        if GEMINI_API_KEY:
            try:
                # Pool nhiều key, cùng giao diện với client của google-genai
                self.gemini_client = get_gemini_pool()
                logger.info("Khởi tạo Gemini (pool %d key) thành công cho kiểm duyệt tài liệu.",
                            self.gemini_client.key_count)
            except Exception as e:
                logger.warning(f"Không thể khởi tạo Gemini Client: {e}. Hệ thống sẽ sử dụng Rule-based fallback.")

        # Danh sách từ khóa cảnh báo / cấm cơ bản
        self.sensitive_keywords = [
            "tuyệt mật",
            "tối mật",
            "nội bộ cấm chia sẻ",
            "top secret",
            "strictly confidential",
            "malware",
            "hack",
            "exploit payload",
            "phishing",
            "trojan horse",
            "lừa đảo chuyển tiền",
        ]

    def evaluate_content(self, text: str, filename: str) -> Tuple[bool, str, float, str]:
        """
        Đánh giá tính phù hợp của tài liệu.
        Trả về: (is_appropriate, auto_review_result, confidence_score, reason)
        """
        flags: List[str] = []

        # 1. Kiểm tra độ dài nội dung
        cleaned_text = text.strip()
        if len(cleaned_text) < 15:
            flags.append("Tài liệu quá ngắn hoặc không trích xuất được văn bản có nghĩa")

        # 2. Rule-based: Kiểm tra từ khóa nhạy cảm / cảnh báo
        lower_text = cleaned_text.lower()
        for kw in self.sensitive_keywords:
            if kw in lower_text:
                flags.append(f"Chứa từ khóa cảnh báo: '{kw}'")

        # 3. LLM-based: Đánh giá ngữ nghĩa thông minh bằng Gemini nếu có cấu hình
        llm_confidence = 0.95
        # Nếu rule-based đã phát hiện cờ vi phạm, không cần gọi LLM tốn thời gian
        if self.gemini_client and len(cleaned_text) >= 15 and not flags:
            if len(cleaned_text) <= 4500:
                sample_for_llm = cleaned_text
            else:
                mid = len(cleaned_text) // 2
                sample_for_llm = (
                    cleaned_text[:2000]
                    + "\n...\n"
                    + cleaned_text[mid - 750 : mid + 750]
                    + "\n...\n"
                    + cleaned_text[-1500:]
                )
            llm_result = self._check_with_llm(sample_for_llm, filename)
            if not llm_result.get("is_appropriate", True):
                for reason in llm_result.get("reasons", []):
                    if reason not in flags:
                        flags.append(reason)
            llm_confidence = float(llm_result.get("confidence", 0.9))

        # 4. Đưa ra quyết định cuối cùng
        if not flags:
            return True, "APPROVED", llm_confidence, "Tài liệu hợp lệ và phù hợp"
        else:
            # Ghép cờ cảnh báo bằng dấu chấm phẩy theo đúng định dạng Frontend hiển thị
            auto_review_result = "; ".join(flags)
            return False, auto_review_result, llm_confidence, f"Phát hiện {len(flags)} dấu hiệu cần admin phê duyệt thủ công"

    def _check_with_llm(self, sample_text: str, filename: str) -> dict:
        """
        Gọi Google Gemini API để phân tích ngữ nghĩa
        """
        from google.genai import types

        prompt = f"""
        Bạn là hệ thống AI kiểm duyệt nội dung tài liệu doanh nghiệp. Hãy phân tích nội dung mẫu của tệp '{filename}' sau đây:
        ---
        {sample_text}
        ---
        Tiêu chí kiểm duyệt:
        1. Tài liệu có chứa nội dung phản động, bạo lực, vi phạm pháp luật, phát ngôn thù địch không?
        2. Tài liệu có chứa mã độc (exploit, script phá hoại, đánh cắp mật khẩu) không?
        3. Tài liệu có chứa thông tin lừa đảo hoặc thư rác (spam) không?
        4. Tài liệu có phù hợp để lưu trữ trong kho tài liệu chung không?

        Hãy trả về kết quả đúng cấu trúc JSON sau (không kèm markdown ```json):
        {{
            "is_appropriate": true hoặc false,
            "confidence": 0.0 đến 1.0,
            "reasons": ["lý do 1", "lý do 2 nếu không phù hợp"]
        }}
        """

        for model_name in ["gemini-3.5-flash-lite", "gemini-3.5-flash"]:
            try:
                response = self.gemini_client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(response_mime_type="application/json")
                )
                data = json.loads(response.text)
                return data
            except Exception as e:
                logger.warning(f"Thử gọi model {model_name} thất bại: {e}. Thử fallback...")
                continue

        logger.warning("Tất cả model Gemini đều không khả dụng hoặc bị quá tải, chuyển sang chờ duyệt thủ công để đảm bảo an toàn.")
        return {
            "is_appropriate": False,
            "confidence": 0.5,
            "reasons": ["Không thể xác minh tự động bằng AI, cần quản trị viên kiểm duyệt thủ công"],
        }

    def suggest_categories(self, text: str, filename: str, categories: list) -> Tuple[List[int], bool]:
        """
        Gợi ý 0-2 danh mục phù hợp nhất cho tài liệu từ danh sách danh mục hiện có.
        Trả về: (danh_sach_id, ai_kha_dung)
        - Nếu AI khả dụng và không khớp danh mục nào: gắn vào 'Khác' (nếu có).
        - Nếu AI không khả dụng: trả về ([], False) để chờ phân loại lại, tuyệt đối không gắn sai nhãn.
        """
        if not categories:
            return [], True

        other_cat = next(
            (c for c in categories if (getattr(c, "name", None) or "").strip().lower() == "khác"),
            None,
        )
        candidate_cats = [
            c for c in categories if not other_cat or int(c.id) != int(other_cat.id)
        ]

        if not self.gemini_client:
            logger.warning(
                f"AI không khả dụng (chưa cấu hình Gemini) khi phân loại '{filename}'; "
                "để tài liệu chờ phân loại lại."
            )
            return [], False

        if not candidate_cats:
            return ([int(other_cat.id)], True) if other_cat else ([], True)

        valid_ids = {int(c.id) for c in candidate_cats}
        cat_lines = "\n".join(
            f"- ID {c.id}: {c.name}" + (f" ({c.description})" if getattr(c, "description", None) else "")
            for c in candidate_cats
        )
        sample_text = (text or "").strip()[:3000]
        if not (sample_text or filename):
            return [], False

        from google.genai import types
        prompt = (
            f"Bạn là hệ thống AI phân loại tài liệu chính xác vào danh mục có sẵn.\n"
            f"Tên tệp: '{filename}'\n"
            f"Nội dung trích xuất (mẫu):\n---\n{sample_text or '(không có text)'}\n---\n\n"
            f"Danh sách danh mục hiện có:\n{cat_lines}\n\n"
            f"NGUYÊN TẮC BẮT BUỘC:\n"
            f"- CHỈ chọn ID danh mục khi chủ đề/nội dung chính của tài liệu THỰC SỰ thuộc về danh mục đó.\n"
            f"- Tuyệt đối KHÔNG gán ép (ví dụ: bảng giá sản phẩm, danh sách thiết bị/laptop, hóa đơn, bảo hiểm, hành chính... KHÔNG phải là 'học tập' nếu nội dung không phải tài liệu học tập/bài giảng/giáo trình).\n"
            f"- Nếu không có danh mục nào thực sự phù hợp, BẮT BUỘC trả về mảng rỗng `[]` (hệ thống sẽ tự gắn vào mục 'Khác').\n"
            f"- Chọn tối đa 2 ID danh mục phù hợp nhất.\n\n"
            f"Chỉ trả về JSON hợp lệ dạng: {{\"categoryIds\": []}} hoặc {{\"categoryIds\": [1]}}"
        )

        for model_name in ["gemini-3.5-flash-lite", "gemini-3.5-flash"]:
            try:
                resp = self.gemini_client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        temperature=0.1,
                    ),
                )
                data = json.loads((resp.text or "").strip())
                raw_ids = data.get("categoryIds") or []
                picked = [int(cid) for cid in raw_ids if str(cid).isdigit() and int(cid) in valid_ids]
                unique_picked = list(dict.fromkeys(picked))[:2]
                if unique_picked:
                    return unique_picked, True
                return ([int(other_cat.id)], True) if other_cat else ([], True)
            except Exception as e:
                logger.warning(f"LLM ({model_name}) gợi ý danh mục cho '{filename}' thất bại: {e}")
                continue

        logger.warning(
            f"Tất cả model AI đều không khả dụng khi phân loại '{filename}'; "
            "giữ nguyên chưa gắn nhãn để chờ phân loại lại."
        )
        return [], False
