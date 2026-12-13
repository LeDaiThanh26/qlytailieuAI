"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { emit, useAsync } from "@/lib/hooks";
import { cn, errMsg, saveBlob, timeAgo } from "@/lib/utils";
import type { DocumentItem, Feedback, Message, Source, ThinkingTrace, ThinkingTraceStep } from "@/lib/types";
import { useAuth } from "../auth";
import { useDriveUI } from "../drive/drive-ui";
import { Icon } from "../icons";
import { LogoMark } from "../logo";
import { Avatar, Button, IconButton, Modal, inputCls, useDialog, useToast } from "../ui";
import { FileIcon } from "../drive/file-bits";

/** Render inline markdown: `code`, **đậm**, *nghiêng* (bảo toàn dấu _ trong tên file/biến) */
function renderInline(line: string) {
  return line.split(/(`[^`]+`)/g).map((seg, i) => {
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return (
        <code key={i} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[13px] text-slate-800">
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

/** Markdown chat: tiêu đề, danh sách gạch đầu dòng/đánh số, trích dẫn, inline code, **đậm** */
function RichText({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let bullets: { text: string; nested: boolean }[] = [];
  let inOriginSection = false;

  const flushBullets = (keyPrefix: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul
        key={`${keyPrefix}-ul`}
        className={cn(
          "list-disc space-y-1 pl-5",
          inOriginSection && "text-[13px] text-slate-500",
        )}
      >
        {bullets.map((b, idx) => (
          <li key={idx} className={cn("leading-relaxed", b.nested && "ml-4")}>
            {renderInline(b.text)}
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  lines.forEach((rawLine, i) => {
    const trimmed = rawLine.trim();
    if (!trimmed || /^-{3,}$/.test(trimmed)) {
      flushBullets(`b-${i}`);
      return;
    }

    const bulletMatch = rawLine.match(/^(\s*)[-*•]\s+(.*)$/);
    if (bulletMatch) {
      bullets.push({ text: bulletMatch[2], nested: bulletMatch[1].length >= 2 });
      return;
    }

    flushBullets(`b-${i}`);

    if (/^nguồn gốc\s*:/i.test(trimmed)) {
      inOriginSection = true;
      blocks.push(
        <p key={i} className="mt-3 border-t border-slate-100 pt-2 text-[13px] text-slate-500">
          <span className="font-medium text-slate-600">Nguồn gốc:</span>
          {trimmed.replace(/^nguồn gốc\s*:/i, "") ? renderInline(trimmed.replace(/^nguồn gốc\s*:/i, "")) : null}
        </p>,
      );
      return;
    }

    inOriginSection = false;

    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <h4 key={i} className="pt-1.5 font-semibold text-slate-900">
          {renderInline(headingMatch[1])}
        </h4>,
      );
      return;
    }

    if (trimmed.startsWith(">")) {
      blocks.push(
        <blockquote key={i} className="border-l-2 border-slate-300 pl-3 text-slate-600">
          {renderInline(trimmed.replace(/^>\s?/, ""))}
        </blockquote>,
      );
      return;
    }

    const numberedMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
    if (numberedMatch) {
      blocks.push(
        <p key={i} className="pt-1">
          <strong className="font-semibold text-slate-900">{numberedMatch[1]}</strong> {renderInline(numberedMatch[2])}
        </p>,
      );
      return;
    }

    blocks.push(<p key={i}>{renderInline(trimmed)}</p>);
  });

  flushBullets("end");
  return <div className="prose-chat space-y-1.5">{blocks}</div>;
}

export function ChatView() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const activeId = params.get("c");
  const docParam = params.get("doc");
  const qParam = params.get("q");

  const convs = useAsync(() => api.conversations.list(), [], ["conversations"]);
  const owned = useAsync(() => api.documents.list({ size: 500 }), [], ["documents"]);
  const shared = useAsync(() => api.shares.sharedWithMe(), [], ["shares"]);
  const allDocs = useMemo(() => [...(owned.data?.content ?? []), ...(shared.data ?? [])], [owned.data, shared.data]);
  const docById = useMemo(() => new Map(allDocs.map((d) => [d.id, d])), [allDocs]);

  const [scope, setScope] = useState<string[]>([]);

  // Gợi ý câu hỏi thông minh, thích ứng động theo tài liệu người dùng chọn
  const suggestions = useMemo(() => {
    // 1. Người dùng chọn đích danh 1 tài liệu
    if (scope.length === 1) {
      const doc = docById.get(scope[0]);
      const title = doc?.title ? `"${doc.title.length > 28 ? doc.title.substring(0, 25) + "..." : doc.title}"` : "tài liệu này";
      const fmt = (doc?.format || "").toLowerCase();

      if (["ppt", "pptx", "odp"].includes(fmt)) {
        return [
          `Tóm tắt nội dung các slide chính của ${title}`,
          `Tài liệu ${title} giới thiệu những nội dung và thông tin nổi bật nào?`,
          `Trích xuất các thông điệp và nội dung quan trọng nhất từ các slide`,
          `Phân tích cấu trúc và tổng quan nội dung trong bài trình chiếu`,
        ];
      }

      if (["png", "jpg", "jpeg", "webp", "bmp"].includes(fmt)) {
        return [
          `Trích xuất toàn bộ thông tin văn bản từ hình ảnh ${title}`,
          `Xác nhận các thông tin quan trọng được ghi trong tài liệu hình ảnh này`,
          `Tóm tắt nội dung chính hiển thị trong hình ảnh`,
          `Hình ảnh này chứa các thông tin định danh hoặc dữ liệu gì?`,
        ];
      }

      if (["xls", "xlsx", "csv"].includes(fmt)) {
        return [
          `Tóm tắt bảng dữ liệu và các chỉ số chính trong ${title}`,
          `Tìm các số liệu, số lượng hoặc thông số đáng chú ý`,
          `Phân tích xu hướng và so sánh các chỉ số trong bảng tính`,
          `Liệt kê các cột dữ liệu và danh mục chính trong tài liệu`,
        ];
      }

      return [
        `Tóm tắt nội dung chính của ${title}`,
        `Những điểm nổi bật hoặc thông tin quan trọng nhất trong tài liệu này là gì?`,
        `Trích xuất các số liệu, sự kiện hoặc mốc thời gian quan trọng`,
        `Liệt kê cấu trúc các phần và đề mục chính trong tài liệu`,
      ];
    }

    // 2. Người dùng chọn nhiều tài liệu (>= 2)
    if (scope.length > 1) {
      return [
        `So sánh và tổng hợp thông tin giữa ${scope.length} tài liệu đã chọn`,
        `Tóm tắt những điểm chung và kết luận chính từ các tài liệu này`,
        `Trích xuất các số liệu và thông tin quan trọng nhất`,
        `Tìm điểm khác biệt hoặc thông tin bổ sung giữa các tài liệu`,
      ];
    }

    // 3. Phạm vi toàn bộ tài liệu người dùng có quyền truy cập
    if (allDocs.length > 0) {
      const firstDoc = allDocs[0];
      const secondDoc = allDocs[1];
      const list: string[] = [];

      if (firstDoc) {
        list.push(`Tóm tắt nội dung chính của "${firstDoc.title.length > 25 ? firstDoc.title.substring(0, 22) + "..." : firstDoc.title}"`);
      }
      if (secondDoc) {
        list.push(`Tài liệu "${secondDoc.title.length > 25 ? secondDoc.title.substring(0, 22) + "..." : secondDoc.title}" đề cập đến nội dung gì?`);
      } else {
        list.push("Tổng hợp các thông tin và kết luận quan trọng từ tài liệu của tôi");
      }

      list.push("Tổng quan về những tài liệu tôi có quyền truy cập hiện nay");
      list.push("Tìm kiếm và liên kết các thông tin liên quan giữa các tài liệu");
      return list;
    }

    // 4. Mặc định khi chưa có tài liệu nào
    return [
      "Hệ thống DocAI hỗ trợ tìm kiếm và hỏi đáp những định dạng nào?",
      "Làm thế nào để tải tài liệu lên và hỏi đáp với AI?",
      "Tìm kiếm ngữ nghĩa (Semantic Search / RAG) hoạt động như thế nào?",
      "Cách phân quyền và chia sẻ tài liệu an toàn trong hệ thống",
    ];
  }, [scope, docById, allDocs]);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [thinkingLive, setThinkingLive] = useState<{
    elapsedMs: number;
    steps: { kind: ThinkingTraceStep["kind"]; label: string; startMs: number; endMs: number }[];
  } | null>(null);
  const [input, setInput] = useState("");
  const [picker, setPicker] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const skipLoad = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const messages = useAsync(() => (activeId ? api.conversations.messages(activeId) : Promise.resolve([])), [activeId], [], { enabled: !!activeId });

  useEffect(() => {
    if (activeId) return;
    setMsgs([]);
    setScope(docParam ? docParam.split(",").filter(Boolean) : []);
    if (qParam) setInput(qParam);
  }, [activeId, docParam, qParam]);

  useEffect(() => {
    const c = activeId ? convs.data?.find((x) => x.id === activeId) : undefined;
    if (c) setScope(c.documentIds ?? []);
  }, [activeId, convs.data]);

  useEffect(() => {
    if (!activeId || !messages.data) return;
    if (messages.data.some((m) => m.conversationId !== activeId)) return; // dữ liệu cũ của hội thoại trước
    if (skipLoad.current === activeId) {
      skipLoad.current = null;
      return;
    }
    setMsgs(messages.data);
  }, [messages.data, activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, thinking, thinkingLive]);

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || thinking) return;
    setInput("");
    const tempUserId = `tmp-u-${Date.now()}`;
    const tempAiId = `tmp-ai-${Date.now()}`;
    const temp: Message = { id: tempUserId, conversationId: activeId ?? "", role: "USER", content: q, sources: [], createdAt: new Date().toISOString() };
    setMsgs((m) => [...m, temp]);

    const shortQuery = q.length > 48 ? `${q.slice(0, 45)}...` : q;
    const startedAt = Date.now();
    const initialSteps: { kind: ThinkingTraceStep["kind"]; label: string; startMs: number; endMs: number }[] = [
      { kind: "search", label: `Đang tìm kiếm "${shortQuery}"`, startMs: 0, endMs: 999999 },
    ];

    setThinking(true);
    setStreamingId(null);
    setThinkingLive({ elapsedMs: 0, steps: initialSteps });
    const timer = window.setInterval(() => {
      setThinkingLive((prev) => (prev ? { ...prev, elapsedMs: Date.now() - startedAt } : prev));
    }, 100);

    const controller = new AbortController();
    abortRef.current = controller;
    let hasReceivedDelta = false;
    let liveSteps = [...initialSteps];
    let stepTimestamps: { kind: ThinkingTraceStep["kind"]; label: string; atMs: number }[] = [
      { kind: "search", label: `Tìm kiếm "${shortQuery}"`, atMs: 0 },
    ];

    try {
      let cid = activeId;
      if (!cid) {
        const c = await api.conversations.create({ documentIds: scope });
        cid = c.id;
      }

      const res = await api.conversations.askStream(
        cid,
        { question: q, documentIds: scope.length ? scope : undefined },
        {
          onStatus: (st) => {
            const nowMs = Date.now() - startedAt;
            const stepLabel =
              st.phase === "read" && st.docs?.length
                ? `Đang đọc ${st.docs.slice(0, 2).join(", ")}`
                : st.label || "Đang xử lý...";
            if (liveSteps.length > 0) {
              liveSteps[liveSteps.length - 1] = { ...liveSteps[liveSteps.length - 1], endMs: nowMs };
            }
            liveSteps = [...liveSteps, { kind: st.phase, label: stepLabel, startMs: nowMs, endMs: 999999 }];
            stepTimestamps = [...stepTimestamps, { kind: st.phase, label: stepLabel, atMs: nowMs }];
            if (!hasReceivedDelta) {
              setThinkingLive({ elapsedMs: nowMs, steps: liveSteps });
            }
          },
          onDelta: (piece) => {
            if (!hasReceivedDelta) {
              hasReceivedDelta = true;
              setThinkingLive(null);
              setStreamingId(tempAiId);
              setMsgs((m) => [
                ...m,
                {
                  id: tempAiId,
                  conversationId: cid!,
                  role: "ASSISTANT",
                  content: piece,
                  sources: [],
                  feedback: null,
                  createdAt: new Date().toISOString(),
                },
              ]);
            } else {
              setMsgs((m) =>
                m.map((x) => (x.id === tempAiId ? { ...x, content: x.content + piece } : x)),
              );
            }
          },
        },
        controller.signal,
      );

      const endMs = Date.now() - startedAt;
      const totalSeconds = Number((endMs / 1000).toFixed(1));
      const finalSteps: ThinkingTraceStep[] = stepTimestamps
        .filter((s) => s.kind !== "think")
        .map((s, idx, arr) => {
          const nextMs = arr[idx + 1]?.atMs ?? endMs;
          return {
            kind: s.kind,
            label: s.label,
            durationSeconds: Number((Math.max(100, nextMs - s.atMs) / 1000).toFixed(1)),
          };
        });
      const trace: ThinkingTrace = { totalSeconds, steps: finalSteps };

      setMsgs((m) => {
        const finalMsg: Message = {
          id: res.messageId,
          conversationId: cid!,
          role: "ASSISTANT",
          content: res.answer,
          sources: res.sources ?? [],
          feedback: null,
          trace,
          createdAt: new Date().toISOString(),
        };
        if (m.some((x) => x.id === tempAiId)) {
          return m.map((x) => (x.id === tempAiId ? finalMsg : x));
        }
        return [...m, finalMsg];
      });
      emit("conversations");
      if (cid !== activeId) {
        skipLoad.current = cid;
        router.replace(`/chat?c=${cid}`);
      }
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") {
        if (!hasReceivedDelta) {
          setMsgs((m) => m.filter((x) => x.id !== tempUserId));
          setInput(q);
        }
      } else {
        toast(errMsg(e), "error");
        setMsgs((m) => m.filter((x) => x.id !== tempUserId && x.id !== tempAiId));
        setInput(q);
      }
    } finally {
      window.clearInterval(timer);
      abortRef.current = null;
      setThinking(false);
      setStreamingId(null);
      setThinkingLive(null);
    }
  };

  const newChat = () => {
    router.push("/chat");
    setSidebar(false);
  };

  return (
    <div className="flex h-full">
      {/* Danh sách hội thoại */}
      {sidebar && <div className="fixed inset-0 z-20 bg-slate-900/20 md:hidden" onClick={() => setSidebar(false)} />}
      <aside className={cn("flex w-72 max-w-[85vw] shrink-0 flex-col border-r border-slate-100 bg-white max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-30 max-md:shadow-xl", !sidebar && "max-md:hidden")}>
        <div className="flex items-center gap-2 p-3">
          <Button variant="primary" icon="plus" className="min-w-0 flex-1" onClick={newChat}>
            Cuộc trò chuyện mới
          </Button>
          <IconButton icon="x" label="Đóng danh sách" className="md:hidden" onClick={() => setSidebar(false)} />
        </div>
        <div className="px-4 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-slate-400">Lịch sử</div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {convs.data?.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-400">Chưa có cuộc trò chuyện</li>}
          {convs.data?.map((c) => (
            <li key={c.id} className="group relative">
              <button
                onClick={() => {
                  router.push(`/chat?c=${c.id}`);
                  setSidebar(false);
                }}
                className={cn("flex w-full flex-col rounded-lg px-3 py-2 pr-16 text-left", c.id === activeId ? "bg-brand-50" : "hover:bg-slate-50")}
              >
                <span className={cn("truncate text-sm", c.id === activeId ? "font-medium text-brand-800" : "text-slate-700")}>{c.title}</span>
                <span className="text-xs text-slate-400">
                  {timeAgo(c.updatedAt)}
                  {(c.documentIds?.length ?? 0) > 0 && ` · ${c.documentIds?.length} tài liệu`}
                </span>
              </button>
              <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center transition md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                <IconButton
                  icon="edit"
                  label="Đổi tên hội thoại"
                  size={14}
                  className="h-7 w-7"
                  onClick={async () => {
                    const nextTitle = await dialog.prompt({
                      title: "Đổi tên cuộc trò chuyện",
                      label: "Tên mới",
                      initial: c.title,
                      confirmLabel: "Lưu",
                    });
                    if (!nextTitle || !nextTitle.trim() || nextTitle.trim() === c.title) return;
                    try {
                      await api.conversations.rename(c.id, nextTitle.trim());
                      emit("conversations");
                      toast("Đã đổi tên hội thoại");
                    } catch (e) {
                      toast(errMsg(e), "error");
                    }
                  }}
                />
                <IconButton
                  icon="trash"
                  label="Xóa hội thoại"
                  size={14}
                  className="h-7 w-7 text-red-500 hover:text-red-600"
                  onClick={async () => {
                    const ok = await dialog.confirm({ title: "Xóa cuộc trò chuyện?", message: `“${c.title}” và toàn bộ tin nhắn sẽ bị xóa.`, confirmLabel: "Xóa", danger: true });
                    if (!ok) return;
                    try {
                      await api.conversations.remove(c.id);
                      emit("conversations");
                      if (c.id === activeId) router.push("/chat");
                    } catch (e) {
                      toast(errMsg(e), "error");
                    }
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </aside>

      {/* Khung chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-4 sm:py-3">
          <IconButton icon="menu" label="Lịch sử hội thoại" className="md:hidden" onClick={() => setSidebar(true)} />
          <div className="min-w-0 flex-1 basis-40">
            <h1 className="truncate font-semibold text-slate-900">{convs.data?.find((c) => c.id === activeId)?.title ?? "Hỏi đáp với tài liệu"}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {(scope?.length ?? 0) === 0 ? (
                <span className="text-xs text-slate-500">Phạm vi: tất cả tài liệu bạn có quyền truy cập</span>
              ) : (
                scope.map((id) => {
                  const d = docById.get(id);
                  return (
                    <span key={id} className="inline-flex max-w-56 items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-2 pr-1 text-xs text-slate-700">
                      {d && <FileIcon doc={d} size={12} />}
                      <span className="truncate">{d?.title ?? id}</span>
                      {!activeId && (
                        <button aria-label="Bỏ tài liệu" onClick={() => setScope((s) => s.filter((x) => x !== id))} className="rounded-full p-0.5 hover:bg-slate-200">
                          <Icon name="x" size={11} />
                        </button>
                      )}
                    </span>
                  );
                })
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {msgs.length > 0 && (
              <Button
                size="sm"
                icon="download"
                variant="ghost"
                className="max-sm:px-2"
                onClick={() => {
                  const convTitle = convs.data?.find((c) => c.id === activeId)?.title ?? "Hội thoại DocAI";
                  const lines: string[] = [
                    `# ${convTitle}`,
                    "",
                    `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`,
                    "",
                    "---",
                    "",
                  ];
                  for (const msg of msgs) {
                    lines.push(msg.role === "USER" ? "## Câu hỏi" : "## Trợ lý DocAI");
                    lines.push("");
                    lines.push(msg.content);
                    if (msg.sources?.length) {
                      lines.push("");
                      lines.push("**Nguồn tham khảo:**");
                      for (const s of dedupeSources(msg.sources)) {
                        const doc = docById.get(s.documentId);
                        const loc = formatSourceLocation(s, doc);
                        lines.push(`- ${s.documentTitle ?? doc?.title ?? s.documentId}${loc ? ` (${loc})` : ""}`);
                      }
                    }
                    lines.push("");
                  }
                  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
                  const safeName = convTitle.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60) || "hoi-thoai";
                  saveBlob(blob, `${safeName}.md`);
                  toast("Đã xuất lịch sử hội thoại (.md)");
                }}
              >
                <span className="max-sm:hidden">Xuất (.md)</span>
              </Button>
            )}
            <Button size="sm" icon="fileText" onClick={() => setPicker(true)}>
              {(scope?.length ?? 0) > 0 ? "Đổi tài liệu" : "Chọn tài liệu"}
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-6">
            {msgs.length === 0 && !thinking ? (
              <div className="flex flex-col items-center pt-10 text-center">
                <LogoMark size={56} />
                <h2 className="mt-4 text-xl font-semibold text-slate-900">
                  {scope.length === 1 && docById.get(scope[0])
                    ? `Hỏi đáp về “${docById.get(scope[0])?.title}”`
                    : scope.length > 1
                      ? `Hỏi đáp về ${scope.length} tài liệu đã chọn`
                      : "Hỏi bất cứ điều gì về tài liệu của bạn"}
                </h2>
                <p className="mt-1 max-w-md text-sm text-slate-500">
                  {scope.length === 1 && docById.get(scope[0])
                    ? "AI sẽ truy xuất các phân đoạn văn bản (RAG) trực tiếp từ tài liệu này để giải đáp thắc mắc của bạn."
                    : scope.length > 1
                      ? `AI sẽ tổng hợp và trích xuất thông tin đối chiếu giữa ${scope.length} tài liệu được chọn.`
                      : "AI truy xuất các đoạn văn bản liên quan (RAG) và trả lời kèm nguồn tham khảo từ các tài liệu bạn có quyền truy cập."}
                </p>
                <div className="mt-6 grid w-full max-w-xl gap-2.5 sm:grid-cols-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s)}
                      className="group flex items-start gap-2.5 rounded-xl p-3 text-left text-sm text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50 hover:ring-brand-300"
                    >
                      <span className="mt-0.5 shrink-0 text-brand-500 opacity-60 transition group-hover:opacity-100">
                        <Icon name="sparkles" size={15} />
                      </span>
                      <span className="flex-1 leading-snug">{s}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {msgs.map((m) => (
                  <ChatMessage
                    key={m.id}
                    m={m}
                    streaming={m.id === streamingId}
                    docById={docById}
                    onFeedback={(fb) => setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, feedback: fb } : x)))}
                  />
                ))}
                {thinking && thinkingLive && !streamingId && (
                  <LiveThinkingTrace elapsedMs={thinkingLive.elapsedMs} steps={thinkingLive.steps} />
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>
        </div>

        <form
          className="mx-auto w-full max-w-3xl px-4 pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <div className="flex items-end gap-2 rounded-2xl bg-white p-2 shadow-lg ring-1 ring-slate-200 focus-within:ring-brand-400">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder="Đặt câu hỏi... (Enter để gửi, Shift+Enter xuống dòng)"
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] text-slate-800 placeholder:text-slate-400 focus:outline-none"
              style={{ fieldSizing: "content" } as React.CSSProperties}
            />
            {thinking ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                aria-label="Dừng tạo"
                title="Dừng trả lời"
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                <span className="h-2.5 w-2.5 rounded-xs bg-white" />
                Dừng
              </button>
            ) : (
              <button type="submit" disabled={!input.trim()} aria-label="Gửi" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-400">
                <Icon name="send" size={18} />
              </button>
            )}
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">AI có thể nhầm lẫn. Hãy đối chiếu với nguồn tham khảo.</p>
        </form>
      </section>

      <DocPicker
        open={picker}
        docs={allDocs}
        selected={scope}
        onClose={() => setPicker(false)}
        onSave={(ids) => {
          setPicker(false);
          // Đổi phạm vi trong hội thoại đang có -> bắt đầu hội thoại mới với phạm vi đó
          if (activeId) router.push(ids.length ? `/chat?doc=${ids.map(encodeURIComponent).join(",")}` : "/chat");
          else setScope(ids);
        }}
      />
    </div>
  );
}

