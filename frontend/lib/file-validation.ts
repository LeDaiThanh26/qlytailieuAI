import { formatBytes } from "./utils";

/** Giới hạn dung lượng tệp: 10MB */
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

/**
 * Danh sách định dạng mở rộng được phép tải lên:
 * - Word: .doc, .docx
 * - Excel: .xls, .xlsx
 * - PDF: .pdf
 * - PowerPoint: .ppt, .pptx
 * - Các file ảnh: .png, .jpg, .jpeg, .gif, .webp, .bmp, .svg
 * - Văn bản: .txt, .csv, .md, .rtf, .json, .xml
 */
export const ALLOWED_DOC_EXTENSIONS = [
  // Word
  "doc",
  "docx",
  // Excel
  "xls",
  "xlsx",
  // PDF
  "pdf",
  // PowerPoint
  "ppt",
  "pptx",
  // Ảnh
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "svg",
  // Văn bản
  "txt",
  "csv",
  "md",
  "rtf",
  "json",
  "xml",
] as const;

export const ACCEPTED_FILE_EXTENSIONS = ALLOWED_DOC_EXTENSIONS.map((ext) => `.${ext}`).join(",");

/** Thuộc tính accept cho <input type="file" /> */
export const ACCEPT_FILE_INPUT = [
  ...ALLOWED_DOC_EXTENSIONS.map((ext) => `.${ext}`),
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/*",
  "text/*",
].join(",");

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Kiểm tra tính hợp lệ của tệp tải lên:
 * 1. Dung lượng dưới 10MB
 * 2. Thuộc định dạng Word, Excel, PDF, PowerPoint, ảnh hoặc văn bản
 */
export function validateDocumentFile(file: File): FileValidationResult {
  // 1. Kiểm tra dung lượng (< 10MB)
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `Tệp “${file.name}” vượt quá dung lượng tối đa 10MB (hiện tại: ${formatBytes(file.size)}).`,
    };
  }

  // 2. Kiểm tra định dạng tệp
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const isAllowedExt = (ALLOWED_DOC_EXTENSIONS as readonly string[]).includes(ext);

  const isAllowedMime =
    file.type.startsWith("image/") ||
    file.type.startsWith("text/") ||
    file.type === "application/pdf" ||
    file.type === "application/msword" ||
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    file.type === "application/vnd.ms-excel" ||
    file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    file.type === "application/vnd.ms-powerpoint" ||
    file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    file.type === "application/rtf" ||
    file.type === "application/json" ||
    file.type === "application/xml";

  if (!isAllowedExt && !isAllowedMime) {
    return {
      valid: false,
      error: `Tệp “${file.name}” không thuộc định dạng được hỗ trợ (.${ext || "không rõ"}). Chỉ hỗ trợ Word, Excel, PDF, PowerPoint, hình ảnh và văn bản.`,
    };
  }

  return { valid: true };
}
