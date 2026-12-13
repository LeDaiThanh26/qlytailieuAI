"use client";

import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { formatDate } from "@/lib/utils";
import type { DocumentItem, SharedDocument } from "@/lib/types";
import { Avatar, Badge, EmptyState, ErrorBox, Loading } from "../ui";
import { DocCard, DocTable } from "../drive/doc-views";
import { ViewToggle, useViewMode } from "../drive/drive-view";
import { PageHeader } from "./page-header";

export function SharedView() {
  const [mode, setMode] = useViewMode();
  const docs = useAsync(() => api.shares.sharedWithMe(), [], ["shares", "documents"]);
  const asShared = (d: DocumentItem) => d as SharedDocument;

  return (
    <div>
      <PageHeader icon="users" title="Được chia sẻ với tôi" description="Tài liệu người khác đã chia sẻ cho bạn. Bạn có thể xem, tải xuống (nếu được phép) và hỏi AI về các tài liệu này." actions={<ViewToggle mode={mode} onChange={setMode} />} />
      <div className="px-4 pb-8 sm:px-5">
        {docs.error ? (
          <ErrorBox error={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <Loading />
        ) : docs.data.length === 0 ? (
          <EmptyState icon="users" title="Chưa có tài liệu nào được chia sẻ" description="Khi ai đó chia sẻ tài liệu với bạn, tài liệu sẽ xuất hiện ở đây." />
        ) : mode === "grid" ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3">
            {docs.data.map((d) => (
              <DocCard key={d.id} doc={d} />
            ))}
          </div>
        ) : (
          <DocTable
            docs={docs.data}
            extra={[
              {
                header: "Người chia sẻ",
                className: "w-44 hidden lg:table-cell",
                render: (d) => {
                  const s = asShared(d);
                  const name = s.sharedByName || s.ownerName || "Người dùng";
                  return (
                    <span className="flex items-center gap-2">
                      <Avatar name={name} size={20} /> <span className="truncate">{name}</span>
                    </span>
                  );
                },
              },
              {
                header: "Quyền",
                className: "hidden w-28 sm:table-cell",
                render: (d) => {
                  const s = asShared(d);
                  const isDownload = s.share?.permission === "DOWNLOAD";
                  return (
                    <Badge tone={isDownload ? "blue" : "gray"}>
                      {isDownload ? "Tải xuống" : "Chỉ xem"}
                    </Badge>
                  );
                },
              },
              {
                header: "Ngày chia sẻ",
                className: "w-32 hidden xl:table-cell",
                render: (d) => {
                  const s = asShared(d);
                  const dt = s.share?.createdAt || s.createdAt;
                  return dt ? formatDate(dt) : "—";
                },
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
