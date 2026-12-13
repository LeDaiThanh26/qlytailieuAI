"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatDate, saveBlob } from "@/lib/utils";
import type { ActivityLog } from "@/lib/types";
import { Avatar, Badge, Button, EmptyState, ErrorBox, IconButton, Loading, Modal, Tabs, inputCls } from "../ui";
import { Icon, type IconName } from "../icons";
import { ACTION_LABEL } from "../drive/file-bits";
import { PageHeader } from "./page-header";
import { useAuth } from "../auth";

// Định dạng Badge cho từng loại hành động
export function ActivityActionBadge({ action }: { action: string }) {
  const act = (action || "UNKNOWN").toUpperCase();

  let tone: "green" | "blue" | "yellow" | "red" | "purple" | "gray" = "gray";
  let icon: IconName = "activity";

  if (act.includes("UPLOAD")) {
    tone = "green";
    icon = "upload";
  } else if (act.includes("DOWNLOAD")) {
    tone = "blue";
    icon = "download";
  } else if (act.includes("DELETE") || act.includes("LOCK") || act.includes("REJECT")) {
    tone = "red";
    icon = "trash";
  } else if (act.includes("SHARE")) {
    tone = "purple";
    icon = "share";
  } else if (act.includes("RESTORE")) {
    tone = "blue";
    icon = "history";
  } else if (act.includes("UPDATE") || act.includes("RENAME") || act.includes("EDIT")) {
    tone = "yellow";
    icon = "edit";
  } else if (act === "LOGIN" || act === "LOGOUT") {
    tone = "gray";
    icon = "user";
  }

  const label = ACTION_LABEL[act] ?? act;

  return (
    <Badge tone={tone} className="gap-1.5 font-medium">
      <Icon name={icon} size={12} />
      {label}
    </Badge>
  );
}

