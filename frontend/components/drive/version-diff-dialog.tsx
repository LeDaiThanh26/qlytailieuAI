"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn, formatBytes, formatDate, saveBlob } from "@/lib/utils";
import type { DocumentItem, DocumentVersion, VersionDiffLine } from "@/lib/types";
import { Icon } from "../icons";
import { Badge, Button, EmptyState, ErrorBox, Loading, Modal } from "../ui";

type ViewMode = "split" | "unified";

type SplitRow =
  | { kind: "skip"; text: string }
  | { kind: "pair"; left: VersionDiffLine | null; right: VersionDiffLine | null };

function buildSplitRows(lines: VersionDiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const cur = lines[i];
    if (cur.op === "skip") {
      rows.push({ kind: "skip", text: cur.text });
      i += 1;
      continue;
    }
    if (cur.op === "equal") {
      rows.push({ kind: "pair", left: cur, right: cur });
      i += 1;
      continue;
    }
    const removes: VersionDiffLine[] = [];
    const adds: VersionDiffLine[] = [];
    while (i < lines.length && lines[i].op === "remove") {
      removes.push(lines[i]);
      i += 1;
    }
    while (i < lines.length && lines[i].op === "add") {
      adds.push(lines[i]);
      i += 1;
    }
    const count = Math.max(removes.length, adds.length);
    for (let k = 0; k < count; k += 1) {
      rows.push({
        kind: "pair",
        left: removes[k] ?? null,
        right: adds[k] ?? null,
      });
    }
  }
  return rows;
}

const IMPACT_META: Record<
  "NONE" | "MINOR" | "MODERATE" | "MAJOR",
  { label: string; tone: "gray" | "blue" | "yellow" | "red" }
> = {
  NONE: { label: "Không đổi nội dung", tone: "gray" },
  MINOR: { label: "Thay đổi nhỏ", tone: "blue" },
  MODERATE: { label: "Thay đổi đáng kể", tone: "yellow" },
  MAJOR: { label: "Thay đổi lớn", tone: "red" },
};

