"use client";

import { useEffect, useState } from "react";
import { AuthProvider } from "./auth";
import { DialogProvider, ToastProvider } from "./ui";
import { Spinner } from "./icons";

/**
 * Ứng dụng chạy hoàn toàn phía client (SPA) vì dữ liệu lấy từ backend riêng qua token trong trình duyệt.
 * Chỉ render sau khi mount để tránh lệch hydration với localStorage.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) {
    return (
      <div className="flex h-full items-center justify-center text-brand-600">
        <Spinner size={28} />
      </div>
    );
  }
  return (
    <ToastProvider>
      <DialogProvider>
        <AuthProvider>{children}</AuthProvider>
      </DialogProvider>
    </ToastProvider>
  );
}
