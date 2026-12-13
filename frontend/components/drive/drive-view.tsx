"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { FORMAT_OPTIONS, cn, flattenFolders, folderPath, formatBytes, isProcessing, matchesFormat, sortDocuments } from "@/lib/utils";
import type { DocumentItem, DocumentQuery, Folder } from "@/lib/types";
import { Icon, type IconName } from "../icons";
import { Badge, Button, EmptyState, ErrorBox, IconButton, Loading, Menu, useMenu } from "../ui";
import { useDriveUI, type DraggedItem } from "./drive-ui";
import { DocCard, DocTable, FolderTile, type ExtraColumn } from "./doc-views";
import { FolderIcon, ProcessingBadge, ReviewBadge } from "./file-bits";

const VIEW_KEY = "docai.viewMode";

export function useViewMode() {
  const [mode, setMode] = useState<"grid" | "list">(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
    } catch {
      return "list";
    }
  });
  const set = (m: "grid" | "list") => {
    setMode(m);
    try {
      localStorage.setItem(VIEW_KEY, m);
    } catch {}
  };
  return [mode, set] as const;
}

export function ViewToggle({ mode, onChange }: { mode: "grid" | "list"; onChange: (m: "grid" | "list") => void }) {
  const btn = (m: "grid" | "list", icon: IconName, label: string) => (
    <button
      aria-label={label}
      title={label}
      aria-pressed={mode === m}
      onClick={() => onChange(m)}
      className={cn("flex h-7 w-8 items-center justify-center rounded-md transition-colors", mode === m ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-700")}
    >
      <Icon name={icon} size={16} />
    </button>
  );
  return <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">{btn("list", "list", "Dạng bảng")}{btn("grid", "grid", "Dạng thẻ")}</div>;
}

const selectCls = "h-8 max-w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-700 hover:border-slate-300 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";

// ---------------- Cây bộ sưu tập (cột trái) ----------------
function TreeItem({ folder, depth, activeId, onOpen, treeFolders }: { folder: Folder; depth: number; activeId: string | null; onOpen: (id: string) => void; treeFolders?: Folder[] }) {
  const ui = useDriveUI();
  const menu = useMenu();
  const [open, setOpen] = useState(true);
  const [isOver, setIsOver] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const kids = folder.children ?? [];
  const active = activeId === folder.id;

  return (
    <div>
      <div
        draggable
        onDragStart={(e) => {
          setIsDragging(true);
          e.dataTransfer.setData("application/json", JSON.stringify({ type: "folder", id: folder.id, name: folder.name, parentId: folder.parentId }));
          e.dataTransfer.setData("docai/type", "folder");
          e.dataTransfer.setData("docai/id", folder.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setIsDragging(false)}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) return;
          if (!e.dataTransfer.types.includes("docai/type")) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          setIsOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsOver(false);
          }
        }}
        onDrop={async (e) => {
          if (e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          setIsOver(false);
          try {
            const raw = e.dataTransfer.getData("application/json");
            if (!raw) return;
            const item = JSON.parse(raw) as DraggedItem;
            await ui.moveItem(item, { id: folder.id, name: folder.name }, treeFolders);
          } catch {}
        }}
        className={cn(
          "group flex h-8 items-center rounded-md pr-1.5 text-[13px] transition-all cursor-pointer",
          isOver
            ? "bg-brand-100 font-medium text-brand-900 ring-2 ring-brand-500 scale-[1.01]"
            : active
              ? "bg-brand-50 font-medium text-brand-700"
              : "text-slate-600 hover:bg-slate-100",
          isDragging && "opacity-40",
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
        onContextMenu={(e) => menu.open(e)}
      >
        <button
          aria-label={open ? "Thu gọn" : "Mở rộng"}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          className={cn("flex h-6 w-5 shrink-0 items-center justify-center text-slate-400", kids.length === 0 && "invisible")}
        >
          <Icon name={open ? "chevronDown" : "chevronRight"} size={13} />
        </button>
        <button onClick={() => onOpen(folder.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-current={active ? "page" : undefined}>
          <FolderIcon size={16} />
          <span className="truncate">{folder.name}</span>
        </button>
        {folder.documentCount !== undefined && <span className="ml-1 text-[11px] tabular-nums text-slate-400">{folder.documentCount}</span>}
      </div>
      <Menu anchor={menu.anchor} onClose={menu.close} items={ui.folderMenu(folder, () => onOpen(folder.id))} />
      {open && kids.map((c) => <TreeItem key={c.id} folder={c} depth={depth + 1} activeId={activeId} onOpen={onOpen} treeFolders={treeFolders} />)}
    </div>
  );
}

function SidebarRootItem({
  active,
  totalCount,
  onOpen,
  treeFolders,
}: {
  active: boolean;
  totalCount: number;
  onOpen: () => void;
  treeFolders?: Folder[];
}) {
  const ui = useDriveUI();
  const [isOver, setIsOver] = useState(false);

  return (
    <button
      onClick={onOpen}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) return;
        if (!e.dataTransfer.types.includes("docai/type")) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setIsOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsOver(false);
        }
      }}
      onDrop={async (e) => {
        if (e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        setIsOver(false);
        try {
          const raw = e.dataTransfer.getData("application/json");
          if (!raw) return;
          const item = JSON.parse(raw) as DraggedItem;
          await ui.moveItem(item, { id: null, name: "Thư viện" }, treeFolders);
        } catch {}
      }}
      className={cn(
        "mb-0.5 flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] transition-all",
        isOver
          ? "bg-brand-100 font-medium text-brand-900 ring-2 ring-brand-500 scale-[1.01]"
          : active
            ? "bg-brand-50 font-medium text-brand-700"
            : "text-slate-600 hover:bg-slate-100",
      )}
    >
      <Icon name="fileText" size={16} />
      <span className="flex-1 text-left">Tất cả tài liệu</span>
      <span className="text-[11px] tabular-nums text-slate-400">{totalCount}</span>
    </button>
  );
}

function BreadcrumbItem({
  folder,
  isCurrent,
  onOpen,
  treeFolders,
}: {
  folder: { id: string | null; name: string };
  isCurrent: boolean;
  onOpen: () => void;
  treeFolders?: Folder[];
}) {
  const ui = useDriveUI();
  const [isOver, setIsOver] = useState(false);

  return (
    <button
      onClick={onOpen}
      onDragOver={(e) => {
        if (isCurrent) return;
        if (e.dataTransfer.types.includes("Files")) return;
        if (!e.dataTransfer.types.includes("docai/type")) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setIsOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsOver(false);
        }
      }}
      onDrop={async (e) => {
        if (isCurrent) return;
        if (e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        setIsOver(false);
        try {
          const raw = e.dataTransfer.getData("application/json");
          if (!raw) return;
          const item = JSON.parse(raw) as DraggedItem;
          await ui.moveItem(item, { id: folder.id, name: folder.name }, treeFolders);
        } catch {}
      }}
      className={cn(
        "rounded px-1.5 py-0.5 transition-all",
        isOver
          ? "bg-brand-100 font-medium text-brand-900 ring-2 ring-brand-500 scale-105"
          : isCurrent
            ? "font-medium text-slate-900"
            : "hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      {folder.name}
    </button>
  );
}

function StatCard({ icon, label, value, hint }: { icon: IconName; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-slate-500">{label}</span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
          <Icon name={icon} size={15} />
        </span>
      </div>
      <div className="mt-2 truncate text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{value}</div>
      {hint && <div className="mt-0.5 truncate text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

// ---------------- Trang Thư viện ----------------
export function DriveView() {
  const params = useSearchParams();
  const router = useRouter();
  const folderId = params.get("folder");
  const categoryParam = params.get("category") ?? "";
  const ui = useDriveUI();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const { setCurrentFolderId } = ui;
  const [mode, setMode] = useViewMode();
  const [format, setFormat] = useState("");
  const [categoryId, setCategoryId] = useState(categoryParam);
  const [sort, setSort] = useState<NonNullable<DocumentQuery["sort"]>>("updatedAt,desc");
  const [dragging, setDragging] = useState(false);
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const moreMenu = useMenu();

  useEffect(() => {
    setCategoryId(categoryParam);
  }, [categoryParam]);

  useEffect(() => {
    setCurrentFolderId(folderId);
    return () => setCurrentFolderId(null);
  }, [folderId, setCurrentFolderId]);

  const tree = useAsync(() => api.folders.list(), [], ["folders"]);
  const cats = useAsync(() => api.categories.list(), [], ["categories", "documents"]);
  const all = useAsync(() => api.documents.list({ size: 500 }), [], ["documents"]);
  const [poll, setPoll] = useState(false);
  const docs = useAsync(
    () => api.documents.list({ folderId: folderId ?? null, format: format || undefined, categoryId: categoryId || undefined, sort, size: 200 }),
    [folderId, format, categoryId, sort],
    ["documents"],
    { pollMs: poll ? 2500 : undefined },
  );
  const anyProcessing = !!docs.data?.content.some(isProcessing);
  useEffect(() => setPoll(anyProcessing), [anyProcessing]);

  const everything = all.data?.content ?? [];
  const stats = {
    total: everything.length,
    processing: everything.filter(isProcessing).length,
    pending: everything.filter((d) => d.reviewStatus === "PENDING").length,
    size: everything.reduce((a, d) => a + d.size, 0),
  };

  // Cập nhật số lượng tài liệu thực tế cho từng thư mục trong cây thư mục
  const treeFolders = useMemo(() => {
    const rawTree = tree.data ?? [];
    if (!everything.length) return rawTree;

    const countMap = new Map<string, number>();
    for (const d of everything) {
      if (d.folderId) {
        countMap.set(String(d.folderId), (countMap.get(String(d.folderId)) ?? 0) + 1);
      }
    }

    const enrich = (folders: Folder[]): Folder[] =>
      folders.map((f) => ({
        ...f,
        documentCount: countMap.get(String(f.id)) ?? 0,
        children: f.children ? enrich(f.children) : [],
      }));

    return enrich(rawTree);
  }, [tree.data, everything]);

  const flat = flattenFolders(treeFolders);
  const current = flat.find((f) => f.id === folderId);
  const currentCategory = (cats.data ?? []).find((c) => c.id === categoryId);
  const subfolders = folderId ? (current?.children ?? []) : treeFolders;
  const path = folderPath(treeFolders, folderId);
  const open = (id: string | null) => {
    setSelectedIds(new Set());
    router.push(id ? `/?folder=${id}` : "/");
  };
  const selectCategory = (id: string) => {
    setSelectedIds(new Set());
    setCategoryId(id);
    if (id) {
      router.push(`/?category=${encodeURIComponent(id)}`);
    } else if (folderId) {
      router.push(`/?folder=${encodeURIComponent(folderId)}`);
    } else {
      router.push("/");
    }
  };
  const hasCategories = (cats.data?.length ?? 0) > 0;
  const filtered = !!format || (hasCategories && !!categoryId);

  // Cây danh mục 2 cấp cho thanh bên: chỉ hiện danh mục có tài liệu (cha + các con)
  const sidebarCategories = useMemo(() => {
    const allCats = cats.data ?? [];
    if (!allCats.length) return [];

    const childrenByParent = new Map<string, typeof allCats>();
    for (const c of allCats) {
      if (c.parentId) {
        const pid = String(c.parentId);
        childrenByParent.set(pid, [...(childrenByParent.get(pid) ?? []), c]);
      }
    }

    return allCats
      .filter((c) => !c.parentId)
      .map((root) => {
        const visibleChildren = (childrenByParent.get(String(root.id)) ?? []).filter(
          (ch) => (ch.documentCount ?? 0) > 0,
        );
        const totalCount =
          (root.documentCount ?? 0) +
          visibleChildren.reduce((sum, ch) => sum + (ch.documentCount ?? 0), 0);
        return { root, children: visibleChildren, totalCount };
      })
      .filter((group) => group.totalCount > 0);
  }, [cats.data]);

  // Lọc và sắp xếp tài liệu theo đúng thư mục, định dạng, danh mục và tiêu chí sắp xếp
  const items = useMemo(() => {
    const rawList = docs.data?.content ?? [];

    // 1. Lọc theo thư mục
    let list = rawList.filter((d) => {
      if (folderId) {
        // Đang trong một thư mục cụ thể: CHỈ hiện tài liệu thuộc đúng thư mục đó
        return d.folderId !== null && d.folderId !== undefined && String(d.folderId) === String(folderId);
      }
      // Đang ở "Tất cả tài liệu": hiển thị TOÀN BỘ tài liệu của người dùng
      return true;
    });

    // 2. Lọc theo định dạng (PDF, Word, Excel, PowerPoint, Ảnh, Text...)
    if (format) {
      list = list.filter((d) => matchesFormat(d, format));
    }

    // 3. Lọc theo danh mục (bao gồm danh mục con trực tiếp)
    if (categoryId && hasCategories) {
      const catIds = new Set<string>([String(categoryId)]);
      for (const c of cats.data ?? []) {
        if (c.parentId && String(c.parentId) === String(categoryId)) {
          catIds.add(String(c.id));
        }
      }
      list = list.filter((d) => d.categories?.some((c) => catIds.has(String(c.id))));
    }

    // 4. Sắp xếp (Sửa đổi gần nhất, Tên A → Z, Kích thước lớn nhất)
    return sortDocuments(list, sort);
  }, [docs.data?.content, folderId, format, categoryId, hasCategories, cats.data, sort]);

  const extra: ExtraColumn[] = [
    ...(!folderId
      ? [
          {
            header: "Thư mục",
            className: "hidden w-44 md:table-cell",
            render: (d: DocumentItem) => {
              if (!d.folderId) return <span className="text-xs text-slate-400">Gốc</span>;
              const f = flat.find((x) => x.id === d.folderId);
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(d.folderId);
                  }}
                  className="inline-flex max-w-[140px] items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-brand-600 hover:underline"
                >
                  <FolderIcon size={14} />
                  <span className="truncate">{f?.name ?? `Thư mục #${d.folderId}`}</span>
                </button>
              );
            },
          },
        ]
      : []),
    {
      header: "Danh mục",
      className: "hidden w-44 xl:table-cell",
      render: (d) =>
        d.categories?.length ? (
          <span className="flex flex-wrap gap-1">
            {d.categories.slice(0, 2).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  selectCategory(c.id);
                }}
                className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-brand-50 hover:text-brand-700"
              >
                {c.name}
              </button>
            ))}
            {d.categories.length > 2 && <Badge>+{d.categories.length - 2}</Badge>}
          </span>
        ) : (
          <span className="text-slate-300">—</span>
        ),
    },
    {
      header: "AI & Kiểm duyệt",
      className: "w-44 hidden sm:table-cell",
      render: (d) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <ProcessingBadge status={d.processingStatus} />
          {(d.reviewStatus === "PENDING" || d.reviewStatus === "REJECTED") && <ReviewBadge status={d.reviewStatus} />}
        </div>
      ),
    },
  ];

  return (
    <div
      className="relative flex min-h-full"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) ui.uploadFiles(files, folderId);
      }}
    >
      {/* Cột trái: bộ sưu tập */}
      <aside className="hidden w-56 shrink-0 border-r border-slate-100 md:block lg:w-60">
        <div className="sticky top-0 max-h-full overflow-y-auto p-3">
          <div className="mb-1.5 flex items-center justify-between pl-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Bộ sưu tập</span>
            <IconButton icon="plus" label="Thư mục mới" size={15} className="h-7 w-7" onClick={() => ui.newFolder(null)} />
          </div>
          <SidebarRootItem active={!folderId && !categoryId} totalCount={stats.total} onOpen={() => open(null)} treeFolders={treeFolders} />
          {treeFolders.map((f) => <TreeItem key={f.id} folder={f} depth={0} activeId={categoryId ? null : folderId} onOpen={open} treeFolders={treeFolders} />)}
          {treeFolders.length === 0 && <p className="px-2 py-3 text-xs text-slate-400">Chưa có thư mục nào.</p>}

          <div className="mt-5 mb-1.5 flex items-center justify-between pl-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Danh mục</span>
            {categoryId && (
              <button
                type="button"
                onClick={() => selectCategory("")}
                className="text-[11px] font-medium text-brand-600 hover:underline"
              >
                Tất cả
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {sidebarCategories.length === 0 ? (
              <p className="px-2 py-2 text-xs text-slate-400">Chưa có danh mục nào có tài liệu.</p>
            ) : (
              sidebarCategories.map(({ root, children, totalCount }) => {
                const activeRoot = categoryId === root.id;
                const isExpanded = expandedCats[root.id] ?? children.some((ch) => ch.id === categoryId);
                return (
                  <div key={root.id}>
                    <div
                      className={cn(
                        "flex h-8 items-center rounded-md pl-1 pr-2 text-[13px] transition-colors",
                        activeRoot ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100",
                      )}
                    >
                      <button
                        type="button"
                        aria-label={isExpanded ? "Thu gọn" : "Mở rộng"}
                        onClick={() =>
                          setExpandedCats((prev) => ({
                            ...prev,
                            [root.id]: !isExpanded,
                          }))
                        }
                        className={cn("flex h-6 w-5 shrink-0 items-center justify-center text-slate-400", children.length === 0 && "invisible")}
                      >
                        <Icon name={isExpanded ? "chevronDown" : "chevronRight"} size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => selectCategory(activeRoot ? "" : root.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <Icon name="tag" size={14} className={cn("shrink-0", activeRoot ? "text-brand-600" : "text-slate-400")} />
                        <span className="flex-1 truncate">{root.name}</span>
                        <span className="text-[11px] tabular-nums text-slate-400">{totalCount}</span>
                      </button>
                    </div>
                    {isExpanded &&
                      children.map((ch) => {
                        const activeChild = categoryId === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => selectCategory(activeChild ? "" : ch.id)}
                            style={{ paddingLeft: 26 }}
                            className={cn(
                              "flex h-8 w-full items-center gap-2 rounded-md pr-2 text-[13px] transition-colors",
                              activeChild ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100",
                            )}
                          >
                            <Icon name="tag" size={13} className={cn("shrink-0", activeChild ? "text-brand-600" : "text-slate-400")} />
                            <span className="flex-1 truncate text-left">{ch.name}</span>
                            <span className="text-[11px] tabular-nums text-slate-400">{ch.documentCount ?? 0}</span>
                          </button>
                        );
                      })}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Nội dung */}
      <section className="min-w-0 flex-1">
        <div className="sticky top-0 z-10 border-b border-slate-100 bg-white/90 px-4 py-3 backdrop-blur sm:px-6 sm:py-4">
          <nav className="mb-1 flex flex-wrap items-center gap-1 text-[13px] text-slate-500" aria-label="Đường dẫn">
            <BreadcrumbItem folder={{ id: null, name: "Thư viện" }} isCurrent={!folderId} onOpen={() => open(null)} treeFolders={treeFolders} />
            {path.map((f) => (
              <span key={f.id} className="flex items-center gap-1">
                <Icon name="chevronRight" size={12} className="text-slate-300" />
                <BreadcrumbItem folder={f} isCurrent={f.id === folderId} onOpen={() => open(f.id)} treeFolders={treeFolders} />
              </span>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <div className="min-w-0 flex-1 basis-40">
              <h1 className="truncate text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                {current?.name ?? (currentCategory ? `Danh mục: ${currentCategory.name}` : "Tất cả tài liệu")}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ViewToggle mode={mode} onChange={setMode} />
              {current && (
                <>
                  <IconButton icon="more" label="Thao tác với thư mục" onClick={(e) => moreMenu.open(e, true)} />
                  <Menu
                    anchor={moreMenu.anchor}
                    onClose={moreMenu.close}
                    align="right"
                    items={ui.folderMenu(current, () => {}).filter((i) => i.divider || !/^(Mở|Tải tệp lên)/.test(i.label))}
                  />
                </>
              )}
              <Button size="sm" icon="folderPlus" onClick={() => ui.newFolder(folderId)}>
                <span className="max-sm:hidden">Thư mục mới</span>
              </Button>
              <Button size="sm" variant="primary" icon="upload" onClick={() => ui.pickFiles(folderId)}>
                Tải lên
              </Button>
            </div>
          </div>
          {/* Chọn thư mục trên màn hình nhỏ (không có cột trái) */}
          <select className={cn(selectCls, "mt-3 w-full md:hidden")} aria-label="Chọn thư mục" value={folderId ?? ""} onChange={(e) => open(e.target.value || null)}>
            <option value="">Tất cả tài liệu</option>
            {flat.map((f) => (
              <option key={f.id} value={f.id}>
                {"\u00a0\u00a0".repeat(f.depth)}
                {f.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-5 px-4 py-4 sm:space-y-6 sm:px-6 sm:py-5">
          {!folderId && !filtered && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard icon="fileText" label="Tổng số tài liệu" value={stats.total} />
              <StatCard icon="sparkles" label="Đang xử lý AI" value={stats.processing} hint={stats.processing ? "Đang trích xuất & lập chỉ mục" : "Không có tác vụ nào"} />
              <StatCard icon="shield" label="Chờ kiểm duyệt" value={stats.pending} />
              <StatCard icon="database" label="Dung lượng" value={formatBytes(stats.size)} />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Lọc định dạng" className={selectCls} value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMAT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {hasCategories && (
              <select
                aria-label="Lọc danh mục"
                className={selectCls}
                value={categoryId}
                onChange={(e) => {
                  const val = e.target.value;
                  setCategoryId(val);
                  if (!val && categoryParam) router.push(folderId ? `/?folder=${encodeURIComponent(folderId)}` : "/");
                }}
              >
                <option value="">Mọi danh mục</option>
                {cats.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentId ? "— " : ""}
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <select aria-label="Sắp xếp" className={selectCls} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="updatedAt,desc">Sửa đổi gần nhất</option>
              <option value="title,asc">Tên A → Z</option>
              <option value="size,desc">Kích thước lớn nhất</option>
            </select>
            {filtered && (
              <button
                className="h-8 rounded-lg px-2.5 text-[13px] font-medium text-brand-700 hover:bg-brand-50"
                onClick={() => {
                  setFormat("");
                  selectCategory("");
                }}
              >
                Xóa bộ lọc
              </button>
            )}
            <span className="ml-auto text-xs text-slate-500">{items.length} tài liệu</span>
          </div>

          {folderId && tree.data && !current ? (
            <EmptyState
              icon="folder"
              title="Không tìm thấy thư mục"
              description="Thư mục có thể đã bị xóa hoặc bạn không có quyền truy cập."
              action={
                <Link href="/" className="text-sm font-medium text-brand-700 hover:underline">
                  Về Thư viện
                </Link>
              }
            />
          ) : docs.error ? (
            <ErrorBox error={docs.error} onRetry={docs.reload} />
          ) : !docs.data || !tree.data ? (
            <Loading />
          ) : (
            <>
              {subfolders.length > 0 && !filtered && (
                <section>
                  <h2 className="mb-2.5 text-sm font-semibold text-slate-800">Thư mục</h2>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-3">
                    {subfolders.map((f) => (
                      <FolderTile key={f.id} folder={f} onOpen={() => open(f.id)} treeFolders={treeFolders} />
                    ))}
                  </div>
                </section>
              )}
              {selectedIds.size > 0 && (() => {
                const pickedDocs = items.filter((d) => selectedIds.has(d.id));
                const assignableDocs = pickedDocs.filter((d) => d.reviewStatus !== "PENDING" && d.reviewStatus !== "REJECTED");
                const canCompareTwo =
                  pickedDocs.length === 2 &&
                  pickedDocs.every((d) => d.processingStatus === "COMPLETED" && d.reviewStatus !== "PENDING" && d.reviewStatus !== "REJECTED");
                return (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-2.5 text-sm">
                    <span className="font-medium text-brand-900">Đã chọn {selectedIds.size} tài liệu</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {pickedDocs.length === 2 && (
                        <Button
                          size="sm"
                          variant="soft"
                          icon="layers"
                          disabled={!canCompareTwo}
                          onClick={() =>
                            router.push(
                              `/compare?a=${encodeURIComponent(pickedDocs[0].id)}&b=${encodeURIComponent(pickedDocs[1].id)}`,
                            )
                          }
                        >
                          So sánh 2 tài liệu
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="primary"
                        icon="tag"
                        disabled={assignableDocs.length === 0}
                        onClick={() => ui.assignCategories(assignableDocs)}
                      >
                        Gắn danh mục{assignableDocs.length < pickedDocs.length ? ` (${assignableDocs.length})` : ""}
                      </Button>
                      <Button size="sm" onClick={() => setSelectedIds(new Set())}>
                        Bỏ chọn
                      </Button>
                    </div>
                  </div>
                );
              })()}
              {items.length > 0 ? (
                <section>
                  {subfolders.length > 0 && !filtered && <h2 className="mb-2.5 text-sm font-semibold text-slate-800">Tài liệu</h2>}
                  {mode === "grid" ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3">
                      {items.map((d) => (
                        <DocCard
                          key={d.id}
                          doc={d}
                          checked={selectedIds.has(d.id)}
                          onToggleSelect={(id) =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(id)) next.delete(id);
                              else next.add(id);
                              return next;
                            })
                          }
                        />
                      ))}
                    </div>
                  ) : (
                    <DocTable
                      docs={items}
                      extra={extra}
                      showStatus={false}
                      selectedIds={selectedIds}
                      onToggleSelect={(id) =>
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        })
                      }
                      onToggleAll={(checked) =>
                        setSelectedIds(checked ? new Set(items.map((d) => d.id)) : new Set())
                      }
                    />
                  )}
                </section>
              ) : (
                subfolders.length === 0 && (
                  <EmptyState
                    icon="upload"
                    title={filtered ? "Không có tài liệu khớp bộ lọc" : "Chưa có tài liệu nào"}
                    description={filtered ? "Thử thay đổi định dạng hoặc danh mục." : "Kéo thả tệp vào đây hoặc bấm “Tải lên”. Hỗ trợ Word, Excel, PDF, PowerPoint, hình ảnh & văn bản (dưới 10MB)."}
                    action={
                      !filtered && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <Button icon="folderPlus" onClick={() => ui.newFolder(folderId)}>
                            Thư mục mới
                          </Button>
                          <Button variant="primary" icon="upload" onClick={() => ui.pickFiles(folderId)}>
                            Tải tệp lên
                          </Button>
                        </div>
                      )
                    }
                  />
                )
              )}
            </>
          )}
        </div>
      </section>

      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-brand-500 bg-brand-50/85 text-brand-800">
          <Icon name="upload" size={36} />
          <p className="mt-3 text-lg font-semibold">Thả tệp để tải lên {current ? `“${current.name}”` : "Thư viện"}</p>
          <p className="text-sm text-brand-700">Hỗ trợ Word, Excel, PDF, PowerPoint, hình ảnh & văn bản (dưới 10MB)</p>
        </div>
      )}
    </div>
  );
}
