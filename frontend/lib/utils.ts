import type { DocumentItem, Folder } from "./types";

export function cn(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

export function formatBytes(n: number) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i === 0 ? 0 : 1).replace(".", ",")} ${u[i]}`;
}

export function parseDate(iso?: string | null): Date {
  if (!iso) return new Date();
  let s = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) {
    s = s.replace(" ", "T");
  }
  // Backend Java/MySQL chạy với TZ=Asia/Ho_Chi_Minh (+07:00) nên LocalDateTime không có timezone offset
  if (s.includes("T") && !s.endsWith("Z") && !/[+-]\d{2}(:\d{2})?$/.test(s)) {
    return new Date(`${s}+07:00`);
  }
  return new Date(s);
}

export function formatDate(iso?: string | null, withTime = false) {
  if (!iso) return "—";
  const d = parseDate(iso);
  return d.toLocaleString("vi-VN", withTime ? { dateStyle: "short", timeStyle: "short" } : { dateStyle: "medium" });
}

export function timeAgo(iso: string) {
  if (!iso) return "—";
  const diffMs = Date.now() - parseDate(iso).getTime();
  const s = Math.max(0, diffMs / 1000);
  if (s < 60) return "vừa xong";
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} ngày trước`;
  return formatDate(iso);
}

export type FileKind = "pdf" | "doc" | "sheet" | "slide" | "image" | "text" | "other";
export function fileKind(format: string, mime = ""): FileKind {
  const f = format.toLowerCase();
  if (f === "pdf") return "pdf";
  if (["doc", "docx", "odt", "rtf"].includes(f)) return "doc";
  if (["xls", "xlsx", "csv", "ods"].includes(f)) return "sheet";
  if (["ppt", "pptx", "odp"].includes(f)) return "slide";
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff"].includes(f)) return "image";
  if (["txt", "md", "json", "xml", "html"].includes(f) || mime.startsWith("text/")) return "text";
  return "other";
}

export const FORMAT_OPTIONS = [
  { value: "", label: "Mọi định dạng" },
  { value: "pdf", label: "Tài liệu PDF (.pdf)" },
  { value: "word", label: "Tài liệu Word (.docx, .doc)" },
  { value: "excel", label: "Bảng tính Excel (.xlsx, .xls)" },
  { value: "powerpoint", label: "Trình chiếu PowerPoint (.pptx, .ppt)" },
  { value: "image", label: "Hình ảnh (PNG, JPG, ...)" },
  { value: "text", label: "Văn bản (TXT, ...)" },
];

/**
 * Kiểm tra xem tài liệu có khớp với định dạng được chọn hay không.
 * Hỗ trợ các nhóm định dạng: PDF, Word (doc/docx), Excel (xls/xlsx/csv), PowerPoint (ppt/pptx), Hình ảnh, Văn bản thô.
 */
export function matchesFormat(
  doc: { format?: string; fileName?: string; mimeType?: string },
  selectedFormat: string
): boolean {
  if (!selectedFormat) return true;
  const target = selectedFormat.toLowerCase();
  const ext = (doc.format || (doc.fileName?.includes(".") ? doc.fileName.split(".").pop() : "") || "").toLowerCase();
  const mime = (doc.mimeType || "").toLowerCase();

  switch (target) {
    case "pdf":
      return ext === "pdf" || mime.includes("pdf");
    case "word":
    case "doc":
    case "docx":
      return (
        ["doc", "docx", "dot", "dotx", "odt", "rtf"].includes(ext) ||
        mime.includes("word") ||
        mime.includes("officedocument.wordprocessingml")
      );
    case "excel":
    case "sheet":
    case "xls":
    case "xlsx":
    case "csv":
      return (
        ["xls", "xlsx", "csv", "ods"].includes(ext) ||
        mime.includes("spreadsheet") ||
        mime.includes("excel") ||
        mime.includes("csv")
      );
    case "powerpoint":
    case "ppt":
    case "pptx":
    case "slide":
      return (
        ["ppt", "pptx", "odp"].includes(ext) ||
        mime.includes("presentation") ||
        mime.includes("powerpoint")
      );
    case "image":
    case "png":
    case "jpg":
    case "jpeg":
      if (target === "png") return ext === "png";
      if (target === "jpg" || target === "jpeg") return ext === "jpg" || ext === "jpeg";
      return (
        mime.startsWith("image/") ||
        ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "tif", "tiff"].includes(ext)
      );
    case "text":
    case "txt":
      return (
        mime.startsWith("text/") ||
        ["txt", "md", "json", "xml", "html", "log"].includes(ext)
      );
    default:
      return ext === target;
  }
}

