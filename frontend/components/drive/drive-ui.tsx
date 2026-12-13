"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { emit } from "@/lib/hooks";
import { cn, errMsg, formatBytes, isDescendantFolder, saveBlob } from "@/lib/utils";
import { ACCEPT_FILE_INPUT, validateDocumentFile } from "@/lib/file-validation";
import type { DocumentItem, DuplicateCheckResult, Folder, PreviewCitation, ProcessingStep, ProcessingTask } from "@/lib/types";
import { useAuth } from "../auth";
import { Icon, Spinner } from "../icons";
import { IconButton, useDialog, useToast, type MenuItem } from "../ui";
import { CategoryDialog, DuplicateDialog, MoveDialog, PreviewModal, ShareDialog, VersionDialog, type DuplicateAction, type MoveTarget } from "./dialogs";
import { STEP_LABEL } from "./file-bits";

interface UploadEntry {
  key: string;
  name: string;
  size: number;
  status: "uploading" | "processing" | "done" | "failed" | "error";
  progress: number;
  step?: ProcessingStep;
  docId?: string;
  taskId?: string;
  error?: string;
}

export type DraggedItem =
  | { type: "folder"; id: string; name: string; parentId: string | null }
  | { type: "doc"; id: string; title: string; folderId: string | null };

interface DriveUI {
  currentFolderId: string | null;
  setCurrentFolderId: (id: string | null) => void;
  detailsId: string | null;
  openDetails: (id: string | null) => void;
  preview: (d: DocumentItem, citation?: PreviewCitation) => void;
  share: (d: DocumentItem) => void;
  assignCategories: (docs: DocumentItem[]) => void;
  move: (t: MoveTarget) => void;
  moveItem: (
    item: DraggedItem,
    dest: { id: string | null; name: string },
    treeFolders?: Folder[],
  ) => Promise<boolean>;
  newVersion: (d: DocumentItem) => void;
  pickFiles: (folderId: string | null) => void;
  uploadFiles: (files: File[], folderId: string | null) => void;
  newFolder: (parentId: string | null) => Promise<void>;
  track: (name: string, task: ProcessingTask) => void;
  askAI: (d: DocumentItem) => void;
  toggleStar: (d: DocumentItem) => Promise<void>;
  docMenu: (d: DocumentItem) => MenuItem[];
  folderMenu: (f: Folder, onOpen: () => void) => MenuItem[];
}

const Ctx = createContext<DriveUI | null>(null);
export function useDriveUI() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useDriveUI must be used within DriveUIProvider");
  return c;
}

