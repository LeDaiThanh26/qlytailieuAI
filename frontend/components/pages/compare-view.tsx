"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn, errMsg, formatBytes, saveBlob } from "@/lib/utils";
import type { CompareStatus, DocumentCompareResult, DocumentItem } from "@/lib/types";
import { useDriveUI } from "../drive/drive-ui";
import { FileIcon, kindInfo } from "../drive/file-bits";
import { Icon } from "../icons";
import { Badge, Button, EmptyState, ErrorBox, Loading, inputCls, useToast } from "../ui";
import { PageHeader } from "./page-header";

const STATUS_BADGE: Record<CompareStatus, { label: string; tone: "green" | "yellow" | "blue" | "purple" }> = {
  SAME: { label: "Giống nhau", tone: "green" },
  DIFF: { label: "Khác nhau", tone: "yellow" },
  ONLY_A: { label: "Chỉ có ở A", tone: "blue" },
  ONLY_B: { label: "Chỉ có ở B", tone: "purple" },
};

export function CompareView() {
  const params = useSearchParams();
  const router = useRouter();
  const ui = useDriveUI();
  const toast = useToast();

  const paramA = params.get("a") ?? "";
  const paramB = params.get("b") ?? "";

  const owned = useAsync(() => api.documents.list({ size: 500 }), [], ["documents"]);
  const shared = useAsync(() => api.shares.sharedWithMe(), [], ["shares"]);

  const docs = useMemo(() => {
    const map = new Map<string, DocumentItem>();
    for (const d of [...(owned.data?.content ?? []), ...(shared.data ?? [])]) {
      if (d.processingStatus === "COMPLETED" && d.reviewStatus !== "PENDING" && d.reviewStatus !== "REJECTED") {
        map.set(d.id, d);
      }
    }
    return Array.from(map.values());
  }, [owned.data, shared.data]);

  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);

  const [docAId, setDocAId] = useState(paramA);
  const [docBId, setDocBId] = useState(paramB);
  const [focus, setFocus] = useState("");
  const [result, setResult] = useState<DocumentCompareResult | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"ALL" | CompareStatus>("ALL");
  const autoRanKey = useRef("");

  useEffect(() => {
    if (paramA) setDocAId(paramA);
    if (paramB) setDocBId(paramB);
  }, [paramA, paramB]);

  const runCompare = useCallback(
    async (aId: string, bId: string, focusText?: string) => {
      if (!aId || !bId) {
        toast("Vui lòng chọn đủ 2 tài liệu để so sánh", "error");
        return;
      }
      if (aId === bId) {
        toast("Vui lòng chọn 2 tài liệu khác nhau", "error");
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const res = await api.processing.compare(aId, bId, focusText);
        setResult(res);
        setStatusFilter("ALL");
      } catch (e) {
        const err = e instanceof Error ? e : new Error(errMsg(e));
        setError(err);
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );

  // Nếu mở từ Drive với ?a=...&b=... thì tự động đối chiếu ngay khi danh sách đã sẵn sàng
  useEffect(() => {
    if (!paramA || !paramB || paramA === paramB) return;
    if (!docs.length) return;
    const key = `${paramA}::${paramB}`;
    if (autoRanKey.current === key) return;
    if (docById.has(paramA) && docById.has(paramB)) {
      autoRanKey.current = key;
      runCompare(paramA, paramB);
    }
  }, [paramA, paramB, docs.length, docById, runCompare]);

  const docA = docAId ? docById.get(docAId) : undefined;
  const docB = docBId ? docById.get(docBId) : undefined;

  const filteredCriteria = useMemo(() => {
    const list = result?.criteriaTable ?? [];
    if (statusFilter === "ALL") return list;
    return list.filter((c) => c.status === statusFilter);
  }, [result, statusFilter]);

  const exportMarkdown = () => {
    if (!result) return;
    const lines: string[] = [
      `# So sánh tài liệu: ${result.docATitle} vs ${result.docBTitle}`,
      "",
      `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`,
      "",
      "## 1. Tổng quan",
      result.overview,
      "",
      "## 2. Bảng đối chiếu chi tiết",
      `| Tiêu chí | ${result.docATitle} | ${result.docBTitle} | Trạng thái | Nhận xét |`,
      "| --- | --- | --- | --- | --- |",
      ...result.criteriaTable.map(
        (c) =>
          `| ${c.criterion.replace(/\|/g, "/")} | ${c.docAValue.replace(/\|/g, "/")} | ${c.docBValue.replace(/\|/g, "/")} | ${STATUS_BADGE[c.status]?.label ?? c.status} | ${c.difference.replace(/\|/g, "/")} |`,
      ),
      "",
      "## 3. Điểm tương đồng",
      ...(result.similarities.length ? result.similarities.map((s) => `- ${s}`) : ["- Không có"]),
      "",
      "## 4. Điểm khác biệt nổi bật",
      ...(result.keyDifferences.length ? result.keyDifferences.map((d) => `- ${d}`) : ["- Không có"]),
      "",
      "## 5. Kết luận & Khuyến nghị",
      result.recommendation || "—",
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    saveBlob(blob, `so-sanh-${result.docAId}-${result.docBId}.md`);
    toast("Đã xuất báo cáo so sánh (.md)");
  };

  return (
    <div>
      <PageHeader
        icon="layers"
        title="So sánh 2 tài liệu song song"
        description="Chọn hai tài liệu đã xử lý AI để đối chiếu điểm giống, điểm khác, tiêu chí chi tiết và nhận khuyến nghị tự động."
      />

      <div className="space-y-6 px-4 pb-10 sm:px-5">
        {owned.error ? (
          <ErrorBox error={owned.error} onRetry={owned.reload} />
        ) : !owned.data ? (
          <Loading label="Đang tải danh sách tài liệu..." />
        ) : docs.length < 2 ? (
          <EmptyState
            icon="layers"
            title="Cần ít nhất 2 tài liệu đã xử lý xong"
            description="Hãy tải lên và chờ AI trích xuất xong ít nhất 2 tài liệu trước khi thực hiện so sánh song song."
          />
        ) : (
          <>
            {/* Khung chọn 2 tài liệu */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
              <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr]">
                {/* Tài liệu A */}
                <DocSelectorCard
                  label="Tài liệu A"
                  tone="blue"
                  selectedId={docAId}
                  otherId={docBId}
                  docs={docs}
                  selectedDoc={docA}
                  onChange={(val) => {
                    setDocAId(val);
                    setResult(null);
                  }}
                  onPreview={(d) => ui.preview(d)}
                />

                {/* Nút hoán đổi A <-> B */}
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    title="Hoán đổi tài liệu A và B"
                    onClick={() => {
                      setDocAId(docBId);
                      setDocBId(docAId);
                      setResult(null);
                    }}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  >
                    <Icon name="refresh" size={16} />
                  </button>
                </div>

                {/* Tài liệu B */}
                <DocSelectorCard
                  label="Tài liệu B"
                  tone="purple"
                  selectedId={docBId}
                  otherId={docAId}
                  docs={docs}
                  selectedDoc={docB}
                  onChange={(val) => {
                    setDocBId(val);
                    setResult(null);
                  }}
                  onPreview={(d) => ui.preview(d)}
                />
              </div>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  className={cn(inputCls, "flex-1 bg-white")}
                  value={focus}
                  onChange={(e) => setFocus(e.target.value)}
                  placeholder="Trọng tâm so sánh (không bắt buộc, VD: giá cả, thời hạn, điều khoản, tính năng...)"
                />
                <Button
                  variant="primary"
                  icon="sparkles"
                  loading={busy}
                  disabled={!docAId || !docBId || docAId === docBId}
                  onClick={() => runCompare(docAId, docBId, focus)}
                >
                  So sánh bằng AI
                </Button>
              </div>
            </div>

            {error && <ErrorBox error={error} onRetry={() => runCompare(docAId, docBId, focus)} />}

            {busy && <Loading label="AI đang đọc và đối chiếu song song 2 tài liệu..." />}

            {result && !busy && (
              <div className="space-y-5">
                {/* Thanh hành động kết quả */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700">
                      <Icon name="sparkles" size={14} /> Tổng quan đối chiếu
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-slate-800">{result.overview}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button size="sm" icon="download" onClick={exportMarkdown}>
                      Xuất báo cáo (.md)
                    </Button>
                    <Button
                      size="sm"
                      variant="soft"
                      icon="message"
                      onClick={() =>
                        router.push(`/chat?doc=${encodeURIComponent(`${result.docAId},${result.docBId}`)}`)
                      }
                    >
                      Hỏi AI sâu hơn
                    </Button>
                  </div>
                </div>

                {/* Bảng đối chiếu tiêu chí song song */}
                <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Bảng đối chiếu theo tiêu chí ({filteredCriteria.length})
                    </h2>
                    <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-xs">
                      {(
                        [
                          ["ALL", "Tất cả"],
                          ["DIFF", "Khác nhau"],
                          ["SAME", "Giống nhau"],
                          ["ONLY_A", "Chỉ ở A"],
                          ["ONLY_B", "Chỉ ở B"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setStatusFilter(val)}
                          className={cn(
                            "rounded-md px-2.5 py-1 font-medium",
                            statusFilter === val ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {filteredCriteria.length === 0 ? (
                    <p className="px-4 py-8 text-center text-sm text-slate-400">Không có tiêu chí nào thuộc nhóm lọc này.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] text-sm">
                        <thead className="bg-slate-50 text-left text-xs text-slate-500">
                          <tr>
                            <th className="w-48 px-4 py-2.5 font-semibold">Tiêu chí</th>
                            <th className="px-4 py-2.5 font-semibold text-blue-700">{result.docATitle} (A)</th>
                            <th className="px-4 py-2.5 font-semibold text-violet-700">{result.docBTitle} (B)</th>
                            <th className="w-56 px-4 py-2.5 font-semibold">Đánh giá</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 align-top">
                          {filteredCriteria.map((row, idx) => {
                            const badge = STATUS_BADGE[row.status] ?? STATUS_BADGE.DIFF;
                            return (
                              <tr key={`${row.criterion}-${idx}`} className="hover:bg-slate-50/70">
                                <td className="px-4 py-3 font-medium text-slate-900">{row.criterion}</td>
                                <td className="px-4 py-3 text-[13px] leading-relaxed text-slate-700 bg-blue-50/20">
                                  {row.docAValue}
                                </td>
                                <td className="px-4 py-3 text-[13px] leading-relaxed text-slate-700 bg-violet-50/20">
                                  {row.docBValue}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-600">
                                  <Badge tone={badge.tone} className="mb-1.5">
                                    {badge.label}
                                  </Badge>
                                  {row.difference && <p className="leading-relaxed">{row.difference}</p>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Điểm giống & Điểm khác nổi bật */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                      <Icon name="check" size={16} className="text-emerald-600" />
                      Điểm tương đồng
                    </h3>
                    {result.similarities.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-400">Không ghi nhận điểm tương đồng đáng kể.</p>
                    ) : (
                      <ul className="mt-3 list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-slate-700">
                        {result.similarities.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-800">
                      <Icon name="alert" size={16} className="text-amber-600" />
                      Điểm khác biệt nổi bật
                    </h3>
                    {result.keyDifferences.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-400">Không ghi nhận điểm khác biệt đáng kể.</p>
                    ) : (
                      <ul className="mt-3 list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-slate-700">
                        {result.keyDifferences.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Khuyến nghị */}
                {result.recommendation && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                      <Icon name="shield" size={16} className="text-emerald-600" />
                      Kết luận & Khuyến nghị
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-emerald-950">{result.recommendation}</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function DocSelectorCard({
  label,
  tone,
  selectedId,
  otherId,
  docs,
  selectedDoc,
  onChange,
  onPreview,
}: {
  label: string;
  tone: "blue" | "purple";
  selectedId: string;
  otherId: string;
  docs: DocumentItem[];
  selectedDoc?: DocumentItem;
  onChange: (id: string) => void;
  onPreview: (d: DocumentItem) => void;
}) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <Badge tone={tone}>{label}</Badge>
          {selectedDoc && (
            <button
              type="button"
              onClick={() => onPreview(selectedDoc)}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
            >
              <Icon name="eye" size={13} /> Xem trước
            </button>
          )}
        </div>
        <select
          aria-label={label}
          className={inputCls}
          value={selectedId}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">-- Chọn {label.toLowerCase()} --</option>
          {docs.map((d) => (
            <option key={d.id} value={d.id} disabled={d.id === otherId}>
              {d.title} ({kindInfo(d).label} · {formatBytes(d.size)})
            </option>
          ))}
        </select>
      </div>
      {selectedDoc && (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
          <FileIcon doc={selectedDoc} size={15} />
          <span className="truncate font-medium text-slate-800">{selectedDoc.fileName}</span>
          <span className="ml-auto shrink-0 text-slate-400">{formatBytes(selectedDoc.size)}</span>
        </div>
      )}
    </div>
  );
}