function BotAvatar({ thinking }: { thinking?: boolean }) {
  return (
    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-brand-500 to-brand-700 text-white", thinking && "animate-pulse")}>
      <Icon name="sparkles" size={16} />
    </span>
  );
}

function LiveThinkingTrace({
  elapsedMs,
  steps,
}: {
  elapsedMs: number;
  steps: { kind: ThinkingTraceStep["kind"]; label: string; startMs: number; endMs: number }[];
}) {
  const visibleSteps = steps.filter((s) => elapsedMs >= s.startMs);
  return (
    <div className="flex gap-3">
      <BotAvatar thinking />
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <span className="inline-block h-2 w-2 animate-ping rounded-full bg-brand-500" />
          <span>Thinking</span>
          <span className="tabular-nums text-slate-400">{(elapsedMs / 1000).toFixed(1)}s</span>
        </div>
        <div className="mt-2 space-y-1.5 border-l border-slate-200 pl-3">
          {visibleSteps.map((s, idx) => {
            const isLast = idx === steps.length - 1;
            const done = !isLast && elapsedMs >= s.endMs;
            const stepSec = done ? (s.endMs - s.startMs) / 1000 : Math.max(0, (elapsedMs - s.startMs) / 1000);
            return (
              <div key={idx} className="flex items-center gap-2 text-[13px] text-slate-500">
                <Icon
                  name={s.kind === "search" ? "search" : s.kind === "read" ? "fileText" : "sparkles"}
                  size={13}
                  className={cn("shrink-0", done ? "text-slate-400" : "animate-pulse text-brand-600")}
                />
                <span className={cn("min-w-0 truncate", !done && "text-slate-700")}>{s.label}</span>
                <span className="shrink-0 tabular-nums text-xs text-slate-400">{stepSec.toFixed(1)}s</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CompletedTrace({ trace }: { trace: ThinkingTrace }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-slate-600"
      >
        <span>Worked for {trace.totalSeconds.toFixed(1)}s</span>
        <Icon name={open ? "chevronDown" : "chevronRight"} size={13} />
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 border-l border-slate-200 pl-3">
          {trace.steps.map((s, idx) => (
            <div key={idx} className="flex items-center gap-2 text-xs text-slate-500">
              <Icon name={s.kind === "search" ? "search" : s.kind === "read" ? "fileText" : "sparkles"} size={12} className="shrink-0 text-slate-400" />
              <span className="min-w-0 truncate">{s.label}</span>
              <span className="shrink-0 tabular-nums text-slate-400">{s.durationSeconds.toFixed(1)}s</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatSourceLocation(s: Source, doc?: DocumentItem): string | null {
  const fmt = (s.documentFormat ?? doc?.format ?? "").toLowerCase();
  if (s.sheet) return `Bảng "${s.sheet}"`;
  if (s.page && s.page > 0) {
    if (["ppt", "pptx", "ppsx", "potx", "odp"].includes(fmt)) return `Slide ${s.page}`;
    if (fmt === "pdf") return `Trang ${s.page}`;
  }
  if (s.chunkIndex && s.chunkIndex > 0) return `Đoạn #${s.chunkIndex}`;
  if (s.page && s.page > 0) return `Đoạn #${s.page}`;
  return null;
}

function dedupeSources(sources: Source[]): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const s of sources) {
    const key = `${s.documentId}:${s.sheet ?? ""}:${s.page || 0}:${s.chunkIndex ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= 6) break;
  }
  return out;
}

function formatFallbackOrigin(sources: Message["sources"], docById: Map<string, DocumentItem>): string | null {
  if (!sources?.length) return null;
  const titles = new Set<string>();
  for (const s of sources) {
    titles.add(s.documentTitle ?? docById.get(s.documentId)?.title ?? s.documentId);
  }
  return Array.from(titles).join(", ");
}

function ChatMessage({ m, streaming, docById, onFeedback }: { m: Message; streaming?: boolean; docById: Map<string, DocumentItem>; onFeedback: (f: Feedback) => void }) {
  const { user } = useAuth();
  const ui = useDriveUI();
  const toast = useToast();
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [savingComment, setSavingComment] = useState(false);

  if (m.role === "USER") {
    return (
      <div className="flex justify-end gap-3">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-2.5 text-[15px] text-white">{m.content}</div>
        <Avatar name={user?.fullName ?? "Tôi"} size={32} />
      </div>
    );
  }

  const fb = async (v: Feedback) => {
    if (m.id.startsWith("tmp-")) return;
    try {
      await api.conversations.feedback(m.id, v);
      onFeedback(v);
      if (v === "DISLIKE") {
        setShowCommentBox(true);
      } else {
        setShowCommentBox(false);
        toast("Cảm ơn phản hồi của bạn!");
      }
    } catch (e) {
      toast(errMsg(e), "error");
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) {
      setShowCommentBox(false);
      return;
    }
    setSavingComment(true);
    try {
      await api.conversations.feedback(m.id, "DISLIKE", commentText.trim());
      setShowCommentBox(false);
      setCommentText("");
      toast("Đã gửi góp ý chi tiết. Cảm ơn bạn!");
    } catch (err) {
      toast(errMsg(err), "error");
    } finally {
      setSavingComment(false);
    }
  };

  const openCitation = async (s: Source, key: string) => {
    setOpeningKey(key);
    try {
      const doc = docById.get(s.documentId) ?? (await api.documents.get(s.documentId));
      ui.preview(doc, {
        page: s.page > 0 ? s.page : undefined,
        sheet: s.sheet,
        snippet: s.snippet,
        focusText: m.content,
        chunkId: s.chunkId,
        chunkIndex: s.chunkIndex,
      });
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setOpeningKey(null);
    }
  };

  const uniqueSources = dedupeSources(m.sources ?? []);
  const fallbackOrigin = !/nguồn gốc\s*:/i.test(m.content) && uniqueSources.length === 0 ? formatFallbackOrigin(m.sources, docById) : null;

  return (
    <div className="flex gap-3">
      <BotAvatar thinking={streaming} />
      <div className="min-w-0 flex-1">
        {m.trace && <CompletedTrace trace={m.trace} />}
        <div className="text-[15px] leading-relaxed text-slate-800">
          <RichText text={m.content} />
          {streaming && (
            <span className="ml-1 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-xs bg-brand-500 align-baseline" />
          )}
        </div>
        {!streaming && fallbackOrigin && <p className="mt-3 border-t border-slate-100 pt-2 text-[13px] text-slate-500"><span className="font-medium text-slate-600">Nguồn gốc:</span> {fallbackOrigin}.</p>}
        {uniqueSources.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-medium text-slate-500">Kiểm chứng:</span>
            {uniqueSources.map((s, idx) => {
              const doc = docById.get(s.documentId);
              const title = s.documentTitle ?? doc?.title ?? `Tài liệu #${s.documentId}`;
              const locLabel = formatSourceLocation(s, doc);
              const key = `${s.chunkId}-${idx}`;
              const previewTip = s.snippet
                ? s.snippet.replace(/^#{1,3}\s+[^\n]*\n*/gm, "").replace(/\s+/g, " ").trim()
                : "Mở bản xem trước tại vị trí trích dẫn";
              return (
                <button
                  key={key}
                  type="button"
                  title={previewTip}
                  disabled={openingKey === key}
                  onClick={() => openCitation(s, key)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/90 px-2.5 py-1 text-left text-xs text-slate-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-60"
                >
                  <Icon name="eye" size={12} className="shrink-0 text-brand-600" />
                  <span className="max-w-[200px] truncate font-medium">{title}</span>
                  {locLabel && (
                    <span className="shrink-0 rounded bg-brand-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800">
                      {locLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {!streaming && (
        <div className="mt-2 flex items-center gap-1">
          <IconButton icon="thumbsUp" label="Hữu ích" size={15} className={cn("h-7 w-7", m.feedback === "LIKE" && "bg-emerald-50 text-emerald-600")} onClick={() => fb("LIKE")} />
          <IconButton icon="thumbsDown" label="Chưa tốt" size={15} className={cn("h-7 w-7", m.feedback === "DISLIKE" && "bg-red-50 text-red-600")} onClick={() => fb("DISLIKE")} />
          <IconButton
            icon="copy"
            label="Sao chép"
            size={15}
            className="h-7 w-7"
            onClick={() => {
              navigator.clipboard?.writeText(m.content.replace(/\*\*|`/g, "")).then(() => toast("Đã sao chép"), () => {});
            }}
          />
        </div>
        )}
        {showCommentBox && (
          <form onSubmit={submitComment} className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200 sm:flex-nowrap">
            <input
              className={cn(inputCls, "h-8 min-w-0 flex-1 basis-40 text-xs")}
              placeholder="Góp ý thêm để cải thiện câu trả lời (không bắt buộc)..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Button type="submit" size="sm" variant="primary" loading={savingComment}>
                Gửi
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowCommentBox(false)}>
                Đóng
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function DocPicker({ open, docs, selected, onClose, onSave }: { open: boolean; docs: DocumentItem[]; selected: string[]; onClose: () => void; onSave: (ids: string[]) => void }) {
  const [sel, setSel] = useState<string[]>(selected);
  const [filter, setFilter] = useState("");
  const [pickerTab, setPickerTab] = useState<"docs" | "cats">("docs");
  const cats = useAsync(() => api.categories.list(), [], ["categories"], { enabled: open });

  useEffect(() => {
    if (open) setSel(selected);
  }, [open, selected]);

  const list = docs.filter((d) => d.title.toLowerCase().includes(filter.toLowerCase()));
  const readyDocs = docs.filter((d) => d.processingStatus === "COMPLETED" && d.reviewStatus !== "PENDING" && d.reviewStatus !== "REJECTED");

  const docsInCategory = (catId: string) => {
    const scope = new Set<string>([catId]);
    for (const c of cats.data ?? []) {
      if (c.parentId === catId) scope.add(c.id);
    }
    return readyDocs.filter((d) => d.categories?.some((c) => scope.has(c.id)));
  };

  const toggleCategory = (catId: string) => {
    const matching = docsInCategory(catId).map((d) => d.id);
    if (!matching.length) return;
    const allSelected = matching.every((id) => sel.includes(id));
    if (allSelected) {
      setSel((prev) => prev.filter((id) => !matching.includes(id)));
    } else {
      setSel((prev) => Array.from(new Set([...prev, ...matching])));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chọn tài liệu để hỏi đáp"
      footer={
        <>
          <Button className="mr-auto" variant="ghost" onClick={() => setSel([])}>
            Bỏ chọn tất cả
          </Button>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={() => onSave(sel)}>
            {sel.length ? `Dùng ${sel.length} tài liệu` : "Dùng tất cả tài liệu"}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex shrink-0 rounded-lg bg-slate-100 p-1 text-xs">
          <button
            type="button"
            onClick={() => setPickerTab("docs")}
            className={cn("flex-1 rounded-md px-3 py-1.5 font-medium transition-colors sm:flex-initial", pickerTab === "docs" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}
          >
            Tài liệu ({docs.length})
          </button>
          <button
            type="button"
            onClick={() => setPickerTab("cats")}
            className={cn("flex-1 rounded-md px-3 py-1.5 font-medium transition-colors sm:flex-initial", pickerTab === "cats" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}
          >
            Theo danh mục ({cats.data?.length ?? 0})
          </button>
        </div>
        <input className={cn(inputCls, "min-w-0 flex-1")} placeholder={pickerTab === "cats" ? "Lọc danh mục..." : "Lọc theo tên..."} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      {pickerTab === "cats" ? (
        <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto">
          {(cats.data ?? []).filter((c) => c.name.toLowerCase().includes(filter.toLowerCase())).length === 0 ? (
            <li className="py-6 text-center text-sm text-slate-500">Không có danh mục phù hợp.</li>
          ) : (
            (cats.data ?? [])
              .filter((c) => c.name.toLowerCase().includes(filter.toLowerCase()))
              .map((c) => {
                const matching = docsInCategory(c.id);
                const selectedCount = matching.filter((d) => sel.includes(d.id)).length;
                const allSelected = matching.length > 0 && selectedCount === matching.length;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={matching.length === 0}
                      onClick={() => toggleCategory(c.id)}
                      style={{ paddingLeft: c.parentId ? 28 : 12 }}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg border py-2.5 pr-3 text-left text-sm transition-colors disabled:opacity-50",
                        allSelected ? "border-brand-300 bg-brand-50/70" : "border-slate-200 bg-white hover:bg-slate-50",
                      )}
                    >
                      <input type="checkbox" readOnly checked={allSelected} className="h-4 w-4 accent-brand-600" />
                      <Icon name="tag" size={15} className={allSelected ? "text-brand-600" : "text-violet-500"} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-slate-800">{c.name}</div>
                        {c.description && <div className="truncate text-xs text-slate-500">{c.description}</div>}
                      </div>
                      <span className="shrink-0 text-xs text-slate-500">
                        {selectedCount > 0 ? `${selectedCount}/${matching.length}` : `${matching.length}`} tài liệu sẵn sàng
                      </span>
                    </button>
                  </li>
                );
              })
          )}
        </ul>
      ) : (
        <ul className="max-h-[50vh] space-y-0.5 overflow-y-auto">
          {list.map((d) => {
            const blocked = d.reviewStatus === "PENDING" || d.reviewStatus === "REJECTED";
            const ready = d.processingStatus === "COMPLETED" && !blocked;
            return (
              <li key={d.id}>
                <label className={cn("flex items-center gap-3 rounded-lg px-2 py-2 text-sm", ready ? "cursor-pointer hover:bg-slate-50" : "opacity-50")}>
                  <input
                    type="checkbox"
                    disabled={!ready}
                    className="h-4 w-4 accent-brand-600"
                    checked={sel.includes(d.id)}
                    onChange={(e) => setSel((s) => (e.target.checked ? [...s, d.id] : s.filter((x) => x !== d.id)))}
                  />
                  <FileIcon doc={d} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-slate-800">{d.title}</div>
                    {d.categories?.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {d.categories.map((c) => (
                          <span key={c.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {c.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {d.reviewStatus === "REJECTED" ? (
                    <span className="text-xs text-red-600">Bị từ chối</span>
                  ) : d.reviewStatus === "PENDING" ? (
                    <span className="text-xs text-amber-600">Chờ duyệt</span>
                  ) : !ready ? (
                    <span className="text-xs text-slate-500">Chưa xử lý xong</span>
                  ) : null}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
