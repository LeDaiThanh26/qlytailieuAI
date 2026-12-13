"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { emit, useAsync } from "@/lib/hooks";
import { cn, errMsg, formatBytes, formatDate } from "@/lib/utils";
import type { AdminDashboardStats, AdminFeedbackItem, Category, DocumentItem, Feedback, Review, Role } from "@/lib/types";
import { useAuth } from "../auth";
import { Icon, type IconName } from "../icons";
import { Avatar, Badge, Button, EmptyState, ErrorBox, Field, IconButton, Loading, Modal, Tabs, inputCls, useDialog, useToast } from "../ui";
import { useDriveUI } from "../drive/drive-ui";
import { ACTION_LABEL, ReviewBadge } from "../drive/file-bits";
import { ActivityTable } from "./activity-view";
import { PageHeader } from "./page-header";

type Tab = "dashboard" | "reviews" | "feedbacks" | "users" | "categories" | "logs" | "broadcast";

export function AdminView() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("dashboard");
  const pending = useAsync(() => (user?.role === "ADMIN" ? api.admin.reviews("PENDING") : Promise.resolve([])), [user?.role], ["reviews"]);

  if (user?.role !== "ADMIN") return <EmptyState icon="lock" title="Không có quyền truy cập" description="Trang này chỉ dành cho quản trị viên." />;

  return (
    <div>
      <PageHeader icon="shield" title="Quản trị hệ thống" description="Thống kê tổng quan, kiểm duyệt tài liệu, đánh giá phản hồi AI, quản lý người dùng và nhật ký." />
      <Tabs<Tab>
        className="px-3 sm:px-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "dashboard", label: "Tổng quan", icon: "activity" },
          { value: "reviews", label: "Kiểm duyệt", icon: "shield", count: pending.data?.length },
          { value: "feedbacks", label: "Phản hồi AI", icon: "thumbsUp" },
          { value: "users", label: "Người dùng", icon: "users" },
          { value: "categories", label: "Danh mục", icon: "tag" },
          { value: "logs", label: "Nhật ký hệ thống", icon: "clock" },
          { value: "broadcast", label: "Thông báo", icon: "bell" },
        ]}
      />
      <div className="p-4 sm:p-5">
        {tab === "dashboard" && <DashboardTab onNavigate={setTab} />}
        {tab === "reviews" && <ReviewsTab />}
        {tab === "feedbacks" && <FeedbacksTab />}
        {tab === "users" && <UsersTab />}
        {tab === "categories" && <CategoriesTab />}
        {tab === "logs" && <LogsTab />}
        {tab === "broadcast" && <BroadcastTab />}
      </div>
    </div>
  );
}

