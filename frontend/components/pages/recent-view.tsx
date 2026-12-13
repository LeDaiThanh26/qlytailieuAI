"use client";

import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { parseDate, sortDocuments } from "@/lib/utils";
import type { DocumentItem } from "@/lib/types";
import { EmptyState, ErrorBox, Loading } from "../ui";
import { DocTable } from "../drive/doc-views";
import { PageHeader } from "./page-header";

function groupOf(iso: string) {
  const days = (Date.now() - parseDate(iso).getTime()) / 86400_000;
  if (days < 1) return "Hôm nay";
  if (days < 7) return "Tuần này";
  if (days < 30) return "Tháng này";
  return "Cũ hơn";
}

export function RecentView() {
  const docs = useAsync(() => api.documents.list({ sort: "updatedAt,desc", size: 50 }), [], ["documents"]);
  const sorted = sortDocuments(docs.data?.content ?? [], "updatedAt,desc");
  const groups = new Map<string, DocumentItem[]>();
  for (const d of sorted) {
    const g = groupOf(d.updatedAt);
    groups.set(g, [...(groups.get(g) ?? []), d]);
  }
  return (
    <div>
      <PageHeader icon="clock" title="Gần đây" description="Tài liệu của bạn được sửa đổi gần nhất." />
      <div className="space-y-6 px-4 pb-8 sm:px-5">
        {docs.error ? (
          <ErrorBox error={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <Loading />
        ) : groups.size === 0 ? (
          <EmptyState icon="clock" title="Chưa có hoạt động gần đây" />
        ) : (
          [...groups].map(([g, list]) => (
            <section key={g}>
              <h2 className="mb-2.5 text-sm font-medium text-slate-700">{g}</h2>
              <DocTable docs={list} />
            </section>
          ))
        )}
      </div>
    </div>
  );
}
