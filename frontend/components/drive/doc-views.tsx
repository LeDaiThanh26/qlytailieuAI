"use client";

import { useState } from "react";
import { cn, formatBytes, formatDate } from "@/lib/utils";
import type { DocumentItem, Folder } from "@/lib/types";
import { Avatar, IconButton, Menu, useMenu } from "../ui";
import { Icon } from "../icons";
import { useAuth } from "../auth";
import { useDriveUI, type DraggedItem } from "./drive-ui";
import { FileIcon, FolderIcon, ProcessingBadge, ReviewBadge, kindInfo } from "./file-bits";

export function FolderTile({ folder, onOpen, treeFolders }: { folder: Folder; onOpen: () => void; treeFolders?: Folder[] }) {
  const ui = useDriveUI();
  const menu = useMenu();
  const [isOver, setIsOver] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  return (
    <>
      <div
        role="button"
        tabIndex={0}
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
        onClick={onOpen}
        onKeyDown={(e) => e.key === "Enter" && onOpen()}
        onContextMenu={(e) => menu.open(e)}
        className={cn(
          "group flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-3.5 py-3 transition focus-visible:outline-2 focus-visible:outline-brand-500",
          isOver
            ? "border-brand-500 ring-2 ring-brand-500 bg-brand-50/80 scale-[1.02] shadow-md"
            : isDragging
              ? "opacity-40 border-dashed border-slate-300"
              : "border-slate-200 hover:border-brand-300 hover:shadow-sm",
        )}
      >
        <FolderIcon size={28} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-slate-900">{folder.name}</div>
          {folder.documentCount !== undefined && <div className="text-xs text-slate-500">{folder.documentCount} tài liệu</div>}
        </div>
        <IconButton icon="more" label="Thao tác" className="h-8 w-8 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100" onClick={(e) => menu.open(e, true)} />
      </div>
      <Menu anchor={menu.anchor} onClose={menu.close} items={ui.folderMenu(folder, onOpen)} align="right" />
    </>
  );
}

