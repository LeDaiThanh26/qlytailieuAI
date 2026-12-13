"use client";

import { API_MODE } from "@/lib/api";
import { resetMockDb } from "@/lib/api/mock";
import { emit } from "@/lib/hooks";
import { useDialog } from "./ui";

/** Hiển thị đang dùng dữ liệu giả lập hay backend thật. Ở chế độ mock, bấm để nạp lại dữ liệu mẫu. */
export function ModeBadge() {
  const dialog = useDialog();
  if (API_MODE === "real") {
    return (
      <span title={process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080"} className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20 sm:inline-flex">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Backend
      </span>
    );
  }
  return (
    <button
      title="Đang dùng dữ liệu giả lập – bấm để khôi phục dữ liệu mẫu"
      onClick={async () => {
        const ok = await dialog.confirm({ title: "Khôi phục dữ liệu mẫu?", message: "Toàn bộ thay đổi trong chế độ mock sẽ bị xóa và nạp lại dữ liệu mẫu.", confirmLabel: "Khôi phục" });
        if (!ok) return;
        resetMockDb();
        emit("documents", "folders", "categories", "shares", "notifications", "conversations", "reviews", "users");
      }}
      className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20 hover:bg-amber-100 sm:inline-flex"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Mock
    </button>
  );
}
