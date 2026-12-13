"use client";

import { useEffect, useRef, useState } from "react";
import { api, type FileBlob } from "@/lib/api";
import { emit, useAsync } from "@/lib/hooks";
import { cn, errMsg, flattenFolders, formatBytes, formatDate, saveBlob } from "@/lib/utils";
import { ACCEPT_FILE_INPUT, validateDocumentFile } from "@/lib/file-validation";
import type { Category, DocumentItem, DuplicateCheckResult, Folder, PreviewCitation, SharePermission, User } from "@/lib/types";
import { Icon, Spinner } from "../icons";
import { useAuth } from "../auth";
import { Avatar, Badge, Button, ErrorBox, Field, IconButton, Loading, Modal, Tabs, inputCls, useToast } from "../ui";
import { ExcelPreview } from "./excel-preview";
import { FileIcon, FolderIcon } from "./file-bits";
import {
  FloatingSelectionToolbar,
  ReadingCopilotPanel,
  type CopilotTrigger,
  type CopilotTriggerKind,
  type SelectionPopoverState,
} from "./reading-copilot";

function findBestSnippetRange(fullText: string, snippet?: string): [number, number] | null {
  if (!fullText || !snippet) return null;
  const cleaned = snippet
    .replace(/^##\s+Slide\s+\d+[^\n]*\n*/gim, "")
    .replace(/^###\s+Bảng:[^\n]*\n*/gim, "")
    .replace(/\.{3}$/, "")
    .trim();
  if (cleaned.length < 8) return null;

  // 1. Thử khớp chính xác (hoặc khác biệt khoảng trắng / xuống dòng) với đoạn dài nhất có thể
  const lowerFull = fullText.toLowerCase();
  const candidates: string[] = [];
  if (cleaned.length >= 60) candidates.push(cleaned.slice(0, 120));
  if (cleaned.length >= 35) candidates.push(cleaned.slice(0, 60));
  for (const cand of candidates) {
    const idx = lowerFull.indexOf(cand.toLowerCase());
    if (idx !== -1) {
      return [idx, Math.min(fullText.length, idx + Math.min(cleaned.length, 320))];
    }
    const tokens = cand.trim().split(/\s+/).filter(Boolean).slice(0, 14);
    if (tokens.length >= 4) {
      const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
      const m = new RegExp(escaped, "i").exec(fullText);
      if (m) {
        return [m.index, Math.min(fullText.length, m.index + Math.max(m[0].length, Math.min(cleaned.length, 320)))];
      }
    }
  }

  // 2. Fallback: khớp theo dòng đủ dài (>= 20 ký tự) để tránh khớp nhầm tiêu đề ngắn lặp lại
  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter((l) => l.length >= 20)
    .sort((a, b) => b.length - a.length);
  for (const l of lines) {
    const probe = l.slice(0, 80);
    const idx = lowerFull.indexOf(probe.toLowerCase());
    if (idx !== -1) {
      return [idx, Math.min(fullText.length, idx + Math.min(cleaned.length, 320))];
    }
  }

  const shortProbe = cleaned.slice(0, Math.min(28, cleaned.length));
  const idx = lowerFull.indexOf(shortProbe.toLowerCase());
  if (idx !== -1) {
    return [idx, Math.min(fullText.length, idx + Math.min(cleaned.length, 280))];
  }
  return null;
}

function HighlightedDocumentText({
  text,
  snippet,
  jumpKey,
}: {
  text: string;
  snippet?: string;
  jumpKey: number;
}) {
  const markRef = useRef<HTMLElement | null>(null);
  const range = findBestSnippetRange(text, snippet);

  useEffect(() => {
    if (!range) return;
    const t = setTimeout(() => {
      markRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
    return () => clearTimeout(t);
  }, [text, snippet, jumpKey, range?.[0]]);

  if (!range) return <>{text}</>;
  const [start, end] = range;
  return (
    <>
      {text.slice(0, start)}
      <mark ref={markRef} className="rounded bg-amber-200/90 px-0.5 text-slate-950 ring-2 ring-amber-300">
        {text.slice(start, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}

function inferSlideOrPage(doc: DocumentItem, citation?: PreviewCitation): number | undefined {
  if (!citation) return undefined;
  if (citation.page && citation.page > 0) return citation.page;
  if (citation.snippet) {
    const m = citation.snippet.match(/##\s*Slide\s+(\d+)/i);
    if (m) return Number(m[1]);
  }
  return undefined;
}

// ======================= Xem trước =======================
export function PreviewModal({
  doc,
  citation,
  onClose,
  onAsk,
  onDetails,
  onSwitchDocument,
}: {
  doc: DocumentItem | null;
  citation?: PreviewCitation;
  onClose: () => void;
  onAsk: (d: DocumentItem) => void;
  onDetails: (d: DocumentItem) => void;
  onSwitchDocument?: (d: DocumentItem, c?: PreviewCitation) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [file, setFile] = useState<(FileBlob & { url: string; text?: string; buffer?: ArrayBuffer }) | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [viewMode, setViewMode] = useState<"original" | "reader" | "split">("original");
  const [jumpTick, setJumpTick] = useState(0);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [floatingSel, setFloatingSel] = useState<SelectionPopoverState | null>(null);
  const [attachedText, setAttachedText] = useState("");
  const [copilotTrigger, setCopilotTrigger] = useState<CopilotTrigger | null>(null);
  const selectableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setViewMode("original");
    setFloatingSel(null);
    setAttachedText("");
    setCopilotTrigger(null);
  }, [doc?.id]);

  useEffect(() => {
    setJumpTick(citation?.jumpKey ?? 0);
  }, [citation?.jumpKey, citation?.chunkId, citation?.page, citation?.sheet]);

  useEffect(() => {
    if (!doc) return;
    let url = "";
    let alive = true;
    setFile(null);
    setError(null);
    api.documents
      .preview(doc.id)
      .then(async (f) => {
        url = URL.createObjectURL(f.blob);
        const fileName = doc.fileName || f.fileName || doc.title || "";
        const isExcel = /\.(xlsx?|xlsm|csv)$/i.test(fileName) || /spreadsheet|excel|text\/csv/i.test(f.mimeType);
        const isOfficeOrBinary = /officedocument|msword|excel|powerpoint|zip|octet-stream/i.test(f.mimeType) || /\.(docx?|xlsx?|xlsm|pptx?|zip|rar|7z)$/i.test(fileName);
        const isText = !isExcel && !isOfficeOrBinary && (f.mimeType.startsWith("text/") || f.mimeType === "application/json" || f.mimeType === "application/xml");
        const buffer = isExcel ? await f.blob.arrayBuffer() : undefined;
        const text = isText ? await f.blob.text() : undefined;
        if (alive) setFile({ ...f, url, text, buffer });
      })
      .catch((e: Error) => alive && setError(e));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc]);

  const content = useAsync(() => (doc ? api.processing.content(doc.id) : Promise.resolve(null)), [doc?.id], [], { enabled: !!doc });

  useEffect(() => {
    const clearIfCollapsed = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.toString().trim().length < 4) {
        setFloatingSel(null);
      }
    };
    document.addEventListener("selectionchange", clearIfCollapsed);
    return () => document.removeEventListener("selectionchange", clearIfCollapsed);
  }, []);

  if (!doc) return null;
  const mime = (file?.mimeType ?? "").split(";")[0].trim().toLowerCase();
  const isImage = mime.startsWith("image/");
  const isPdf = mime === "application/pdf";
  const isExcel = file?.buffer !== undefined;
  const isText = file?.text !== undefined;
  const supported = isImage || isPdf || isExcel || isText;
  const hasExtractedText = Boolean(content.data?.text && content.data.text.trim().length > 0);
  const canSwitchReader = supported && !isText && hasExtractedText;
  const effectiveMode = canSwitchReader ? viewMode : "original";
  const targetPage = inferSlideOrPage(doc, citation);
  const fmt = (doc.format || "").toLowerCase();
  const isSlideDoc = ["ppt", "pptx", "ppsx", "potx", "odp"].includes(fmt);
  const locationLabel = citation
    ? citation.sheet
      ? `Bảng "${citation.sheet}"`
      : targetPage
        ? isSlideDoc
          ? `Slide ${targetPage}`
          : `Trang ${targetPage}`
        : citation.chunkIndex
          ? `Đoạn #${citation.chunkIndex}`
          : "Đoạn trích dẫn"
    : null;
  const pdfSrc = file && isPdf ? (targetPage ? `${file.url}#page=${targetPage}` : file.url) : "";

  const isAdmin = user?.role === "ADMIN";
  const isReviewBlocked = doc.reviewStatus === "PENDING" || doc.reviewStatus === "REJECTED";
  const sharePerm = (doc as { share?: { permission?: string } })?.share?.permission;
  const canDownload = (!isReviewBlocked || isAdmin) && (!sharePerm || sharePerm === "DOWNLOAD");

  const captureSelection = () => {
    const container = selectableRef.current;
    if (!container) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setFloatingSel(null);
      return;
    }
    const text = sel.toString().replace(/\s+\n/g, "\n").trim();
    if (text.length < 4) {
      setFloatingSel(null);
      return;
    }
    if (
      !container.contains(sel.anchorNode) ||
      !container.contains(sel.focusNode)
    ) {
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    setFloatingSel({
      text: text.slice(0, 4000),
      rect: { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width },
    });
  };

  const handleToolbarAction = (kind: CopilotTriggerKind) => {
    if (!floatingSel) return;
    const text = floatingSel.text;
    setAttachedText(text);
    setCopilotOpen(true);
    setFloatingSel(null);
    setCopilotTrigger({ id: Date.now(), kind, text });
  };

  const renderOriginalPane = () => {
    if (isImage && file) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.url} alt={doc.title} className="m-auto max-h-full max-w-full object-contain" />
      );
    }
    if (isPdf && file) {
      return (
        <iframe
          key={`pdf-${doc.id}-${targetPage ?? 0}-${jumpTick}`}
          src={pdfSrc}
          title={doc.title}
          className="h-full w-full rounded-xl bg-white"
        />
      );
    }
    if (isExcel && file?.buffer) {
      return (
        <ExcelPreview
          buffer={file.buffer}
          initialSheet={citation?.sheet}
          highlightSnippet={citation?.snippet}
          focusText={citation?.focusText}
          jumpKey={jumpTick}
        />
      );
    }
    if (isText && file) {
      return (
        <pre className="m-3 w-full overflow-auto whitespace-pre-wrap rounded-lg bg-white p-6 font-sans text-sm leading-relaxed text-slate-800 shadow-sm">
          <HighlightedDocumentText text={file.text ?? ""} snippet={citation?.snippet} jumpKey={jumpTick} />
        </pre>
      );
    }
    if (file && !supported) {
      return (
        <div className="m-3 flex w-full flex-col overflow-hidden rounded-lg bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
            <Icon name="info" size={16} /> Định dạng <b>.{doc.format}</b> chưa hỗ trợ xem trước trực tiếp – hiển thị nội dung AI đã trích xuất (bôi đen đoạn văn để hỏi AI).
          </div>
          <div className="flex-1 overflow-auto whitespace-pre-wrap p-6 text-sm leading-relaxed text-slate-800">
            {content.data?.text ? (
              <HighlightedDocumentText text={content.data.text} snippet={citation?.snippet} jumpKey={jumpTick} />
            ) : content.loading ? (
              "Đang tải..."
            ) : (
              "Chưa có nội dung trích xuất."
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <Modal
      open
      onClose={onClose}
      width={copilotOpen ? "max-w-[95vw] xl:max-w-[1380px]" : "max-w-6xl"}
      title={
        <span className="flex items-center gap-2.5">
          <FileIcon doc={doc} /> <span className="truncate">{doc.title}</span>
        </span>
      }
      footer={
        <>
          <Button icon="info" onClick={() => onDetails(doc)}>
            Chi tiết
          </Button>
          <Button
            icon="sparkles"
            variant={copilotOpen ? "primary" : "soft"}
            onClick={() => setCopilotOpen((v) => !v)}
            disabled={isReviewBlocked}
          >
            {copilotOpen ? "Ẩn Trợ lý đọc" : "Trợ lý đọc tại chỗ"}
          </Button>
          <Button icon="message" onClick={() => onAsk(doc)} disabled={isReviewBlocked}>
            Mở Chat đầy đủ
          </Button>
          <Button
            icon="download"
            variant="primary"
            disabled={!canDownload}
            onClick={async () => {
              try {
                const fallback = doc.fileName || (doc.format ? `${doc.title}.${doc.format}` : doc.title);
                const f = await api.documents.download(doc.id, fallback);
                const nameToSave = f.fileName && f.fileName !== "download" ? f.fileName : fallback;
                saveBlob(f.blob, nameToSave);
              } catch (e) {
                toast(errMsg(e), "error");
              }
            }}
          >
            Tải xuống
          </Button>
        </>
      }
    >
      {/* Thanh chế độ xem & gợi ý bôi đen */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {canSwitchReader && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("original")}
                className={cn(
                  "rounded-lg px-2.5 py-1 font-medium transition",
                  effectiveMode === "original"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                Bản gốc
              </button>
              <button
                type="button"
                onClick={() => setViewMode("reader")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition",
                  effectiveMode === "reader"
                    ? "bg-white text-brand-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <Icon name="fileText" size={12} />
                Đọc &amp; Bôi đen
              </button>
              <button
                type="button"
                onClick={() => setViewMode("split")}
                className={cn(
                  "hidden items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition lg:inline-flex",
                  effectiveMode === "split"
                    ? "bg-white text-brand-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <Icon name="layers" size={12} />
                Song song
              </button>
            </div>
          )}

          {!isReviewBlocked && (
            <span className="text-xs text-slate-500">
              {effectiveMode === "original" && (isPdf || isImage) && canSwitchReader ? (
                <>
                  Muốn bôi đen hỏi AI ngay trên trang?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("reader");
                      setCopilotOpen(true);
                    }}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    Bật chế độ Đọc &amp; Bôi đen
                  </button>
                </>
              ) : (
                "Mẹo: Bôi đen bất kỳ đoạn văn bản nào để Giải thích, Dịch, Tìm chéo hoặc Hỏi AI ngay tại chỗ."
              )}
            </span>
          )}
        </div>

        {!isReviewBlocked && (
          <button
            type="button"
            onClick={() => setCopilotOpen((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 transition",
              copilotOpen
                ? "bg-brand-50 text-brand-700 ring-brand-200"
                : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
            )}
          >
            <Icon name="sparkles" size={13} className="text-brand-600" />
            {copilotOpen ? "Đang bật Trợ lý đọc" : "Mở Trợ lý đọc"}
          </button>
        )}
      </div>

      {citation && (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <Icon name="sparkles" size={14} className="text-amber-600" />
              <span>Nguồn trích dẫn · {locationLabel}</span>
            </div>
            <div className="flex items-center gap-2">
              {(effectiveMode !== "reader" && (isPdf || isExcel || isText)) && (
                <button
                  type="button"
                  onClick={() => setJumpTick((t) => t + 1)}
                  className="rounded-md bg-white px-2.5 py-1 font-medium text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
                >
                  Nhảy tới vị trí
                </button>
              )}
              {canSwitchReader && (
                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === "reader" ? "original" : "reader"))}
                  className="rounded-md bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                >
                  {effectiveMode === "reader" ? "Xem bản gốc" : "Xem đoạn tô sáng"}
                </button>
              )}
            </div>
          </div>
          {citation.snippet && (
            <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-amber-900/90">
              “{citation.snippet.replace(/^#{1,3}\s+[^\n]*\n*/gm, "").replace(/\|/g, " ").replace(/\s+/g, " ").trim()}”
            </p>
          )}
        </div>
      )}

      <div className="relative flex h-[70dvh] min-h-72 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 md:h-[72vh] md:flex-row">
        {/* Khu vực nội dung tài liệu */}
        <div
          ref={selectableRef}
          onMouseUp={captureSelection}
          onKeyUp={captureSelection}
          onScroll={() => setFloatingSel(null)}
          className="flex min-w-0 flex-1 items-stretch justify-center overflow-hidden"
        >
          {error ? (
            <div className="w-full self-center px-6">
              <ErrorBox error={error} />
            </div>
          ) : !file ? (
            <div className="self-center">
              <Loading label="Đang tải bản xem trước..." />
            </div>
          ) : effectiveMode === "reader" && content.data?.text ? (
            <pre className="m-3 w-full overflow-auto whitespace-pre-wrap rounded-lg bg-white p-6 font-sans text-sm leading-relaxed text-slate-800 shadow-sm selection:bg-brand-200 selection:text-slate-950">
              <HighlightedDocumentText text={content.data.text} snippet={citation?.snippet} jumpKey={jumpTick} />
            </pre>
          ) : effectiveMode === "split" && content.data?.text ? (
            <div className="flex h-full w-full gap-2 p-2">
              <div className="flex min-w-0 flex-1 items-stretch justify-center overflow-hidden rounded-lg bg-white shadow-sm">
                {renderOriginalPane()}
              </div>
              <pre className="w-[46%] shrink-0 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-5 font-sans text-[13.5px] leading-relaxed text-slate-800 shadow-sm selection:bg-brand-200 selection:text-slate-950">
                <HighlightedDocumentText text={content.data.text} snippet={citation?.snippet} jumpKey={jumpTick} />
              </pre>
            </div>
          ) : (
            renderOriginalPane()
          )}
        </div>

        {/* Thanh bên Inline Reading Copilot */}
        {copilotOpen && !isReviewBlocked && (
          <ReadingCopilotPanel
            doc={doc}
            selectedText={attachedText}
            fallbackText={file?.text ?? content.data?.text ?? ""}
            onClearSelection={() => setAttachedText("")}
            onAttachText={(t) => setAttachedText(t)}
            trigger={copilotTrigger}
            onSwitchDocument={(targetDoc, targetCitation) => {
              if (onSwitchDocument) {
                onSwitchDocument(targetDoc, targetCitation);
              }
            }}
            onClose={() => setCopilotOpen(false)}
          />
        )}
      </div>

      <FloatingSelectionToolbar selection={floatingSel} onAction={handleToolbarAction} />
    </Modal>
  );
}

// ======================= Chia sẻ =======================
export function ShareDialog({ doc, onClose }: { doc: DocumentItem | null; onClose: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<"user" | "link">("user");
  const [email, setEmail] = useState("");
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [permission, setPermission] = useState<SharePermission>("VIEW");
  const [days, setDays] = useState("7");
  const [busy, setBusy] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Gợi ý người dùng khi tìm kiếm
  const [userSuggestions, setUserSuggestions] = useState<User[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const inputContainerRef = useRef<HTMLDivElement>(null);

  const shares = useAsync(
    () => (doc ? api.shares.list(doc.id) : Promise.resolve([])),
    [doc?.id],
    ["shares"],
    { enabled: !!doc }
  );

  // Tự động tìm kiếm người dùng khi nhập email/tên
  useEffect(() => {
    if (tab !== "user") {
      setShowSuggestions(false);
      return;
    }

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    const q = email.trim();
    if (!q || selectedUser?.email === q) {
      setUserSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    setSearchingUsers(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await api.users.search(q);
        setUserSuggestions(results.slice(0, 5));
        setShowSuggestions(results.length > 0);
      } catch {
        setUserSuggestions([]);
        setShowSuggestions(false);
      } finally {
        setSearchingUsers(false);
      }
    }, 250);

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [email, selectedUser, tab]);

  // Đóng danh sách gợi ý khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (inputContainerRef.current && !inputContainerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!doc) return null;

  const linkOf = (token: string) => `${location.origin}/share?token=${encodeURIComponent(token)}`;

  const copy = async (text: string, tokenKey?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (tokenKey) {
        setCopiedToken(tokenKey);
        setTimeout(() => setCopiedToken(null), 2500);
      }
      toast("Đã sao chép liên kết vào clipboard", "success");
    } catch {
      toast(text, "info");
    }
  };

  const activePublicShare = shares.data?.find((s) => s.publicLink);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const s = await api.shares.create(doc.id, {
        sharedToUserId: tab === "user" && selectedUser ? Number(selectedUser.id) : undefined,
        email: tab === "user" ? email.trim() : undefined,
        permission,
        publicLink: tab === "link",
        expiresAt: days === "0" ? null : new Date(Date.now() + Number(days) * 86400_000).toISOString(),
      });
      emit("shares");
      shares.reload();
      setEmail("");
      setSelectedUser(null);
      setShowSuggestions(false);
      if (s.shareToken) {
        copy(linkOf(s.shareToken), s.shareToken);
        toast("Tạo liên kết chia sẻ thành công!", "success");
      } else {
        toast(`Đã chia sẻ tài liệu với ${s.sharedWithName || s.sharedWithEmail || email}`);
      }
    } catch (err) {
      toast(errMsg(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectUser = (u: User) => {
    setSelectedUser(u);
    setEmail(u.email);
    setShowSuggestions(false);
  };

  const handleClearSelectedUser = () => {
    setSelectedUser(null);
    setEmail("");
  };

  return (
    <Modal open onClose={onClose} title={`Chia sẻ “${doc.title}”`} width="max-w-xl">
      <Tabs
        value={tab}
        onChange={(val) => {
          setTab(val);
          setShowSuggestions(false);
        }}
        tabs={[
          { value: "user", label: "Chia sẻ với người dùng", icon: "users" },
          { value: "link", label: "Liên kết công khai", icon: "link" },
        ]}
      />

      {tab === "link" && activePublicShare && (
        <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/60 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
                <Icon name="globe" size={16} />
              </span>
              <div>
                <div className="text-sm font-semibold text-slate-800">Liên kết công khai đang hoạt động</div>
                <div className="text-xs text-slate-500">
                  {activePublicShare.permission === "DOWNLOAD" ? "Quyền: Xem & tải xuống" : "Quyền: Chỉ xem"} ·{" "}
                  {activePublicShare.expiresAt ? `Hết hạn ${formatDate(activePublicShare.expiresAt)}` : "Không bao giờ hết hạn"}
                </div>
              </div>
            </div>
            <Badge tone={activePublicShare.permission === "DOWNLOAD" ? "blue" : "gray"}>
              {activePublicShare.permission === "DOWNLOAD" ? "Tải xuống" : "Chỉ xem"}
            </Badge>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              readOnly
              value={linkOf(activePublicShare.shareToken || "")}
              className={cn(inputCls, "min-w-0 flex-1 bg-white text-xs font-mono text-slate-700 select-all")}
              onClick={(e) => (e.target as HTMLInputElement).select()}
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={copiedToken === activePublicShare.shareToken ? "check" : "copy"}
              onClick={() => copy(linkOf(activePublicShare.shareToken || ""), activePublicShare.shareToken)}
            >
              {copiedToken === activePublicShare.shareToken ? "Đã chép" : "Sao chép"}
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={submit} className="mt-4 space-y-3.5">
        {tab === "user" && (
          <div ref={inputContainerRef} className="relative">
            <Field
              label="Người nhận (Tên hoặc Email)"
              hint={selectedUser ? `Đã chọn: ${selectedUser.fullName} (${selectedUser.email})` : "Nhập tên hoặc email người dùng trong hệ thống"}
            >
              {selectedUser ? (
                <div className="flex items-center justify-between rounded-lg border border-brand-300 bg-brand-50/50 px-3 py-2 text-sm">
                  <div className="flex items-center gap-2.5 truncate">
                    <Avatar name={selectedUser.fullName || selectedUser.email} size={24} />
                    <span className="font-medium text-slate-900">{selectedUser.fullName}</span>
                    <span className="text-xs text-slate-500">({selectedUser.email})</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearSelectedUser}
                    className="ml-2 rounded-md p-1 text-slate-400 hover:bg-brand-100 hover:text-slate-600 transition"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    required
                    className={cn(inputCls, "pr-8")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => {
                      if (userSuggestions.length > 0) setShowSuggestions(true);
                    }}
                    placeholder="Nhập email hoặc họ tên..."
                  />
                  {searchingUsers && (
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                      <Spinner size={14} className="text-slate-400" />
                    </div>
                  )}
                </div>
              )}
            </Field>

            {/* Dropdown danh sách gợi ý người dùng */}
            {showSuggestions && userSuggestions.length > 0 && !selectedUser && (
              <div className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg ring-1 ring-slate-950/5">
                <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Gợi ý người dùng
                </div>
                {userSuggestions.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleSelectUser(u)}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-slate-50 transition"
                  >
                    <Avatar name={u.fullName || u.email} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{u.fullName}</div>
                      <div className="truncate text-xs text-slate-500">{u.email}</div>
                    </div>
                    <Badge tone="gray" className="text-[10px]">
                      {u.role === "ADMIN" ? "Admin" : "Người dùng"}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Quyền truy cập">
            <select
              className={inputCls}
              value={permission}
              onChange={(e) => setPermission(e.target.value as SharePermission)}
            >
              <option value="VIEW">Chỉ xem (Xem trước & Hỏi AI)</option>
              <option value="DOWNLOAD">Xem & Tải xuống</option>
            </select>
          </Field>
          <Field label="Thời hạn hiệu lực">
            <select
              className={inputCls}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            >
              <option value="1">1 ngày</option>
              <option value="7">7 ngày</option>
              <option value="30">30 ngày</option>
              <option value="0">Không hết hạn</option>
            </select>
          </Field>
        </div>

        <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
          <Icon name="info" size={14} className="mt-px shrink-0 text-brand-600" />
          <span>
            {tab === "user"
              ? "Người nhận sẽ thấy tài liệu trong mục “Được chia sẻ với tôi” và có thể xem hoặc tải xuống theo quyền được cấp."
              : "Bất kỳ ai có đường liên kết này đều có thể truy cập tài liệu mà không cần tài khoản."}
          </span>
        </p>

        <div className="flex justify-end pt-1">
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            icon={tab === "user" ? "send" : "link"}
          >
            {tab === "user" ? "Chia sẻ ngay" : activePublicShare ? "Tạo liên kết mới" : "Tạo liên kết"}
          </Button>
        </div>
      </form>

      {/* Danh sách người có quyền truy cập */}
      <div className="mb-2 mt-6 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">
          Những người có quyền truy cập{" "}
          {shares.data && (
            <span className="ml-1 text-xs font-normal text-slate-500">
              ({shares.data.length + 1})
            </span>
          )}
        </h3>
      </div>

      {shares.loading && !shares.data ? (
        <Loading />
      ) : shares.error ? (
        <ErrorBox error={shares.error} onRetry={shares.reload} />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {/* Chủ sở hữu */}
          <li className="flex items-center gap-3 px-3 py-2.5">
            <Avatar
              name={
                doc.ownerName && doc.ownerName !== "Tôi" && doc.ownerName !== "tôi"
                  ? doc.ownerName
                  : (user?.fullName || doc.ownerName || "Chủ sở hữu")
              }
              size={32}
            />
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-medium text-slate-800">
                {doc.ownerName && doc.ownerName !== "Tôi" && doc.ownerName !== "tôi"
                  ? doc.ownerName
                  : (user?.fullName || doc.ownerName || "Chủ sở hữu")}
              </div>
              <div className="text-xs text-slate-500">
                {user?.id === doc.ownerId && user?.email ? `${user.email} · ` : ""}Tải lên ngày {formatDate(doc.createdAt)}
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              Chủ sở hữu
            </span>
          </li>

          {/* Các lượt chia sẻ */}
          {shares.data?.map((s) => {
            const isCopied = copiedToken === s.shareToken;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 transition hover:bg-slate-50/50 sm:flex-nowrap sm:gap-3">
                {s.publicLink ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                    <Icon name="globe" size={16} />
                  </span>
                ) : (
                  <Avatar name={s.sharedWithName || s.sharedWithEmail || "?"} size={32} />
                )}
                <div className="min-w-0 flex-1 text-sm">
                  <div className="truncate font-medium text-slate-800">
                    {s.publicLink ? "Bất kỳ ai có liên kết" : s.sharedWithName || s.sharedWithEmail}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {s.publicLink ? (
                      <span className="font-mono text-[11px] text-slate-400">Mã: {s.shareToken?.slice(0, 8)}...</span>
                    ) : (
                      s.sharedWithEmail
                    )}{" "}
                    · {s.expiresAt ? `Hết hạn ${formatDate(s.expiresAt)}` : "Không hết hạn"}
                  </div>
                </div>

                <Badge tone={s.permission === "DOWNLOAD" ? "blue" : "gray"}>
                  {s.permission === "DOWNLOAD" ? "Tải xuống" : "Chỉ xem"}
                </Badge>

                {s.publicLink && s.shareToken && (
                  <IconButton
                    icon={isCopied ? "check" : "copy"}
                    label="Sao chép liên kết"
                    className={isCopied ? "text-emerald-600" : ""}
                    onClick={() => copy(linkOf(s.shareToken!), s.shareToken)}
                  />
                )}

                <IconButton
                  icon="x"
                  label="Thu hồi quyền chia sẻ"
                  className="hover:text-red-600"
                  onClick={async () => {
                    try {
                      await api.shares.revoke(s.id);
                      emit("shares");
                      shares.reload();
                      toast("Đã thu hồi quyền chia sẻ", "success");
                    } catch (e) {
                      toast(errMsg(e), "error");
                    }
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

// ======================= Di chuyển =======================
export type MoveTarget = { type: "doc"; item: DocumentItem } | { type: "folder"; item: Folder };

export function MoveDialog({ target, onClose }: { target: MoveTarget | null; onClose: () => void }) {
  const toast = useToast();
  const tree = useAsync(() => api.folders.list(), [], ["folders"], { enabled: !!target });
  const [dest, setDest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (target) setDest(target.type === "doc" ? target.item.folderId : target.item.parentId);
  }, [target]);

  if (!target) return null;
  const flat = flattenFolders(tree.data ?? []);
  // Không cho chuyển thư mục vào chính nó hoặc thư mục con
  const blocked = new Set<string>();
  if (target.type === "folder") {
    blocked.add(target.item.id);
    for (const f of flat) if (f.parentId && blocked.has(f.parentId)) blocked.add(f.id);
  }
  const current = target.type === "doc" ? target.item.folderId : target.item.parentId;

  const submit = async () => {
    setBusy(true);
    try {
      if (target.type === "doc") {
        await api.documents.update(target.item.id, { folderId: dest, moveToRoot: dest === null });
      } else {
        const isMovingToRoot = dest === null;
        await api.folders.update(target.item.id, {
          name: target.item.name,
          parentId: dest,
          moveToRoot: isMovingToRoot,
        });
      }
      emit("documents", "folders");
      toast("Đã di chuyển");
      onClose();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const row = ({ id, name, depth, disabled }: { id: string | null; name: string; depth: number; disabled?: boolean }) => (
    <button
      key={id ?? "root"}
      type="button"
      disabled={disabled}
      onClick={() => setDest(id)}
      style={{ paddingLeft: 12 + depth * 20 }}
      className={cn("flex w-full items-center gap-2.5 rounded-lg py-2 pr-3 text-left text-sm disabled:opacity-40", dest === id ? "bg-brand-50 font-medium text-brand-700" : "hover:bg-slate-100")}
    >
      {id === null ? <Icon name="drive" size={18} className="text-slate-500" /> : <FolderIcon size={18} />}
      <span className="flex-1 truncate">{name}</span>
      {current === id && <span className="text-xs text-slate-400">Vị trí hiện tại</span>}
      {dest === id && <Icon name="check" size={16} />}
    </button>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={`Di chuyển “${target.type === "doc" ? target.item.title : target.item.name}”`}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={submit} loading={busy} disabled={dest === current}>
            Di chuyển tới đây
          </Button>
        </>
      }
    >
      {tree.loading && !tree.data ? (
        <Loading />
      ) : (
        <div className="space-y-0.5">
          {row({ id: null, name: "Thư viện", depth: 0 })}
          {flat.map((f) => row({ id: f.id, name: f.name, depth: f.depth + 1, disabled: blocked.has(f.id) }))}
        </div>
      )}
    </Modal>
  );
}

// ======================= Upload phiên bản mới =======================
export function VersionDialog({ doc, onClose, onSubmit }: { doc: DocumentItem | null; onClose: () => void; onSubmit: (doc: DocumentItem, file: File, note: string) => Promise<void> }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setFile(null);
    setNote("");
  }, [doc]);
  if (!doc) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Tải phiên bản mới – ${doc.title}`}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button
            variant="primary"
            icon="upload"
            loading={busy}
            disabled={!file}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              await onSubmit(doc, file, note).finally(() => setBusy(false));
              onClose();
            }}
          >
            Tải lên v{doc.currentVersionNumber + 1}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm transition-colors", file ? "border-brand-300 bg-brand-50/50" : "border-slate-300 hover:border-brand-400 hover:bg-slate-50")}>
          <input
            type="file"
            accept={ACCEPT_FILE_INPUT}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const v = validateDocumentFile(f);
              if (!v.valid) {
                toast(v.error!, "error");
                setFile(null);
                return;
              }
              setFile(f);
            }}
          />
          <Icon name="upload" size={26} className="text-brand-600" />
          {file ? (
            <span>
              <b>{file.name}</b> · {formatBytes(file.size)}
            </span>
          ) : (
            <>
              <span className="text-slate-600">Nhấn để chọn tệp cho phiên bản mới</span>
              <span className="text-xs text-slate-400">Word, Excel, PDF, PowerPoint, ảnh, văn bản (tối đa 10MB)</span>
            </>
          )}
        </label>
        <Field label="Ghi chú thay đổi (tùy chọn)">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: Cập nhật điều khoản thanh toán" />
        </Field>
        <p className="text-xs text-slate-500">Phiên bản hiện tại: v{doc.currentVersionNumber}. Sau khi tải lên, tài liệu sẽ được AI xử lý lại.</p>
      </div>
    </Modal>
  );
}

// ======================= Gắn danh mục (1 hoặc nhiều tài liệu) =======================
export function CategoryDialog({ docs, onClose }: { docs: DocumentItem[] | null; onClose: () => void }) {
  const toast = useToast();
  const categories = useAsync(() => api.categories.list(), [], ["categories"]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!docs || docs.length === 0) {
      setPicked([]);
      return;
    }
    if (docs.length === 1) {
      setPicked((docs[0].categories ?? []).map((c) => c.id));
    } else {
      const firstSet = new Set((docs[0].categories ?? []).map((c) => c.id));
      for (let i = 1; i < docs.length; i++) {
        const cur = new Set((docs[i].categories ?? []).map((c) => c.id));
        for (const id of firstSet) {
          if (!cur.has(id)) firstSet.delete(id);
        }
      }
      setPicked(Array.from(firstSet));
    }
  }, [docs]);

  if (!docs || docs.length === 0) return null;

  const list = categories.data ?? [];
  const roots = list.filter((c) => !c.parentId);
  const childrenMap = new Map<string, Category[]>();
  for (const c of list) {
    if (c.parentId) {
      const arr = childrenMap.get(c.parentId) ?? [];
      arr.push(c);
      childrenMap.set(c.parentId, arr);
    }
  }
  const ordered: { cat: Category; depth: number }[] = [];
  const visited = new Set<string>();
  const walk = (cat: Category, depth: number) => {
    if (visited.has(cat.id)) return;
    visited.add(cat.id);
    ordered.push({ cat, depth });
    for (const child of childrenMap.get(cat.id) ?? []) walk(child, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  for (const c of list) if (!visited.has(c.id)) walk(c, 0);

  const toggle = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async () => {
    setBusy(true);
    try {
      await Promise.all(docs.map((d) => api.documents.setCategories(d.id, picked)));
      emit("documents", "categories");
      toast(docs.length > 1 ? `Đã gắn danh mục cho ${docs.length} tài liệu` : "Đã cập nhật danh mục tài liệu");
      onClose();
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={docs.length === 1 ? `Gắn danh mục – ${docs[0].title}` : `Gắn danh mục (${docs.length} tài liệu)`}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" icon="check" onClick={submit} loading={busy}>
            Lưu danh mục ({picked.length})
          </Button>
        </>
      }
    >
      {categories.loading && !categories.data ? (
        <Loading />
      ) : ordered.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">Chưa có danh mục nào trong hệ thống. Quản trị viên có thể tạo danh mục ở mục Quản trị.</p>
      ) : (
        <div className="space-y-3">
          {docs.length > 1 && (
            <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">
              Thao tác hàng loạt: các danh mục bạn chọn sẽ được áp dụng đồng thời cho <b>{docs.length} tài liệu</b> đã chọn.
            </p>
          )}
          <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
            {ordered.map(({ cat, depth }) => {
              const checked = picked.includes(cat.id);
              return (
                <label
                  key={cat.id}
                  style={{ paddingLeft: 12 + depth * 20 }}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border py-2 pr-3 text-sm transition-colors",
                    checked ? "border-brand-300 bg-brand-50/70 text-brand-900" : "border-slate-200 bg-white hover:bg-slate-50",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(cat.id)}
                    className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Icon name="tag" size={14} className={checked ? "text-brand-600" : "text-slate-400"} />
                      <span className="truncate font-medium">{cat.name}</span>
                      {typeof cat.documentCount === "number" && (
                        <span className="ml-auto text-[11px] tabular-nums text-slate-400">{cat.documentCount} tài liệu</span>
                      )}
                    </div>
                    {cat.description && <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{cat.description}</p>}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function SmallSpinnerText({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
      <Spinner size={12} /> {text}
    </span>
  );
}

// ======================= Cảnh báo trùng lặp khi Upload =======================
export type DuplicateAction = "NEW_VERSION" | "KEEP_SEPARATE" | "OPEN_EXISTING" | "SKIP";

export function DuplicateDialog({
  pending,
  onResolve,
}: {
  pending: { file: File; result: DuplicateCheckResult } | null;
  onResolve: (action: DuplicateAction) => void;
}) {
  if (!pending) return null;
  const { file, result } = pending;
  const isExact = result.matchType === "EXACT_FILE";
  const pct = Math.round((result.similarity ?? 1) * 100);

  return (
    <Modal
      open
      onClose={() => onResolve("SKIP")}
      width="max-w-lg"
      title={
        <span className="flex items-center gap-2 text-amber-800">
          <Icon name="alert" size={18} className="text-amber-500" />
          {isExact ? "Phát hiện tệp trùng lặp 100%" : `Phát hiện tài liệu tương đồng (~${pct}%)`}
        </span>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button onClick={() => onResolve("SKIP")}>Bỏ qua</Button>
          {result.matchedDocumentId && (
            <Button icon="eye" onClick={() => onResolve("OPEN_EXISTING")}>
              Xem tài liệu có sẵn
            </Button>
          )}
          {!isExact && result.matchedDocumentId && (
            <Button variant="soft" icon="history" onClick={() => onResolve("NEW_VERSION")}>
              Cập nhật phiên bản mới (v{(result.matchedCurrentVersion ?? 1) + 1})
            </Button>
          )}
          <Button variant="primary" icon="upload" onClick={() => onResolve("KEEP_SEPARATE")}>
            Vẫn lưu thành tệp riêng
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm text-slate-700">
        <p className="leading-relaxed">
          Tệp <b className="text-slate-900">{file.name}</b>{" "}
          {isExact
            ? "trùng khớp hoàn toàn (SHA-256) với một tài liệu đã tồn tại trên hệ thống."
            : `có nội dung tương đồng khoảng ${pct}% với một tài liệu đã có.`}
        </p>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 truncate">
              {result.matchedDocumentTitle || result.matchedOriginalFilename || "Tài liệu đã có"}
            </span>
            <Badge tone={isExact ? "red" : "yellow"}>
              {isExact ? "Trùng 100%" : `Giống ~${pct}%`}
            </Badge>
          </div>
          {result.matchedOriginalFilename && (
            <div className="mt-1 text-slate-500">
              Tên tệp gốc: {result.matchedOriginalFilename} · Phiên bản hiện tại: v{result.matchedCurrentVersion ?? 1}
            </div>
          )}
          {result.matchedSnippet && (
            <p className="mt-2 rounded-lg bg-white/90 p-2 text-[11.5px] leading-relaxed text-slate-600 line-clamp-3">
              {result.matchedSnippet}
            </p>
          )}
        </div>

        <p className="text-xs text-slate-500">
          {isExact
            ? "Bạn có thể mở xem tài liệu đã có để tránh lưu trùng lặp, hoặc vẫn lưu thêm bản sao mới nếu cần."
            : "Bạn có thể gộp tệp mới thành phiên bản tiếp theo của tài liệu cũ để giữ gọn thư viện, hoặc lưu thành tài liệu riêng."}
        </p>
      </div>
    </Modal>
  );
}
