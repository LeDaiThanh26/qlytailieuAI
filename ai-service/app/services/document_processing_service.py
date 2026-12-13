import hashlib
import logging
import os
import shutil
import subprocess
import tempfile

from fastapi import HTTPException
from fastapi.responses import Response

from app.config import UPLOAD_DIR
from app.extractors import DocumentParser
from app.schemas import AiProcessingRequest, AiProcessingResponse, AiPreviewRequest
from app.services import TextChunker
from app.services.deps import moderator

logger = logging.getLogger(__name__)

# ====================================================================
# 1. TRÍCH XUẤT VÀ KIỂM DUYỆT TÀI LIỆU (Core Feature)
# ====================================================================
def process_document(request: AiProcessingRequest):
    logger.info(
        f"Nhận yêu cầu xử lý tài liệu id={request.documentId}, version={request.documentVersionId}, file={request.originalFilename}"
    )

    try:
        # 1. Trích xuất text từ file vật lý kèm span trang/slide/sheet
        extracted_text, method, spans = DocumentParser.extract_text_with_spans(request.storagePath)

        if not extracted_text:
            logger.warning(f"File {request.originalFilename} không có nội dung text trích xuất được")
            extracted_text = ""

        # 2. Đánh giá tính phù hợp & kiểm duyệt nội dung
        is_appropriate, auto_result, confidence, reason = moderator.evaluate_content(
            extracted_text, request.originalFilename
        )

        # 3. Gợi ý danh mục tự động bằng AI nếu hệ thống có danh mục
        suggested_category_ids, category_ai_available = moderator.suggest_categories(
            extracted_text,
            request.originalFilename,
            request.availableCategories or [],
        )

        # 4. Phân tách thành các chunks để phục vụ RAG / Search sau này
        chunks = TextChunker.create_chunks(extracted_text, request.documentId, spans=spans)

        logger.info(
            f"Xử lý hoàn tất docId={request.documentId}: method={method}, phù hợp={is_appropriate}, chunks={len(chunks)}, categories={suggested_category_ids}, category_ai_available={category_ai_available}"
        )

        return AiProcessingResponse(
            extractionMethod=method,
            language="vi",
            extractedText=extracted_text,
            chunks=chunks,
            isAppropriate=is_appropriate,
            confidenceScore=confidence,
            autoReviewResult=auto_result,
            reviewReason=reason,
            suggestedCategoryIds=suggested_category_ids,
            categoryClassificationAvailable=category_ai_available,
        )

    except FileNotFoundError as e:
        logger.error(f"Lỗi không tìm thấy file: {e}")
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"Lỗi trong quá trình xử lý tài liệu: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Lỗi xử lý tài liệu AI: {str(e)}")
# ==========================================
# 4. CHUYỂN ĐỔI PPTX/DOCX SANG PDF ĐỂ XEM TRƯỚC
# ==========================================
def convert_preview_pdf(request: AiPreviewRequest):
    """Chuyển đổi file PowerPoint/Word sang PDF bằng LibreOffice để hiển thị nguyên bản trên trình duyệt."""
    try:
        resolved_path = DocumentParser.resolve_path(request.storagePath)
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))

    stat = os.stat(resolved_path)
    cache_key = hashlib.md5(f"{resolved_path}:{stat.st_mtime_ns}:{stat.st_size}".encode("utf-8")).hexdigest()
    cache_dir = os.path.join(UPLOAD_DIR or "/tmp", ".preview_cache")
    os.makedirs(cache_dir, exist_ok=True)
    cached_pdf = os.path.join(cache_dir, f"{cache_key}.pdf")

    if os.path.exists(cached_pdf) and os.path.getsize(cached_pdf) > 0:
        with open(cached_pdf, "rb") as f:
            return Response(content=f.read(), media_type="application/pdf")

    tmp_dir = tempfile.mkdtemp(prefix="lo_preview_")
    lo_profile = os.path.join(tmp_dir, "profile")
    out_dir = os.path.join(tmp_dir, "out")
    os.makedirs(out_dir, exist_ok=True)

    try:
        subprocess.run(
            [
                "soffice",
                "--headless",
                "--norestore",
                "--nofirststartwizard",
                f"-env:UserInstallation=file://{lo_profile}",
                "--convert-to",
                "pdf",
                "--outdir",
                out_dir,
                resolved_path,
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=60,
        )
        pdf_files = [f for f in os.listdir(out_dir) if f.lower().endswith(".pdf")]
        if not pdf_files:
            raise RuntimeError("LibreOffice không tạo được file PDF.")
        generated_pdf = os.path.join(out_dir, pdf_files[0])
        shutil.copyfile(generated_pdf, cached_pdf)
        with open(cached_pdf, "rb") as f:
            return Response(content=f.read(), media_type="application/pdf")
    except Exception as e:
        logger.error(f"Lỗi chuyển đổi preview PDF cho '{resolved_path}': {e}")
        raise HTTPException(status_code=500, detail=f"Không thể chuyển đổi xem trước PDF: {e}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
