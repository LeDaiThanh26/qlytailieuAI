"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, session } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatBytes, formatDate } from "@/lib/utils";
import { Icon } from "../icons";
import { LogoMark } from "../logo";
import { Badge, Button, EmptyState, ErrorBox, Loading } from "../ui";
import { ExcelPreview } from "../drive/excel-preview";
import { FileIcon, kindInfo } from "../drive/file-bits";

/** Trang công khai: truy cập tài liệu qua liên kết chia sẻ (GET /api/v1/shared/{shareToken}) */
export function PublicShareView() {
  const token = useSearchParams().get("token") ?? "";
  const res = useAsync(() => api.shares.byToken(token), [token], [], { enabled: !!token });
  const [copied, setCopied] = useState(false);
  const [excelBuffer, setExcelBuffer] = useState<ArrayBuffer | null>(null);
  const [officePdfUrl, setOfficePdfUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const doc = res.data?.document;
  const share = res.data?.share;
  const previewUrl = res.data?.previewUrl;
  const isImage = doc?.mimeType?.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/i.test(doc?.fileName || "");
  const isPdf = !isImage && (doc?.mimeType === "application/pdf" || doc?.format === "pdf" || doc?.fileName?.toLowerCase().endsWith(".pdf"));
  const isExcel = !isPdf && !isImage && (/\.(xlsx?|xlsm|csv)$/i.test(doc?.fileName || "") || ["xls", "xlsx", "xlsm", "csv"].includes((doc?.format || "").toLowerCase()));
  const isOfficeConvertible = !isPdf && !isImage && !isExcel && (/\.(docx?|pptx?|ppsx|potx|odp|odt)$/i.test(doc?.fileName || "") || ["doc", "docx", "ppt", "pptx", "ppsx", "potx", "odp", "odt"].includes((doc?.format || "").toLowerCase()));
  const isWord = isOfficeConvertible && (/\.(docx?|odt)$/i.test(doc?.fileName || "") || ["doc", "docx", "odt"].includes((doc?.format || "").toLowerCase()));

  useEffect(() => {
    setExcelBuffer(null);
    setOfficePdfUrl(null);
    if (!previewUrl || (!isExcel && !isOfficeConvertible)) return;

    let alive = true;
    let objectUrl: string | null = null;
    setPreviewLoading(true);

    fetch(previewUrl)
      .then(async (r) => {
        if (!r.ok) return;
        const blob = await r.blob();
        if (!alive) return;
        if (isExcel) {
          const buf = await blob.arrayBuffer();
          if (alive) setExcelBuffer(buf);
        } else if (blob.type === "application/pdf") {
          objectUrl = URL.createObjectURL(blob);
          setOfficePdfUrl(objectUrl);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setPreviewLoading(false);
      });

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewUrl, isExcel, isOfficeConvertible]);

  // Bảo vệ an toàn tuyệt đối: Không bao giờ render chuỗi nhị phân PK... của file zip/docx ra màn hình
  const rawContent = res.data?.content;
  const hasValidTextContent = Boolean(
    rawContent &&
    !rawContent.startsWith("PK") &&
    !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(rawContent.slice(0, 100))
  );

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 backdrop-blur sm:h-16 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900 transition hover:opacity-90 sm:gap-2.5 sm:text-lg">
          <LogoMark size={30} />
          <span>
            Doc<span className="text-brand-600">AI</span>
          </span>
          <span className="ml-1 hidden rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 sm:inline-block">
            Chia sẻ công khai
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <Button
            size="sm"
            variant="ghost"
            icon={copied ? "check" : "copy"}
            className="max-sm:px-2"
            onClick={copyLink}
          >
            <span className="max-sm:hidden">{copied ? "Đã sao chép liên kết" : "Sao chép liên kết"}</span>
          </Button>
          <Link
            href={session.accessToken ? "/" : "/login"}
            className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition sm:h-9 sm:px-3.5"
          >
            {session.accessToken ? "Vào Workspace" : "Đăng nhập"}
          </Link>
        </div>
      </header>

      <main className="mx-auto flex-1 w-full max-w-5xl px-4 py-8">
        {!token ? (
          <EmptyState
            icon="link"
            title="Thiếu mã chia sẻ"
            description="Đường liên kết không chứa mã xác thực hợp lệ. Vui lòng kiểm tra lại liên kết."
          />
        ) : res.error ? (
          <div className="mx-auto max-w-lg pt-12">
            <ErrorBox error={res.error} />
            <div className="mt-4 text-center">
              <Link href="/" className="text-sm font-medium text-brand-600 hover:underline">
                Quay lại trang chủ
              </Link>
            </div>
          </div>
        ) : !res.data || !doc || !share ? (
          <div className="flex justify-center pt-20">
            <Loading />
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {/* Header thông tin tài liệu */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-white p-5 sm:p-6">
              <div className="flex items-start gap-4 min-w-0 flex-1">
                <FileIcon doc={doc} boxed size={28} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="truncate text-lg sm:text-xl font-bold text-slate-900" title={doc.title}>
                      {doc.title}
                    </h1>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-600">
                      {doc.format || "file"}
                    </span>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-500">
                    <span>{kindInfo(doc).label}</span>
                    <span>·</span>
                    <span>{formatBytes(doc.size)}</span>
                    <span>·</span>
                    <span>Chia sẻ bởi <strong className="font-medium text-slate-700">{share.createdBy}</strong></span>
                    {share.expiresAt && (
                      <>
                        <span>·</span>
                        <span className="text-amber-600 font-medium">Hết hạn {formatDate(share.expiresAt)}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <Badge tone={share.permission === "DOWNLOAD" ? "blue" : "gray"} className="text-xs py-1 px-2.5">
                  <Icon name={share.permission === "DOWNLOAD" ? "download" : "eye"} size={14} className="mr-1" />
                  {share.permission === "DOWNLOAD" ? "Quyền: Tải xuống" : "Quyền: Chỉ xem"}
                </Badge>

                {res.data.downloadUrl && share.permission === "DOWNLOAD" && (
                  <a
                    href={res.data.downloadUrl}
                    download={doc.fileName || doc.title}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-4 text-xs font-medium text-white shadow-sm hover:bg-brand-700 transition"
                  >
                    <Icon name="download" size={14} /> Tải xuống
                  </a>
                )}
              </div>
            </div>

            {/* Vùng xem trước tài liệu */}
            <div className="bg-slate-50/60 p-4 sm:p-6">
              {isPdf && res.data.previewUrl ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-inner">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="flex h-5 w-5 items-center justify-center rounded bg-red-100 text-red-600 font-bold text-[10px]">PDF</span>
                      Bản xem trước tài liệu PDF
                    </span>
                    <a
                      href={res.data.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-brand-600 hover:text-brand-700 hover:underline font-medium"
                    >
                      <Icon name="link" size={13} /> Mở tab mới
                    </a>
                  </div>
                  <iframe
                    src={res.data.previewUrl}
                    className="h-[75vh] w-full border-0"
                    title={doc.title}
                  />
                </div>
              ) : isImage && res.data.previewUrl ? (
                <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-4">
                  <img
                    src={res.data.previewUrl}
                    alt={doc.title}
                    className="max-h-[70vh] max-w-full rounded-lg object-contain shadow-sm"
                  />
                </div>
              ) : isExcel && previewLoading ? (
                <Loading label="Đang tải bảng tính Excel..." />
              ) : isExcel && excelBuffer ? (
                <ExcelPreview buffer={excelBuffer} />
              ) : isOfficeConvertible && previewLoading ? (
                <Loading label="Đang chuyển đổi bản xem trước..." />
              ) : isOfficeConvertible && officePdfUrl ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-inner">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
                    <span className="font-medium">Bản xem trước trực tuyến</span>
                  </div>
                  <iframe
                    src={officePdfUrl}
                    className="h-[75vh] w-full border-0"
                    title={doc.title}
                  />
                </div>
              ) : isWord ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3.5 sm:px-5 sm:py-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white font-bold text-base shadow-sm">
                        W
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">Tài liệu Microsoft Word (.docx)</h3>
                        <p className="text-xs text-slate-500">
                          {formatBytes(doc.size)} · {hasValidTextContent ? "Đã trích xuất nội dung văn bản bên dưới" : "Cần phần mềm Word để xem định dạng gốc"}
                        </p>
                      </div>
                    </div>
                    {res.data.downloadUrl && share.permission === "DOWNLOAD" && (
                      <a
                        href={res.data.downloadUrl}
                        download={doc.fileName || doc.title}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-blue-700 transition"
                      >
                        <Icon name="download" size={14} /> Tải tệp Word về máy
                      </a>
                    )}
                  </div>

                  {hasValidTextContent ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-inner">
                      <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2 text-xs font-medium text-slate-500">
                        <span className="flex items-center gap-1.5">
                          <Icon name="sparkles" size={14} className="text-brand-500" /> Nội dung văn bản do AI trích xuất:
                        </span>
                        <span>Đọc trực tuyến</span>
                      </div>
                      <div className="max-h-[65vh] overflow-y-auto whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
                        {rawContent}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white py-12 text-center">
                      <FileIcon doc={doc} boxed size={40} className="mb-3" />
                      <h4 className="text-sm font-semibold text-slate-800">{doc.title}</h4>
                      <p className="mt-1 max-w-sm text-xs text-slate-500">
                        Tài liệu chưa có bản xem văn bản trích xuất trực tuyến. Vui lòng tải file Word về máy để xem đầy đủ nội dung.
                      </p>
                    </div>
                  )}
                </div>
              ) : hasValidTextContent ? (
                <div className="max-h-[70vh] overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-6 font-sans text-sm leading-relaxed text-slate-800 shadow-inner">
                  {rawContent}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
                  <FileIcon doc={doc} boxed size={40} className="mb-3" />
                  <h3 className="text-base font-semibold text-slate-800">{doc.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Định dạng <strong className="uppercase">{doc.format}</strong> ({formatBytes(doc.size)}) không hỗ trợ xem trực tiếp trên trình duyệt.
                  </p>
                  {res.data.downloadUrl && share.permission === "DOWNLOAD" ? (
                    <a
                      href={res.data.downloadUrl}
                      download={doc.fileName || doc.title}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700 transition"
                    >
                      <Icon name="download" size={16} /> Tải tệp về máy
                    </a>
                  ) : (
                    <p className="mt-2 text-xs text-amber-600">
                      Tài liệu này chỉ có quyền xem trực tuyến. Quyền tải xuống bị hạn chế bởi người chia sẻ.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Footer thông báo */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-3 text-xs text-slate-400 sm:px-6 sm:py-3.5">
              <span className="flex items-center gap-1.5">
                <Icon name="shield" size={14} className="text-slate-400" />
                Bảo vệ bởi hệ thống quản lý tài liệu DocAI
              </span>
              <span>Phiên bản hiện hành v{doc.currentVersionNumber || 1}</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
