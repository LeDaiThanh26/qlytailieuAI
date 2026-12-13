"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { emit, useAsync } from "@/lib/hooks";
import { cn, errMsg, folderPath, formatBytes, formatDate, isProcessing, saveBlob, timeAgo } from "@/lib/utils";
import type { DocumentComment, DocumentItem, DocumentSummary } from "@/lib/types";
import { useAuth } from "../auth";
import { Icon } from "../icons";
import { Avatar, Badge, Button, EmptyState, ErrorBox, IconButton, Loading, Tabs, inputCls, useDialog, useToast } from "../ui";
import { useDriveUI } from "./drive-ui";
import { FileIcon, ProcessingBadge, ReviewBadge, STEPS, STEP_LABEL, kindInfo } from "./file-bits";
import { VersionDiffDialog } from "./version-diff-dialog";

type Tab = "info" | "versions" | "ai" | "comments" | "reviews";

export function DocumentPanel() {
  const ui = useDriveUI();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("info");
  const id = ui.detailsId;
  useEffect(() => {
    setTab("info");
  }, [id]);
  const doc = useAsync(() => (id ? api.documents.get(id) : Promise.resolve(null)), [id], ["documents"], { enabled: !!id });
  const comments = useAsync(
    () => (id ? api.documents.comments(id) : Promise.resolve([])),
    [id],
    ["comments"],
    { enabled: !!id && !!doc.data && doc.data.id === id },
  );
  const d = doc.data && doc.data.id === id ? doc.data : null;
  const processing = !!d && isProcessing(d);
  const reloadDoc = doc.reload;
  useEffect(() => {
    if (!processing) return;
    const h = setInterval(reloadDoc, 2500);
    return () => clearInterval(h);
  }, [processing, reloadDoc]);

  const toast = useToast();
  if (!id) return null;
  const owner = d?.ownerId === user?.id;
  const isAdmin = user?.role === "ADMIN";
  const isPendingReview = d?.reviewStatus === "PENDING" || (d as any)?.status === "PENDING_REVIEW";
  const isRejected = d?.reviewStatus === "REJECTED" || (d as any)?.status === "REJECTED";
  const isReviewBlocked = isPendingReview || isRejected;

  return (
    <>
      <div className="fixed inset-0 z-20 bg-slate-900/25 backdrop-blur-[1px] xl:hidden" onClick={() => ui.openDetails(null)} />
      <aside className="flex w-full shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-white animate-slide-in sm:w-[400px] max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:max-w-full max-xl:shadow-2xl">
      <div className="flex items-center gap-3 px-4 pb-2 pt-4">
        {d ? <FileIcon doc={d} boxed size={18} /> : <span className="h-9 w-9 rounded-lg bg-slate-100" />}
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-slate-900" title={d?.title}>
          {d?.title ?? "Đang tải..."}
        </h2>
        {d && (
          <button
            type="button"
            onClick={() => void ui.toggleStar(d)}
            aria-label={d.starred ? "Bỏ gắn sao" : "Gắn sao"}
            title={d.starred ? "Bỏ gắn sao" : "Gắn sao"}
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors",
              d.starred ? "text-amber-500 hover:bg-amber-50" : "text-slate-400 hover:bg-slate-100 hover:text-amber-500",
            )}
          >
            <Icon name="star" size={17} className={d.starred ? "fill-amber-400" : undefined} />
          </button>
        )}
        <IconButton icon="x" label="Đóng" onClick={() => ui.openDetails(null)} />
      </div>
      {doc.error && !d ? (
        <ErrorBox error={doc.error} onRetry={doc.reload} />
      ) : !d ? (
        <Loading />
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5 px-4 pb-3">
            <Button size="sm" icon="eye" onClick={() => ui.preview(d)} disabled={isReviewBlocked && !isAdmin}>
              Xem
            </Button>
            {(owner || isAdmin) && (
              <Button
                size="sm"
                icon="download"
                disabled={isReviewBlocked && !isAdmin}
                onClick={async () => {
                  try {
                    const fallback = d.fileName || (d.format ? `${d.title}.${d.format}` : d.title);
                    const f = await api.documents.download(d.id, fallback);
                    const nameToSave = f.fileName && f.fileName !== "download" ? f.fileName : fallback;
                    saveBlob(f.blob, nameToSave);
                  } catch (e) {
                    toast(errMsg(e), "error");
                  }
                }}
              >
                Tải xuống
              </Button>
            )}
            <Button size="sm" icon="sparkles" variant="soft" onClick={() => ui.askAI(d)} disabled={isReviewBlocked || d.processingStatus !== "COMPLETED"}>
              Hỏi AI
            </Button>
            {!isReviewBlocked && d.processingStatus === "COMPLETED" && (
              <Link
                href={`/knowledge-map?docId=${encodeURIComponent(d.id)}&mode=mindmap`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <Icon name="compass" size={15} className="text-brand-600" />
                Mind Map
              </Link>
            )}
            {owner && (
              <Button size="sm" icon="share" onClick={() => ui.share(d)} disabled={isReviewBlocked}>
                Chia sẻ
              </Button>
            )}
          </div>
          {isReviewBlocked && (
            <div
              className={cn(
                "mx-4 mb-3 flex items-start gap-2.5 rounded-xl border p-3 text-xs",
                isRejected
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-amber-200 bg-amber-50 text-amber-800",
              )}
            >
              <Icon name="shield" size={16} className={cn("mt-0.5 shrink-0", isRejected ? "text-red-600" : "text-amber-600")} />
              <div>
                <p className={cn("font-semibold", isRejected ? "text-red-900" : "text-amber-900")}>
                  {isRejected
                    ? isAdmin
                      ? "Tài liệu đã bị từ chối kiểm duyệt (Quyền Admin)"
                      : "Tài liệu đã bị từ chối kiểm duyệt"
                    : isAdmin
                      ? "Tài liệu đang chờ kiểm duyệt (Quyền Admin)"
                      : "Tài liệu đang chờ kiểm duyệt"}
                </p>
                <p className={cn("mt-0.5 leading-relaxed", isRejected ? "text-red-700" : "text-amber-700")}>
                  {isAdmin ? (
                    <>
                      {isRejected ? "Tài liệu này đã bị Admin từ chối." : "AI đã gắn cờ tài liệu này."} Bạn có thể bấm <b>Xem</b> để xem trước tệp, <b>Tải xuống</b>, hoặc kiểm tra tab <b>Nội dung AI</b> và <b>Kiểm duyệt</b>.
                    </>
                  ) : isRejected ? (
                    <>
                      Quản trị viên đã từ chối tài liệu này. Bạn không thể xem, tải xuống, chia sẻ, di chuyển hay hỏi AI. Hãy kiểm tra lý do tại tab <b>Kiểm duyệt</b>, sau đó <b>tải lên phiên bản mới</b> hợp lệ hoặc xóa tài liệu.
                    </>
                  ) : (
                    <>
                      AI đã phát hiện dấu hiệu vi phạm và chuyển tài liệu sang trạng thái chờ duyệt. Bạn không thể xem, chia sẻ, di chuyển hay đổi tên, nhưng có thể <b>tải lên phiên bản mới</b> tại tab &quot;Phiên bản&quot;.
                    </>
                  )}
                </p>
              </div>
            </div>
          )}
          <Tabs<Tab>
            className="px-2"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "info", label: "Chi tiết" },
              { value: "versions", label: "Phiên bản", count: d.currentVersionNumber },
              { value: "ai", label: "Nội dung AI" },
              { value: "comments", label: "Thảo luận", count: comments.data?.length },
              { value: "reviews", label: "Kiểm duyệt" },
            ]}
          />
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "info" && <InfoTab d={d} owner={owner} isPendingReview={isReviewBlocked} />}
            {tab === "versions" && <VersionsTab d={d} owner={owner} isReviewBlocked={isReviewBlocked} />}
            {tab === "ai" && <AiTab d={d} owner={owner} isReviewBlocked={isReviewBlocked} />}
            {tab === "comments" && <CommentsTab d={d} owner={owner} comments={comments} />}
            {tab === "reviews" && <ReviewsTab d={d} />}
          </div>
        </>
      )}
      </aside>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_1fr] gap-2.5 py-1.5 text-sm sm:grid-cols-[120px_1fr] sm:gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-slate-800">{children}</dd>
    </div>
  );
}

