"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon, Spinner, type IconName } from "./icons";
import { cn } from "@/lib/utils";

// ---------------- Button ----------------
type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-600 text-white shadow-sm shadow-brand-600/25 hover:bg-brand-700",
  secondary: "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-red-600 text-white hover:bg-red-700",
  soft: "bg-brand-50 text-brand-700 hover:bg-brand-100",
};

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  loading,
  className,
  children,
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; icon?: IconName; loading?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size={16} /> : icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, active, className, size = 18, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; active?: boolean; size?: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-200/70 disabled:opacity-40", active && "bg-brand-100 text-brand-700 hover:bg-brand-100", className)}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

// ---------------- Form controls ----------------
export const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

// ---------------- Badge ----------------
const TONES = {
  gray: "bg-slate-100 text-slate-700",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  yellow: "bg-amber-50 text-amber-800 ring-amber-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  purple: "bg-violet-50 text-violet-700 ring-violet-600/20",
};
export function Badge({ tone = "gray", children, className }: { tone?: keyof typeof TONES; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ring-transparent", TONES[tone], className)}>{children}</span>;
}

// ---------------- Modal ----------------
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-brand-950/40 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div role="dialog" aria-modal="true" className={cn("relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 animate-pop-in", width)}>
        {title && (
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:gap-4 sm:px-5 sm:py-4">
            <h2 className="min-w-0 truncate text-sm font-semibold text-slate-900 sm:text-base">{title}</h2>
            <IconButton icon="x" label="Đóng" onClick={onClose} />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------------- Dropdown / context menu ----------------
export interface MenuItem {
  label: string;
  icon?: IconName;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
}

export function Menu({ anchor, onClose, items, align = "left" }: { anchor: { x: number; y: number } | null; onClose: () => void; items: MenuItem[]; align?: "left" | "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    let left = align === "right" ? anchor.x - r.width : anchor.x;
    let top = anchor.y;
    if (left + r.width > window.innerWidth - 8) left = window.innerWidth - r.width - 8;
    if (top + r.height > window.innerHeight - 8) top = Math.max(8, anchor.y - r.height);
    setPos({ left: Math.max(8, left), top });
  }, [anchor, align]);

  useEffect(() => {
    if (!anchor) return;
    const close = (e: Event) => {
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Escape") return;
      if (e.type === "mousedown" && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [anchor, onClose]);

  if (!anchor) return null;
  // Portal vẫn nổi bọt sự kiện theo cây React -> chặn click để không kích hoạt onClick của dòng/thẻ cha
  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ left: pos?.left ?? anchor.x, top: pos?.top ?? anchor.y, visibility: pos ? "visible" : "hidden" }}
      className="fixed z-[60] min-w-52 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl animate-pop-in"
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {items.map((it, i) =>
        it.divider ? (
          <div key={i} className="my-1.5 h-px bg-slate-100" />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick?.();
            }}
            className={cn("flex w-full items-center gap-3 px-3.5 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent", it.danger ? "text-red-600" : "text-slate-700")}
          >
            {it.icon && <Icon name={it.icon} size={16} className={it.danger ? "" : "text-slate-500"} />}
            {it.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

/** Hook tiện lợi: trả về anchor + hàm mở menu từ sự kiện click/contextmenu */
export function useMenu() {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const open = useCallback((e: React.MouseEvent, fromButton = false) => {
    e.preventDefault();
    e.stopPropagation();
    if (fromButton) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setAnchor({ x: r.right, y: r.bottom + 4 });
    } else setAnchor({ x: e.clientX, y: e.clientY });
  }, []);
  const close = useCallback(() => setAnchor(null), []);
  return { anchor, open, close };
}

// ---------------- Tabs ----------------
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { value: T; label: string; icon?: IconName; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("flex gap-1 overflow-x-auto border-b border-slate-200", className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
            value === t.value ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800",
          )}
        >
          {t.icon && <Icon name={t.icon} size={15} />}
          {t.label}
          {t.count !== undefined && <span className={cn("rounded-full px-1.5 text-[11px]", value === t.value ? "bg-brand-100" : "bg-slate-100")}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------- Empty / loading ----------------
export function EmptyState({ icon = "inbox", title, description, action }: { icon?: IconName; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <Icon name={icon} size={30} />
      </div>
      <p className="font-medium text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Loading({ label = "Đang tải..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="m-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <Icon name="alert" className="mt-0.5 shrink-0" />
      <div className="flex-1">{error.message}</div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}

export function Avatar({ name, size = 32, className }: { name?: string | null; size?: number; className?: string }) {
  const safeName = (name || "User").trim();
  const parts = safeName.split(/\s+/);
  const initials = ((parts.length > 1 ? parts[parts.length - 2][0] : "") + (parts[parts.length - 1]?.[0] ?? "U")).toUpperCase();
  const hues = [210, 260, 160, 20, 330, 190, 40];
  const hue = hues[[...safeName].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `hsl(${hue} 55% 48%)` }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

// ---------------- Toast ----------------
type Toast = { id: number; message: string; tone: "success" | "error" | "info" };
const ToastCtx = createContext<(message: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Toast["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[70] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2 sm:bottom-6" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-xl animate-pop-in">
            <Icon name={t.tone === "error" ? "alert" : t.tone === "info" ? "info" : "check"} size={16} className={t.tone === "error" ? "text-red-400" : t.tone === "info" ? "text-sky-300" : "text-emerald-400"} />
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------------- Confirm / prompt dialogs ----------------
type DialogReq =
  | { kind: "confirm"; title: string; message: React.ReactNode; confirmLabel?: string; danger?: boolean; resolve: (ok: boolean) => void }
  | { kind: "prompt"; title: string; label: string; initial?: string; confirmLabel?: string; multiline?: boolean; resolve: (v: string | null) => void };

const DialogCtx = createContext<{
  confirm: (o: { title: string; message: React.ReactNode; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
  prompt: (o: { title: string; label: string; initial?: string; confirmLabel?: string; multiline?: boolean }) => Promise<string | null>;
}>({ confirm: async () => false, prompt: async () => null });
export const useDialog = () => useContext(DialogCtx);

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<DialogReq | null>(null);
  const [value, setValue] = useState("");
  const confirm = useCallback((o: { title: string; message: React.ReactNode; confirmLabel?: string; danger?: boolean }) => new Promise<boolean>((resolve) => setReq({ kind: "confirm", ...o, resolve })), []);
  const prompt = useCallback(
    (o: { title: string; label: string; initial?: string; confirmLabel?: string; multiline?: boolean }) =>
      new Promise<string | null>((resolve) => {
        setValue(o.initial ?? "");
        setReq({ kind: "prompt", ...o, resolve });
      }),
    [],
  );
  const close = (ok: boolean) => {
    if (!req) return;
    if (req.kind === "confirm") req.resolve(ok);
    else req.resolve(ok ? value : null);
    setReq(null);
  };
  return (
    <DialogCtx.Provider value={{ confirm, prompt }}>
      {children}
      <Modal
        open={!!req}
        onClose={() => close(false)}
        title={req?.title}
        width="max-w-md"
        footer={
          <>
            <Button onClick={() => close(false)}>Hủy</Button>
            <Button variant={req?.kind === "confirm" && req.danger ? "danger" : "primary"} onClick={() => close(true)} disabled={req?.kind === "prompt" && !value.trim()}>
              {req?.confirmLabel ?? "Xác nhận"}
            </Button>
          </>
        }
      >
        {req?.kind === "confirm" && <div className="text-sm text-slate-600">{req.message}</div>}
        {req?.kind === "prompt" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (value.trim()) close(true);
            }}
          >
            <Field label={req.label}>
              {req.multiline ? (
                <textarea autoFocus rows={3} className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} />
              ) : (
                <input autoFocus className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
              )}
            </Field>
          </form>
        )}
      </Modal>
    </DialogCtx.Provider>
  );
}
