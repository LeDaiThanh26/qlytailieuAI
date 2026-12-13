"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { emit, useAsync } from "@/lib/hooks";
import { cn, errMsg, formatBytes, formatDate, norm } from "@/lib/utils";
import type { DocumentItem } from "@/lib/types";
import { Icon } from "../icons";
import { Badge, Button, EmptyState, ErrorBox, Loading, inputCls, useDialog, useToast } from "../ui";
import { FileIcon, kindInfo } from "../drive/file-bits";
import { PageHeader } from "./page-header";

export function TrashView() {
  const trash = useAsync(() => api.documents.trash(), [], ["trash", "documents"]);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);
  const dialog = useDialog();
  const toast = useToast();

  const items = useMemo(() => {
    const list = trash.data ?? [];
    const nq = norm(q);
    if (!nq) return list;
    return list.filter((d) => norm(`${d.title} ${d.fileName}`).includes(nq));
  }, [trash.data, q]);

  const totalSize = useMemo(
    () => (trash.data ?? []).reduce((sum, d) => sum + (d.size || 0), 0),
    [trash.data],
  );

  const restore = async (d: DocumentItem) => {
    setBusyId(d.id);
    try {
      await api.documents.restore(d.id);
      emit("trash", "documents", "folders");
      toast(`Đã khôi phục “${d.title}”`);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusyId(null);
    }
  };

  const permanentDelete = async (d: DocumentItem) => {
    const ok = await dialog.confirm({
      title: "Xóa vĩnh viễn tài liệu?",
      message: (
        <>
          “{d.title}” cùng toàn bộ phiên bản, nội dung trích xuất và tệp gốc sẽ bị xóa vĩnh viễn và <strong>không thể khôi phục</strong>.
        </>
      ),
      confirmLabel: "Xóa vĩnh viễn",
      danger: true,
    });
    if (!ok) return;
    setBusyId(d.id);
    try {
      await api.documents.permanentDelete(d.id);
      emit("trash", "documents");
      toast(`Đã xóa vĩnh viễn “${d.title}”`);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusyId(null);
    }
  };

  const emptyAll = async () => {
    const count = trash.data?.length ?? 0;
    if (!count) return;
    const ok = await dialog.confirm({
      title: "Dọn sạch thùng rác?",
      message: (
        <>
          Toàn bộ <strong>{count} tài liệu</strong> ({formatBytes(totalSize)}) trong thùng rác sẽ bị xóa vĩnh viễn khỏi hệ thống và ổ đĩa.
        </>
      ),
      confirmLabel: "Dọn sạch",
      danger: true,
    });
    if (!ok) return;
    setEmptying(true);
    try {
      await api.documents.emptyTrash();
      emit("trash", "documents");
      toast("Đã dọn sạch thùng rác");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setEmptying(false);
    }
  };

  return (
    <div>
      <PageHeader
        icon="trash"
        title="Thùng rác"
        description="Các tài liệu đã xóa mềm được giữ tại đây. Bạn có thể khôi phục về thư viện hoặc xóa vĩnh viễn để giải phóng dung lượng."
        actions={
          (trash.data?.length ?? 0) > 0 && (
            <Button
              variant="danger"
              size="sm"
              icon="trash"
              loading={emptying}
              onClick={emptyAll}
            >
              Dọn sạch thùng rác
            </Button>
          )
        }
      />
      <div className="space-y-4 p-4 sm:p-5">
        {(trash.data?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full min-w-0 sm:max-w-sm sm:flex-1">
              <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className={cn(inputCls, "pl-9")}
                placeholder="Tìm tài liệu trong thùng rác..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Badge tone="gray">{trash.data?.length ?? 0} tài liệu</Badge>
              <Badge tone="gray">Tổng {formatBytes(totalSize)}</Badge>
            </div>
          </div>
        )}

        {trash.error ? (
          <ErrorBox error={trash.error} onRetry={trash.reload} />
        ) : !trash.data ? (
          <Loading />
        ) : trash.data.length === 0 ? (
          <EmptyState
            icon="trash"
            title="Thùng rác trống"
            description="Các tài liệu bạn xóa từ Thư viện sẽ xuất hiện ở đây để bạn có thể khôi phục khi cần."
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon="search"
            title="Không tìm thấy tài liệu"
            description={`Không có tài liệu nào khớp với từ khóa “${q}”.`}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Tài liệu</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Định dạng</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Dung lượng</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Thời điểm xóa</th>
                  <th className="px-4 py-2.5 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((d) => {
                  const busy = busyId === d.id || emptying;
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <FileIcon doc={d} boxed size={18} />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-slate-900">{d.title}</div>
                            <div className="truncate text-xs text-slate-400">{d.fileName}</div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-xs text-slate-600 sm:table-cell">
                        <Badge tone="gray">{kindInfo(d).label}</Badge>
                      </td>
                      <td className="hidden px-4 py-3 text-xs text-slate-500 md:table-cell">
                        {formatBytes(d.size)}
                      </td>
                      <td className="hidden px-4 py-3 text-xs text-slate-500 lg:table-cell">
                        {formatDate(d.deletedAt ?? d.updatedAt, true)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                          <Button
                            size="sm"
                            icon="refresh"
                            loading={busyId === d.id}
                            disabled={busy}
                            onClick={() => restore(d)}
                            className="max-sm:px-2"
                          >
                            <span className="max-sm:hidden">Khôi phục</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 max-sm:px-2"
                            icon="trash"
                            disabled={busy}
                            onClick={() => permanentDelete(d)}
                          >
                            <span className="max-sm:hidden">Xóa vĩnh viễn</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