function InfoTab({ d, owner, isPendingReview }: { d: DocumentItem; owner: boolean; isPendingReview?: boolean }) {
  const toast = useToast();
  const folders = useAsync(() => (owner ? api.folders.list() : Promise.resolve([])), [owner], ["folders"]);
  const cats = useAsync(() => api.categories.list(), [], ["categories"]);
  const [desc, setDesc] = useState(d.description ?? "");
  const [editCats, setEditCats] = useState(false);
  const [selCats, setSelCats] = useState<string[]>(d.categories?.map((c) => c.id) ?? []);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDesc(d.description ?? "");
    setSelCats(d.categories?.map((c) => c.id) ?? []);
  }, [d.id, d.description, d.categories]);

  const path = folderPath(folders.data ?? [], d.folderId);

  return (
    <div className="space-y-5 p-4">
      <div className={cn("flex h-36 items-center justify-center rounded-xl", kindInfo(d).bg)}>
        <FileIcon doc={d} size={56} />
      </div>

      <div className="flex flex-wrap gap-1.5">
        <ProcessingBadge status={d.processingStatus} />
        <ReviewBadge status={d.reviewStatus} />
        <Badge>v{d.currentVersionNumber}</Badge>
      </div>

      <dl>
        <Row label="Tên tệp">{d.fileName}</Row>
        <Row label="Định dạng">
          {kindInfo(d).label} (.{d.format})
        </Row>
        <Row label="Kích thước">{formatBytes(d.size)}</Row>
        <Row label="Vị trí">{owner ? (path.length ? path.map((f) => f.name).join(" / ") : "Thư viện") : "Được chia sẻ với tôi"}</Row>
        <Row label="Chủ sở hữu">
          <span className="inline-flex items-center gap-2">
            <Avatar name={d.ownerName} size={22} /> {d.ownerName}
          </span>
        </Row>
        <Row label="Đã tạo">{formatDate(d.createdAt, true)}</Row>
        <Row label="Sửa đổi">{formatDate(d.updatedAt, true)}</Row>
      </dl>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">Danh mục</h3>
          {owner && !editCats && !isPendingReview && (
            <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setEditCats(true)}>
              Chỉnh sửa
            </button>
          )}
        </div>
        {!editCats ? (
          <div className="flex flex-wrap gap-1.5">
            {d.categories?.length ? (
              d.categories.map((c) => (
                <Badge key={c.id} tone="purple">
                  <Icon name="tag" size={12} /> {c.name}
                </Badge>
              ))
            ) : (
              <span className="text-sm text-slate-400">Chưa phân loại{d.processingStatus !== "COMPLETED" ? " – AI sẽ gợi ý sau khi xử lý" : ""}</span>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 p-2">
            <div className="max-h-48 space-y-0.5 overflow-y-auto">
              {cats.data?.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50" style={{ paddingLeft: c.parentId ? 28 : 8 }}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-brand-600"
                    checked={selCats.includes(c.id)}
                    onChange={(e) => setSelCats((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))}
                  />
                  {c.name}
                </label>
              ))}
            </div>
            <div className="mt-2 flex justify-end gap-2 border-t border-slate-100 pt-2">
              <Button size="sm" onClick={() => setEditCats(false)}>
                Hủy
              </Button>
              <Button
                size="sm"
                variant="primary"
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api.documents.setCategories(d.id, selCats);
                    emit("documents", "categories");
                    setEditCats(false);
                    toast("Đã cập nhật danh mục");
                  } catch (e) {
                    toast(errMsg(e), "error");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Lưu
              </Button>
            </div>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Mô tả</h3>
        {owner && !isPendingReview ? (
          <>
            <textarea rows={3} className={inputCls} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Thêm mô tả cho tài liệu..." />
            {desc !== (d.description ?? "") && (
              <div className="mt-2 flex justify-end">
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await api.documents.update(d.id, { description: desc });
                      emit("documents");
                      toast("Đã lưu mô tả");
                    } catch (e) {
                      toast(errMsg(e), "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Lưu
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-600 whitespace-pre-wrap">{d.description || "Không có mô tả"}</p>
        )}
      </section>

      {d.metadata && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Siêu dữ liệu (Metadata)</h3>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            {(() => {
              try {
                const parsed = JSON.parse(d.metadata);
                if (typeof parsed === "object" && parsed !== null) {
                  return (
                    <dl className="space-y-1.5">
                      {Object.entries(parsed).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between gap-2 border-b border-slate-200/60 pb-1 text-xs last:border-0 last:pb-0">
                          <dt className="shrink-0 font-medium text-slate-500">{k}</dt>
                          <dd className="min-w-0 flex-1 truncate text-right font-mono text-slate-800" title={String(v)}>
                            {String(v)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  );
                }
              } catch {}
              return <pre className="whitespace-pre-wrap font-mono text-[11px]">{d.metadata}</pre>;
            })()}
          </div>
        </section>
      )}
    </div>
  );
}

function VersionsTab({ d, owner, isReviewBlocked }: { d: DocumentItem; owner: boolean; isReviewBlocked?: boolean }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const ui = useDriveUI();
  const toast = useToast();
  const dialog = useDialog();
  const versions = useAsync(() => api.documents.versions(d.id), [d.id, d.currentVersionId], ["documents"]);
  const [diffPair, setDiffPair] = useState<{ baseId: string; targetId: string } | null>(null);

  const versionList = versions.data ?? [];
  const currentOrLatest = versionList.find((v) => v.current) ?? versionList[0];

  return (
    <div className="p-4">
      <div className="mb-4 flex flex-col gap-2">
        {owner && (
          <Button icon="upload" variant="soft" className="w-full" onClick={() => ui.newVersion(d)}>
            Tải lên phiên bản mới
          </Button>
        )}
        {versionList.length >= 2 && (
          <Button
            icon="layers"
            variant="secondary"
            className="w-full"
            onClick={() => {
              const sortedAsc = [...versionList].sort((a, b) => a.versionNumber - b.versionNumber);
              const target = sortedAsc.find((v) => v.current) ?? sortedAsc[sortedAsc.length - 1];
              const base = sortedAsc.filter((v) => v.id !== target.id).slice(-1)[0] ?? sortedAsc[0];
              setDiffPair({ baseId: base.id, targetId: target.id });
            }}
          >
            So sánh phiên bản & AI Changelog
          </Button>
        )}
      </div>
      {versions.loading && !versions.data ? (
        <Loading />
      ) : versions.error ? (
        <ErrorBox error={versions.error} onRetry={versions.reload} />
      ) : (
        <ol className="relative space-y-4 border-l-2 border-slate-100 pl-5">
          {versions.data?.map((v) => (
            <li key={v.id} className="relative">
              <span className={cn("absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white", v.current ? "bg-brand-600" : "bg-slate-300")} />
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    Phiên bản {v.versionNumber} {v.current && <Badge tone="blue">Hiện hành</Badge>}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {v.fileName} · {formatBytes(v.size)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {v.uploadedBy || d.ownerName || "Người dùng"} · {formatDate(v.createdAt, true)}
                  </div>
                  {(v.note || (v.versionNumber === 1 ? "Bản đầu tiên" : undefined)) && (
                    <div className="mt-1 rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-600">
                      {v.note || "Bản đầu tiên"}
                    </div>
                  )}
                </div>
                {versionList.length >= 2 && currentOrLatest && v.id !== currentOrLatest.id && (
                  <IconButton
                    icon="layers"
                    label={`So sánh với v${currentOrLatest.versionNumber}`}
                    onClick={() => setDiffPair({ baseId: v.id, targetId: currentOrLatest.id })}
                  />
                )}
                {(owner || isAdmin) && (!isReviewBlocked || isAdmin) && (
                  <IconButton
                    icon="download"
                    label="Tải phiên bản này"
                    onClick={async () => {
                      try {
                        const fallback = v.fileName || d.fileName || (d.format ? `${d.title}.${d.format}` : d.title);
                        const f = await api.documents.downloadVersion(d.id, v.id, fallback);
                        const nameToSave = f.fileName && f.fileName !== "download" ? f.fileName : fallback;
                        saveBlob(f.blob, nameToSave);
                      } catch (e) {
                        toast(errMsg(e), "error");
                      }
                    }}
                  />
                )}
                {owner && !v.current && !isReviewBlocked && (
                  <IconButton
                    icon="history"
                    label="Khôi phục phiên bản này"
                    onClick={async () => {
                      const ok = await dialog.confirm({
                        title: `Khôi phục phiên bản ${v.versionNumber}?`,
                        message: `Hệ thống sẽ tạo phiên bản mới v${d.currentVersionNumber + 1} từ nội dung của v${v.versionNumber}. Lịch sử các phiên bản cũ vẫn được giữ nguyên.`,
                        confirmLabel: "Khôi phục",
                      });
                      if (!ok) return;
                      try {
                        await api.documents.restoreVersion(d.id, v.id);
                        emit("documents");
                        toast(`Đã khôi phục từ phiên bản ${v.versionNumber}`);
                      } catch (e) {
                        toast(errMsg(e), "error");
                      }
                    }}
                  />
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {diffPair && versionList.length >= 2 && (
        <VersionDiffDialog
          doc={d}
          versions={versionList}
          initialBaseId={diffPair.baseId}
          initialTargetId={diffPair.targetId}
          onClose={() => setDiffPair(null)}
        />
      )}
    </div>
  );
}

function AiTab({ d, owner, isReviewBlocked }: { d: DocumentItem; owner: boolean; isReviewBlocked?: boolean }) {
  const ui = useDriveUI();
  const toast = useToast();
  const [view, setView] = useState<"text" | "chunks">("text");

  const task = useAsync(() => api.processing.status(d.id), [d.id, d.processingStatus], ["documents"]);
  const t = task.data;
  const isFinished = t?.status === "COMPLETED" || t?.status === "FAILED";
  const running = isProcessing(d) || (!!t && !isFinished);

  const reloadTask = task.reload;
  useEffect(() => {
    if (!running) return;
    const h = setInterval(reloadTask, 1500);
    return () => clearInterval(h);
  }, [running, reloadTask]);

  useEffect(() => {
    if (t?.status === "COMPLETED" && d.processingStatus !== "COMPLETED") {
      emit("documents");
    }
  }, [t?.status, d.processingStatus]);

  const content = useAsync(() => api.processing.content(d.id), [d.id, d.processingStatus, t?.status], ["documents"]);
  const chunks = useAsync(() => api.processing.chunks(d.id), [d.id, d.processingStatus, t?.status], ["documents"]);
  const cachedSummary = useAsync<DocumentSummary | null>(
    () => (content.data ? api.processing.getSummary(d.id) : Promise.resolve(null)),
    [d.id, content.data?.versionId],
    ["documents"],
    { enabled: !!content.data },
  );
  const [summaryData, setSummaryData] = useState<DocumentSummary | null>(null);
  const [summarizing, setSummarizing] = useState(false);

  useEffect(() => {
    setSummaryData(cachedSummary.data ?? null);
  }, [cachedSummary.data, d.id]);

  const generateSummary = async (refresh = false) => {
    setSummarizing(true);
    try {
      const res = await api.processing.summarize(d.id, refresh);
      setSummaryData(res);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setSummarizing(false);
    }
  };

  const stepIdx = t ? STEPS.indexOf(t.step) : -1;

  return (
    <div className="space-y-5 p-4">
      <section className="rounded-xl border border-slate-200 p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">Tác vụ xử lý</h3>
          <ProcessingBadge status={d.processingStatus} />
        </div>
        {!t ? (
          <p className="text-sm text-slate-500">{task.loading ? "Đang tải..." : "Chưa có tác vụ xử lý."}</p>
        ) : (
          <>
            <ol className="space-y-1.5">
              {STEPS.slice(1).map((s, i) => {
                const idx = i + 1;
                const done = t.status === "COMPLETED" || idx < stepIdx;
                const current = idx === stepIdx && t.status !== "COMPLETED";
                const failed = current && t.status === "FAILED";
                return (
                  <li key={s} className="flex items-center gap-2.5 text-[13px]">
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded-full text-white",
                        failed ? "bg-red-500" : done ? "bg-emerald-500" : current ? "bg-brand-500 animate-pulse" : "bg-slate-200",
                      )}
                    >
                      {failed ? <Icon name="x" size={12} /> : done ? <Icon name="check" size={12} /> : null}
                    </span>
                    <span className={cn(done || current ? "text-slate-800" : "text-slate-400", failed && "text-red-700")}>{STEP_LABEL[s]}</span>
                  </li>
                );
              })}
            </ol>
            {t.status !== "COMPLETED" && t.status !== "FAILED" && (
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-500 transition-all duration-700" style={{ width: `${Math.max(4, t.progress)}%` }} />
              </div>
            )}
            {t.errorMessage && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{t.errorMessage}</p>}
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                Mã tác vụ: <code className="text-slate-700">{t.id}</code>
              </span>
              <span>{timeAgo(t.updatedAt)}</span>
            </div>
            {owner && !isReviewBlocked && (t.status === "FAILED" || t.status === "COMPLETED") && (
              <Button
                size="sm"
                className="mt-3 w-full"
                icon="refresh"
                variant={t.status === "FAILED" ? "primary" : "secondary"}
                onClick={async () => {
                  try {
                    const nt = t.status === "FAILED" ? await api.processing.retry(t.id) : await api.processing.start(d.id);
                    ui.track(d.title, nt);
                    emit("documents");
                  } catch (e) {
                    toast(errMsg(e), "error");
                  }
                }}
              >
                {t.status === "FAILED" ? "Thử lại tác vụ" : "Xử lý lại"}
              </Button>
            )}
          </>
        )}
      </section>

      {content.data ? (
        <section>
          <div className="mb-3 grid grid-cols-3 gap-2 text-center">
            <Stat label="Số trang" value={content.data.pageCount} />
            <Stat label="Đoạn văn bản" value={chunks.data?.length ?? "–"} />
            <Stat label="OCR" value={content.data.usedOcr ? "Có" : "Không"} />
          </div>

          {/* Tóm tắt tài liệu tự động bằng AI */}
          <div className="mb-4 rounded-xl border border-brand-200/80 bg-brand-50/40 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-brand-900">
                <Icon name="sparkles" size={15} className="text-brand-600" />
                Tóm tắt AI
              </div>
              {summaryData ? (
                <Button size="sm" variant="ghost" icon="refresh" loading={summarizing} onClick={() => generateSummary(true)}>
                  Tạo lại
                </Button>
              ) : (
                <Button size="sm" variant="primary" icon="sparkles" loading={summarizing} onClick={() => generateSummary(false)}>
                  Tóm tắt tài liệu
                </Button>
              )}
            </div>
            {summaryData ? (
              <div className="mt-2.5 space-y-2.5 text-[13px] leading-relaxed text-slate-700">
                <p>{summaryData.summary}</p>
                {summaryData.keyPoints.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-xs text-slate-600">
                    {summaryData.keyPoints.map((kp, idx) => (
                      <li key={idx}>{kp}</li>
                    ))}
                  </ul>
                )}
                {summaryData.suggestedQuestions.length > 0 && !isReviewBlocked && (
                  <div className="pt-1">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-700">
                      Câu hỏi gợi ý cho RAG
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {summaryData.suggestedQuestions.map((sq) => (
                        <Link
                          key={sq}
                          href={`/chat?doc=${encodeURIComponent(d.id)}&q=${encodeURIComponent(sq)}`}
                          className="rounded-lg border border-brand-200 bg-white px-2.5 py-1.5 text-xs text-brand-800 transition hover:border-brand-400 hover:bg-brand-50"
                        >
                          → {sq}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">
                Bấm “Tóm tắt tài liệu” để AI tổng hợp ý chính và gợi ý câu hỏi hỏi đáp.
              </p>
            )}
          </div>

          <div className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-1 text-[13px]">
            {(["text", "chunks"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={cn("flex-1 rounded-md py-1.5 font-medium", view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>
                {v === "text" ? "Nội dung trích xuất" : "Các đoạn (chunks)"}
              </button>
            ))}
          </div>
          {view === "text" ? (
            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3.5 text-[13px] leading-relaxed text-slate-700">{content.data.text}</div>
          ) : (
            <ul className="space-y-2">
              {chunks.data?.map((c, i) => {
                const seq = typeof c.index === "number" && !isNaN(c.index) ? c.index + 1 : ((c as any).sequenceNumber ?? i + 1);
                const page = c.page ?? 1;
                const text = c.text || (c as any).content || "";
                const tokens = typeof c.tokenCount === "number" && !isNaN(c.tokenCount) ? c.tokenCount : (text ? Math.ceil(text.trim().split(/\s+/).length * 1.3) : 0);
                return (
                  <li key={c.id ?? i} className="rounded-xl border border-slate-200 p-3">
                    <div className="mb-1 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      <span>#{seq}</span>
                      <span>Trang {page}</span>
                      <span>{tokens} token</span>
                    </div>
                    <p className="line-clamp-4 text-[13px] leading-relaxed text-slate-700">{text}</p>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-400">Trích xuất {formatDate(content.data.extractedAt, true)} · ngôn ngữ: {content.data.language}</p>
        </section>
      ) : (
        !content.loading && <EmptyState icon="sparkles" title="Chưa có nội dung trích xuất" description="Nội dung và các đoạn văn bản sẽ hiển thị sau khi AI xử lý xong." />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2.5">
      <div className="text-base font-semibold text-slate-900">{value}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}

function ReviewsTab({ d }: { d: DocumentItem }) {
  const reviews = useAsync(() => api.documents.reviews(d.id), [d.id], ["reviews", "documents"]);
  if (reviews.loading && !reviews.data) return <Loading />;
  if (reviews.error) return <ErrorBox error={reviews.error} />;
  if (!reviews.data?.length)
    return <EmptyState icon="shield" title="Không cần kiểm duyệt" description="Tài liệu đã vượt qua kiểm tra tự động về định dạng, kích thước và nội dung." />;
  return (
    <ul className="space-y-3 p-4">
      {reviews.data.map((r) => (
        <li key={r.id} className="rounded-xl border border-slate-200 p-3.5 text-sm">
          <div className="mb-2 flex items-center justify-between">
            <ReviewBadge status={r.status} />
            <span className="text-xs text-slate-500">{formatDate(r.createdAt, true)}</span>
          </div>
          <ul className="mb-2 list-inside list-disc text-[13px] text-slate-600">
            {r.flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {r.reviewerName && (
            <p className="text-xs text-slate-500">
              Người duyệt: {r.reviewerName} · {formatDate(r.reviewedAt, true)}
            </p>
          )}
          {r.reason && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">Lý do: {r.reason}</p>}
        </li>
      ))}
    </ul>
  );
}

function CommentsTab({
  d,
  owner,
  comments,
}: {
  d: DocumentItem;
  owner: boolean;
  comments: ReturnType<typeof useAsync<DocumentComment[]>>;
}) {
  const { user } = useAuth();
  const ui = useDriveUI();
  const toast = useToast();
  const dialog = useDialog();
  const [content, setContent] = useState("");
  const [pageHint, setPageHint] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || submitting) return;
    const parsedPage = pageHint.trim() ? Number.parseInt(pageHint.trim(), 10) : null;
    if (parsedPage !== null && (!Number.isFinite(parsedPage) || parsedPage <= 0)) {
      toast("Số trang không hợp lệ.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.documents.addComment(d.id, { content: trimmed, pageHint: parsedPage });
      comments.setData([...(comments.data ?? []), created]);
      setContent("");
      setPageHint("");
      emit("comments");
    } catch (err) {
      toast(errMsg(err), "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(c: DocumentComment) {
    const ok = await dialog.confirm({
      title: "Xóa bình luận",
      message: "Bạn có chắc muốn xóa bình luận này không?",
      confirmLabel: "Xóa",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.documents.deleteComment(d.id, c.id);
      comments.setData((comments.data ?? []).filter((x) => x.id !== c.id));
      emit("comments");
    } catch (err) {
      toast(errMsg(err), "error");
    }
  }

  return (
    <div className="flex h-full flex-col">
      <form onSubmit={submit} className="border-b border-slate-100 p-4">
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Nhập ghi chú hoặc bình luận trao đổi về tài liệu này..."
          className={cn(inputCls, "resize-none text-[13px]")}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Trang:</span>
            <input
              type="number"
              min={1}
              value={pageHint}
              onChange={(e) => setPageHint(e.target.value)}
              placeholder="Tùy chọn"
              className={cn(inputCls, "w-24 py-1 text-xs")}
            />
          </div>
          <Button type="submit" size="sm" loading={submitting} disabled={!content.trim()}>
            Gửi bình luận
          </Button>
        </div>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {comments.loading && !comments.data ? (
          <Loading />
        ) : comments.error ? (
          <ErrorBox error={comments.error} onRetry={comments.reload} />
        ) : !comments.data?.length ? (
          <EmptyState
            icon="users"
            title="Chưa có bình luận"
            description="Ghi chú lại điểm cần lưu ý hoặc trao đổi cùng các thành viên được chia sẻ tài liệu."
          />
        ) : (
          <ul className="space-y-3">
            {comments.data.map((c) => {
              const canDelete = user?.id === c.userId || owner || user?.role === "ADMIN";
              return (
                <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar name={c.userName} size={26} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold text-slate-800">{c.userName}</span>
                          {c.owner && <Badge tone="blue">Chủ sở hữu</Badge>}
                          <span className="text-[11px] text-slate-400">{timeAgo(c.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                    {canDelete && (
                      <IconButton
                        icon="trash"
                        label="Xóa bình luận"
                        size={14}
                        className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        onClick={() => void remove(c)}
                      />
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700">{c.content}</p>
                  {c.pageHint != null && (
                    <button
                      type="button"
                      onClick={() => ui.preview(d, { page: c.pageHint! })}
                      className="mt-2 inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 transition hover:bg-brand-100"
                    >
                      <Icon name="file" size={11} />
                      Mở tại trang {c.pageHint}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