export function VersionDiffDialog({
  doc,
  versions,
  initialBaseId,
  initialTargetId,
  onClose,
}: {
  doc: DocumentItem;
  versions: DocumentVersion[];
  initialBaseId: string;
  initialTargetId: string;
  onClose: () => void;
}) {
  const sorted = useMemo(
    () => [...versions].sort((a, b) => a.versionNumber - b.versionNumber),
    [versions],
  );

  const [baseId, setBaseId] = useState(initialBaseId);
  const [targetId, setTargetId] = useState(initialTargetId);
  const [mode, setMode] = useState<ViewMode>("split");
  const [onlyChanges, setOnlyChanges] = useState(false);

  const sameVersion = baseId === targetId;

  const diff = useAsync(
    () =>
      sameVersion
        ? Promise.resolve(null)
        : api.documents.compareVersions(doc.id, baseId, targetId),
    [doc.id, baseId, targetId, sameVersion],
    [],
    { enabled: !sameVersion && !!baseId && !!targetId },
  );

  const visibleLines = useMemo(() => {
    const raw = diff.data?.diffLines ?? [];
    if (!onlyChanges) return raw;
    return raw.filter((l) => l.op === "add" || l.op === "remove");
  }, [diff.data, onlyChanges]);

  const splitRows = useMemo(() => buildSplitRows(visibleLines), [visibleLines]);

  function exportMarkdown() {
    if (!diff.data) return;
    const d = diff.data;
    const lines: string[] = [
      `# Báo cáo thay đổi phiên bản: ${d.documentTitle}`,
      "",
      `- **So sánh:** Phiên bản v${d.baseVersion.versionNumber} → Phiên bản v${d.targetVersion.versionNumber}`,
      `- **Mức độ thay đổi:** ${IMPACT_META[d.impactLevel].label}`,
      `- **Thống kê:** +${d.stats.addedLines} đoạn thêm · -${d.stats.removedLines} đoạn xóa · Tương đồng ${d.stats.similarityPercent}%`,
      "",
      "## AI Tóm tắt thay đổi (Changelog)",
      d.changelogSummary,
      "",
    ];
    if (d.keyChanges.length > 0) {
      lines.push("## Các điểm sửa đổi chính");
      for (const k of d.keyChanges) lines.push(`- ${k}`);
      lines.push("");
    }
    lines.push("## Chi tiết Diff");
    lines.push("```diff");
    for (const ln of d.diffLines) {
      if (ln.op === "add") lines.push(`+ ${ln.text}`);
      else if (ln.op === "remove") lines.push(`- ${ln.text}`);
      else if (ln.op === "equal") lines.push(`  ${ln.text}`);
      else lines.push(`... ${ln.text} ...`);
    }
    lines.push("```");
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    saveBlob(blob, `${doc.title}-diff-v${d.baseVersion.versionNumber}-v${d.targetVersion.versionNumber}.md`);
  }

  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-5xl"
      title={
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="layers" size={18} className="text-brand-600" />
          <span className="truncate">So sánh phiên bản: {doc.title}</span>
        </div>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500">
            AI tự động đối chiếu nội dung trích xuất giữa hai phiên bản của tài liệu.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {diff.data && (
              <Button icon="download" variant="secondary" onClick={exportMarkdown}>
                Xuất Changelog (.md)
              </Button>
            )}
            <Button variant="primary" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Thanh chọn phiên bản và chế độ hiển thị */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs">
            <label className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 font-medium text-slate-600">
              <span className="shrink-0">Phiên bản cũ:</span>
              <select
                value={baseId}
                onChange={(e) => setBaseId(e.target.value)}
                className="min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-brand-500"
              >
                {sorted.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} {v.current ? "(Hiện hành)" : ""} · {v.fileName}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => {
                setBaseId(targetId);
                setTargetId(baseId);
              }}
              title="Đảo chiều so sánh"
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              ⇄
            </button>

            <label className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 font-medium text-slate-600">
              <span className="shrink-0">Phiên bản mới:</span>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-brand-500"
              >
                {sorted.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} {v.current ? "(Hiện hành)" : ""} · {v.fileName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={onlyChanges}
                onChange={(e) => setOnlyChanges(e.target.checked)}
                className="accent-brand-600"
              />
              Chỉ hiện chỗ sửa
            </label>

            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode("split")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition",
                  mode === "split" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                Song song
              </button>
              <button
                type="button"
                onClick={() => setMode("unified")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition",
                  mode === "unified" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                Thống nhất
              </button>
            </div>
          </div>
        </div>

        {sameVersion ? (
          <EmptyState
            icon="layers"
            title="Hãy chọn hai phiên bản khác nhau"
            description="Phiên bản cũ và phiên bản mới đang trùng nhau."
          />
        ) : diff.loading && !diff.data ? (
          <div className="py-10">
            <Loading label="AI đang đối chiếu nội dung và tổng hợp Changelog..." />
          </div>
        ) : diff.error ? (
          <ErrorBox error={diff.error} onRetry={diff.reload} />
        ) : diff.data ? (
          <>
            {/* AI Changelog Summary */}
            <div className="rounded-xl border border-brand-200 bg-gradient-to-br from-brand-50/80 to-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-brand-900">
                  <Icon name="sparkles" size={16} className="text-brand-600" />
                  AI Tóm tắt thay đổi (v{diff.data.baseVersion.versionNumber} → v{diff.data.targetVersion.versionNumber})
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge tone={IMPACT_META[diff.data.impactLevel].tone}>
                    {IMPACT_META[diff.data.impactLevel].label}
                  </Badge>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                    +{diff.data.stats.addedLines} thêm
                  </span>
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-800">
                    -{diff.data.stats.removedLines} xóa
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    Giống {diff.data.stats.similarityPercent}%
                  </span>
                </div>
              </div>

              <p className="mt-2 text-[13px] leading-relaxed text-slate-800">
                {diff.data.changelogSummary}
              </p>

              {diff.data.keyChanges.length > 0 && (
                <ul className="mt-2.5 space-y-1 border-t border-brand-100 pt-2.5 text-xs text-slate-700">
                  {diff.data.keyChanges.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-0.5 text-brand-600">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Version metadata bar */}
            <div className="grid grid-cols-1 gap-2 text-xs text-slate-500 sm:grid-cols-2">
              <div className="rounded-lg border border-red-200/70 bg-red-50/40 px-3 py-2">
                <span className="font-semibold text-red-900">
                  Bản gốc v{diff.data.baseVersion.versionNumber}:
                </span>{" "}
                {diff.data.baseVersion.fileName}
                {diff.data.baseVersion.fileSize != null && ` · ${formatBytes(diff.data.baseVersion.fileSize)}`}
                {diff.data.baseVersion.createdAt && ` · ${formatDate(diff.data.baseVersion.createdAt, true)}`}
              </div>
              <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/40 px-3 py-2">
                <span className="font-semibold text-emerald-900">
                  Bản mới v{diff.data.targetVersion.versionNumber}:
                </span>{" "}
                {diff.data.targetVersion.fileName}
                {diff.data.targetVersion.fileSize != null && ` · ${formatBytes(diff.data.targetVersion.fileSize)}`}
                {diff.data.targetVersion.createdAt && ` · ${formatDate(diff.data.targetVersion.createdAt, true)}`}
              </div>
            </div>

            {/* Diff body */}
            {visibleLines.length === 0 ? (
              <EmptyState
                icon="check"
                title={onlyChanges ? "Không có đoạn văn bản nào khác biệt" : "Không có nội dung văn bản để hiển thị"}
                description={
                  onlyChanges
                    ? "Hai phiên bản có nội dung văn bản trích xuất giống hệt nhau."
                    : "Chưa trích xuất được văn bản từ hai phiên bản này."
                }
              />
            ) : mode === "unified" ? (
              <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-white font-mono text-[12px]">
                {visibleLines.map((ln, idx) =>
                  ln.op === "skip" ? (
                    <div key={idx} className="border-y border-slate-100 bg-slate-100/80 px-3 py-1 text-center font-sans text-[11px] text-slate-500">
                      ⋯ {ln.text} ⋯
                    </div>
                  ) : (
                    <div
                      key={idx}
                      className={cn(
                        "flex items-start border-b border-slate-100/70 leading-relaxed last:border-b-0",
                        ln.op === "add" && "bg-emerald-50 text-emerald-950",
                        ln.op === "remove" && "bg-red-50 text-red-950",
                        ln.op === "equal" && "text-slate-700",
                      )}
                    >
                      <span className="w-10 shrink-0 select-none border-r border-slate-200/60 px-1.5 py-1 text-right text-[11px] text-slate-400">
                        {ln.oldLine ?? ""}
                      </span>
                      <span className="w-10 shrink-0 select-none border-r border-slate-200/60 px-1.5 py-1 text-right text-[11px] text-slate-400">
                        {ln.newLine ?? ""}
                      </span>
                      <span
                        className={cn(
                          "w-6 shrink-0 select-none py-1 text-center font-bold",
                          ln.op === "add" && "text-emerald-700",
                          ln.op === "remove" && "text-red-700",
                          ln.op === "equal" && "text-slate-300",
                        )}
                      >
                        {ln.op === "add" ? "+" : ln.op === "remove" ? "-" : " "}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words px-2 py-1">
                        {ln.text}
                      </span>
                    </div>
                  ),
                )}
              </div>
            ) : (
              <div className="max-h-[420px] overflow-auto rounded-xl border border-slate-200 bg-white font-mono text-[12px]">
                <div className="min-w-[600px]">
                  <div className="sticky top-0 z-10 grid grid-cols-2 border-b border-slate-200 bg-slate-100 font-sans text-[11px] font-semibold text-slate-600">
                  <div className="border-r border-slate-200 px-3 py-1.5">
                    Phiên bản v{diff.data.baseVersion.versionNumber} (Cũ)
                  </div>
                  <div className="px-3 py-1.5">
                    Phiên bản v{diff.data.targetVersion.versionNumber} (Mới)
                  </div>
                </div>
                {splitRows.map((row, idx) =>
                  row.kind === "skip" ? (
                    <div key={idx} className="border-y border-slate-100 bg-slate-100/80 px-3 py-1 text-center font-sans text-[11px] text-slate-500">
                      ⋯ {row.text} ⋯
                    </div>
                  ) : (
                    <div key={idx} className="grid grid-cols-2 border-b border-slate-100/80 last:border-b-0">
                      {/* Cột trái (Cũ) */}
                      <div
                        className={cn(
                          "flex min-w-0 items-start border-r border-slate-200/80",
                          row.left?.op === "remove" && "bg-red-50 text-red-950",
                          !row.left && "bg-slate-50/70",
                          row.left?.op === "equal" && "text-slate-700",
                        )}
                      >
                        <span className="w-9 shrink-0 select-none border-r border-slate-200/50 px-1.5 py-1 text-right text-[11px] text-slate-400">
                          {row.left?.oldLine ?? ""}
                        </span>
                        <span className="w-5 shrink-0 select-none py-1 text-center font-bold text-red-600">
                          {row.left?.op === "remove" ? "-" : ""}
                        </span>
                        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words px-2 py-1">
                          {row.left?.text ?? ""}
                        </span>
                      </div>

                      {/* Cột phải (Mới) */}
                      <div
                        className={cn(
                          "flex min-w-0 items-start",
                          row.right?.op === "add" && "bg-emerald-50 text-emerald-950",
                          !row.right && "bg-slate-50/70",
                          row.right?.op === "equal" && "text-slate-700",
                        )}
                      >
                        <span className="w-9 shrink-0 select-none border-r border-slate-200/50 px-1.5 py-1 text-right text-[11px] text-slate-400">
                          {row.right?.newLine ?? ""}
                        </span>
                        <span className="w-5 shrink-0 select-none py-1 text-center font-bold text-emerald-600">
                          {row.right?.op === "add" ? "+" : ""}
                        </span>
                        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words px-2 py-1">
                          {row.right?.text ?? ""}
                        </span>
                      </div>
                    </div>
                  ),
                )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
