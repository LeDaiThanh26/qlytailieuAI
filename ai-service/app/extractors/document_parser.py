import io
import os
import ntpath
import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from app.config import UPLOAD_DIR, GEMINI_API_KEY

logger = logging.getLogger(__name__)

try:
    import pypdf
except ImportError:
    pypdf = None

try:
    import docx
except ImportError:
    docx = None

try:
    import openpyxl
except ImportError:
    openpyxl = None

try:
    import xlrd
except ImportError:
    xlrd = None

try:
    import pptx
except ImportError:
    pptx = None

class DocumentParser:

    IMAGE_MIME_MAP = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".bmp": "image/bmp",
        ".gif": "image/gif",
        ".tiff": "image/tiff",
    }

    @staticmethod
    def _ocr_with_gemini(data_bytes: bytes, mime_type: str, custom_prompt: str = None) -> str:
        """
        Nhận dạng ký tự quang học (OCR) thông minh sử dụng Gemini Vision đa phương thức.
        """
        if not GEMINI_API_KEY:
            raise RuntimeError("Chưa cấu hình GEMINI_API_KEY trong hệ thống để thực hiện nhận dạng ký tự (OCR).")

        from google import genai
        from google.genai import types

        client = genai.Client(api_key=GEMINI_API_KEY)
        part = types.Part.from_bytes(data=data_bytes, mime_type=mime_type)

        prompt = custom_prompt or (
            "Bạn là hệ thống OCR tài liệu thông minh chuyên nghiệp. "
            "Hãy trích xuất toàn bộ văn bản và nội dung chữ có trong hình ảnh này một cách chính xác tuyệt đối. "
            "Giữ nguyên cấu trúc văn bản: các đoạn, danh sách, tiêu đề hoặc bảng biểu (sử dụng định dạng bảng Markdown nếu có bảng). "
            "Chỉ trả về nội dung văn bản được trích xuất, tuyệt đối không thêm lời dẫn, không giải thích."
        )

        models_to_try = ["gemini-3.5-flash-lite", "gemini-3.5-flash"]
        last_err = None
        for model_name in models_to_try:
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=[part, prompt]
                )
                text = (response.text or "").strip()
                if text:
                    return text
            except Exception as e:
                logger.warning(f"Thử OCR với model {model_name} thất bại: {e}")
                last_err = e
                continue

        raise RuntimeError(f"Lỗi khi thực hiện OCR qua Gemini: {last_err}")

    @classmethod
    def _extract_excel(cls, resolved_path: str, ext: str) -> tuple[str, str]:
        """
        Trích xuất dữ liệu từ bảng tính Excel (.xlsx, .xlsm, .xls) và chuyển thành định dạng Markdown có cấu trúc.
        """
        extracted_sheets = []

        if ext in [".xlsx", ".xlsm"]:
            if not openpyxl:
                raise ImportError("Thư viện 'openpyxl' chưa được cài đặt. Hãy chạy: pip install openpyxl")

            def _parse_with_openpyxl(read_only: bool):
                wb = None
                try:
                    wb = openpyxl.load_workbook(resolved_path, data_only=True, read_only=read_only)
                    sheets_res = []
                    for sheet_name in wb.sheetnames:
                        sheet = wb[sheet_name]
                        if not hasattr(sheet, "iter_rows"):
                            continue

                        sheet_lines = [f"### Bảng: {sheet_name}"]
                        row_count = 0
                        has_data = False

                        for row in sheet.iter_rows(values_only=True):
                            cells = [str(c).strip() if c is not None else "" for c in row]
                            if not any(cells):
                                continue

                            while cells and not cells[-1]:
                                cells.pop()

                            if cells:
                                has_data = True
                                sheet_lines.append("| " + " | ".join(cells) + " |")
                                row_count += 1
                                if row_count == 1:
                                    sheet_lines.append("| " + " | ".join(["---"] * len(cells)) + " |")

                            if row_count >= 500:
                                sheet_lines.append(f"... (Đã giới hạn trích xuất 500 dòng đầu của bảng {sheet_name})")
                                break

                        if has_data:
                            sheets_res.append("\n".join(sheet_lines))
                    return sheets_res
                finally:
                    if wb is not None:
                        try:
                            wb.close()
                        except Exception:
                            pass

            try:
                try:
                    extracted_sheets = _parse_with_openpyxl(read_only=True)
                except Exception as ro_err:
                    logger.warning(f"Đọc Excel read_only=True thất bại ({ro_err}), thử lại với read_only=False...")
                    extracted_sheets = _parse_with_openpyxl(read_only=False)

                if not extracted_sheets:
                    return "Bảng tính Excel rỗng hoặc không có dữ liệu văn bản.", "EXCEL_OPENPYXL"

                return "\n\n".join(extracted_sheets), "EXCEL_OPENPYXL"
            except Exception as e:
                raise RuntimeError(f"Lỗi khi đọc file Excel .xlsx: {str(e)}")

        elif ext == ".xls":
            if not xlrd:
                raise ImportError("Thư viện 'xlrd' chưa được cài đặt. Hãy chạy: pip install xlrd")
            try:
                wb = xlrd.open_workbook(resolved_path)
                for sheet_name in wb.sheet_names():
                    sheet = wb.sheet_by_name(sheet_name)
                    sheet_lines = [f"### Bảng: {sheet_name}"]
                    has_data = False
                    header_created = False

                    for row_idx in range(min(sheet.nrows, 500)):
                        row_vals = sheet.row_values(row_idx)
                        cells = [str(c).strip() if c != "" else "" for c in row_vals]
                        if not any(cells):
                            continue
                        while cells and not cells[-1]:
                            cells.pop()
                        if cells:
                            has_data = True
                            sheet_lines.append("| " + " | ".join(cells) + " |")
                            if not header_created:
                                sheet_lines.append("| " + " | ".join(["---"] * len(cells)) + " |")
                                header_created = True

                    if sheet.nrows > 500:
                        sheet_lines.append(f"... (Đã giới hạn trích xuất 500 dòng đầu của bảng {sheet_name})")

                    if has_data:
                        extracted_sheets.append("\n".join(sheet_lines))

                if not extracted_sheets:
                    return "Bảng tính Excel rỗng hoặc không có dữ liệu văn bản.", "EXCEL_XLRD"

                return "\n\n".join(extracted_sheets), "EXCEL_XLRD"
            except Exception as e:
                raise RuntimeError(f"Lỗi khi đọc file Excel .xls: {str(e)}")

        raise ValueError(f"Định dạng Excel không hợp lệ: {ext}")

    @classmethod
    def _extract_pptx(cls, resolved_path: str, ext: str) -> tuple[str, str]:
        """
        Trích xuất dữ liệu từ bài thuyết trình PowerPoint (.pptx, .potx, .ppsx).
        Bóc tách chi tiết: Tiêu đề slide, các hộp văn bản (text boxes), bảng biểu (tables),
        hình khối nhóm (group shapes) và ghi chú của người thuyết trình (speaker notes).
        """
        if not pptx:
            raise ImportError("Thư viện 'python-pptx' chưa được cài đặt. Hãy chạy: pip install python-pptx")

        def _extract_shape_text(shape) -> list[str]:
            lines = []
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t:
                    lines.append(t)
            elif shape.has_table:
                table = shape.table
                table_rows = []
                for row in table.rows:
                    row_cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
                    if any(row_cells):
                        table_rows.append("| " + " | ".join(row_cells) + " |")
                if table_rows:
                    col_count = len(table.columns)
                    table_rows.insert(1, "| " + " | ".join(["---"] * col_count) + " |")
                    lines.append("\n".join(table_rows))
            elif hasattr(shape, "shapes"):
                for sub_shape in shape.shapes:
                    sub_lines = _extract_shape_text(sub_shape)
                    if sub_lines:
                        lines.extend(sub_lines)
            return lines

        try:
            prs = pptx.Presentation(resolved_path)
            extracted_slides = []

            for slide_idx, slide in enumerate(prs.slides, start=1):
                slide_lines = []
                slide_title = None

                for shape in slide.shapes:
                    # Tách riêng tiêu đề của slide
                    if shape == slide.shapes.title:
                        if shape.has_text_frame and shape.text_frame.text.strip():
                            slide_title = shape.text_frame.text.strip()
                        continue

                    # Bóc tách nội dung từng shape
                    shape_content = _extract_shape_text(shape)
                    if shape_content:
                        slide_lines.extend(shape_content)

                # Trích xuất ghi chú diễn giả (Speaker Notes) nếu có
                notes_text = ""
                if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                    raw_notes = slide.notes_slide.notes_text_frame.text.strip()
                    if raw_notes and raw_notes != str(slide_idx):
                        notes_text = raw_notes

                header = f"## Slide {slide_idx}: {slide_title}" if slide_title else f"## Slide {slide_idx}"
                body = "\n\n".join(slide_lines).strip()

                slide_block = header
                if body:
                    slide_block += f"\n\n{body}"
                if notes_text:
                    slide_block += f"\n\n*Ghi chú diễn giả:* {notes_text}"

                if body or notes_text or slide_title:
                    extracted_slides.append(slide_block)
                else:
                    extracted_slides.append(f"{header}\n\n*(Trang chiếu không chứa văn bản)*")

            if not extracted_slides:
                return "Bài thuyết trình PowerPoint rỗng hoặc không có slide nào.", "PYTHON_PPTX"

            extracted_text = "\n\n---\n\n".join(extracted_slides).strip()
            return extracted_text, "PYTHON_PPTX"

        except Exception as e:
            if ext == ".ppt":
                raise RuntimeError(
                    f"Không thể đọc file .ppt nhị phân cũ: {e}. Vui lòng chuyển đổi sang định dạng chuẩn .pptx để trích xuất đầy đủ."
                )
            raise RuntimeError(f"Lỗi khi đọc file PowerPoint ({ext}): {str(e)}")

    @staticmethod
    def resolve_path(storage_path: str) -> str:
        """
        Tìm kiếm file linh hoạt cho cả môi trường Docker lẫn máy cục bộ (Windows/Linux)
        """
        # 1. Thử đường dẫn trực tiếp. Khi RESTRICT_FILE_PATHS=1 (môi trường production) chỉ chấp nhận
        #    đường dẫn nằm trong UPLOAD_DIR để không thể đọc file tuỳ ý trên máy chủ.
        if os.path.exists(storage_path):
            if os.getenv("RESTRICT_FILE_PATHS", "0").strip() != "1":
                return storage_path
            real_path = os.path.realpath(storage_path)
            root = os.path.realpath(UPLOAD_DIR)
            if real_path == root or real_path.startswith(root + os.sep):
                return storage_path
            logger.warning(f"Từ chối đường dẫn nằm ngoài thư mục uploads: '{storage_path}'")

        # Lấy filename từ path (hỗ trợ cả Windows path trên Linux)
        # ntpath.basename xử lý đúng cả "C:\uploads\file.docx" lẫn "/app/uploads/file.docx"
        filename = ntpath.basename(storage_path)
        # ntpath.basename với path Unix thuần tuý vẫn hoạt động đúng
        # nhưng nếu path chỉ có '/' separator thì dùng os.path.basename làm backup
        if not filename:
            filename = os.path.basename(storage_path)

        # 2. Thử trong UPLOAD_DIR cấu hình
        in_upload_dir = os.path.join(UPLOAD_DIR, filename)
        if os.path.exists(in_upload_dir):
            return in_upload_dir

        # 3. Thử các đường dẫn tương đối phổ biến
        relative_candidates = [
            os.path.join("/app/uploads", filename),
            os.path.join("./uploads", filename),
            os.path.join("../backend/uploads", filename),
            os.path.join("backend/uploads", filename),
        ]
        for candidate in relative_candidates:
            if os.path.exists(candidate):
                return os.path.abspath(candidate)

        raise FileNotFoundError(
            f"Không tìm thấy file tài liệu tại '{storage_path}' hoặc trong thư mục uploads '{UPLOAD_DIR}' (filename='{filename}')"
        )

    @classmethod
    def extract_text(cls, storage_path: str) -> tuple[str, str]:
        """
        Trích xuất văn bản từ file.
        Trả về: (extracted_text, extraction_method)
        """
        resolved_path = cls.resolve_path(storage_path)
        ext = os.path.splitext(resolved_path)[1].lower()

        if ext == ".pdf":
            extracted_text, method, _ = cls._extract_pdf_with_spans(resolved_path)
            return extracted_text, method

        elif ext in cls.IMAGE_MIME_MAP:
            try:
                logger.info(f"Phát hiện file ảnh định dạng '{ext}', tiến hành nhận dạng ký tự (OCR)...")
                with open(resolved_path, "rb") as f:
                    img_bytes = f.read()
                mime_type = cls.IMAGE_MIME_MAP[ext]
                extracted = cls._ocr_with_gemini(img_bytes, mime_type)
                return extracted, "OCR_GEMINI_VISION"
            except Exception as e:
                logger.error(f"Lỗi khi thực hiện OCR hình ảnh: {e}", exc_info=True)
                raise RuntimeError(f"Lỗi khi nhận dạng ký tự (OCR) hình ảnh: {str(e)}")

        elif ext in [".xlsx", ".xlsm", ".xls"]:
            return cls._extract_excel(resolved_path, ext)

        elif ext in [".docx", ".doc"]:
            if not docx:
                raise ImportError("Thư viện 'python-docx' chưa được cài đặt. Hãy chạy: pip install python-docx")
            try:
                doc = docx.Document(resolved_path)
                paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
                for table in doc.tables:
                    for row in table.rows:
                        row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                        if row_text:
                            paragraphs.append(row_text)
                extracted = "\n".join(paragraphs)
                return extracted.strip(), "PYTHON_DOCX"
            except Exception as e:
                raise RuntimeError(f"Lỗi khi đọc file Word: {str(e)}")

        elif ext in [".pptx", ".potx", ".ppsx", ".ppt"]:
            return cls._extract_pptx(resolved_path, ext)

        elif ext in [".txt", ".md", ".json", ".csv", ".xml", ".html", ".log"]:
            try:
                with open(resolved_path, "r", encoding="utf-8", errors="ignore") as f:
                    return f.read().strip(), "TEXT_PLAIN"
            except Exception as e:
                raise RuntimeError(f"Lỗi khi đọc file text: {str(e)}")

        else:
            # Định dạng chưa hỗ trợ chuyên biệt, thử đọc dạng text thông thường
            try:
                with open(resolved_path, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read().strip()
                    if content:
                        return content, "GENERIC_FALLBACK"
            except Exception:
                pass
            raise ValueError(f"Định dạng file không được hỗ trợ để trích xuất text: {ext}")

    @classmethod
    def _extract_pdf_with_spans(cls, resolved_path: str) -> tuple[str, str, list[dict]]:
        """
        Trích xuất văn bản PDF theo từng trang kèm span vị trí {start, end, page}.
        Hỗ trợ PDF có text layer, PDF scan hoàn toàn và PDF lai (một số trang scan, một số trang text).
        """
        if not pypdf:
            raise ImportError("Thư viện 'pypdf' chưa được cài đặt. Hãy chạy: pip install pypdf")

        pdf_page_prompt = (
            "Bạn là hệ thống OCR tài liệu thông minh. "
            "Đây là một trang tài liệu PDF scan hoặc ảnh chụp tài liệu. "
            "Hãy trích xuất toàn bộ văn bản có trong trang này một cách chính xác tuyệt đối. "
            "Giữ nguyên cấu trúc văn bản: các đoạn, danh sách, tiêu đề hoặc bảng biểu (dùng định dạng bảng Markdown nếu có bảng). "
            "Nếu trang trống hoặc chỉ có hình minh họa không có chữ, trả về chuỗi rỗng. "
            "Chỉ trả về nội dung văn bản được trích xuất, tuyệt đối không thêm lời dẫn, không giải thích."
        )

        try:
            reader = pypdf.PdfReader(resolved_path)
            total_pages = len(reader.pages)
            page_texts: dict[int, str] = {}
            scan_pages: list[tuple[int, bytes]] = []
            used_pypdf = False
            used_ocr = False

            for idx, page in enumerate(reader.pages, start=1):
                raw_text = (page.extract_text() or "").strip()
                if len(raw_text) >= 20:
                    page_texts[idx] = raw_text
                    used_pypdf = True
                elif GEMINI_API_KEY:
                    try:
                        writer = pypdf.PdfWriter()
                        writer.add_page(page)
                        buf = io.BytesIO()
                        writer.write(buf)
                        scan_pages.append((idx, buf.getvalue()))
                    except Exception as split_err:
                        logger.warning(f"Không thể tách trang {idx} để OCR ({split_err}), giữ text thô nếu có.")
                        if raw_text:
                            page_texts[idx] = raw_text
                            used_pypdf = True
                elif raw_text:
                    page_texts[idx] = raw_text
                    used_pypdf = True

            if scan_pages:
                logger.info(
                    f"File PDF '{resolved_path}' có {len(scan_pages)}/{total_pages} trang cần OCR qua Gemini..."
                )

                def _ocr_single_page(item: tuple[int, bytes]) -> tuple[int, str]:
                    p_idx, p_bytes = item
                    text = cls._ocr_with_gemini(p_bytes, "application/pdf", custom_prompt=pdf_page_prompt)
                    return p_idx, (text or "").strip()

                workers = min(3, len(scan_pages))
                with ThreadPoolExecutor(max_workers=workers) as pool:
                    futures = {pool.submit(_ocr_single_page, item): item[0] for item in scan_pages}
                    for fut in as_completed(futures):
                        p_idx = futures[fut]
                        try:
                            _, ocr_text = fut.result()
                            if ocr_text:
                                page_texts[p_idx] = ocr_text
                                used_ocr = True
                        except Exception as page_err:
                            logger.warning(f"OCR trang {p_idx} của PDF '{resolved_path}' thất bại: {page_err}")

            ordered_parts: list[str] = []
            spans: list[dict] = []
            cursor = 0
            for idx in range(1, total_pages + 1):
                t = (page_texts.get(idx) or "").strip()
                if not t:
                    continue
                if ordered_parts:
                    cursor += 2  # "\n\n"
                start = cursor
                ordered_parts.append(t)
                cursor += len(t)
                spans.append({"start": start, "end": cursor, "page": idx})

            extracted = "\n\n".join(ordered_parts).strip()
            if used_ocr and used_pypdf:
                method = "PYPDF_OCR_HYBRID"
            elif used_ocr:
                method = "OCR_GEMINI_PDF"
            else:
                method = "PYPDF"
            return extracted, method, spans

        except Exception as e:
            if GEMINI_API_KEY:
                logger.warning(f"Đọc PDF bằng pypdf thất bại ({e}), kích hoạt fallback Gemini OCR toàn bộ file...")
                try:
                    with open(resolved_path, "rb") as f:
                        pdf_bytes = f.read()
                    full_prompt = (
                        "Bạn là hệ thống OCR tài liệu thông minh. "
                        "Tài liệu PDF này chứa các trang scan hoặc ảnh chụp tài liệu. "
                        "Hãy trích xuất toàn bộ văn bản có trong tài liệu này một cách chính xác tuyệt đối. "
                        "Chỉ trả về nội dung văn bản được trích xuất, tuyệt đối không thêm lời dẫn, không giải thích."
                    )
                    ocr_text = cls._ocr_with_gemini(pdf_bytes, "application/pdf", custom_prompt=full_prompt).strip()
                    spans = [{"start": 0, "end": len(ocr_text), "page": 1}] if ocr_text else []
                    return ocr_text, "OCR_GEMINI_PDF", spans
                except Exception as ocr_err:
                    logger.error(f"Fallback Gemini OCR cho PDF cũng thất bại: {ocr_err}")
            raise RuntimeError(f"Lỗi khi đọc file PDF: {str(e)}")

    @classmethod
    def extract_text_with_spans(cls, storage_path: str) -> tuple[str, str, list[dict]]:
        """
        Trích xuất văn bản kèm danh sách span vị trí {start, end, page?, sheet?}
        cho PDF (theo trang, kể cả PDF scan OCR), PPTX (theo slide) và Excel (theo sheet).
        """
        resolved_path = cls.resolve_path(storage_path)
        ext = os.path.splitext(resolved_path)[1].lower()
        spans: list[dict] = []

        if ext == ".pdf":
            return cls._extract_pdf_with_spans(resolved_path)

        extracted_text, method = cls.extract_text(storage_path)
        if not extracted_text:
            return extracted_text, method, spans

        import re
        if ext in [".pptx", ".potx", ".ppsx", ".ppt"]:
            matches = list(re.finditer(r"^##\s+Slide\s+(\d+)\b", extracted_text, re.MULTILINE))
            for idx, m in enumerate(matches):
                start = m.start()
                end = matches[idx + 1].start() if idx + 1 < len(matches) else len(extracted_text)
                spans.append({"start": start, "end": end, "page": int(m.group(1))})
        elif ext in [".xlsx", ".xlsm", ".xls"]:
            matches = list(re.finditer(r"^###\s+Bảng:\s+(.+)$", extracted_text, re.MULTILINE))
            for idx, m in enumerate(matches):
                start = m.start()
                end = matches[idx + 1].start() if idx + 1 < len(matches) else len(extracted_text)
                spans.append({"start": start, "end": end, "sheet": m.group(1).strip()})

        return extracted_text, method, spans