export function DocCard({
  doc,
  checked,
  onToggleSelect,
}: {
  doc: DocumentItem;
  checked?: boolean;
  onToggleSelect?: (id: string) => void;
}) {
  const ui = useDriveUI();
  const menu = useMenu();
  const [isDragging, setIsDragging] = useState(false);
  const k = kindInfo(doc);
  const selected = ui.detailsId === doc.id;
  const isPendingReview = doc.reviewStatus === "PENDING" || (doc as any).status === "PENDING_REVIEW";
  const isRejected = doc.reviewStatus === "REJECTED" || (doc as any).status === "REJECTED";
  const isRestricted = isPendingReview || isRejected;

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        draggable={!isRestricted}
        onDragStart={(e) => {
          if (isRestricted) {
            e.preventDefault();
            return;
          }
          setIsDragging(true);
          e.dataTransfer.setData("application/json", JSON.stringify({ type: "doc", id: doc.id, title: doc.title, folderId: doc.folderId }));
          e.dataTransfer.setData("docai/type", "doc");
          e.dataTransfer.setData("docai/id", doc.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setIsDragging(false)}
        onClick={() => ui.openDetails(doc.id)}
        onDoubleClick={() => !isRestricted && ui.preview(doc)}
        onKeyDown={(e) => e.key === "Enter" && !isRestricted && ui.preview(doc)}
        onContextMenu={(e) => menu.open(e)}
        className={cn(
          "group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-white transition focus-visible:outline-2 focus-visible:outline-brand-500",
          selected ? "border-brand-500 ring-2 ring-brand-500/20" : "border-slate-200 hover:border-slate-300 hover:shadow-md",
          isDragging && "opacity-40",
          isPendingReview && "opacity-60 bg-amber-50/20 border-amber-300/80 hover:border-amber-400 select-none",
          isRejected && "opacity-60 bg-red-50/20 border-red-300/80 hover:border-red-400 select-none",
        )}
      >
        <div className={cn("relative flex h-28 items-center justify-center", k.bg)}>
          <FileIcon doc={doc} size={40} className={cn("opacity-90", isRestricted && "grayscale-[40%]")} />
          {onToggleSelect ? (
            <label
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-md bg-white/95 px-1.5 py-0.5 shadow-sm transition-opacity",
                checked ? "opacity-100" : "sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100",
              )}
            >
              <input
                type="checkbox"
                checked={Boolean(checked)}
                onChange={() => onToggleSelect(doc.id)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{doc.format}</span>
            </label>
          ) : (
            <span className="absolute left-2.5 top-2.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{doc.format}</span>
          )}
          <span className="absolute right-2 top-2 rounded-full bg-white/90 p-1 shadow-sm">
            {isRejected ? (
              <span title="Tài liệu đã bị từ chối kiểm duyệt" className="flex items-center justify-center text-red-600">
                <Icon name="shield" size={14} />
              </span>
            ) : isPendingReview ? (
              <span title="Chờ kiểm duyệt do AI gắn cờ" className="text-amber-600 flex items-center justify-center">
                <Icon name="shield" size={14} />
              </span>
            ) : (
              <ProcessingBadge status={doc.processingStatus} compact />
            )}
          </span>
          {isRestricted && (
            <span
              className={cn(
                "absolute bottom-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-medium text-white shadow-sm flex items-center gap-1 backdrop-blur-sm",
                isRejected ? "bg-red-600/90" : "bg-amber-500/90",
              )}
            >
              <Icon name="shield" size={11} /> {isRejected ? "Bị từ chối" : "Chờ kiểm duyệt"}
            </span>
          )}
        </div>
        <div className="flex items-start gap-1 p-3">
          <div className="min-w-0 flex-1">
            <h3 className={cn("truncate text-sm font-medium", isRestricted ? "text-slate-600" : "text-slate-900")} title={doc.title}>
              {doc.title}
            </h3>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {formatBytes(doc.size)} · {formatDate(doc.updatedAt)}
            </p>
            {doc.categories?.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {doc.categories.slice(0, 2).map((c) => (
                  <span key={c.id} className="inline-flex max-w-[110px] items-center gap-0.5 truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {c.name}
                  </span>
                ))}
                {doc.categories.length > 2 && (
                  <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">+{doc.categories.length - 2}</span>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void ui.toggleStar(doc);
              }}
              aria-label={doc.starred ? "Bỏ gắn sao" : "Gắn sao"}
              title={doc.starred ? "Bỏ gắn sao" : "Gắn sao"}
              className={cn(
                "-mt-1 flex h-7 w-7 items-center justify-center rounded-lg transition",
                doc.starred
                  ? "text-amber-500 hover:bg-amber-50"
                  : "text-slate-300 sm:opacity-0 hover:bg-slate-100 hover:text-amber-500 sm:group-hover:opacity-100 focus:opacity-100",
              )}
            >
              <Icon name="star" size={15} className={doc.starred ? "fill-amber-400" : undefined} />
            </button>
            <IconButton icon="more" label="Thao tác" size={16} className="-mr-1.5 -mt-1 h-7 w-7" onClick={(e) => menu.open(e, true)} />
          </div>
        </div>
      </div>
      <Menu anchor={menu.anchor} onClose={menu.close} items={ui.docMenu(doc)} align="right" />
    </>
  );
}

export interface ExtraColumn {
  header: string;
  render: (d: DocumentItem) => React.ReactNode;
  className?: string;
}

export function DocTable({
  docs,
  extra,
  showStatus = true,
  selectedIds,
  onToggleSelect,
  onToggleAll,
}: {
  docs: DocumentItem[];
  extra?: ExtraColumn[];
  showStatus?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleAll?: (checked: boolean) => void;
}) {
  const { user } = useAuth();
  const allChecked = Boolean(docs.length && selectedIds && docs.every((d) => selectedIds.has(d.id)));
  return (
    <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
            {onToggleSelect && (
              <th className="w-9 pl-3 pr-1 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả"
                  checked={allChecked}
                  onChange={(e) => onToggleAll?.(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
              </th>
            )}
            <th className="px-3 py-2.5 font-medium sm:px-4">Tên</th>
            <th className="hidden w-44 px-3 py-2.5 font-medium lg:table-cell">Chủ sở hữu</th>
            {extra?.map((c) => (
              <th key={c.header} className={cn("px-3 py-2.5 font-medium", c.className)}>
                {c.header}
              </th>
            ))}
            <th className="hidden w-36 px-3 py-2.5 font-medium md:table-cell">Sửa đổi lần cuối</th>
            <th className="hidden w-24 px-3 py-2.5 font-medium sm:table-cell">Kích thước</th>
            <th className="w-11 px-2 py-2.5 sm:w-12" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {docs.map((d) => (
            <DocRow
              key={d.id}
              d={d}
              me={user?.id}
              extra={extra}
              showStatus={showStatus}
              checked={selectedIds?.has(d.id)}
              onToggleSelect={onToggleSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DocRow({
  d,
  me,
  extra,
  showStatus,
  checked,
  onToggleSelect,
}: {
  d: DocumentItem;
  me?: string;
  extra?: ExtraColumn[];
  showStatus: boolean;
  checked?: boolean;
  onToggleSelect?: (id: string) => void;
}) {
  const { user } = useAuth();
  const ui = useDriveUI();
  const menu = useMenu();
  const [isDragging, setIsDragging] = useState(false);
  const selected = ui.detailsId === d.id;
  const isPendingReview = d.reviewStatus === "PENDING" || (d as any).status === "PENDING_REVIEW";
  const isRejected = d.reviewStatus === "REJECTED" || (d as any).status === "REJECTED";
  const isRestricted = isPendingReview || isRejected;

  return (
    <tr
      draggable={!isRestricted}
      onDragStart={(e) => {
        if (isRestricted) {
          e.preventDefault();
          return;
        }
        setIsDragging(true);
        e.dataTransfer.setData("application/json", JSON.stringify({ type: "doc", id: d.id, title: d.title, folderId: d.folderId }));
        e.dataTransfer.setData("docai/type", "doc");
        e.dataTransfer.setData("docai/id", d.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => setIsDragging(false)}
      onClick={() => ui.openDetails(d.id)}
      onDoubleClick={() => !isRestricted && ui.preview(d)}
      onContextMenu={(e) => menu.open(e)}
      className={cn(
        "group cursor-pointer transition-colors",
        checked ? "bg-brand-50/70" : selected ? "bg-brand-50" : "hover:bg-slate-50",
        isDragging && "opacity-40",
        isPendingReview && "opacity-60 bg-amber-50/25",
        isRejected && "opacity-60 bg-red-50/25",
      )}
    >
      {onToggleSelect && (
        <td className="pl-3 pr-1 py-2.5" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={Boolean(checked)}
            onChange={() => onToggleSelect(d.id)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
        </td>
      )}
      <td className="px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <FileIcon doc={d} className={cn("shrink-0", isRestricted && "grayscale-[40%]")} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className={cn("min-w-0 truncate font-medium", isRestricted ? "text-slate-600" : "text-slate-800")} title={d.title}>
                {d.title}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void ui.toggleStar(d);
                }}
                aria-label={d.starred ? "Bỏ gắn sao" : "Gắn sao"}
                title={d.starred ? "Bỏ gắn sao" : "Gắn sao"}
                className={cn(
                  "shrink-0 rounded-md p-1 transition",
                  d.starred
                    ? "text-amber-500 hover:bg-amber-50"
                    : "text-slate-300 sm:opacity-0 hover:bg-slate-100 hover:text-amber-500 sm:group-hover:opacity-100 focus:opacity-100",
                )}
              >
                <Icon name="star" size={14} className={d.starred ? "fill-amber-400" : undefined} />
              </button>
              <span className="hidden shrink-0 items-center gap-1 sm:inline-flex">
                {showStatus && <ProcessingBadge status={d.processingStatus} compact />}
                <ReviewBadge status={d.reviewStatus} />
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 sm:hidden">
              <span>{formatBytes(d.size)}</span>
              <span>·</span>
              <span>{formatDate(d.updatedAt)}</span>
              {(d.reviewStatus === "PENDING" || d.reviewStatus === "REJECTED") && <ReviewBadge status={d.reviewStatus} />}
            </div>
          </div>
        </div>
      </td>
      <td className="hidden px-3 py-2.5 text-slate-600 lg:table-cell">
        <span className="flex items-center gap-2 truncate">
          <Avatar
            name={
              d.ownerName && d.ownerName !== "Tôi"
                ? d.ownerName
                : (d.ownerId === me && user?.fullName ? user.fullName : d.ownerName || "DocAI")
            }
            size={22}
          />
          <span className="truncate">
            {d.ownerName && d.ownerName !== "Tôi"
              ? d.ownerName
              : (d.ownerId === me && user?.fullName ? user.fullName : d.ownerName || "Chủ sở hữu")}
          </span>
        </span>
      </td>
      {extra?.map((c) => (
        <td key={c.header} className={cn("truncate px-3 py-2.5 text-slate-600", c.className)}>
          {c.render(d)}
        </td>
      ))}
      <td className="hidden px-3 py-2.5 text-slate-600 md:table-cell">{formatDate(d.updatedAt)}</td>
      <td className="hidden px-3 py-2.5 text-slate-600 sm:table-cell">{formatBytes(d.size)}</td>
      <td className="px-2 py-1.5">
        <IconButton icon="more" label="Thao tác" onClick={(e) => menu.open(e, true)} />
        <Menu anchor={menu.anchor} onClose={menu.close} items={ui.docMenu(d)} align="right" />
      </td>
    </tr>
  );
}
