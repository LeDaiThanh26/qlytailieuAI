"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { cn, errMsg } from "@/lib/utils";
import type {
  CopilotAction,
  CopilotTurn,
  CrossSearchMatch,
  DocumentItem,
  PreviewCitation,
} from "@/lib/types";
import { Icon, Spinner } from "../icons";
import { Badge, Button, IconButton, useToast } from "../ui";

export type CopilotTriggerKind = "EXPLAIN" | "TRANSLATE" | "CROSS_SEARCH" | "ASK";

export interface SelectionPopoverState {
  text: string;
  rect: { left: number; top: number; bottom: number; width: number };
}

export interface CopilotTrigger {
  id: number;
  kind: CopilotTriggerKind;
  text: string;
}

interface CopilotEntry {
  id: string;
  kind: CopilotTriggerKind;
  promptLabel: string;
  selectedExcerpt: string;
  status: "loading" | "done" | "error";
  answer?: string;
  detectedLanguage?: string | null;
  targetLanguage?: string | null;
  suggestedFollowUps?: string[];
  crossHits?: CrossSearchMatch[];
  error?: string;
}

const LANG_LABEL: Record<string, string> = {
  vi: "Tiếng Việt",
  en: "Tiếng Anh",
  ja: "Tiếng Nhật",
  zh: "Tiếng Trung",
  ko: "Tiếng Hàn",
  fr: "Tiếng Pháp",
};

