"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg, formatDate } from "@/lib/utils";
import { useAuth } from "../auth";
import { Avatar, Button, Field, inputCls, useToast } from "../ui";
import { PageHeader } from "./page-header";

export function SettingsView() {
  const { user, setUser, refreshUser } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [pw, setPw] = useState({ old: "", next: "", confirm: "" });
  const [busy, setBusy] = useState<"profile" | "pw" | null>(null);

  // Đồng bộ lại form khi user được tải từ API
  useEffect(() => {
    if (user) {
      setFullName(user.fullName ?? "");
      setEmail(user.email ?? "");
    }
  }, [user]);

  // Luôn làm mới thông tin từ API GET /users/me khi vào trang Settings
  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  if (!user) return null;

  return (
    <div>
      <PageHeader icon="settings" title="Quản lý tài khoản" />
      <div className="grid max-w-4xl gap-5 px-4 pb-10 sm:px-5 lg:grid-cols-2">
        <form
          className="rounded-2xl p-5 ring-1 ring-slate-200"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy("profile");
            try {
              const updated = await api.users.updateMe({ fullName, email });
              setUser(updated);
              toast("Đã cập nhật thông tin cá nhân");
            } catch (err) {
              toast(errMsg(err), "error");
            } finally {
              setBusy(null);
            }
          }}
        >
          <div className="mb-5 flex items-center gap-4">
            <Avatar name={user.fullName || "User"} size={56} />
            <div>
              <div className="font-semibold text-slate-900">{user.fullName || "Người dùng"}</div>
              <div className="text-sm text-slate-500">{user.email || `@${user.username}`}</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {user.role === "ADMIN" ? "Quản trị viên" : "Người dùng"}
                </span>
                {user.createdAt && (
                  <span className="text-xs text-slate-400">Tham gia {formatDate(user.createdAt)}</span>
                )}
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <Field label="Họ và tên">
              <input required className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </Field>
            <Field label="Email">
              <input required type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary" loading={busy === "profile"}>
              Lưu thay đổi
            </Button>
          </div>
        </form>

        <form
          className="rounded-2xl p-5 ring-1 ring-slate-200"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw.next !== pw.confirm) return toast("Mật khẩu xác nhận không khớp", "error");
            setBusy("pw");
            try {
              await api.users.changePassword(pw.old, pw.next, pw.confirm);
              setPw({ old: "", next: "", confirm: "" });
              toast("Đã đổi mật khẩu");
            } catch (err) {
              toast(errMsg(err), "error");
            } finally {
              setBusy(null);
            }
          }}
        >
          <h2 className="mb-4 font-semibold text-slate-900">Đổi mật khẩu</h2>
          <div className="space-y-4">
            <Field label="Mật khẩu hiện tại">
              <input required type="password" autoComplete="current-password" className={inputCls} value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
            </Field>
            <Field label="Mật khẩu mới" hint="Tối thiểu 8 ký tự">
              <input required minLength={8} maxLength={72} type="password" autoComplete="new-password" className={inputCls} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            </Field>
            <Field label="Xác nhận mật khẩu mới">
              <input required type="password" autoComplete="new-password" className={inputCls} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </Field>
            <Button type="submit" variant="primary" loading={busy === "pw"}>
              Đổi mật khẩu
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