export function DriveUIProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const { user } = useAuth();

  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{ doc: DocumentItem; citation?: PreviewCitation } | null>(null);
  const [shareDoc, setShareDoc] = useState<DocumentItem | null>(null);
  const [versionDoc, setVersionDoc] = useState<DocumentItem | null>(null);
  const [categoryDocs, setCategoryDocs] = useState<DocumentItem[] | null>(null);
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [pendingDup, setPendingDup] = useState<{
    file: File;
    result: DuplicateCheckResult;
    resolve: (action: DuplicateAction) => void;
  } | null>(null);
  const [uploads, setUploads] = useState<UploadEntry[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const pickFolder = useRef<string | null>(null);

  const patch = (key: string, p: Partial<UploadEntry>) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const askDuplicateAction = useCallback(
    (file: File, result: DuplicateCheckResult) =>
      new Promise<DuplicateAction>((resolve) => {
        setPendingDup({ file, result, resolve });
      }),
    [],
  );

  const uploadFiles = useCallback(
    async (files: File[], folderId: string | null) => {
      setCollapsed(false);
      for (const file of files) {
        const key = `${Date.now()}-${Math.random()}`;

        // Kiểm tra dung lượng (< 10MB) và định dạng (Word, Excel, PDF, PowerPoint, ảnh, văn bản)
        const validation = validateDocumentFile(file);
        if (!validation.valid) {
          setUploads((u) => [
            {
              key,
              name: file.name,
              size: file.size,
              status: "error",
              progress: 0,
              error: validation.error,
            },
            ...u,
          ]);
          toast(validation.error!, "error");
          continue;
        }

        setUploads((u) => [{ key, name: file.name, size: file.size, status: "uploading", progress: 0 }, ...u]);

        try {
          // Kiểm tra trùng lặp tệp / nội dung trước khi lưu tài liệu mới
          let dupRes: DuplicateCheckResult | null = null;
          try {
            dupRes = await api.documents.checkDuplicate(file);
          } catch {
            dupRes = null;
          }

          if (dupRes?.hasDuplicate && dupRes.matchedDocumentId) {
            const action = await askDuplicateAction(file, dupRes);
            if (action === "SKIP") {
              setUploads((u) => u.filter((x) => x.key !== key));
              continue;
            }
            if (action === "OPEN_EXISTING") {
              setUploads((u) => u.filter((x) => x.key !== key));
              setDetailsId(dupRes.matchedDocumentId);
              continue;
            }
            if (action === "NEW_VERSION") {
              const { task } = await api.documents.uploadVersion(
                dupRes.matchedDocumentId,
                file,
                `Cập nhật từ tệp tương đồng (${file.name})`,
              );
              patch(key, {
                status: "processing",
                docId: dupRes.matchedDocumentId,
                taskId: task.id || undefined,
                step: task.step,
                progress: task.progress,
              });
              emit("documents", "folders");
              toast(`Đã tải lên phiên bản mới cho “${dupRes.matchedDocumentTitle || "tài liệu"}”`);
              continue;
            }
          }

          const { document, task } = await api.documents.create(file, { folderId, title: file.name });
          patch(key, { status: "processing", docId: document.id, taskId: task.id || undefined, step: task.step, progress: task.progress });
          emit("documents", "folders");
        } catch (e) {
          patch(key, { status: "error", error: errMsg(e) });
        }
      }
    },
    [toast, askDuplicateAction],
  );

  const track = useCallback((name: string, task: ProcessingTask) => {
    setCollapsed(false);
    setUploads((u) => [{ key: `${Date.now()}-${Math.random()}`, name, size: 0, status: "processing", progress: task.progress, step: task.step, docId: task.documentId, taskId: task.id }, ...u]);
  }, []);

  // Theo dõi trạng thái tác vụ xử lý AI (thay cho việc API upload chờ xử lý xong – backend trả 202 + taskId)
  const processingKey = uploads
    .filter((u) => u.status === "processing")
    .map((u) => u.key)
    .join(",");
  const uploadsRef = useRef(uploads);
  useEffect(() => {
    uploadsRef.current = uploads;
  }, [uploads]);
  useEffect(() => {
    if (!processingKey) return;
    const h = setInterval(() => {
      for (const u of uploadsRef.current) {
        if (u.status !== "processing" || (!u.taskId && !u.docId)) continue;
        // Có taskId -> GET /processing-tasks/{taskId}; nếu backend không trả taskId -> GET /documents/{id}/processing
        const req: Promise<ProcessingTask | null> = u.taskId ? api.processing.task(u.taskId) : api.processing.status(u.docId!);
        req
          .then((t) => {
            if (!t) return;
            if (!u.taskId && t.id) patch(u.key, { taskId: t.id });
            if (t.status === "COMPLETED") {
              patch(u.key, { status: "done", progress: 100, step: "DONE" });
              emit("documents", "notifications", "categories", "reviews");
            } else if (t.status === "FAILED") {
              patch(u.key, { status: "failed", error: t.errorMessage, step: t.step });
              emit("documents", "notifications");
            } else patch(u.key, { progress: t.progress, step: t.step });
          })
          .catch(() => {});
      }
    }, 1500);
    return () => clearInterval(h);
  }, [processingKey]);

  const retry = async (u: UploadEntry) => {
    if (!u.taskId) return;
    try {
      const t = await api.processing.retry(u.taskId);
      patch(u.key, { status: "processing", progress: t.progress, step: t.step, error: undefined });
      emit("documents");
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const newFolder = useCallback(
    async (parentId: string | null) => {
      const name = await dialog.prompt({ title: "Thư mục mới", label: "Tên thư mục", initial: "Thư mục không có tiêu đề", confirmLabel: "Tạo" });
      if (!name || !name.trim()) return;
      try {
        const cleanParent = parentId && parentId !== "root" ? parentId : null;
        await api.folders.create({ name: name.trim(), parentId: cleanParent });
        emit("folders");
        toast(`Đã tạo thư mục “${name.trim()}”`);
      } catch (e) {
        toast(errMsg(e), "error");
      }
    },
    [dialog, toast],
  );

  const askAI = useCallback(
    (d: DocumentItem) => {
      setPreviewState(null);
      router.push(`/chat?doc=${encodeURIComponent(d.id)}`);
    },
    [router],
  );

  const preview = useCallback((doc: DocumentItem, citation?: PreviewCitation) => {
    setPreviewState({
      doc,
      citation: citation ? { ...citation, jumpKey: Date.now() } : undefined,
    });
  }, []);

  const toggleStar = useCallback(
    async (d: DocumentItem) => {
      try {
        const res = await api.documents.toggleStar(d.id);
        emit("documents", "shares");
        toast(res.starred ? `Đã gắn sao “${d.title}”` : `Đã bỏ gắn sao “${d.title}”`);
      } catch (e) {
        toast(errMsg(e), "error");
      }
    },
    [toast],
  );

  const docMenu = useCallback(
    (d: DocumentItem): MenuItem[] => {
      const owner = d.ownerId === user?.id;
      const isAdmin = user?.role === "ADMIN";
      const isPendingReview = d.reviewStatus === "PENDING" || (d as any).status === "PENDING_REVIEW";
      const isRejected = d.reviewStatus === "REJECTED" || (d as any).status === "REJECTED";
      const isRestricted = isPendingReview || isRejected;
      const blockedReason = isRejected
        ? "Tài liệu đã bị từ chối kiểm duyệt"
        : "Tài liệu đang chờ kiểm duyệt";
      const run = async (fn: () => Promise<unknown>, ok?: string) => {
        try {
          await fn();
          if (ok) toast(ok);
        } catch (e) {
          toast(errMsg(e), "error");
        }
      };
      const items: MenuItem[] = [
      {
        label: "Xem trước",
        icon: "eye",
        onClick: () => preview(d),
        disabled: isRestricted && !isAdmin,
      },
        {
          label: "Tải xuống",
          icon: "download",
          disabled: (isRestricted && !isAdmin) || (!owner && !isAdmin && (d as any).share?.permission === "VIEW"),
          onClick: () =>
            run(async () => {
              const fallback = d.fileName || (d.format ? `${d.title}.${d.format}` : d.title);
              const f = await api.documents.download(d.id, fallback);
              const nameToSave = f.fileName && f.fileName !== "download" ? f.fileName : fallback;
              saveBlob(f.blob, nameToSave);
            }),
        },
        { label: "Hỏi AI về tài liệu này", icon: "sparkles", onClick: () => askAI(d), disabled: isRestricted || d.processingStatus !== "COMPLETED" },
        {
          label: d.starred ? "Bỏ gắn sao" : "Gắn sao",
          icon: "star",
          onClick: () => void toggleStar(d),
        },
        { label: "Xem chi tiết", icon: "info", onClick: () => setDetailsId(d.id) },
      ];
      if (!owner) return items;
      return [
        ...items,
        { label: "", divider: true },
        {
          label: "Chia sẻ",
          icon: "share",
          disabled: isRestricted,
          onClick: () => {
            if (isRestricted) {
              toast(`${blockedReason}, không thể chia sẻ`, "error");
              return;
            }
            setShareDoc(d);
          },
        },
        {
          label: "Gắn danh mục",
          icon: "tag",
          disabled: isRestricted,
          onClick: () => setCategoryDocs([d]),
        },
        {
          label: "Đổi tên",
          icon: "edit",
          disabled: isRestricted,
          onClick: async () => {
            if (isRestricted) {
              toast(`${blockedReason}, không thể đổi tên`, "error");
              return;
            }
            const title = await dialog.prompt({ title: "Đổi tên tài liệu", label: "Tên hiển thị", initial: d.title, confirmLabel: "Lưu" });
            if (title && title !== d.title)
              run(async () => {
                await api.documents.update(d.id, { title });
                emit("documents");
              }, "Đã đổi tên");
          },
        },
        {
          label: "Di chuyển",
          icon: "move",
          disabled: isRestricted,
          onClick: () => {
            if (isRestricted) {
              toast(`${blockedReason}, không thể di chuyển`, "error");
              return;
            }
            setMoveTarget({ type: "doc", item: d });
          },
        },
        { label: "Tải phiên bản mới", icon: "history", onClick: () => setVersionDoc(d) },
        {
          label: "Xử lý lại bằng AI",
          icon: "refresh",
          disabled: isRestricted || d.processingStatus === "PENDING" || d.processingStatus === "RUNNING",
          onClick: () =>
            run(async () => {
              const t = await api.processing.start(d.id);
              track(d.title, t);
              emit("documents");
            }),
        },
        { label: "", divider: true },
        {
          label: "Xóa",
          icon: "trash",
          danger: true,
          onClick: async () => {
            const ok = await dialog.confirm({ title: "Chuyển vào thùng rác?", message: <>“{d.title}” sẽ được chuyển vào Thùng rác. Bạn có thể khôi phục lại từ mục Thùng rác.</>, confirmLabel: "Chuyển vào thùng rác", danger: true });
            if (!ok) return;
            run(async () => {
              await api.documents.remove(d.id);
              setDetailsId((cur) => (cur === d.id ? null : cur));
              emit("documents", "folders");
            }, "Đã xóa tài liệu");
          },
        },
      ];
    },
    [user?.id, user?.role, toast, dialog, askAI, track, toggleStar],
  );

  const folderMenu = useCallback(
    (f: Folder, onOpen: () => void): MenuItem[] => [
      { label: "Mở", icon: "folder", onClick: onOpen },
      { label: "Tạo thư mục con", icon: "folderPlus", onClick: () => newFolder(f.id) },
      { label: "Tải tệp lên thư mục này", icon: "upload", onClick: () => pick(f.id) },
      {
        label: "Đổi tên",
        icon: "edit",
        onClick: async () => {
          const name = await dialog.prompt({ title: "Đổi tên thư mục", label: "Tên thư mục", initial: f.name, confirmLabel: "Lưu" });
          if (!name || !name.trim() || name.trim() === f.name) return;
          try {
            await api.folders.update(f.id, { name: name.trim(), parentId: f.parentId });
            emit("folders");
            toast("Đã đổi tên thư mục");
          } catch (e) {
            toast(errMsg(e), "error");
          }
        },
      },
      { label: "Di chuyển", icon: "move", onClick: () => setMoveTarget({ type: "folder", item: f }) },
      { label: "", divider: true },
      {
        label: "Xóa thư mục",
        icon: "trash",
        danger: true,
        onClick: async () => {
          const ok = await dialog.confirm({ title: "Xóa thư mục?", message: <>Thư mục “{f.name}”, các thư mục con và toàn bộ tài liệu bên trong sẽ bị xóa.</>, confirmLabel: "Xóa", danger: true });
          if (!ok) return;
          try {
            await api.folders.remove(f.id);
            emit("folders", "documents");
            toast("Đã xóa thư mục");
          } catch (e) {
            toast(errMsg(e), "error");
          }
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dialog, toast, newFolder],
  );

  const moveItem = useCallback(
    async (
      item: DraggedItem,
      dest: { id: string | null; name: string },
      treeFolders?: Folder[],
    ) => {
      // 0. Nếu là tài liệu đang chờ kiểm duyệt hoặc bị từ chối -> không cho phép di chuyển
      if (
        item.type === "doc" &&
        ((item as any).status === "PENDING_REVIEW" ||
          (item as any).reviewStatus === "PENDING" ||
          (item as any).status === "REJECTED" ||
          (item as any).reviewStatus === "REJECTED")
      ) {
        toast("Tài liệu đang chờ kiểm duyệt hoặc bị từ chối, không thể di chuyển", "error");
        return false;
      }

      // 1. Nếu đích đến giống vị trí hiện tại -> không cần di chuyển
      const currentParent = item.type === "folder" ? item.parentId : item.folderId;
      if (currentParent === dest.id) {
        toast(`Mục này đã nằm trong “${dest.name}”`);
        return false;
      }

      // 2. Nếu là thư mục: không cho kéo vào chính nó hoặc thư mục con
      if (item.type === "folder") {
        if (item.id === dest.id) {
          return false;
        }
        if (dest.id !== null && treeFolders && isDescendantFolder(treeFolders, item.id, dest.id)) {
          toast("Không thể chuyển thư mục vào chính nó hoặc thư mục con", "error");
          return false;
        }
      }

      try {
        if (item.type === "doc") {
          await api.documents.update(item.id, {
            folderId: dest.id,
            moveToRoot: dest.id === null,
          });
        } else {
          const isMovingToRoot = dest.id === null;
          await api.folders.update(item.id, {
            name: item.name,
            parentId: dest.id,
            moveToRoot: isMovingToRoot,
          });
        }
        emit("folders", "documents");
        toast(`Đã chuyển đến thư mục “${dest.name}”`);
        return true;
      } catch (e) {
        toast(errMsg(e), "error");
        return false;
      }
    },
    [toast],
  );

  function pick(folderId: string | null) {
    pickFolder.current = folderId;
    fileInput.current?.click();
  }

  const value = useMemo<DriveUI>(
    () => ({
      currentFolderId,
      setCurrentFolderId,
      detailsId,
      openDetails: setDetailsId,
      preview,
      share: setShareDoc,
      assignCategories: setCategoryDocs,
      move: setMoveTarget,
      moveItem,
      newVersion: setVersionDoc,
      pickFiles: pick,
      uploadFiles,
      newFolder,
      track,
      askAI,
      toggleStar,
      docMenu,
      folderMenu,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentFolderId, detailsId, uploadFiles, newFolder, track, askAI, docMenu, folderMenu, moveItem],
  );

  const active = uploads.filter((u) => u.status === "uploading" || u.status === "processing").length;

  // Tự động đóng hộp thoại tiến trình khi tất cả file hoàn tất 100%
  useEffect(() => {
    if (uploads.length > 0 && active === 0 && uploads.every((u) => u.status === "done")) {
      const timer = setTimeout(() => {
        setUploads([]);
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [uploads, active]);

  return (
    <Ctx.Provider value={value}>
      {children}

      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ACCEPT_FILE_INPUT}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) uploadFiles(files, pickFolder.current);
          e.target.value = "";
        }}
      />

      <PreviewModal
        doc={previewState?.doc ?? null}
        citation={previewState?.citation}
        onClose={() => setPreviewState(null)}
        onAsk={askAI}
        onDetails={(d) => {
          setPreviewState(null);
          setDetailsId(d.id);
        }}
        onSwitchDocument={(d, c) => setPreviewState({ doc: d, citation: c })}
      />
      <ShareDialog doc={shareDoc} onClose={() => setShareDoc(null)} />
      <CategoryDialog docs={categoryDocs} onClose={() => setCategoryDocs(null)} />
      <MoveDialog target={moveTarget} onClose={() => setMoveTarget(null)} />
      <DuplicateDialog
        pending={pendingDup ? { file: pendingDup.file, result: pendingDup.result } : null}
        onResolve={(action) => {
          const cur = pendingDup;
          setPendingDup(null);
          cur?.resolve(action);
        }}
      />
      <VersionDialog
        doc={versionDoc}
        onClose={() => setVersionDoc(null)}
        onSubmit={async (d, file, note) => {
          try {
            const { task } = await api.documents.uploadVersion(d.id, file, note);
            track(`${d.title} (phiên bản mới)`, task);
            emit("documents");
            toast("Đã tải lên phiên bản mới");
          } catch (e) {
            toast(errMsg(e), "error");
          }
        }}
      />

      {uploads.length > 0 && (
        <div className="fixed bottom-4 right-4 z-40 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl animate-pop-in">
          <div className="flex items-center gap-2 bg-slate-900 px-4 py-2.5 text-white">
            <span className="flex-1 text-sm font-medium">{active ? `Đang xử lý ${active} mục` : `${uploads.length} mục đã hoàn tất`}</span>
            <IconButton icon="chevronDown" label={collapsed ? "Mở rộng" : "Thu gọn"} className={cn("h-7 w-7 text-white hover:bg-white/10", collapsed && "rotate-180")} onClick={() => setCollapsed((c) => !c)} />
            <IconButton icon="x" label="Đóng" className="h-7 w-7 text-white hover:bg-white/10" onClick={() => setUploads([])} />
          </div>
          {!collapsed && (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {uploads.map((u) => (
                <li key={u.key} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">{u.name}</div>
                      <div className={cn("truncate text-xs", u.status === "error" || u.status === "failed" ? "text-red-600" : "text-slate-500")}>
                        {u.status === "uploading" && `Đang tải lên${u.size ? ` · ${formatBytes(u.size)}` : ""}`}
                        {u.status === "processing" && `${u.step ? STEP_LABEL[u.step] : "Đang xử lý"} · ${u.progress}%`}
                        {u.status === "done" && "Đã xử lý xong – sẵn sàng tìm kiếm & hỏi đáp"}
                        {(u.status === "failed" || u.status === "error") && (u.error ?? "Thất bại")}
                      </div>
                    </div>
                    {u.status === "uploading" || u.status === "processing" ? (
                      <Spinner size={18} className="text-brand-600" />
                    ) : u.status === "done" ? (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Icon name="check" size={14} />
                      </span>
                    ) : u.status === "failed" ? (
                      <button onClick={() => retry(u)} className="rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
                        Thử lại
                      </button>
                    ) : (
                      <Icon name="alert" className="text-red-500" />
                    )}
                    <IconButton
                      icon="x"
                      label="Xóa"
                      size={14}
                      className="h-6 w-6 shrink-0 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      onClick={() => setUploads((items) => items.filter((x) => x.key !== u.key))}
                    />
                  </div>
                  {u.status === "processing" && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-brand-500 transition-all duration-700" style={{ width: `${Math.max(4, u.progress)}%` }} />
                    </div>
                  )}
                  {u.status === "done" && u.docId && (
                    <button onClick={() => setDetailsId(u.docId!)} className="mt-1 text-xs font-medium text-brand-700 hover:underline">
                      Xem kết quả AI
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}