// ---------------- Dashboard Thống kê ----------------
function KpiCard({
  icon,
  label,
  value,
  sub,
  tone = "indigo",
  onClick,
}: {
  icon: IconName;
  label: string;
  value: string | number;
  sub: string;
  tone?: "indigo" | "emerald" | "amber" | "violet" | "rose";
  onClick?: () => void;
}) {
  const toneCls: Record<string, string> = {
    indigo: "bg-brand-50 text-brand-600",
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    violet: "bg-violet-50 text-violet-600",
    rose: "bg-rose-50 text-rose-600",
  };
  return (
    <div
      onClick={onClick}
      className={cn(
        "rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition",
        onClick && "cursor-pointer hover:ring-brand-300 hover:shadow-sm",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">{label}</div>
          <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{value}</div>
          <div className="mt-1 text-xs text-slate-500">{sub}</div>
        </div>
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", toneCls[tone])}>
          <Icon name={icon} size={20} />
        </span>
      </div>
    </div>
  );
}

function BarBreakdown({
  title,
  items,
  colorClass = "bg-brand-500",
  emptyText = "Chưa có dữ liệu",
}: {
  title: string;
  items: { label: string; count: number }[];
  colorClass?: string;
  emptyText?: string;
}) {
  const max = Math.max(1, ...items.map((x) => x.count));
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-6 text-center text-xs text-slate-400">{emptyText}</p>
      ) : (
        <div className="mt-4 space-y-2.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-slate-700">{item.label}</span>
                <span className="shrink-0 font-semibold text-slate-900">{item.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={cn("h-full rounded-full transition-all", colorClass)}
                  style={{ width: `${Math.max(4, Math.round((item.count / max) * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DashboardTab({ onNavigate }: { onNavigate: (tab: Tab) => void }) {
  const stats = useAsync<AdminDashboardStats>(() => api.admin.dashboardStats(), [], ["documents", "reviews", "users", "categories", "conversations"]);

  if (stats.error) return <ErrorBox error={stats.error} onRetry={stats.reload} />;
  if (!stats.data) return <Loading />;

  const d = stats.data;
  const satisfactionPct =
    d.totalFeedbacks > 0 ? Math.round((d.likeCount / d.totalFeedbacks) * 100) : null;
  const maxTrend = Math.max(1, ...d.dailyTrend.flatMap((x) => [x.uploads, x.questions]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">Tổng hợp số liệu vận hành thực tế của kho tài liệu và trợ lý AI.</p>
        <Button size="sm" icon="refresh" onClick={stats.reload}>
          Làm mới
        </Button>
      </div>

      {/* KPI Hàng 1 */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon="fileText"
          label="Tổng tài liệu đang lưu"
          value={d.totalDocuments}
          sub={`${d.activeDocuments} sẵn sàng · ${d.trashedDocuments} trong thùng rác`}
          tone="indigo"
        />
        <KpiCard
          icon="database"
          label="Dung lượng lưu trữ"
          value={formatBytes(d.totalStorageBytes)}
          sub={`${d.activeShares} lượt chia sẻ đang hiệu lực`}
          tone="violet"
        />
        <KpiCard
          icon="users"
          label="Người dùng hệ thống"
          value={d.totalUsers}
          sub={`${d.activeUsers} hoạt động · ${d.lockedUsers} đã khóa`}
          tone="emerald"
          onClick={() => onNavigate("users")}
        />
        <KpiCard
          icon="sparkles"
          label="Hỏi đáp AI (RAG)"
          value={d.totalUserQuestions}
          sub={
            satisfactionPct !== null
              ? `${d.totalConversations} hội thoại · ${satisfactionPct}% hài lòng (${d.likeCount}/${d.totalFeedbacks})`
              : `${d.totalConversations} hội thoại · Chưa có đánh giá`
          }
          tone="amber"
          onClick={() => onNavigate("feedbacks")}
        />
      </div>

      {/* Cảnh báo nhanh trạng thái kiểm duyệt & xử lý */}
      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate("reviews")}
          className="flex items-center justify-between rounded-2xl bg-amber-50/70 px-4 py-3 text-left ring-1 ring-amber-200 transition hover:bg-amber-50"
        >
          <div>
            <div className="text-xs font-medium text-amber-700">Chờ kiểm duyệt thủ công</div>
            <div className="mt-0.5 text-xl font-bold text-amber-900">{d.pendingReviewDocuments}</div>
          </div>
          <Badge tone="yellow">Xem ngay →</Badge>
        </button>
        <div className="flex items-center justify-between rounded-2xl bg-rose-50/60 px-4 py-3 ring-1 ring-rose-200">
          <div>
            <div className="text-xs font-medium text-rose-700">Bị từ chối / Lỗi xử lý</div>
            <div className="mt-0.5 text-xl font-bold text-rose-900">
              {d.rejectedDocuments} <span className="text-xs font-normal text-rose-600">từ chối</span> · {d.failedDocuments}{" "}
              <span className="text-xs font-normal text-rose-600">lỗi AI</span>
            </div>
          </div>
          <Icon name="alert" size={20} className="text-rose-500" />
        </div>
        <button
          type="button"
          onClick={() => onNavigate("feedbacks")}
          className="flex items-center justify-between rounded-2xl bg-emerald-50/60 px-4 py-3 text-left ring-1 ring-emerald-200 transition hover:bg-emerald-50"
        >
          <div>
            <div className="text-xs font-medium text-emerald-700">Đánh giá chất lượng AI</div>
            <div className="mt-0.5 text-xl font-bold text-emerald-900">
              {d.likeCount} 👍 <span className="mx-1 text-slate-300">/</span> {d.dislikeCount} 👎
            </div>
          </div>
          <Badge tone="green">Chi tiết →</Badge>
        </button>
      </div>

      {/* Biểu đồ xu hướng 7 ngày + Định dạng */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Hoạt động 7 ngày gần nhất</h3>
              <p className="text-xs text-slate-500">So sánh số tài liệu tải lên và lượt hỏi AI theo ngày</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-brand-500" /> Tải lên
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Câu hỏi AI
              </span>
            </div>
          </div>
          <div className="mt-5 grid h-44 grid-cols-7 items-end gap-1 border-b border-slate-100 pb-2 pt-4 sm:gap-2">
            {d.dailyTrend.map((day) => {
              const upH = day.uploads > 0 ? Math.max(8, Math.round((day.uploads / maxTrend) * 100)) : 2;
              const qH = day.questions > 0 ? Math.max(8, Math.round((day.questions / maxTrend) * 100)) : 2;
              return (
                <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1 sm:gap-1.5">
                  <div className="flex w-full flex-1 items-end justify-center gap-0.5 sm:gap-1.5">
                    <div
                      title={`${day.date}: ${day.uploads} tài liệu tải lên`}
                      className="w-2 rounded-t bg-brand-500 transition-all hover:bg-brand-600 sm:w-3.5"
                      style={{ height: `${upH}%` }}
                    />
                    <div
                      title={`${day.date}: ${day.questions} câu hỏi AI`}
                      className="w-2 rounded-t bg-amber-400 transition-all hover:bg-amber-500 sm:w-3.5"
                      style={{ height: `${qH}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-500 sm:text-[11px]">{day.date.slice(5)}</div>
                  <div className="text-[9px] font-medium text-slate-400 sm:text-[10px]">
                    {day.uploads}/{day.questions}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <BarBreakdown title="Tài liệu theo định dạng" items={d.documentsByFormat} colorClass="bg-brand-500" />
      </div>

      {/* Phân bố danh mục & Trạng thái tác vụ AI */}
      <div className="grid gap-4 lg:grid-cols-2">
        <BarBreakdown title="Phân bố theo danh mục" items={d.documentsByCategory} colorClass="bg-violet-500" emptyText="Chưa có tài liệu nào được gắn danh mục" />
        <BarBreakdown title="Tác vụ xử lý AI (Processing Tasks)" items={d.processingByStatus} colorClass="bg-emerald-500" />
      </div>
    </div>
  );
}

// ---------------- Phản hồi AI ----------------
function FeedbacksTab() {
  const [ratingFilter, setRatingFilter] = useState<"" | Feedback>("");
  const [q, setQ] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const feedbacks = useAsync<AdminFeedbackItem[]>(
    () => api.admin.feedbacks(ratingFilter || undefined),
    [ratingFilter],
    ["conversations"],
  );

  const list = (feedbacks.data ?? []).filter((f) => {
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return [f.userName, f.userEmail, f.questionContent, f.answerContent, f.comment, ...f.documentTitles]
      .filter(Boolean)
      .some((x) => String(x).toLowerCase().includes(needle));
  });

  const likeTotal = (feedbacks.data ?? []).filter((f) => f.rating === "LIKE").length;
  const dislikeTotal = (feedbacks.data ?? []).filter((f) => f.rating === "DISLIKE").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-[13px]">
          {(
            [
              ["", "Tất cả"],
              ["LIKE", "Hài lòng (👍)"],
              ["DISLIKE", "Chưa hài lòng (👎)"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setRatingFilter(val)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium",
                ratingFilter === val ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Badge tone="green">👍 {likeTotal}</Badge>
          <Badge tone="red">👎 {dislikeTotal}</Badge>
          <div className="relative min-w-0 flex-1 sm:flex-initial">
            <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className={cn(inputCls, "h-9 w-full pl-8 text-xs sm:w-64")}
              placeholder="Tìm người dùng, câu hỏi, bình luận..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Button size="sm" icon="refresh" onClick={feedbacks.reload}>
            Làm mới
          </Button>
        </div>
      </div>

      {feedbacks.error ? (
        <ErrorBox error={feedbacks.error} onRetry={feedbacks.reload} />
      ) : !feedbacks.data ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState
          icon="thumbsUp"
          title="Chưa có phản hồi AI nào"
          description="Khi người dùng đánh giá Thích hoặc Không thích câu trả lời của trợ lý AI trong mục Hỏi AI, phản hồi sẽ hiển thị tại đây."
        />
      ) : (
        <ul className="space-y-3">
          {list.map((f) => {
            const isExpanded = expandedId === f.id;
            return (
              <li key={f.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={f.userName || f.userEmail || "User"} size={30} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900">
                        {f.userName || "Người dùng"}{" "}
                        {f.userEmail && <span className="text-xs font-normal text-slate-400">({f.userEmail})</span>}
                      </div>
                      <div className="text-xs text-slate-400">{formatDate(f.createdAt, true)}</div>
                    </div>
                  </div>
                  <Badge tone={f.rating === "LIKE" ? "green" : "red"}>
                    <Icon name={f.rating === "LIKE" ? "thumbsUp" : "thumbsDown"} size={12} />
                    {f.rating === "LIKE" ? "Hài lòng" : "Chưa hài lòng"}
                  </Badge>
                </div>

                {f.questionContent && (
                  <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Câu hỏi: </span>
                    {f.questionContent}
                  </div>
                )}

                <div className="mt-2 rounded-xl border border-slate-100 px-3 py-2 text-xs text-slate-600">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">Câu trả lời của AI:</span>
                    {f.answerContent.length > 240 && (
                      <button
                        type="button"
                        className="text-brand-600 hover:underline"
                        onClick={() => setExpandedId(isExpanded ? null : f.id)}
                      >
                        {isExpanded ? "Thu gọn" : "Xem đầy đủ"}
                      </button>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                    {isExpanded || f.answerContent.length <= 240
                      ? f.answerContent
                      : `${f.answerContent.slice(0, 240)}...`}
                  </p>
                </div>

                {f.comment && (
                  <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <strong>Góp ý của người dùng:</strong> {f.comment}
                  </div>
                )}

                {f.documentTitles.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Tài liệu tham chiếu:</span>
                    {f.documentTitles.map((title) => (
                      <Badge key={title} tone="gray">
                        {title}
                      </Badge>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------- Kiểm duyệt ----------------
function ReviewsTab() {
  const [status, setStatus] = useState<Review["status"] | "">("PENDING");
  const reviews = useAsync(() => api.admin.reviews(status || undefined), [status], ["reviews"]);
  const ui = useDriveUI();
  const toast = useToast();
  const dialog = useDialog();
  const [busy, setBusy] = useState<string | null>(null);
  const [previewBusyId, setPreviewBusyId] = useState<string | null>(null);

  const previewFile = async (r: Review) => {
    setPreviewBusyId(r.documentId);
    try {
      const doc = await api.documents.get(r.documentId);
      ui.preview(doc);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setPreviewBusyId(null);
    }
  };

  const act = async (r: Review, approve: boolean) => {
    let reason = "";
    if (!approve) {
      const v = await dialog.prompt({ title: `Từ chối “${r.documentTitle}”`, label: "Lý do từ chối (sẽ gửi cho người tải lên)", multiline: true, confirmLabel: "Từ chối" });
      if (!v) return;
      reason = v;
    }
    setBusy(r.id);
    try {
      if (approve) await api.admin.approve(r.id);
      else await api.admin.reject(r.id, reason);
      emit("reviews", "documents");
      toast(approve ? "Đã phê duyệt tài liệu" : "Đã từ chối tài liệu");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-[13px]">
        {(
          [
            ["PENDING", "Chờ duyệt"],
            ["APPROVED", "Đã duyệt"],
            ["REJECTED", "Đã từ chối"],
            ["", "Tất cả"],
          ] as const
        ).map(([v, l]) => (
          <button key={v} onClick={() => setStatus(v)} className={cn("rounded-md px-3 py-1.5 font-medium", status === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>
            {l}
          </button>
        ))}
      </div>
      {reviews.error ? (
        <ErrorBox error={reviews.error} onRetry={reviews.reload} />
      ) : !reviews.data ? (
        <Loading />
      ) : reviews.data.length === 0 ? (
        <EmptyState icon="shield" title="Không có yêu cầu nào" description="Chỉ những tài liệu không vượt qua kiểm tra tự động mới cần duyệt thủ công." />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {reviews.data.map((r) => (
            <li key={r.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl p-4 ring-1 ring-slate-200">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <button className="break-words text-left font-medium text-slate-900 hover:text-brand-700 hover:underline" onClick={() => ui.openDetails(r.documentId)}>
                    {r.documentTitle}
                  </button>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {r.submittedBy} · gửi {formatDate(r.createdAt, true)}
                  </div>
                  {(r.fileName || typeof r.fileSize === "number") && (
                    <div className="mt-0.5 truncate text-xs text-slate-400">
                      {r.fileName}
                      {r.fileName && typeof r.fileSize === "number" ? " · " : ""}
                      {typeof r.fileSize === "number" ? formatBytes(r.fileSize) : ""}
                    </div>
                  )}
                </div>
                <ReviewBadge status={r.status} />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {r.flags.map((f) => (
                  <Badge key={f} tone="yellow" className="max-w-full items-start whitespace-normal break-words rounded-xl px-2.5 py-1 text-left leading-relaxed">
                    <Icon name="alert" size={13} className="mt-0.5 shrink-0" /> <span>{f}</span>
                  </Badge>
                ))}
              </div>
              {r.reason && <p className="mt-3 break-words rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">Lý do: {r.reason}</p>}
              {r.reviewerName && <p className="mt-2 text-xs text-slate-500">Xử lý bởi {r.reviewerName} · {formatDate(r.reviewedAt, true)}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  icon="eye"
                  loading={previewBusyId === r.documentId}
                  onClick={() => previewFile(r)}
                >
                  Xem trước tệp
                </Button>
                <Button size="sm" icon="info" variant="ghost" onClick={() => ui.openDetails(r.documentId)}>
                  Chi tiết & AI
                </Button>
                {r.status === "PENDING" && (
                  <>
                    <div className="flex-1" />
                    <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon="x" disabled={busy === r.id} onClick={() => act(r, false)}>
                      Từ chối
                    </Button>
                    <Button size="sm" variant="primary" icon="check" loading={busy === r.id} onClick={() => act(r, true)}>
                      Phê duyệt
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------- Người dùng ----------------
function UsersTab() {
  const [q, setQ] = useState("");
  const users = useAsync(() => api.admin.users(q || undefined), [q], ["users"]);
  const { user: me } = useAuth();
  const toast = useToast();
  const dialog = useDialog();

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      emit("users");
      toast(ok);
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <div>
      <div className="relative mb-4 max-w-sm">
        <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className={cn(inputCls, "pl-9")} placeholder="Tìm theo tên, username, email..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {users.error ? (
        <ErrorBox error={users.error} onRetry={users.reload} />
      ) : !users.data ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Người dùng</th>
                <th className="px-4 py-2.5 font-medium">Vai trò</th>
                <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Ngày tạo</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.data.map((u) => {
                const self = u.id === me?.id;
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.fullName} size={32} />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800">
                            {u.fullName} {self && <span className="text-xs font-normal text-slate-400">(bạn)</span>}
                          </div>
                          <div className="text-xs text-slate-500">
                            @{u.username} · {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        disabled={self}
                        aria-label="Vai trò"
                        className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[13px] disabled:opacity-60"
                        value={u.role}
                        onChange={(e) => run(() => api.admin.setUserRole(u.id, e.target.value as Role), "Đã đổi vai trò")}
                      >
                        <option value="USER">Người dùng</option>
                        <option value="ADMIN">Quản trị viên</option>
                      </select>
                    </td>
                    <td className="px-4 py-2.5">{u.status === "ACTIVE" ? <Badge tone="green">Hoạt động</Badge> : <Badge tone="red">Đã khóa</Badge>}</td>
                    <td className="hidden px-4 py-2.5 text-slate-500 md:table-cell">{formatDate(u.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {!self && (
                        <Button
                          size="sm"
                          variant={u.status === "ACTIVE" ? "ghost" : "soft"}
                          icon={u.status === "ACTIVE" ? "lock" : "unlock"}
                          className={u.status === "ACTIVE" ? "text-red-600 hover:bg-red-50" : ""}
                          onClick={async () => {
                            if (u.status === "ACTIVE") {
                              const ok = await dialog.confirm({ title: `Khóa tài khoản ${u.fullName}?`, message: "Người dùng sẽ không thể đăng nhập cho tới khi được mở khóa.", confirmLabel: "Khóa", danger: true });
                              if (!ok) return;
                            }
                            run(() => api.admin.setUserStatus(u.id, u.status === "ACTIVE" ? "LOCKED" : "ACTIVE"), u.status === "ACTIVE" ? "Đã khóa tài khoản" : "Đã mở khóa tài khoản");
                          }}
                        >
                          {u.status === "ACTIVE" ? "Khóa" : "Mở khóa"}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------------- Danh mục ----------------
function CategoriesTab() {
  const cats = useAsync(() => api.categories.list(), [], ["categories", "documents"]);
  const docs = useAsync(() => api.documents.list({ size: 500 }), [], ["documents"]);
  const toast = useToast();
  const dialog = useDialog();
  const [form, setForm] = useState({ name: "", description: "", parentId: "" });
  const [editing, setEditing] = useState<Category | null>(null);
  const [manageCat, setManageCat] = useState<Category | null>(null);
  const [docSearch, setDocSearch] = useState("");
  const [mutatingDocId, setMutatingDocId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const roots = cats.data?.filter((c) => !c.parentId) ?? [];
  const childrenOf = (id: string) => cats.data?.filter((c) => c.parentId === id) ?? [];

  const toggleDocInCategory = async (doc: DocumentItem, catId: string, attach: boolean) => {
    setMutatingDocId(doc.id);
    try {
      const existing = (doc.categories ?? []).map((c) => c.id);
      const next = attach
        ? Array.from(new Set([...existing, catId]))
        : existing.filter((id) => id !== catId);
      await api.documents.setCategories(doc.id, next);
      emit("documents", "categories");
      toast(attach ? `Đã thêm “${doc.title}” vào danh mục` : `Đã gỡ “${doc.title}” khỏi danh mục`);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setMutatingDocId(null);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const input = { name: form.name, description: form.description, parentId: form.parentId || null };
      if (editing) await api.categories.update(editing.id, input);
      else await api.categories.create(input);
      emit("categories");
      toast(editing ? "Đã cập nhật danh mục" : "Đã tạo danh mục");
      setForm({ name: "", description: "", parentId: "" });
      setEditing(null);
    } catch (err) {
      toast(errMsg(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const row = (c: Category, depth: number) => (
    <li key={c.id}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 hover:bg-slate-50 sm:flex-nowrap sm:gap-3" style={{ paddingLeft: 16 + Math.min(depth, 4) * 18 }}>
        <Icon name="tag" size={16} className="shrink-0 text-violet-500" />
        <div className="min-w-0 flex-1 basis-36">
          <div className="truncate text-sm font-medium text-slate-800">{c.name}</div>
          {c.description && <div className="truncate text-xs text-slate-500">{c.description}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setDocSearch("");
              setManageCat(c);
            }}
            className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-700"
          >
            {c.documentCount ?? 0} tài liệu · Quản lý
          </button>
          <Link
            href={`/?category=${encodeURIComponent(c.id)}`}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-700"
            title="Xem trong Thư viện"
          >
            <Icon name="chevronRight" size={14} />
          </Link>
          <IconButton
            icon="edit"
            label="Sửa"
            size={15}
            onClick={() => {
              setEditing(c);
              setForm({ name: c.name, description: c.description ?? "", parentId: c.parentId ?? "" });
            }}
          />
          <IconButton
            icon="trash"
            label="Xóa"
            size={15}
            onClick={async () => {
              const ok = await dialog.confirm({ title: `Xóa danh mục “${c.name}”?`, message: "Chỉ xóa được danh mục không còn tài liệu và danh mục con.", confirmLabel: "Xóa", danger: true });
              if (!ok) return;
              try {
                await api.categories.remove(c.id);
                emit("categories");
                toast("Đã xóa danh mục");
              } catch (e) {
                toast(errMsg(e), "error");
              }
            }}
          />
        </div>
      </div>
      {childrenOf(c.id).length > 0 && <ul>{childrenOf(c.id).map((k) => row(k, depth + 1))}</ul>}
    </li>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
        {cats.error ? <ErrorBox error={cats.error} onRetry={cats.reload} /> : !cats.data ? <Loading /> : <ul className="divide-y divide-slate-100">{roots.map((c) => row(c, 0))}</ul>}
      </div>
      <form onSubmit={submit} className="h-fit space-y-3 rounded-xl p-4 ring-1 ring-slate-200">
        <h3 className="font-semibold text-slate-900">{editing ? `Sửa “${editing.name}”` : "Tạo danh mục mới"}</h3>
        <Field label="Tên danh mục">
          <input required className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Mô tả">
          <textarea rows={2} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="Danh mục cha">
          <select className={inputCls} value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
            <option value="">(Không có)</option>
            {cats.data
              ?.filter((c) => c.id !== editing?.id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        <div className="flex gap-2">
          {editing && (
            <Button
              onClick={() => {
                setEditing(null);
                setForm({ name: "", description: "", parentId: "" });
              }}
            >
              Hủy
            </Button>
          )}
          <Button type="submit" variant="primary" loading={busy} icon={editing ? "check" : "plus"}>
            {editing ? "Lưu" : "Tạo danh mục"}
          </Button>
        </div>
      </form>

      {manageCat && (() => {
        const allDocs = docs.data?.content ?? [];
        const inCat = allDocs.filter((d) => d.categories?.some((c) => c.id === manageCat.id));
        const notInCat = allDocs
          .filter((d) => !d.categories?.some((c) => c.id === manageCat.id))
          .filter((d) => !docSearch.trim() || `${d.title} ${d.fileName}`.toLowerCase().includes(docSearch.trim().toLowerCase()));

        return (
          <Modal
            open
            onClose={() => setManageCat(null)}
            title={`Tài liệu trong danh mục “${manageCat.name}”`}
            footer={
              <>
                <Link
                  href={`/?category=${encodeURIComponent(manageCat.id)}`}
                  className="mr-auto text-sm font-medium text-brand-700 hover:underline"
                >
                  Mở trong Thư viện →
                </Link>
                <Button onClick={() => setManageCat(null)}>Đóng</Button>
              </>
            }
          >
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Đang thuộc danh mục ({inCat.length})
                </h4>
                {inCat.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-center text-xs text-slate-400">
                    Chưa có tài liệu nào trong danh mục này.
                  </p>
                ) : (
                  <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {inCat.map((d) => (
                      <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <Icon name="fileText" size={14} className="shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{d.title}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={mutatingDocId === d.id}
                          onClick={() => toggleDocInCategory(d, manageCat.id, false)}
                        >
                          Gỡ
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Thêm tài liệu vào danh mục
                  </h4>
                  <input
                    className={cn(inputCls, "h-8 w-full text-xs sm:w-52")}
                    placeholder="Tìm tài liệu..."
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                  />
                </div>
                {notInCat.length === 0 ? (
                  <p className="py-2 text-center text-xs text-slate-400">Không có tài liệu khả dụng.</p>
                ) : (
                  <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    {notInCat.slice(0, 30).map((d) => (
                      <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <Icon name="fileText" size={14} className="shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1 truncate text-slate-700">{d.title}</span>
                        <Button
                          size="sm"
                          variant="soft"
                          icon="plus"
                          loading={mutatingDocId === d.id}
                          onClick={() => toggleDocInCategory(d, manageCat.id, true)}
                        >
                          Thêm
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}

// ---------------- Nhật ký ----------------
function LogsTab() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const logs = useAsync(() => api.admin.activityLogs({ q: q || undefined, action: action || undefined }), [q, action], ["documents", "users", "reviews", "categories"]);
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className={cn(inputCls, "w-full sm:max-w-xs")} placeholder="Tìm theo người dùng, đối tượng..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={cn(inputCls, "w-full max-w-full sm:w-auto")} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Mọi hành động</option>
          {Object.entries(ACTION_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {logs.error ? <ErrorBox error={logs.error} onRetry={logs.reload} /> : !logs.data ? <Loading /> : <ActivityTable logs={logs.data} showUser />}
    </div>
  );
}

// ---------------- Thông báo hệ thống ----------------
function BroadcastTab() {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="max-w-xl space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.admin.createNotification({ title, content });
          emit("notifications");
          toast("Đã gửi thông báo tới tất cả người dùng");
          setTitle("");
          setContent("");
        } catch (err) {
          toast(errMsg(err), "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-slate-500">Gửi thông báo hệ thống tới toàn bộ người dùng (bảo trì, cập nhật tính năng...).</p>
      <Field label="Tiêu đề">
        <input required className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Nội dung">
        <textarea required rows={4} className={inputCls} value={content} onChange={(e) => setContent(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" icon="send" loading={busy}>
        Gửi thông báo
      </Button>
    </form>
  );
}
