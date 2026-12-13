"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { emit, useAsync } from "@/lib/hooks";
import { cn, timeAgo } from "@/lib/utils";
import { useAuth } from "./auth";
import { Icon, Spinner, type IconName } from "./icons";
import { LogoMark, Wordmark } from "./logo";
import { Avatar, Button, Menu, useMenu } from "./ui";
import { DriveUIProvider, useDriveUI } from "./drive/drive-ui";
import { DocumentPanel } from "./drive/document-panel";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === "guest") router.replace("/login");
  }, [status, router]);

  if (status !== "authed") {
    return (
      <div className="flex h-full items-center justify-center text-brand-600">
        <Spinner size={28} />
      </div>
    );
  }
  return (
    <DriveUIProvider>
      <Shell>{children}</Shell>
    </DriveUIProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col overflow-x-hidden">
      <Topbar />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="min-w-0 flex-1 p-2 sm:p-4">
          <div className="h-full overflow-y-auto overflow-x-hidden rounded-2xl border border-brand-100 bg-white shadow-[0_10px_30px_-14px_rgb(30_64_175/0.28)]">{children}</div>
        </main>
        <DocumentPanel />
      </div>
    </div>
  );
}

// ======================= Điều hướng ngang =======================
interface NavEntry {
  href: string;
  label: string;
  icon: IconName;
  group: "library" | "ai" | "system";
  primary?: "lg" | "xl";
  admin?: boolean;
}

const NAV: NavEntry[] = [
  { href: "/", label: "Thư viện", icon: "folder", group: "library", primary: "lg" },
  { href: "/shared", label: "Được chia sẻ", icon: "users", group: "library", primary: "lg" },
  { href: "/recent", label: "Gần đây", icon: "clock", group: "library" },
  { href: "/starred", label: "Đã gắn sao", icon: "star", group: "library" },
  { href: "/trash", label: "Thùng rác", icon: "trash", group: "library" },
  { href: "/chat", label: "Hỏi AI", icon: "sparkles", group: "ai", primary: "lg" },
  { href: "/mind-map", label: "Sơ đồ tư duy", icon: "compass", group: "ai", primary: "xl" },
  { href: "/compare", label: "So sánh", icon: "layers", group: "ai" },
  { href: "/search", label: "Tìm kiếm nâng cao", icon: "search", group: "ai" },
  { href: "/activity", label: "Hoạt động", icon: "activity", group: "system" },
  { href: "/admin", label: "Quản trị", icon: "shield", group: "system", admin: true },
];

const NAV_GROUPS: { key: NavEntry["group"]; title: string }[] = [
  { key: "library", title: "Kho tài liệu" },
  { key: "ai", title: "Trợ lý & Khai thác AI" },
  { key: "system", title: "Hệ thống" },
];

function isNavActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function DesktopNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const visible = NAV.filter((n) => !n.admin || user?.role === "ADMIN");
  const primaryItems = visible.filter((n) => n.primary);
  const overflowItems = visible.filter((n) => n.primary !== "lg");
  const activeOverflow = visible.find((n) => isNavActive(n.href, pathname) && n.primary !== "lg");

  return (
    <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Điều hướng chính">
      {primaryItems.map((n) => {
        const active = isNavActive(n.href, pathname);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-14 shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-sm font-medium transition-colors after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full",
              n.primary === "xl" && "hidden xl:flex",
              active ? "text-slate-900 after:bg-brand-600" : "text-slate-500 after:bg-transparent hover:text-slate-900",
            )}
          >
            <Icon name={n.icon} size={16} className={active ? "text-brand-600" : ""} />
            <span>{n.label}</span>
          </Link>
        );
      })}

      <div className="relative">
        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((o) => !o)}
          className={cn(
            "relative flex h-14 shrink-0 items-center gap-1 whitespace-nowrap px-2.5 text-sm font-medium transition-colors after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full",
            activeOverflow && (activeOverflow.primary !== "xl" ? "text-slate-900 after:bg-brand-600" : "text-slate-900 after:bg-brand-600 xl:text-slate-500 xl:after:bg-transparent"),
            !activeOverflow && "text-slate-500 after:bg-transparent hover:text-slate-900",
          )}
        >
          <span>Khác</span>
          {activeOverflow && (
            <span
              className={cn(
                "rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700",
                activeOverflow.primary === "xl" && "xl:hidden",
              )}
            >
              {activeOverflow.label}
            </span>
          )}
          <Icon name="chevronDown" size={14} className={cn("transition-transform", moreOpen && "rotate-180")} />
        </button>

        {moreOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} />
            <div className="absolute left-0 top-13 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl animate-pop-in">
              {NAV_GROUPS.map((g, gi) => {
                const groupItems = overflowItems.filter((item) => item.group === g.key);
                if (!groupItems.length) return null;
                return (
                  <div key={g.key} className={cn(gi > 0 && "mt-1.5 border-t border-slate-100 pt-1.5")}>
                    <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {g.title}
                    </div>
                    {groupItems.map((n) => {
                      const active = isNavActive(n.href, pathname);
                      return (
                        <Link
                          key={n.href}
                          href={n.href}
                          onClick={() => setMoreOpen(false)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                            n.primary === "xl" && "xl:hidden",
                            active ? "bg-brand-50 font-medium text-brand-700" : "text-slate-700 hover:bg-slate-100",
                          )}
                        >
                          <Icon name={n.icon} size={16} className={active ? "text-brand-600" : "text-slate-500"} />
                          <span className="truncate">{n.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </nav>
  );
}

function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  if (!open) return null;

  const visible = NAV.filter((n) => !n.admin || user?.role === "ADMIN");

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px] animate-fade-in" onClick={onClose} />
      <aside className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
        <div className="flex h-14 items-center justify-between border-b border-slate-100 px-4">
          <Link href="/" onClick={onClose} className="flex items-center gap-2">
            <LogoMark size={28} />
            <Wordmark className="text-[17px]" />
          </Link>
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Điều hướng di động">
          {NAV_GROUPS.map((g, gi) => {
            const groupItems = visible.filter((item) => item.group === g.key);
            if (!groupItems.length) return null;
            return (
              <div key={g.key} className={cn(gi > 0 && "mt-4 border-t border-slate-100 pt-3")}>
                <div className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {g.title}
                </div>
                <div className="space-y-0.5">
                  {groupItems.map((n) => {
                    const active = isNavActive(n.href, pathname);
                    return (
                      <Link
                        key={n.href}
                        href={n.href}
                        onClick={onClose}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                          active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-100",
                        )}
                      >
                        <Icon name={n.icon} size={18} className={active ? "text-brand-600" : "text-slate-500"} />
                        <span>{n.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
    </div>
  );
}

function Topbar() {
  const router = useRouter();
  const ui = useDriveUI();
  const newMenu = useMenu();
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [semantic, setSemantic] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  // Phím tắt "/" để nhảy vào ô tìm kiếm
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setMobileSearchOpen(true);
          setTimeout(() => mobileInputRef.current?.focus(), 40);
        } else {
          inputRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setMobileSearchOpen(false);
    router.push(`/search?q=${encodeURIComponent(q.trim())}&mode=${semantic ? "semantic" : "keyword"}`);
  };

  return (
    <header className="shrink-0 border-b border-brand-100 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-2.5 sm:px-4">
        <button
          type="button"
          aria-label="Mở menu điều hướng"
          onClick={() => setDrawerOpen(true)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 lg:hidden"
        >
          <Icon name="menu" size={20} />
        </button>

        <Link href="/" className="flex shrink-0 items-center gap-2 pr-1 lg:pr-2">
          <LogoMark size={28} />
          <Wordmark className="text-[17px]" />
        </Link>

        <DesktopNav />

        <div className="min-w-0 flex-1" />

        <form className="relative hidden md:block" onSubmit={submitSearch}>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={semantic ? "Tìm theo nội dung…" : "Tìm theo tên…"}
            aria-label="Tìm kiếm tài liệu"
            className="h-9 w-44 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-16 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 lg:w-48 xl:w-56 2xl:w-64"
          />
          {q === "" && <kbd className="pointer-events-none absolute right-12 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 text-[11px] text-slate-400 xl:inline-block">/</kbd>}
          <button
            type="button"
            onClick={() => setSemantic((s) => !s)}
            title={semantic ? "Đang tìm theo ngữ nghĩa (AI) – bấm để chuyển sang tìm theo tên" : "Đang tìm theo tên – bấm để dùng ngữ nghĩa (AI)"}
            className={cn("absolute right-1.5 top-1/2 flex h-6 -translate-y-1/2 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold", semantic ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-500")}
          >
            <Icon name="sparkles" size={11} /> AI
          </button>
        </form>

        <button
          type="button"
          aria-label="Tìm kiếm"
          onClick={() => {
            setMobileSearchOpen((v) => !v);
            setTimeout(() => mobileInputRef.current?.focus(), 40);
          }}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 md:hidden",
            mobileSearchOpen && "bg-brand-50 text-brand-700",
          )}
        >
          <Icon name="search" size={18} />
        </button>

        <Button variant="primary" size="sm" icon="plus" className="shrink-0 max-sm:px-2.5" onClick={(e) => newMenu.open(e, true)}>
          <span className="max-sm:hidden">Tạo mới</span>
        </Button>
        <Menu
          anchor={newMenu.anchor}
          onClose={newMenu.close}
          align="right"
          items={[
            { label: "Tải tệp lên", icon: "upload", onClick: () => ui.pickFiles(ui.currentFolderId) },
            { label: "Thư mục mới", icon: "folderPlus", onClick: () => ui.newFolder(ui.currentFolderId) },
          ]}
        />
        <NotificationBell />
        <UserMenu />
      </div>

      {mobileSearchOpen && (
        <form className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 md:hidden" onSubmit={submitSearch}>
          <div className="relative">
            <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={mobileInputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={semantic ? "Tìm theo nội dung…" : "Tìm theo tên…"}
              aria-label="Tìm kiếm tài liệu"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
            <button
              type="button"
              onClick={() => setSemantic((s) => !s)}
              className={cn("absolute right-1.5 top-1/2 flex h-6 -translate-y-1/2 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold", semantic ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-500")}
            >
              <Icon name="sparkles" size={11} /> AI
            </button>
          </div>
        </form>
      )}

      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </header>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const notes = useAsync(() => api.notifications.list(), [], ["notifications"], { pollMs: 10000 });
  const list = notes.data ?? [];
  const unreadCount = list.filter((n) => !n.read).length;
  const filteredList = filter === "unread" ? list.filter((n) => !n.read) : list;
  const TYPE_ICON: Record<string, IconName> = { SYSTEM: "bell", PROCESSING: "sparkles", SHARE: "share", REVIEW: "shield" };

  return (
    <div className="relative">
      <button
        aria-label={`Thông báo (${unreadCount} chưa đọc)`}
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
      >
        <Icon name="bell" size={20} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white ring-2 ring-white shadow-sm transition-transform">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 animate-pop-in sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[400px]">
            {/* Header thông báo */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">Thông báo</span>
                {unreadCount > 0 ? (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-600">
                    {unreadCount} chưa đọc
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                    Đã đọc hết
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline transition"
                  onClick={async () => {
                    await api.notifications.markAllRead();
                    emit("notifications");
                  }}
                >
                  Đánh dấu tất cả đã đọc
                </button>
              )}
            </div>

            {/* Filter Tabs */}
            <div className="flex border-b border-slate-100 px-3 py-1.5 bg-white text-xs font-medium text-slate-500 gap-1">
              <button
                className={cn(
                  "px-2.5 py-1 rounded-md transition",
                  filter === "all" ? "bg-slate-100 text-slate-900 font-semibold" : "hover:text-slate-700"
                )}
                onClick={() => setFilter("all")}
              >
                Tất cả ({list.length})
              </button>
              <button
                className={cn(
                  "px-2.5 py-1 rounded-md transition flex items-center gap-1.5",
                  filter === "unread" ? "bg-rose-50 text-rose-600 font-semibold" : "hover:text-slate-700"
                )}
                onClick={() => setFilter("unread")}
              >
                Chưa đọc ({unreadCount})
              </button>
            </div>

            {/* Danh sách thông báo */}
            <ul className="max-h-[420px] divide-y divide-slate-50 overflow-y-auto">
              {!filteredList.length ? (
                <li className="px-4 py-12 text-center text-sm text-slate-500">
                  <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <Icon name="bell" size={20} />
                  </span>
                  {filter === "unread" ? "Không có thông báo chưa đọc nào" : "Chưa có thông báo nào"}
                </li>
              ) : (
                filteredList.map((n) => (
                  <li key={n.id}>
                    <button
                      className={cn(
                        "flex w-full gap-3 px-4 py-3 text-left transition hover:bg-slate-50 group",
                        !n.read && "bg-brand-50/30"
                      )}
                      onClick={async () => {
                        if (!n.read) {
                          await api.notifications.markRead(n.id);
                          emit("notifications");
                        }
                      }}
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 group-hover:bg-brand-100 group-hover:text-brand-600 transition">
                        <Icon name={TYPE_ICON[n.type] ?? "bell"} size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className={cn("flex-1 text-sm", n.read ? "text-slate-700 font-medium" : "font-semibold text-slate-900")}>
                            {n.title}
                          </span>
                          {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500 ring-2 ring-rose-200" />}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-slate-600">
                          {n.content}
                        </span>
                        <span className="mt-1 block text-xs text-slate-400">
                          {timeAgo(n.createdAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <div className="relative">
      <button
        aria-label="Tài khoản"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full p-1 transition-colors hover:bg-slate-100 xl:pr-2.5"
      >
        <Avatar name={user.fullName || "User"} size={32} />
        <span className="hidden max-w-[104px] truncate text-sm font-medium text-slate-700 xl:inline-block">
          {user.fullName || "Tài khoản"}
        </span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-12 z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200 animate-pop-in">
            <div className="flex flex-col items-center text-center">
              <Avatar name={user.fullName || "User"} size={64} />
              <div className="mt-2 font-semibold text-slate-900">{user.fullName || "Người dùng"}</div>
              <div className="text-sm text-slate-500">{user.email || "Chưa có email"}</div>
              <span className="mt-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {user.role === "ADMIN" ? "Quản trị viên" : "Người dùng"}
              </span>
            </div>
            <div className="mt-4 grid gap-2">
              <Button
                icon="settings"
                onClick={() => {
                  setOpen(false);
                  router.push("/settings");
                }}
              >
                Quản lý tài khoản
              </Button>
              <Button
                icon="logout"
                variant="ghost"
                onClick={async () => {
                  await logout();
                  router.replace("/login");
                }}
              >
                Đăng xuất
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