/**
 * Sắp xếp danh sách tài liệu ở phía client.
 * Đảm bảo sắp xếp hoạt động chính xác cả khi backend chưa hỗ trợ sắp xếp.
 */
export function sortDocuments<T extends { title?: string; fileName?: string; size?: number; updatedAt?: string; createdAt?: string }>(
  docs: T[],
  sortType: string
): T[] {
  const list = [...docs];
  switch (sortType) {
    case "updatedAt,desc":
      return list.sort((a, b) => {
        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return timeB - timeA;
      });
    case "updatedAt,asc":
      return list.sort((a, b) => {
        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return timeA - timeB;
      });
    case "title,asc":
      return list.sort((a, b) => {
        const titleA = a.title || a.fileName || "";
        const titleB = b.title || b.fileName || "";
        return titleA.localeCompare(titleB, "vi", { sensitivity: "base" });
      });
    case "title,desc":
      return list.sort((a, b) => {
        const titleA = a.title || a.fileName || "";
        const titleB = b.title || b.fileName || "";
        return titleB.localeCompare(titleA, "vi", { sensitivity: "base" });
      });
    case "size,desc":
      return list.sort((a, b) => (b.size || 0) - (a.size || 0));
    case "size,asc":
      return list.sort((a, b) => (a.size || 0) - (b.size || 0));
    default:
      return list;
  }
}

export function flattenFolders(tree: Folder[], depth = 0, out: (Folder & { depth: number })[] = []) {
  for (const f of tree) {
    out.push({ ...f, depth });
    if (f.children?.length) flattenFolders(f.children, depth + 1, out);
  }
  return out;
}

export function folderPath(tree: Folder[], id: string | null): Folder[] {
  if (!id) return [];
  const flat = flattenFolders(tree);
  const path: Folder[] = [];
  let cur = flat.find((f) => f.id === id);
  while (cur) {
    path.unshift(cur);
    cur = cur.parentId ? flat.find((f) => f.id === cur!.parentId) : undefined;
  }
  return path;
}

/**
 * Kiểm tra xem targetId có phải là chính folderId hoặc con cháu của folderId hay không.
 * Ngăn chặn việc kéo thả thư mục vào chính nó hoặc thư mục con cháu của nó.
 */
export function isDescendantFolder(tree: Folder[], folderId: string, targetId: string): boolean {
  if (folderId === targetId) return true;
  const flat = flattenFolders(tree);
  let cur = flat.find((f) => f.id === targetId);
  while (cur && cur.parentId) {
    if (cur.parentId === folderId) return true;
    cur = flat.find((f) => f.id === cur!.parentId);
  }
  return false;
}

export function saveBlob(blob: Blob, fileName: string) {
  let name = (fileName || "").trim();
  if (!name || name.toLowerCase() === "download") {
    name = "tai-lieu";
  }

  // Nếu tên chưa có đuôi mở rộng, suy đoán từ MIME type của blob
  if (!name.includes(".")) {
    const extMap: Record<string, string> = {
      "application/pdf": ".pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
      "application/msword": ".doc",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
      "application/vnd.ms-excel": ".xls",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "image/webp": ".webp",
      "text/plain": ".txt",
      "application/json": ".json",
      "application/zip": ".zip",
    };
    const ext = extMap[blob.type];
    if (ext) {
      name += ext;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : "Đã có lỗi xảy ra";
}

export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export const isProcessing = (d: Pick<DocumentItem, "processingStatus">) => d.processingStatus === "PENDING" || d.processingStatus === "RUNNING";
