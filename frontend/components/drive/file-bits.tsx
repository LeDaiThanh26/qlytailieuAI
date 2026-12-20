"use client";

import { Icon, Spinner, type IconName } from "../icons";
import { Badge } from "../ui";
import { cn, fileKind, type FileKind } from "@/lib/utils";
import type { DocumentItem, ProcessingStep, ProcessingStatus, ReviewStatus } from "@/lib/types";

const KIND: Record<FileKind, { icon: IconName; color: string; bg: string; label: string }> = {
  pdf: { icon: "fileText", color: "text-red-600", bg: "bg-red-50", label: "PDF" },
  doc: { icon: "fileText", color: "text-blue-600", bg: "bg-blue-50", label: "Word" },
  sheet: { icon: "sheet", color: "text-emerald-600", bg: "bg-emerald-50", label: "Excel" },
  slide: { icon: "slide", color: "text-orange-500", bg: "bg-orange-50", label: "PowerPoint" },
  image: { icon: "image", color: "text-violet-600", bg: "bg-violet-50", label: "Ảnh" },
  text: { icon: "file", color: "text-slate-600", bg: "bg-slate-100", label: "Văn bản" },
  other: { icon: "file", color: "text-slate-500", bg: "bg-slate-100", label: "Tệp" },
};

export function kindInfo(d: Pick<DocumentItem, "format" | "mimeType">) {
  return KIND[fileKind(d.format, d.mimeType)];
}

export function FileIcon({ doc, size = 20, boxed, className }: { doc: Pick<DocumentItem, "format" | "mimeType">; size?: number; boxed?: boolean; className?: string }) {
  const k = kindInfo(doc);
  if (!boxed) return <Icon name={k.icon} size={size} className={cn(k.color, className)} />;
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-lg", k.bg, className)} style={{ width: size * 1.9, height: size * 1.9 }}>
      <Icon name={k.icon} size={size} className={k.color} />
    </span>
  );
}

export function FolderIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.5.7L12 7h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="#7dd3fc" />
      <path d="M3 10a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="#0ea5e9" />
    </svg>
  );
}

export const STEP_LABEL: Record<ProcessingStep, string> = {
  QUEUED: "Đang chờ xử lý",
  EXTRACT: "Trích xuất văn bản",
  OCR: "Nhận dạng ký tự (OCR)",
  CLASSIFY: "Phân loại tài liệu",
  CHUNK: "Chia đoạn văn bản",
  EMBED: "Tạo embedding & lưu vector",
  DONE: "Hoàn tất",
};
export const STEPS: ProcessingStep[] = ["QUEUED", "EXTRACT", "OCR", "CLASSIFY", "CHUNK", "EMBED", "DONE"];

export function ProcessingBadge({ status, compact }: { status: ProcessingStatus; compact?: boolean }) {
  if (status === "COMPLETED")
    return compact ? (
      <span title="Đã xử lý AI" className="text-emerald-600">
        <Icon name="sparkles" size={14} />
      </span>
    ) : (
      <Badge tone="green">
        <Icon name="sparkles" size={12} /> Đã lập chỉ mục
      </Badge>
    );
  if (status === "FAILED")
    return compact ? (
      <span title="Xử lý AI thất bại" className="text-red-600">
        <Icon name="alert" size={14} />
      </span>
    ) : (
      <Badge tone="red">
        <Icon name="alert" size={12} /> Xử lý lỗi
      </Badge>
    );
  return compact ? (
    <span title="Đang xử lý AI" className="text-brand-600">
      <Spinner size={14} />
    </span>
  ) : (
    <Badge tone="blue">
      <Spinner size={11} /> {status === "PENDING" ? "Chờ xử lý" : "Đang xử lý"}
    </Badge>
  );
}

export function ReviewBadge({ status }: { status: ReviewStatus }) {
  if (status === "NONE") return null;
  const map = { PENDING: ["yellow", "Chờ duyệt"], APPROVED: ["green", "Đã duyệt"], REJECTED: ["red", "Bị từ chối"] } as const;
  const [tone, label] = map[status];
  return (
    <Badge tone={tone}>
      <Icon name="shield" size={12} /> {label}
    </Badge>
  );
}

export const ACTION_LABEL: Record<string, string> = {
  LOGIN: "Đăng nhập",
  UPLOAD: "Tải tài liệu lên",
  UPLOAD_VERSION: "Tải phiên bản mới",
  RESTORE_VERSION: "Khôi phục phiên bản",
  DOWNLOAD: "Tải xuống",
  DOWNLOAD_VERSION: "Tải phiên bản",
  UPDATE_DOCUMENT: "Cập nhật tài liệu",
  MOVE_DOCUMENT: "Di chuyển tài liệu",
  DELETE_DOCUMENT: "Xóa tài liệu",
  RESTORE_DOCUMENT: "Khôi phục tài liệu",
  PERMANENT_DELETE_DOCUMENT: "Xóa vĩnh viễn tài liệu",
  SET_CATEGORIES: "Gán danh mục",
  CREATE_FOLDER: "Tạo thư mục",
  RENAME_FOLDER: "Đổi tên thư mục",
  MOVE_FOLDER: "Di chuyển thư mục",
  DELETE_FOLDER: "Xóa thư mục",
  SHARE: "Chia sẻ",
  REVOKE_SHARE: "Thu hồi chia sẻ",
  REPROCESS: "Xử lý lại AI",
  RETRY_PROCESSING: "Thử lại xử lý",
  APPROVE_REVIEW: "Phê duyệt",
  REJECT_REVIEW: "Từ chối",
  LOCK_USER: "Khóa tài khoản",
  UNLOCK_USER: "Mở khóa tài khoản",
  CHANGE_ROLE: "Đổi vai trò",
  CREATE_CATEGORY: "Tạo danh mục",
  UPDATE_CATEGORY: "Sửa danh mục",
  DELETE_CATEGORY: "Xóa danh mục",
  BROADCAST: "Gửi thông báo hệ thống",
  UPDATE_PROFILE: "Cập nhật hồ sơ",
  CHANGE_PASSWORD: "Đổi mật khẩu",
};