// Bảng nhật ký hoạt động dùng chung (cho cả trang Nhật ký hoạt động & Admin tab Logs)
export function ActivityTable({
  logs,
  showUser,
  onRefresh,
  loading,
}: {
  logs: ActivityLog[];
  showUser?: boolean;
  onRefresh?: () => void;
  loading?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);

  // Lọc dữ liệu
  const filteredLogs = useMemo(() => {
    let list = [...logs];

    // Lọc theo loại hành động
    if (actionFilter !== "ALL") {
      list = list.filter((l) => {
        const a = (l.action || "").toUpperCase();
        if (actionFilter === "UPLOAD") return a.includes("UPLOAD");
        if (actionFilter === "DOWNLOAD") return a.includes("DOWNLOAD");
        if (actionFilter === "SHARE") return a.includes("SHARE");
        if (actionFilter === "DELETE") return a.includes("DELETE");
        if (actionFilter === "UPDATE") return a.includes("UPDATE") || a.includes("RESTORE") || a.includes("RENAME");
        if (actionFilter === "LOGIN") return a === "LOGIN" || a === "LOGOUT";
        return a === actionFilter;
      });
    }

    // Tìm kiếm từ khóa
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (l) =>
          l.targetName?.toLowerCase().includes(q) ||
          l.detail?.toLowerCase().includes(q) ||
          l.userName?.toLowerCase().includes(q) ||
          l.userEmail?.toLowerCase().includes(q) ||
          (ACTION_LABEL[l.action] ?? l.action).toLowerCase().includes(q)
      );
    }

    // Sắp xếp
    list.sort((a, b) => {
      const tA = new Date(a.createdAt || 0).getTime();
      const tB = new Date(b.createdAt || 0).getTime();
      return sortOrder === "desc" ? tB - tA : tA - tB;
    });

    return list;
  }, [logs, search, actionFilter, sortOrder]);

  // Phân trang
  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, currentPage, pageSize]);

  // Xuất file CSV
  const handleExportCSV = () => {
    if (!filteredLogs.length) return;
    const header = ["Thời gian", "Người dùng", "Email", "Hành động", "Đối tượng", "Chi tiết"];
    const rows = filteredLogs.map((l) => [
      formatDate(l.createdAt, true),
      l.userName || "",
      l.userEmail || "",
      ACTION_LABEL[l.action] ?? l.action,
      l.targetName || "",
      (l.detail || "").replace(/[\r\n]+/g, " "),
    ]);
    const csvContent =
      "\uFEFF" +
      [header, ...rows]
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
        .join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    saveBlob(blob, `nhat-ky-hoat-dong-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-3">
      {/* Thanh công cụ lọc & tìm kiếm */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          {/* Ô tìm kiếm */}
          <div className="relative w-full min-w-0 sm:min-w-56 sm:max-w-sm sm:flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
              <Icon name="search" size={15} />
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tài liệu, người dùng, chi tiết..."
              className={`${inputCls} pl-9 h-9 text-xs`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute inset-y-0 right-2 flex items-center text-slate-400 hover:text-slate-600"
              >
                <Icon name="x" size={13} />
              </button>
            )}
          </div>

          {/* Lọc hành động */}
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <span className="shrink-0 text-xs font-medium text-slate-500">Hành động:</span>
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700 focus:border-brand-500 focus:outline-none sm:flex-initial"
            >
              <option value="ALL">Tất cả hành động</option>
              <option value="UPLOAD">Tải lên tài liệu</option>
              <option value="DOWNLOAD">Tải xuống</option>
              <option value="SHARE">Chia sẻ</option>
              <option value="UPDATE">Cập nhật & Khôi phục</option>
              <option value="DELETE">Xóa</option>
              <option value="LOGIN">Đăng nhập</option>
            </select>
          </div>

          {/* Sắp xếp thời gian */}
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Đảo chiều sắp xếp thời gian"
          >
            <Icon name="clock" size={14} className="text-slate-400" />
            {sortOrder === "desc" ? "Mới nhất trước" : "Cũ nhất trước"}
          </button>
        </div>

        {/* Nút tác vụ phụ: Export CSV & Reload */}
        <div className="flex items-center gap-2">
          {filteredLogs.length > 0 && (
            <Button size="sm" variant="secondary" icon="download" onClick={handleExportCSV} title="Xuất danh sách sang file CSV">
              Xuất CSV
            </Button>
          )}
          {onRefresh && (
            <IconButton
              icon="refresh"
              label="Làm mới"
              onClick={onRefresh}
              disabled={loading}
              className={loading ? "animate-spin" : ""}
            />
          )}
        </div>
      </div>

      {/* Kết quả rỗng */}
      {filteredLogs.length === 0 ? (
        <EmptyState
          icon="activity"
          title="Không tìm thấy nhật ký phù hợp"
          description={
            search || actionFilter !== "ALL"
              ? "Thử thay đổi từ khóa tìm kiếm hoặc bỏ bộ lọc hành động."
              : "Chưa có hoạt động nào được ghi nhận trong hệ thống."
          }
          action={
            (search || actionFilter !== "ALL") && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearch("");
                  setActionFilter("ALL");
                }}
              >
                Xóa bộ lọc
              </Button>
            )
          }
        />
      ) : (
        /* Bảng dữ liệu */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">Thời gian</th>
                  {showUser && <th className="whitespace-nowrap px-4 py-3">Người thực hiện</th>}
                  <th className="whitespace-nowrap px-4 py-3">Hành động</th>
                  <th className="min-w-44 px-4 py-3">Đối tượng liên quan</th>
                  <th className="min-w-56 px-4 py-3">Chi tiết</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedLogs.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setSelectedLog(l)}
                    className="cursor-pointer transition-colors hover:bg-slate-50/80"
                  >
                    {/* Thời gian */}
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      <div className="font-medium text-slate-900">{formatDate(l.createdAt, true)}</div>
                    </td>

                    {/* Người thực hiện (nếu bật showUser) */}
                    {showUser && (
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar name={l.userName} size={26} />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-slate-900">{l.userName}</div>
                            {l.userEmail && <div className="truncate text-[11px] text-slate-500">{l.userEmail}</div>}
                          </div>
                        </div>
                      </td>
                    )}

                    {/* Badge Hành động */}
                    <td className="whitespace-nowrap px-4 py-3">
                      <ActivityActionBadge action={l.action} />
                    </td>

                    {/* Đối tượng */}
                    <td className="px-4 py-3">
                      {l.targetName ? (
                        <div className="flex items-center gap-2">
                          <Icon name="fileText" size={15} className="shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-800" title={l.targetName}>
                            {l.targetName}
                          </span>
                          {l.versionNumber && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              v{l.versionNumber}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Chi tiết */}
                    <td className="px-4 py-3">
                      <p className="line-clamp-1 text-xs text-slate-600" title={l.detail || ""}>
                        {l.detail || "Thực hiện thành công"}
                      </p>
                    </td>

                    {/* Nút xem chi tiết */}
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLog(l);
                        }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-600 hover:bg-brand-50 hover:text-brand-700"
                      >
                        <Icon name="info" size={13} />
                        Chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Thanh phân trang */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-500">
            <div>
              Hiển thị{" "}
              <span className="font-semibold text-slate-800">
                {Math.min(filteredLogs.length, (currentPage - 1) * pageSize + 1)}
              </span>
              {" – "}
              <span className="font-semibold text-slate-800">
                {Math.min(filteredLogs.length, currentPage * pageSize)}
              </span>{" "}
              trên tổng số <span className="font-semibold text-slate-800">{filteredLogs.length}</span> hoạt động
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2 text-xs"
                >
                  <Icon name="chevronLeft" size={14} /> Trước
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  {currentPage} / {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 px-2 text-xs"
                >
                  Sau <Icon name="chevronRight" size={14} />
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Chi tiết hoạt động */}
      <Modal
        open={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        title={
          <div className="flex items-center gap-2">
            <Icon name="activity" size={18} className="text-brand-600" />
            <span>Chi tiết nhật ký hoạt động</span>
          </div>
        }
        footer={
          <Button variant="secondary" onClick={() => setSelectedLog(null)}>
            Đóng
          </Button>
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-2">
              <div>
                <span className="block text-xs font-medium text-slate-500">Thời điểm ghi nhận</span>
                <span className="mt-0.5 block font-medium text-slate-800">
                  {formatDate(selectedLog.createdAt, true)}
                </span>
                <span className="block text-[11px] text-slate-400">{selectedLog.createdAt}</span>
              </div>
              <div>
                <span className="block text-xs font-medium text-slate-500">Hành động</span>
                <div className="mt-1">
                  <ActivityActionBadge action={selectedLog.action} />
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
              <span className="block text-xs font-semibold text-slate-700">Người thực hiện</span>
              <div className="flex items-center gap-3">
                <Avatar name={selectedLog.userName} size={36} />
                <div>
                  <div className="font-semibold text-slate-900">{selectedLog.userName}</div>
                  {selectedLog.userEmail && <div className="text-xs text-slate-500">{selectedLog.userEmail}</div>}
                  {selectedLog.userId && (
                    <div className="text-[11px] text-slate-400">Mã người dùng: #{selectedLog.userId}</div>
                  )}
                </div>
              </div>
            </div>

            {(selectedLog.targetName || selectedLog.targetId || selectedLog.versionNumber) && (
              <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
                <span className="block text-xs font-semibold text-slate-700">Đối tượng liên quan</span>
                <div className="space-y-1 text-xs">
                  {selectedLog.targetName && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Tên:</span>
                      <span className="font-medium text-slate-800">{selectedLog.targetName}</span>
                    </div>
                  )}
                  {selectedLog.targetId && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Mã tài liệu:</span>
                      <span className="font-mono text-slate-700">#{selectedLog.targetId}</span>
                    </div>
                  )}
                  {selectedLog.versionNumber && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Phiên bản:</span>
                      <span className="font-semibold text-brand-700">v{selectedLog.versionNumber}</span>
                    </div>
                  )}
                  {selectedLog.shareId && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Mã chia sẻ:</span>
                      <span className="font-mono text-slate-700">#{selectedLog.shareId}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedLog.detail && (
              <div className="space-y-1.5 rounded-xl border border-slate-200 p-3.5">
                <span className="block text-xs font-semibold text-slate-700">Nội dung chi tiết</span>
                <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 font-mono text-xs text-slate-800">
                  {selectedLog.detail}
                </p>
              </div>
            )}

            <div className="text-right text-[11px] text-slate-400">
              Mã nhật ký hệ thống: #{selectedLog.id}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// Giao diện chính của trang Nhật ký hoạt động (/activity)
export function ActivityView() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [activeTab, setActiveTab] = useState<"mine" | "system">("mine");

  // Tải danh sách hoạt động cá nhân
  const myLogs = useAsync(() => api.activity.mine(), [], ["documents", "folders", "shares"]);

  // Tải danh sách hoạt động toàn hệ thống (nếu là Admin)
  const systemLogs = useAsync(
    () => (isAdmin ? api.admin.activityLogs() : Promise.resolve([])),
    [isAdmin],
    ["documents", "users", "reviews", "categories"]
  );

  const activeQuery = activeTab === "system" ? systemLogs : myLogs;
  const logsList = activeQuery.data ?? [];

  // Thống kê nhanh
  const stats = useMemo(() => {
    let upload = 0;
    let download = 0;
    let share = 0;
    let other = 0;

    for (const l of logsList) {
      const a = (l.action || "").toUpperCase();
      if (a.includes("UPLOAD")) upload++;
      else if (a.includes("DOWNLOAD")) download++;
      else if (a.includes("SHARE")) share++;
      else other++;
    }

    return { total: logsList.length, upload, download, share, other };
  }, [logsList]);

  return (
    <div className="min-h-full space-y-5 pb-12">
      {/* Tiêu đề trang */}
      <PageHeader
        icon="activity"
        title="Nhật ký hoạt động"
        description="Theo dõi toàn bộ lịch sử thao tác tải lên, tải xuống, chia sẻ và xử lý tài liệu."
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onClick={activeQuery.reload}
            disabled={activeQuery.loading}
            className={activeQuery.loading ? "animate-spin" : ""}
          >
            Làm mới
          </Button>
        }
      />

      <div className="space-y-4 px-4 sm:px-5">
        {/* Thẻ thống kê nhanh */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">Tổng hoạt động</span>
              <Icon name="activity" size={16} className="text-brand-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{stats.total}</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">Lượt tải lên</span>
              <Icon name="upload" size={16} className="text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-emerald-700">{stats.upload}</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">Lượt tải xuống</span>
              <Icon name="download" size={16} className="text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-blue-700">{stats.download}</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">Chia sẻ & Khác</span>
              <Icon name="share" size={16} className="text-violet-600" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-violet-700">{stats.share + stats.other}</div>
          </div>
        </div>

        {/* Tab chuyển đổi dành cho Quản trị viên */}
        {isAdmin && (
          <Tabs
            tabs={[
              { value: "mine", label: "Hoạt động của tôi", icon: "user", count: myLogs.data?.length },
              { value: "system", label: "Nhật ký toàn hệ thống", icon: "shield", count: systemLogs.data?.length },
            ]}
            value={activeTab}
            onChange={(v) => setActiveTab(v as "mine" | "system")}
          />
        )}

        {/* Trạng thái tải & lỗi */}
        {activeQuery.error ? (
          <ErrorBox error={activeQuery.error} onRetry={activeQuery.reload} />
        ) : activeQuery.loading && !activeQuery.data ? (
          <Loading label="Đang tải nhật ký hoạt động..." />
        ) : (
          <ActivityTable
            logs={logsList}
            showUser={activeTab === "system"}
            onRefresh={activeQuery.reload}
            loading={activeQuery.loading}
          />
        )}
      </div>
    </div>
  );
}
