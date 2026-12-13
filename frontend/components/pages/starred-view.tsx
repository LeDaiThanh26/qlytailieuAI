"use client";

import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { EmptyState, ErrorBox, Loading } from "../ui";
import { DocTable } from "../drive/doc-views";
import { PageHeader } from "./page-header";

export function StarredView() {
  const docs = useAsync(() => api.documents.starred(), [], ["documents", "shares"]);

  return (
    <div>
      <PageHeader
        icon="star"
        title="Đã gắn sao"
        description="Các tài liệu quan trọng bạn đã đánh dấu để truy cập nhanh."
      />
      <div className="px-4 pb-8 sm:px-5">
        {docs.error ? (
          <ErrorBox error={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <Loading />
        ) : docs.data.length === 0 ? (
          <EmptyState
            icon="star"
            title="Chưa có tài liệu nào được gắn sao"
            description="Bấm biểu tượng ngôi sao trên tài liệu hoặc trong menu thao tác để ghim những tài liệu hay dùng tại đây."
          />
        ) : (
          <DocTable docs={docs.data} />
        )}
      </div>
    </div>
  );
}
