"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { cn } from "@/lib/utils";
import { Icon } from "../icons";

function colLetter(index: number): string {
  let n = index + 1;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

interface MergeMeta {
  rowSpan: number;
  colSpan: number;
}

function extractExcelSearchPhrases(snippet?: string): string[] {
  if (!snippet) return [];
  const cleaned = snippet
    .replace(/^###\s*Bảng:.*$/gm, "")
    .replace(/\|(?:\s*-+\s*\|)+/g, "")
    .replace(/\.{3}$/, "");
  const parts = cleaned
    .split(/[|\n]+/)
    .map((s) => s.replace(/\*\*/g, "").replace(/`/g, "").trim())
    .filter((s) => s.length >= 4 && !/^-+$/.test(s));
  const unique = Array.from(new Set(parts)).sort((a, b) => b.length - a.length);
  if (unique.length > 0) return unique.slice(0, 12);
  return cleaned
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4)
    .slice(0, 8);
}

function extractFocusTerms(focusText?: string): string[] {
  if (!focusText) return [];
  const body = focusText.split(/nguồn gốc\s*:/i)[0] ?? focusText;
  const bolded = Array.from(body.matchAll(/\*\*([^*]{3,60})\*\*/g)).map((m) => m[1].trim());
  const quoted = Array.from(body.matchAll(/["“`]([^"”`]{3,60})["”`]/g)).map((m) => m[1].trim());
  const combined = [...bolded, ...quoted]
    .map((s) => s.replace(/[:.,;!?]+$/, "").trim())
    .filter((s) => s.length >= 3 && !/^(tên|mã|công ty|sinh viên|địa chỉ|số|bảng|mục)$/i.test(s));
  return Array.from(new Set(combined)).slice(0, 10);
}

/** Hiển thị bảng tính Excel/CSV giữ nguyên cột, độ rộng cột, ô gộp và chuyển tab sheet */
export function ExcelPreview({
  buffer,
  initialSheet,
  highlightSnippet,
  focusText,
  jumpKey,
}: {
  buffer: ArrayBuffer;
  initialSheet?: string;
  highlightSnippet?: string;
  focusText?: string;
  jumpKey?: number;
}) {
  const workbook = useMemo(() => XLSX.read(buffer, { type: "array" }), [buffer]);
  const sheetNames = workbook.SheetNames;
  const phrases = useMemo(() => extractExcelSearchPhrases(highlightSnippet), [highlightSnippet]);
  const focusTerms = useMemo(() => extractFocusTerms(focusText), [focusText]);

  const resolvedInitialSheet = useMemo(() => {
    if (!sheetNames.length) return "";
    if (initialSheet) {
      const exact = sheetNames.find((n) => n.toLowerCase() === initialSheet.trim().toLowerCase());
      if (exact) return exact;
    }
    if (phrases.length) {
      let bestSheet = sheetNames[0];
      let bestScore = 0;
      for (const name of sheetNames) {
        const ws = workbook.Sheets[name];
        if (!ws) continue;
        const rows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(ws, { header: 1, defval: "", raw: false }).slice(0, 500);
        let sheetBest = 0;
        for (const r of rows) {
          const line = r.map((c) => String(c ?? "")).join(" ").toLowerCase();
          let score = 0;
          for (const p of phrases) {
            if (line.includes(p.toLowerCase())) score += 1;
          }
          if (score > sheetBest) sheetBest = score;
        }
        if (sheetBest > bestScore) {
          bestScore = sheetBest;
          bestSheet = name;
        }
      }
      return bestSheet;
    }
    return sheetNames[0];
  }, [workbook, sheetNames, initialSheet, phrases]);

  const [activeSheet, setActiveSheet] = useState<string>(resolvedInitialSheet);
  const [filter, setFilter] = useState("");
  const firstMatchRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    if (resolvedInitialSheet) setActiveSheet(resolvedInitialSheet);
  }, [resolvedInitialSheet]);

  const sheetData = useMemo(() => {
    const ws = workbook.Sheets[activeSheet];
    if (!ws) return null;

    const rawRows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(ws, {
      header: 1,
      defval: "",
      raw: false,
    });

    const maxCols = Math.min(
      60,
      rawRows.reduce((m, r) => Math.max(m, r.length), 0),
    );
    const maxRows = Math.min(500, rawRows.length);
    const rows = rawRows.slice(0, maxRows).map((r) => {
      const padded = r.slice(0, maxCols).map((c) => (c === null || c === undefined ? "" : String(c)));
      while (padded.length < maxCols) padded.push("");
      return padded;
    });

    const colMeta = (ws["!cols"] ?? []) as { wpx?: number; wch?: number }[];
    const colWidths = Array.from({ length: maxCols }, (_, idx) => {
      const info = colMeta[idx];
      const rawPx = info?.wpx ?? (info?.wch ? info.wch * 7.5 : 150);
      return Math.max(90, Math.min(360, Math.round(rawPx)));
    });

    const mergeStart = new Map<string, MergeMeta>();
    const mergeCovered = new Set<string>();
    const merges = (ws["!merges"] ?? []) as XLSX.Range[];
    for (const m of merges) {
      if (m.s.r >= maxRows || m.s.c >= maxCols) continue;
      const rSpan = Math.min(m.e.r, maxRows - 1) - m.s.r + 1;
      const cSpan = Math.min(m.e.c, maxCols - 1) - m.s.c + 1;
      if (rSpan > 1 || cSpan > 1) {
        mergeStart.set(`${m.s.r}:${m.s.c}`, { rowSpan: rSpan, colSpan: cSpan });
        for (let r = m.s.r; r < m.s.r + rSpan; r++) {
          for (let c = m.s.c; c < m.s.c + cSpan; c++) {
            if (r !== m.s.r || c !== m.s.c) mergeCovered.add(`${r}:${c}`);
          }
        }
      }
    }

    return { rows, colWidths, maxCols, totalRows: rawRows.length, mergeStart, mergeCovered };
  }, [workbook, activeSheet]);

  const query = filter.trim().toLowerCase();
  const matchedRows = useMemo(() => {
    const scores = new Map<number, number>();
    if (!sheetData || !phrases.length) return { topRows: new Set<number>(), firstRow: null as number | null };
    let maxScore = 0;
    for (let rIdx = 0; rIdx < sheetData.rows.length; rIdx++) {
      const joined = sheetData.rows[rIdx].join(" ").toLowerCase();
      let snippetHits = 0;
      for (const p of phrases) {
        if (joined.includes(p.toLowerCase())) snippetHits += 1;
      }
      if (snippetHits === 0) continue;

      let focusHits = 0;
      for (const ft of focusTerms) {
        if (joined.includes(ft.toLowerCase())) focusHits += 1;
      }
      const score = snippetHits + focusHits * 4;
      scores.set(rIdx, score);
      if (score > maxScore) maxScore = score;
    }
    const threshold = Math.max(1, maxScore >= 4 ? maxScore - 1 : maxScore >= 2 ? maxScore - 1 : maxScore);
    const topRows = new Set<number>();
    let firstRow: number | null = null;
    for (const [rIdx, score] of scores.entries()) {
      if (score >= threshold) {
        topRows.add(rIdx);
        if (firstRow === null || rIdx < firstRow) firstRow = rIdx;
      }
    }
    return { topRows, firstRow };
  }, [sheetData, phrases, focusTerms]);

  useEffect(() => {
    if (matchedRows.firstRow === null) return;
    const t = setTimeout(() => {
      firstMatchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(t);
  }, [matchedRows.firstRow, activeSheet, jumpKey]);

  const visibleRowIndices = useMemo(() => {
    if (!sheetData) return [];
    if (!query) return sheetData.rows.map((_, idx) => idx);
    return sheetData.rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row, idx }) => idx === 0 || row.some((cell) => cell.toLowerCase().includes(query)))
      .map(({ idx }) => idx);
  }, [sheetData, query]);

  if (!sheetNames.length || !sheetData) {
    return <div className="m-auto text-sm text-slate-500">Bảng tính không có dữ liệu.</div>;
  }

  return (
    <div className="m-3 flex w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Thanh công cụ lọc nhanh */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="font-medium text-slate-800">{activeSheet}</span>
          <span>·</span>
          <span>
            {sheetData.totalRows} dòng × {sheetData.maxCols} cột
          </span>
          {sheetData.totalRows > 500 && <span className="text-amber-600">(hiển thị 500 dòng đầu)</span>}
        </div>
        <div className="relative w-64 max-w-full">
          <Icon name="search" size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Lọc dòng trong sheet..."
            className="h-7 w-full rounded-md border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Bảng dữ liệu Excel cuộn 2 chiều */}
      <div className="min-h-0 flex-1 overflow-auto bg-white">
        {sheetData.maxCols === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Sheet này trống.</div>
        ) : (
          <table className="border-collapse text-left text-[12.5px] leading-snug text-slate-800">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100 text-[11px] font-semibold text-slate-500">
                <th className="sticky left-0 z-20 w-10 min-w-10 border border-slate-200 bg-slate-100 px-1.5 py-1 text-center" />
                {sheetData.colWidths.map((w, cIdx) => (
                  <th
                    key={cIdx}
                    style={{ minWidth: `${w}px`, maxWidth: `${w}px` }}
                    className="border border-slate-200 bg-slate-100 px-2 py-1 text-center font-medium"
                  >
                    {colLetter(cIdx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRowIndices.map((rIdx) => {
                const row = sheetData.rows[rIdx];
                const isHeaderRow = rIdx === 0;
                const isHighlighted = matchedRows.topRows.has(rIdx);
                const isFirstHit = matchedRows.firstRow === rIdx;
                return (
                  <tr
                    key={rIdx}
                    ref={isFirstHit ? firstMatchRef : undefined}
                    className={cn(
                      isHighlighted
                        ? "bg-amber-100/90 font-medium text-slate-950 ring-1 ring-inset ring-amber-300"
                        : isHeaderRow
                          ? "bg-emerald-50/70 font-semibold text-slate-900"
                          : "hover:bg-slate-50/80",
                    )}
                  >
                    <td
                      className={cn(
                        "sticky left-0 z-10 border border-slate-200 px-1.5 py-1.5 text-center text-[11px] font-medium",
                        isHighlighted ? "bg-amber-200/80 text-amber-900" : "bg-slate-50 text-slate-400",
                      )}
                    >
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => {
                      const key = `${rIdx}:${cIdx}`;
                      if (!query && sheetData.mergeCovered.has(key)) return null;
                      const span = !query ? sheetData.mergeStart.get(key) : undefined;
                      const w = sheetData.colWidths[cIdx];
                      return (
                        <td
                          key={cIdx}
                          rowSpan={span?.rowSpan}
                          colSpan={span?.colSpan}
                          style={{ minWidth: `${w}px`, maxWidth: `${span ? w * span.colSpan : w}px` }}
                          className="border border-slate-200 px-2.5 py-1.5 align-top whitespace-pre-wrap break-words"
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Thanh chuyển Sheet giống Excel */}
      <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-200 bg-slate-100 px-2 py-1.5">
        {sheetNames.map((name) => {
          const active = name === activeSheet;
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                setActiveSheet(name);
                setFilter("");
              }}
              className={cn(
                "shrink-0 rounded-md px-3 py-1 text-xs font-medium transition",
                active ? "bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-slate-200/70",
              )}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
