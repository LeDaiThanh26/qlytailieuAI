"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { FORMAT_OPTIONS, cn, errMsg, flattenFolders } from "@/lib/utils";
import type { SemanticHit } from "@/lib/types";
import { Icon } from "../icons";
import { Button, EmptyState, ErrorBox, Loading, inputCls, useToast } from "../ui";
import { DocTable } from "../drive/doc-views";
import { useDriveUI } from "../drive/drive-ui";
import { FileIcon } from "../drive/file-bits";
import { PageHeader } from "./page-header";

type Mode = "semantic" | "keyword";

function foldVi(text: string): string {
  return text
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function expandHighlightTerms(query: string): string[] {
  const base = (query ?? "")
    .split(/\s+/)
    .map((w) => foldVi(w.trim()))
    .filter((w) => w.length >= 2);
  return Array.from(new Set(base)).sort((a, b) => b.length - a.length);
}

export function Highlight({ text, query }: { text?: string; query: string }) {
  const safeText = text ?? "";
  const terms = expandHighlightTerms(query);
  if (!terms.length || !safeText) return <>{safeText}</>;

  // Khớp không phân biệt dấu theo ranh giới từ để không tô nhầm "it" bên trong "attribute"
  const foldedChars: string[] = [];
  const origIdxMap: number[] = [];
  for (let i = 0; i < safeText.length; i++) {
    const f = foldVi(safeText[i]);
    for (let k = 0; k < f.length; k++) {
      foldedChars.push(f[k]);
      origIdxMap.push(i);
    }
  }
  const foldedText = foldedChars.join("");
  const escaped = terms.map((t) => {
    const safe = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return t.length >= 5 && !t.includes(" ") ? `${safe}[\\p{L}\\p{N}]{0,4}` : safe;
  });
  const re = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped.join("|")})(?=$|[^\\p{L}\\p{N}_])`, "giu");

  const ranges: [number, number][] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(foldedText)) !== null) {
    const startFolded = m.index + m[1].length;
    const endFolded = startFolded + m[2].length;
    const origStart = origIdxMap[startFolded];
    const origEnd = (origIdxMap[endFolded - 1] ?? origStart) + 1;
    ranges.push([origStart, origEnd]);
  }
  if (!ranges.length) return <>{safeText}</>;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([s, e], idx) => {
    if (s < cursor) return;
    if (s > cursor) parts.push(<span key={`t-${idx}`}>{safeText.slice(cursor, s)}</span>);
    parts.push(<mark key={`m-${idx}`}>{safeText.slice(s, e)}</mark>);
    cursor = e;
  });
  if (cursor < safeText.length) parts.push(<span key="tail">{safeText.slice(cursor)}</span>);
  return <>{parts}</>;
}

const DEFAULT_EXAMPLES = ["danh sách sinh viên thực tập", "báo cáo tài chính", "nội dung slide trình chiếu", "kiến trúc hệ thống RAG"];

export function SearchView() {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get("q") ?? "";
  const mode: Mode = params.get("mode") === "keyword" ? "keyword" : "semantic";
  const [input, setInput] = useState(q);
  const [folderId, setFolderId] = useState("");
  const [format, setFormat] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => setInput(q), [q]);
  useEffect(() => setPage(0), [q, folderId, format, categoryId, mode]);

  const go = (nq: string, nm: Mode = mode) => router.push(`/search?q=${encodeURIComponent(nq)}&mode=${nm}`);
  const tree = useAsync(() => api.folders.list(), [], ["folders"]);
  const cats = useAsync(() => api.categories.list(), [], ["categories"]);

  const keyword = useAsync(
    () => api.search.documents({ q, folderId: folderId || undefined, format: format || undefined, categoryId: categoryId || undefined, page, size: 15 }),
    [q, folderId, format, categoryId, mode, page],
    ["documents"],
    { enabled: mode === "keyword" && !!q },
  );
  const semantic = useAsync(
    () => api.search.semantic({ query: q, folderId: folderId || null, format: format || undefined, categoryId: categoryId || null, topK: 30 }),
    [q, folderId, format, categoryId, mode],
    [],
    { enabled: mode === "semantic" && !!q },
  );
  const groupedSemantic = useMemo(() => groupHitsByDocument(semantic.data ?? [], q), [semantic.data, q]);

  return (
    <div>
      <PageHeader icon="search" title="Tìm kiếm thông minh" description="Tìm theo tên/metadata hoặc tìm kiếm ngữ nghĩa theo nội dung – kết quả chỉ gồm tài liệu bạn có quyền truy cập." />
      <div className="px-4 pb-10 sm:px-5">
        <form
          className="flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) go(input.trim());
          }}
        >
          <div className="relative flex-1">
            <Icon name={mode === "semantic" ? "sparkles" : "search"} className={cn("absolute left-3.5 top-1/2 -translate-y-1/2", mode === "semantic" ? "text-brand-600" : "text-slate-400")} />
            <input
              autoFocus
              className={cn(inputCls, "h-12 pl-11 text-[15px]")}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={mode === "semantic" ? "Mô tả điều bạn cần tìm bằng ngôn ngữ tự nhiên..." : "Nhập tên tài liệu, tên tệp, danh mục..."}
            />
          </div>
          <Button type="submit" variant="primary" className="h-12 px-6">
            Tìm kiếm
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1 text-[13px]">
            {(["semantic", "keyword"] as const).map((m) => (
              <button
                key={m}
                onClick={() => (q ? go(q, m) : router.push(`/search?mode=${m}`))}
                className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium", mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}
              >
                <Icon name={m === "semantic" ? "sparkles" : "fileText"} size={14} />
                {m === "semantic" ? "Ngữ nghĩa (AI)" : "Tên & metadata"}
              </button>
            ))}
          </div>
          <select aria-label="Thư mục" className="h-9 max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px]" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
            <option value="">Mọi thư mục</option>
            {flattenFolders(tree.data ?? []).map((f) => (
              <option key={f.id} value={f.id}>
                {"\u00a0\u00a0".repeat(f.depth)}
                {f.name}
              </option>
            ))}
          </select>
          <select aria-label="Định dạng" className="h-9 max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px]" value={format} onChange={(e) => setFormat(e.target.value)}>
            {FORMAT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {(cats.data?.length ?? 0) > 0 && (
            <select aria-label="Danh mục" className="h-9 max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px]" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Mọi danh mục</option>
              {cats.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.parentId ? "— " : ""}
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {(folderId || format || categoryId) && (
            <button
              type="button"
              onClick={() => {
                setFolderId("");
                setFormat("");
                setCategoryId("");
              }}
              className="h-9 rounded-lg px-2.5 text-[13px] font-medium text-brand-700 hover:bg-brand-50"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="mt-6">
          {!q ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <p className="mb-3 text-sm font-medium text-slate-700">Thử tìm kiếm:</p>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_EXAMPLES.map((ex) => (
                  <button key={ex} onClick={() => go(ex, "semantic")} className="rounded-full bg-white px-3.5 py-1.5 text-sm text-slate-700 shadow-sm ring-1 ring-slate-200 hover:ring-brand-300">
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          ) : mode === "keyword" ? (
            keyword.error ? (
              <ErrorBox error={keyword.error} onRetry={keyword.reload} />
            ) : keyword.loading && !keyword.data ? (
              <Loading label="Đang tìm..." />
            ) : !keyword.data?.content.length ? (
              <EmptyState icon="search" title={`Không tìm thấy tài liệu cho “${q}”`} description="Thử tìm kiếm ngữ nghĩa để tìm theo nội dung bên trong tài liệu." action={<Button icon="sparkles" variant="soft" onClick={() => go(q, "semantic")}>Tìm theo ngữ nghĩa</Button>} />
            ) : (
              <>
                <p className="mb-3 text-sm text-slate-500">{keyword.data.totalElements} kết quả</p>
                <DocTable docs={keyword.data.content} />
                {keyword.data.totalPages > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span>
                      Trang {keyword.data.page + 1} / {keyword.data.totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={keyword.data.page <= 0 || keyword.loading}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                      >
                        Trang trước
                      </Button>
                      <Button
                        size="sm"
                        disabled={keyword.data.page + 1 >= keyword.data.totalPages || keyword.loading}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Trang sau
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )
          ) : semantic.error ? (
            <ErrorBox error={semantic.error} onRetry={semantic.reload} />
          ) : semantic.loading ? (
            <Loading label="Đang truy xuất vector và kiểm tra quyền truy cập..." />
          ) : !groupedSemantic.length ? (
            <EmptyState icon="sparkles" title="Không tìm thấy tài liệu nào phù hợp" description="Hãy thử diễn đạt khác, hoặc kiểm tra tài liệu đã được AI xử lý xong chưa." />
          ) : (
            <>
              <p className="mb-3 text-sm text-slate-500">{groupedSemantic.length} tài liệu liên quan nhất</p>
              <ul className="space-y-3">
                {groupedSemantic.map((g) => (
                  <SemanticResult key={g.bestHit.documentId} hit={g.bestHit} matchCount={g.matchCount} q={q} />
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function cleanSnippet(raw: string | undefined, query: string): string {
  if (!raw) return "";
  // Loại bỏ ký tự Markdown thô (**đậm**, ### tiêu đề, | bảng |) để trích dẫn gọn gàng
  const cleaned = raw
    .replace(/#{1,6}\s*/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\|/g, " ")
    .replace(/-{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= 180) return cleaned;

  const words = expandHighlightTerms(query);
  const foldedCleaned = foldVi(cleaned);
  let matchIdx = -1;
  for (const w of words) {
    const idx = foldedCleaned.indexOf(w);
    if (idx !== -1 && (matchIdx === -1 || idx < matchIdx)) matchIdx = idx;
  }

  if (matchIdx === -1) return `${cleaned.slice(0, 177).trim()}...`;
  const start = Math.max(0, matchIdx - 50);
  const end = Math.min(cleaned.length, start + 180);
  return `${start > 0 ? "..." : ""}${cleaned.slice(start, end).trim()}${end < cleaned.length ? "..." : ""}`;
}

function groupHitsByDocument(hits: SemanticHit[], query: string): { bestHit: SemanticHit; matchCount: number }[] {
  const words = expandHighlightTerms(query);
  const byDoc = new Map<string, { bestHit: SemanticHit; bestRank: number; matchCount: number }>();

  for (const hit of hits) {
    const snippetFolded = foldVi(hit.snippet ?? "");
    const keywordBonus = words.filter((w) => snippetFolded.includes(w)).length * 0.01;
    const rank = (hit.score ?? 0) + keywordBonus;
    const existing = byDoc.get(hit.documentId);
    if (!existing) {
      byDoc.set(hit.documentId, { bestHit: hit, bestRank: rank, matchCount: 1 });
    } else {
      existing.matchCount += 1;
      if (rank > existing.bestRank) {
        existing.bestHit = hit;
        existing.bestRank = rank;
      }
    }
  }

  return Array.from(byDoc.values())
    .sort((a, b) => (b.bestHit.score ?? 0) - (a.bestHit.score ?? 0) || b.bestRank - a.bestRank)
    .map(({ bestHit, matchCount }) => ({ bestHit, matchCount }));
}

function SemanticResult({ hit, matchCount, q }: { hit: SemanticHit; matchCount: number; q: string }) {
  const ui = useDriveUI();
  const toast = useToast();
  const title = hit.documentTitle || "Tài liệu liên quan";
  const ext = title.includes(".") ? title.split(".").pop() ?? "" : "";
  const summary = cleanSnippet(hit.snippet, q);
  const pct = Math.round((hit.score ?? 0.8) * 100);

  const withDoc = async (fn: (d: Awaited<ReturnType<typeof api.documents.get>>) => void) => {
    try {
      fn(await api.documents.get(hit.documentId));
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  return (
    <li className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition hover:shadow-md hover:ring-slate-300">
      <div className="flex items-start gap-3">
        <FileIcon doc={{ format: ext, mimeType: "" }} size={18} boxed className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button className="truncate text-left font-medium text-slate-900 hover:text-brand-700 hover:underline" onClick={() => ui.openDetails(hit.documentId)}>
              {title}
            </button>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              {matchCount > 1 && <span>{matchCount} vị trí phù hợp</span>}
              <span className="flex items-center gap-1.5">
                Độ phù hợp
                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
                </span>
                <span className="font-medium text-slate-700">{pct}%</span>
              </span>
            </div>
          </div>
          {hit.categories && hit.categories.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {hit.categories.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                  <Icon name="tag" size={11} />
                  {c.name}
                </span>
              ))}
            </div>
          )}
          {summary && (
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600">
              <Highlight text={summary} query={q} />
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              icon="eye"
              onClick={() =>
                withDoc((d) =>
                  ui.preview(d, {
                    page: hit.page > 0 ? hit.page : undefined,
                    snippet: hit.snippet,
                    chunkId: hit.chunkId,
                  }),
                )
              }
            >
              Xem tài liệu
            </Button>
            <Button size="sm" icon="sparkles" variant="soft" onClick={() => withDoc(ui.askAI)}>
              Hỏi AI
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}