function renderInline(line: string) {
  return line.split(/(`[^`]+`)/g).map((seg, i) => {
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px] text-slate-800"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    return seg.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((part, j) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={`${i}-${j}`} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        return <em key={`${i}-${j}`}>{part.slice(1, -1)}</em>;
      }
      return <Fragment key={`${i}-${j}`}>{part}</Fragment>;
    });
  });
}

function CopilotMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = (key: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key} className="list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-slate-700">
        {bullets.map((b, idx) => (
          <li key={idx}>{renderInline(b)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  lines.forEach((rawLine, i) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushBullets(`b-${i}`);
      return;
    }
    const bulletMatch = rawLine.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      bullets.push(bulletMatch[1]);
      return;
    }
    flushBullets(`b-${i}`);

    if (trimmed.startsWith(">")) {
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="border-l-2 border-brand-300 bg-brand-50/40 px-2.5 py-1.5 text-[12.5px] italic text-slate-700"
        >
          {renderInline(trimmed.replace(/^>\s*/, ""))}
        </blockquote>,
      );
      return;
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <p key={`h-${i}`} className="pt-1 text-[13px] font-semibold text-slate-900">
          {renderInline(headingMatch[1])}
        </p>,
      );
      return;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[13px] leading-relaxed text-slate-700">
        {renderInline(trimmed)}
      </p>,
    );
  });
  flushBullets("b-end");

  return <div className="space-y-1.5">{blocks}</div>;
}

/** Thanh công cụ nổi ngay cạnh đoạn văn bản vừa bôi đen */
export function FloatingSelectionToolbar({
  selection,
  onAction,
}: {
  selection: SelectionPopoverState | null;
  onAction: (kind: CopilotTriggerKind) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted || !selection) return null;

  const toolbarWidth = Math.min(372, window.innerWidth - 24);
  const centerX = selection.rect.left + selection.rect.width / 2;
  const clampedLeft = Math.max(
    12,
    Math.min(window.innerWidth - toolbarWidth - 12, centerX - toolbarWidth / 2),
  );
  const placeBelow = selection.rect.top < 74;
  const top = placeBelow
    ? Math.min(window.innerHeight - 56, selection.rect.bottom + 8)
    : Math.max(12, selection.rect.top - 48);

  return createPortal(
    <div
      role="toolbar"
      aria-label="Trợ lý AI cho đoạn văn bản đã chọn"
      onMouseDown={(e) => {
        // Giữ nguyên vùng bôi đen khi bấm nút trên thanh nổi
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ left: clampedLeft, top }}
      className="fixed z-[70] flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-0.5 rounded-xl border border-slate-700/80 bg-slate-900/95 p-1 text-white shadow-2xl backdrop-blur-md animate-pop-in"
    >
      <button
        type="button"
        onClick={() => onAction("EXPLAIN")}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="sparkles" size={13} />
        Giải thích
      </button>
      <span className="h-4 w-px bg-white/15" />
      <button
        type="button"
        onClick={() => onAction("TRANSLATE")}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="globe" size={13} />
        Dịch
      </button>
      <span className="h-4 w-px bg-white/15" />
      <button
        type="button"
        onClick={() => onAction("CROSS_SEARCH")}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="search" size={13} />
        Tìm chéo
      </button>
      <span className="h-4 w-px bg-white/15" />
      <button
        type="button"
        onClick={() => onAction("ASK")}
        className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-500"
      >
        <Icon name="message" size={13} />
        Hỏi AI
      </button>
    </div>,
    document.body,
  );
}

/** Thanh trợ lý đọc tài liệu tại chỗ bên phải màn hình xem trước */
export function ReadingCopilotPanel({
  doc,
  selectedText,
  fallbackText,
  onClearSelection,
  onAttachText,
  trigger,
  onSwitchDocument,
  onClose,
}: {
  doc: DocumentItem;
  selectedText: string;
  fallbackText?: string;
  onClearSelection: () => void;
  onAttachText: (text: string) => void;
  trigger: CopilotTrigger | null;
  onSwitchDocument: (targetDoc: DocumentItem, citation?: PreviewCitation) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [entries, setEntries] = useState<CopilotEntry[]>([]);
  const [question, setQuestion] = useState("");
  const [targetLang, setTargetLang] = useState<"auto" | "vi" | "en" | "ja">("auto");
  const [manualPasteOpen, setManualPasteOpen] = useState(false);
  const [manualText, setManualText] = useState("");
  const [openingHitId, setOpeningHitId] = useState<string | null>(null);
  const lastTriggerId = useRef<number>(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);

  // Reset hội thoại khi chuyển sang tài liệu khác
  useEffect(() => {
    setEntries([]);
    setQuestion("");
    setManualPasteOpen(false);
    setManualText("");
  }, [doc.id]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries.length]);

  const buildHistory = (): CopilotTurn[] => {
    const turns: CopilotTurn[] = [];
    for (const item of entries.slice(-4)) {
      if (item.status !== "done" || !item.answer) continue;
      turns.push({ role: "USER", content: item.promptLabel });
      turns.push({ role: "ASSISTANT", content: item.answer });
    }
    return turns;
  };

  const runAction = async (
    kind: CopilotTriggerKind,
    textToAnalyze: string,
    customQuestion?: string,
    overrideLang?: "auto" | "vi" | "en" | "ja",
  ) => {
    const cleanText = textToAnalyze.trim();
    if (!cleanText) {
      toast("Hãy bôi đen hoặc dán một đoạn văn bản trước khi phân tích", "info");
      return;
    }

    const q = (customQuestion ?? "").trim();
    if (kind === "ASK" && !q) {
      inputRef.current?.focus();
      return;
    }

    const langChoice = overrideLang ?? targetLang;
    const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const promptLabel =
      kind === "EXPLAIN"
        ? "Giải thích dễ hiểu đoạn đã chọn"
        : kind === "TRANSLATE"
          ? `Dịch nhanh (${langChoice === "auto" ? "Tự nhận diện" : LANG_LABEL[langChoice] ?? langChoice})`
          : kind === "CROSS_SEARCH"
            ? "Tìm chéo trong các tài liệu khác"
            : q;

    setEntries((prev) => [
      ...prev,
      {
        id: entryId,
        kind,
        promptLabel,
        selectedExcerpt: cleanText,
        status: "loading",
      },
    ]);

    try {
      if (kind === "CROSS_SEARCH") {
        const crossRes = await api.processing.crossSearch(doc.id, {
          selectedText: cleanText.slice(0, 1500),
          topK: 6,
        });
        const matches = crossRes.matches ?? [];
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entryId
              ? {
                  ...e,
                  status: "done",
                  crossHits: matches,
                  answer:
                    crossRes.summary ||
                    (matches.length
                      ? `Tìm thấy **${matches.length}** tài liệu khác có nội dung liên quan thực sự.`
                      : "Không tìm thấy tài liệu nào khác trong kho đề cập trực tiếp tới nội dung này."),
                }
              : e,
          ),
        );
        return;
      }

      const action: CopilotAction = kind;
      const res = await api.processing.copilot(doc.id, {
        selectedText: cleanText,
        action,
        question: kind === "ASK" ? q : undefined,
        targetLang: langChoice,
        history: buildHistory(),
      });

      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? {
                ...e,
                status: "done",
                answer: res.answer,
                detectedLanguage: res.detectedLanguage,
                targetLanguage: res.targetLanguage,
                suggestedFollowUps: res.suggestedFollowUps,
              }
            : e,
        ),
      );
    } catch (err) {
      setEntries((prev) =>
        prev.map((e) =>
          e.id === entryId
            ? {
                ...e,
                status: "error",
                error: errMsg(err),
              }
            : e,
        ),
      );
    }
  };

  // Xử lý lệnh kích hoạt từ FloatingSelectionToolbar
  useEffect(() => {
    if (!trigger || trigger.id === lastTriggerId.current) return;
    lastTriggerId.current = trigger.id;
    if (trigger.kind === "ASK") {
      setTimeout(() => inputRef.current?.focus(), 60);
      return;
    }
    void runAction(trigger.kind, trigger.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);

  const handlePasteClipboard = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        setManualPasteOpen(true);
        return;
      }
      onAttachText(clip);
      toast("Đã lấy đoạn văn bản từ Clipboard", "success");
    } catch {
      setManualPasteOpen(true);
    }
  };

  const handleOpenHit = async (hit: CrossSearchMatch) => {
    setOpeningHitId(hit.chunkId || `${hit.documentId}-${hit.page}`);
    try {
      const targetDoc = await api.documents.get(hit.documentId);
      onSwitchDocument(targetDoc, {
        page: hit.page,
        snippet: hit.snippet,
        chunkId: hit.chunkId,
        jumpKey: Date.now(),
      });
    } catch (err) {
      toast(errMsg(err), "error");
    } finally {
      setOpeningHitId(null);
    }
  };

  const activeContextText = selectedText.trim() || (fallbackText ?? "").slice(0, 2500).trim();

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200 bg-slate-50/70 max-md:absolute max-md:inset-0 max-md:z-20 max-md:border-l-0 max-md:bg-slate-50 md:w-[390px] md:shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
            <Icon name="sparkles" size={14} />
          </span>
          <div>
            <div className="text-sm font-semibold text-slate-900">Trợ lý đọc tại chỗ</div>
            <div className="text-[11px] text-slate-500">Bôi đen đoạn văn để giải thích, dịch hoặc tìm chéo</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {entries.length > 0 && (
            <IconButton
              icon="trash"
              label="Xóa lịch sử đọc"
              size={14}
              className="h-7 w-7 text-slate-400 hover:text-slate-600"
              onClick={() => setEntries([])}
            />
          )}
          <IconButton icon="x" label="Đóng trợ lý" size={15} className="h-7 w-7" onClick={onClose} />
        </div>
      </div>

      {/* Đoạn văn đang chọn */}
      <div className="border-b border-slate-200 bg-white px-3.5 py-3">
        {selectedText.trim() ? (
          <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-brand-700">
                <Icon name="fileText" size={12} /> Đoạn đã chọn ({selectedText.trim().length} ký tự)
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-white hover:text-slate-800"
              >
                Bỏ chọn
              </button>
            </div>
            <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-700">
              “{selectedText.trim()}”
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void runAction("EXPLAIN", selectedText)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-xs ring-1 ring-slate-200 hover:bg-brand-50 hover:text-brand-700"
              >
                <Icon name="sparkles" size={12} className="text-amber-500" />
                Giải thích
              </button>
              <div className="inline-flex items-center overflow-hidden rounded-lg bg-white shadow-xs ring-1 ring-slate-200">
                <button
                  type="button"
                  onClick={() => void runAction("TRANSLATE", selectedText)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-sky-50 hover:text-sky-700"
                >
                  <Icon name="globe" size={12} className="text-sky-500" />
                  Dịch
                </button>
                <select
                  aria-label="Ngôn ngữ đích"
                  value={targetLang}
                  onChange={(e) => {
                    const next = e.target.value as "auto" | "vi" | "en" | "ja";
                    setTargetLang(next);
                  }}
                  className="border-l border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-medium text-slate-600 focus:outline-none"
                >
                  <option value="auto">Tự động</option>
                  <option value="vi">→ Việt</option>
                  <option value="en">→ Anh</option>
                  <option value="ja">→ Nhật</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => void runAction("CROSS_SEARCH", selectedText)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-xs ring-1 ring-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
              >
                <Icon name="search" size={12} className="text-emerald-600" />
                Tìm chéo
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            <p className="leading-relaxed">
              Quét chuột chọn đoạn văn bản ở chế độ <b>Đọc / Song song</b> để hiện thanh công cụ AI ngay cạnh con trỏ.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void handlePasteClipboard()}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              >
                <Icon name="copy" size={12} /> Dán đoạn vừa copy
              </button>
              <button
                type="button"
                onClick={() => setManualPasteOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
              >
                Nhập đoạn thủ công
              </button>
            </div>
            {manualPasteOpen && (
              <div className="mt-2 space-y-1.5">
                <textarea
                  rows={3}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="Dán đoạn văn bản từ PDF/ảnh vào đây (Ctrl+V)..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-brand-500 focus:outline-none"
                />
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" onClick={() => setManualPasteOpen(false)}>
                    Hủy
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!manualText.trim()}
                    onClick={() => {
                      onAttachText(manualText.trim());
                      setManualText("");
                      setManualPasteOpen(false);
                    }}
                  >
                    Gắn đoạn này
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dòng kết quả & hội thoại */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {entries.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center text-slate-500">
            <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Icon name="bot" size={20} />
            </div>
            <p className="text-xs font-medium text-slate-700">Sẵn sàng hỗ trợ đọc tài liệu</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
              Bôi đen một điều khoản, thuật ngữ hoặc đoạn tiếng nước ngoài — AI sẽ giải thích, dịch hoặc tìm các tài liệu khác có nhắc tới ngay tại đây.
            </p>
          </div>
        ) : (
          entries.map((item) => (
            <div key={item.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Icon
                    name={
                      item.kind === "TRANSLATE"
                        ? "globe"
                        : item.kind === "CROSS_SEARCH"
                          ? "search"
                          : item.kind === "ASK"
                            ? "message"
                            : "sparkles"
                    }
                    size={13}
                    className="text-brand-600"
                  />
                  {item.promptLabel}
                </span>
                {item.targetLanguage && (
                  <Badge tone="blue" className="text-[10px]">
                    {item.detectedLanguage ? `${item.detectedLanguage.toUpperCase()} → ` : ""}
                    {item.targetLanguage.toUpperCase()}
                  </Badge>
                )}
              </div>

              <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] text-slate-500 line-clamp-2">
                “{item.selectedExcerpt}”
              </div>

              {item.status === "loading" ? (
                <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
                  <Spinner size={14} className="text-brand-600" />
                  <span>
                    {item.kind === "CROSS_SEARCH"
                      ? "Đang tìm các tài liệu liên quan trong kho..."
                      : "Đang phân tích đoạn văn bản..."}
                  </span>
                </div>
              ) : item.status === "error" ? (
                <div className="rounded-lg bg-red-50 px-2.5 py-2 text-xs text-red-700">
                  {item.error || "Không thể xử lý yêu cầu lúc này."}
                </div>
              ) : (
                <>
                  {item.answer && <CopilotMarkdown text={item.answer} />}

                  {item.crossHits && item.crossHits.length > 0 && (
                    <div className="mt-2 space-y-2">
                      {item.crossHits.map((hit, idx) => {
                        const isSameDoc = hit.documentId === doc.id;
                        const hitKey = hit.chunkId || `${hit.documentId}-${hit.page}`;
                        return (
                          <div
                            key={`${hitKey}-${idx}`}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-semibold text-slate-900" title={hit.documentTitle}>
                                  {hit.documentTitle}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                  {isSameDoc ? (
                                    <Badge tone="gray" className="text-[10px]">Tài liệu hiện tại</Badge>
                                  ) : (
                                    <Badge tone="green" className="text-[10px]">Tài liệu khác</Badge>
                                  )}
                                  {hit.page > 0 && <span>Trang {hit.page}</span>}
                                  <span>· Khớp {Math.round((hit.score ?? 0) * 100)}%</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={openingHitId === hitKey}
                                onClick={() => void handleOpenHit(hit)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50 disabled:opacity-60"
                              >
                                {openingHitId === hitKey ? (
                                  <Spinner size={11} />
                                ) : (
                                  <Icon name="chevronRight" size={12} />
                                )}
                                {isSameDoc ? "Nhảy tới" : "Mở xem"}
                              </button>
                            </div>
                            {hit.reason && (
                              <p className="mt-1.5 rounded-md bg-emerald-50/70 px-2 py-1 text-[11.5px] font-medium text-emerald-900">
                                {hit.reason}
                              </p>
                            )}
                            {hit.snippet && (
                              <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed text-slate-600">
                                {hit.snippet}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {item.suggestedFollowUps && item.suggestedFollowUps.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.suggestedFollowUps.map((qText, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => void runAction("ASK", item.selectedExcerpt, qText)}
                          className="rounded-full border border-brand-200 bg-brand-50/60 px-2.5 py-1 text-left text-[11px] font-medium text-brand-700 transition hover:bg-brand-100"
                        >
                          {qText}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ))
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Ô nhập câu hỏi sâu hơn */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const q = question.trim();
          if (!q) return;
          if (!activeContextText) {
            toast("Vui lòng bôi đen hoặc dán đoạn văn bản để hỏi", "info");
            return;
          }
          setQuestion("");
          void runAction("ASK", activeContextText, q);
        }}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 focus-within:border-brand-500 focus-within:bg-white">
          <textarea
            ref={inputRef}
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={
              selectedText.trim()
                ? "Hỏi sâu hơn về đoạn đã chọn..."
                : "Hỏi AI ngay tại đây (hoặc bôi đen đoạn văn)..."
            }
            className="max-h-24 flex-1 resize-none bg-transparent text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!question.trim()}
            aria-label="Gửi câu hỏi"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="send" size={13} />
          </button>
        </div>
      </form>
    </aside>
  );
}
