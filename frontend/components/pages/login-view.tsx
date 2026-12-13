"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authApi, session } from "@/lib/api";
import type { User } from "@/lib/types";
import { errMsg } from "@/lib/utils";
import { useAuth } from "../auth";
import { Icon, type IconName } from "../icons";
import { LogoMark, Wordmark } from "../logo";
import { Button, Field, inputCls } from "../ui";

const FEATURES: [IconName, string, string][] = [
  ["folder", "Lưu trữ & phiên bản", "Thư mục, lịch sử phiên bản, khôi phục."],
  ["sparkles", "Xử lý AI tự động", "OCR, phân loại, chia đoạn, embedding."],
  ["search", "Tìm kiếm ngữ nghĩa", "Tìm theo ý nghĩa, không chỉ từ khóa."],
  ["message", "Hỏi đáp có nguồn", "Câu trả lời kèm trích dẫn từ tài liệu."],
];

function toUser(raw: any, emailFallback: string): User {
  return {
    id: String(raw?.id ?? raw?.userId ?? "1"),
    username: String(raw?.username ?? raw?.email ?? emailFallback),
    email: String(raw?.email ?? emailFallback),
    fullName: String(raw?.fullName ?? "Người dùng"),
    role: raw?.roleName === "ADMIN" || raw?.role === "ADMIN" ? "ADMIN" : "USER",
    status: raw?.status === "LOCKED" ? "LOCKED" : "ACTIVE",
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
  };
}

export function LoginView() {
  const { status, setUser, setSession, login, register } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ email: "", password: "", fullName: "" });
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === "authed") router.replace("/");
  }, [status, router]);

  const submit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setBusy(true);

    try {
      const isMockMode = process.env.NEXT_PUBLIC_API_MODE !== "real";
      if (isMockMode) {
        if (mode === "login") {
          await login(form.email, form.password);
          router.replace("/");
        } else {
          await register({
            username: form.email.split("@")[0] || form.email,
            email: form.email,
            fullName: form.fullName,
            password: form.password,
          });
          setSuccessMsg("Đăng ký thành công! Bạn đã được đăng nhập.");
          router.replace("/");
        }
        return;
      }

      if (mode === "login") {
        const res = await authApi.login({
          email: form.email,
          password: form.password,
        });
        const rawData = res.data;

        // Trích xuất token từ response (hỗ trợ accessToken, token hoặc chuỗi string)
        const token =
          (typeof rawData === "object" && rawData !== null
            ? rawData.accessToken || rawData.token
            : typeof rawData === "string"
            ? rawData
            : null) ?? "";

        const refreshToken = typeof rawData === "object" && rawData !== null ? rawData.refreshToken : undefined;
        const rawUser = typeof rawData === "object" && rawData !== null ? rawData.user : null;
        const mappedUser = rawUser ? toUser(rawUser, form.email) : undefined;

        if (token) {
          session.save(token, refreshToken);
          if (setSession) {
            await setSession(token, refreshToken, mappedUser);
          } else if (mappedUser) {
            setUser(mappedUser);
          }
        } else if (mappedUser) {
          setUser(mappedUser);
        }

        router.replace("/");
      } else {
        // Đăng ký tài khoản qua API backend: POST /auth/register
        const res = await authApi.register({
          fullName: form.fullName,
          email: form.email,
          password: form.password,
        });

        setSuccessMsg(res.message || "Đăng ký thành công! Vui lòng đăng nhập.");
        setMode("login");
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="flex min-h-full bg-white">
      <div className="relative hidden w-[44%] flex-col justify-between overflow-hidden bg-linear-to-br from-brand-950 via-brand-900 to-brand-700 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
            backgroundSize: "44px 44px",
          }}
        />
        <div className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-brand-400/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[26rem] w-[26rem] rounded-full bg-sky-400/20 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <LogoMark size={36} />
          <span className="text-xl font-semibold tracking-tight">DocAI</span>
        </div>
        <div className="relative">
          <h1 className="text-4xl font-semibold leading-[1.15] tracking-tight">
            Quản lý và khai thác
            <br />
            tài liệu bằng AI
          </h1>
          <p className="mt-4 max-w-md text-brand-100/80">Tải tài liệu lên, để AI đọc hiểu, rồi tìm kiếm và hỏi đáp trên toàn bộ kho tri thức của bạn.</p>
          <ul className="mt-10 grid max-w-lg grid-cols-2 gap-x-6 gap-y-6">
            {FEATURES.map(([icon, t, d]) => (
              <li key={t} className="flex gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-brand-200 ring-1 ring-white/10">
                  <Icon name={icon} size={18} />
                </span>
                <div>
                  <div className="text-sm font-medium">{t}</div>
                  <div className="text-xs leading-relaxed text-brand-100/70">{d}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-200/60">© 2026 DocAI · Hệ thống quản lý tài liệu thông minh</p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-linear-to-b from-white to-brand-50/60 p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <LogoMark size={34} />
            <Wordmark className="text-xl" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login" ? "Chưa có tài khoản? " : "Đã có tài khoản? "}
            <button
              className="font-medium text-brand-700 hover:underline"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError("");
                setSuccessMsg("");
              }}
            >
              {mode === "login" ? "Đăng ký" : "Đăng nhập"}
            </button>
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "register" && (
              <Field label="Họ và tên">
                <input required className={inputCls} value={form.fullName} onChange={set("fullName")} autoComplete="name" placeholder="Nguyễn Văn A" />
              </Field>
            )}

            <Field label="Email">
              <input
                required
                type="email"
                autoFocus={mode === "login"}
                className={inputCls}
                value={form.email}
                onChange={set("email")}
                autoComplete="email"
                placeholder="email@example.com"
              />
            </Field>

            <Field label="Mật khẩu" hint={mode === "register" ? "Tối thiểu 8 ký tự" : undefined}>
              <input
                required
                type="password"
                minLength={mode === "register" ? 8 : undefined}
                className={inputCls}
                value={form.password}
                onChange={set("password")}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder="••••••••"
              />
            </Field>

            {successMsg && (
              <div className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">
                <Icon name="check" size={16} className="mt-0.5 shrink-0" /> {successMsg}
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">
                <Icon name="alert" size={16} className="mt-0.5 shrink-0" /> {error}
              </div>
            )}

            <Button type="submit" variant="primary" className="w-full" loading={busy}>
              {mode === "login" ? "Đăng nhập" : "Đăng ký"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
