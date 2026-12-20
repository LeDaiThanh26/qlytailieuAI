"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn, errMsg } from "@/lib/utils";
import type { DocumentItem, DocumentMindMapResult, MindMapNode } from "@/lib/types";
import { useDriveUI } from "../drive/drive-ui";
import { MindMapCanvas } from "../drive/mind-map-canvas";
import { Badge, Button, EmptyState, ErrorBox, Loading, inputCls } from "../ui";
import { PageHeader } from "./page-header";

export function MindMapView() {
  const params = useSearchParams();
  const router = useRouter();
  const ui = useDriveUI();

  const paramDocId = params.get("docId") ?? "";

  // Danh sách tài liệu đã xử lý xong (của tôi + được chia sẻ)
  const owned = useAsync(() => api.documents.list({ size: 500 }), [], ["documents"]);
  const shared = useAsync(() => api.shares.sharedWithMe(), [], ["shares"]);

  const docs = useMemo(() => {
    const map = new Map<string, DocumentItem>();
    for (const d of [...(owned.data?.content ?? []), ...(shared.data ?? [])]) {
      if (d.processingStatus === "COMPLETED" && d.reviewStatus !== "PENDING" && d.reviewStatus !== "REJECTED") {
        map.set(d.id, d);
      }
    }
    return Array.from(map.values());
  }, [owned.data, shared.data]);

  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);

  const [mindDocId, setMindDocId] = useState(paramDocId);
  const [mindMapData, setMindMapData] = useState<DocumentMindMapResult | null>(null);
  const [mindBusy, setMindBusy] = useState(false);
  const [mindError, setMindError] = useState<Error | null>(null);
  const [selectedMindNode, setSelectedMindNode] = useState<{ node: MindMapNode; color: string } | null>(null);
  const lastAutoMindDoc = useRef("");

  useEffect(() => {
    if (paramDocId) {
      setMindDocId(paramDocId);
    } else if (!mindDocId && docs.length > 0) {
      setMindDocId(docs[0].id);
    }
  }, [paramDocId, docs, mindDocId]);

  const generateMindMap = useCallback(async (targetDocId: string) => {
    if (!targetDocId) return;
    setMindBusy(true);
    setMindError(null);
    setSelectedMindNode(null);
    try {
      const res = await api.processing.mindMap(targetDocId);
      setMindMapData(res);
      setSelectedMindNode({ node: res.root, color: "#0284c7" });
    } catch (e) {
      setMindError(e instanceof Error ? e : new Error(errMsg(e)));
    } finally {
      setMindBusy(false);
    }
  }, []);

  useEffect(() => {
    if (mindDocId && lastAutoMindDoc.current !== mindDocId) {
      lastAutoMindDoc.current = mindDocId;
      void generateMindMap(mindDocId);
    }
  }, [mindDocId, generateMindMap]);

  const activeMindDoc = mindDocId ? docById.get(mindDocId) : undefined;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon="compass"
        title="Sơ đồ tư duy"
        description="Biến một tài liệu dài thành cây ý chính trực quan, bấm vào từng nhánh để đọc nhanh và nhảy tới đúng trang"
      />

      {owned.loading ? (
        <Loading label="Đang tải danh sách tài liệu..." />
      ) : docs.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon="compass"
            title="Chưa có tài liệu đã xử lý AI"
            description="Hãy tải lên tài liệu (PDF, Word, Excel, ảnh OCR...) và chờ hệ thống trích xuất xong để vẽ sơ đồ tư duy."
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
            <label htmlFor="mind-doc" className="text-xs font-semibold text-slate-700">
              Chọn tài liệu:
            </label>
            <div className="w-full min-w-0 sm:min-w-[240px] sm:max-w-md sm:flex-1">
              <select
                id="mind-doc"
                value={mindDocId}
                onChange={(e) => {
                  const id = e.target.value;
                  setMindDocId(id);
                  lastAutoMindDoc.current = id;
                  void generateMindMap(id);
                }}
                className={cn(inputCls, "h-9 py-1 text-xs")}
              >
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.format.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
            <Button
              size="sm"
              variant="primary"
              icon="sparkles"
              loading={mindBusy}
              disabled={!mindDocId}
              onClick={() => void generateMindMap(mindDocId)}
            >
              Tạo lại sơ đồ
            </Button>
            {activeMindDoc && (
              <Button size="sm" icon="eye" onClick={() => ui.preview(activeMindDoc)}>
                Xem tài liệu gốc
              </Button>
            )}
          </div>

          {mindError ? (
            <ErrorBox error={mindError} onRetry={() => void generateMindMap(mindDocId)} />
          ) : mindBusy ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white">
              <Loading label="AI đang hệ thống hóa tài liệu thành sơ đồ tư duy..." />
            </div>
          ) : !mindMapData ? (
            <EmptyState
              icon="compass"
              title="Chọn tài liệu để vẽ sơ đồ tư duy"
              description="Hệ thống sẽ phân tách cấu trúc tài liệu thành các nhánh trực quan."
            />
          ) : (
            <div className="flex flex-1 flex-col gap-3 lg:min-h-[520px] lg:flex-row lg:overflow-hidden">
              <div className="h-[380px] min-w-0 sm:h-[460px] lg:h-auto lg:flex-1">
                <MindMapCanvas
                  root={mindMapData.root}
                  selectedId={selectedMindNode?.node.id ?? null}
                  onSelectNode={(node, color) => setSelectedMindNode({ node, color })}
                />
              </div>

              <aside className="flex max-h-[380px] w-full shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:max-h-none lg:w-[340px]">
                <div className="border-b border-slate-100 bg-brand-50/50 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">Chi tiết nhánh kiến thức</h3>
                  <p className="text-[11px] text-slate-500">Bấm vào từng nút trên sơ đồ để đọc nhanh</p>
                </div>
                <div className="flex-1 space-y-4 overflow-y-auto p-4">
                  {selectedMindNode ? (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: selectedMindNode.color }}
                          />
                          <h4 className="text-sm font-bold text-slate-900">{selectedMindNode.node.label}</h4>
                        </div>
                        {selectedMindNode.node.pageHint && (
                          <Badge tone="blue">Trang / Slide {selectedMindNode.node.pageHint}</Badge>
                        )}
                        <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                          {selectedMindNode.node.summary || "Chưa có mô tả chi tiết cho nhánh này."}
                        </p>
                      </div>

                      {activeMindDoc && (
                        <div className="flex flex-col gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            icon="eye"
                            onClick={() =>
                              ui.preview(activeMindDoc, {
                                page: selectedMindNode.node.pageHint ?? undefined,
                                snippet: selectedMindNode.node.summary || selectedMindNode.node.label,
                                focusText: selectedMindNode.node.label,
                                jumpKey: Date.now(),
                              })
                            }
                          >
                            Mở tài liệu tại mục này
                          </Button>
                          <Button
                            size="sm"
                            variant="soft"
                            icon="sparkles"
                            onClick={() => router.push(`/chat?doc=${encodeURIComponent(activeMindDoc.id)}`)}
                          >
                            Hỏi AI sâu hơn về tài liệu
                          </Button>
                        </div>
                      )}

                      {selectedMindNode.node.children?.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Các nhánh con ({selectedMindNode.node.children.length})
                          </div>
                          {selectedMindNode.node.children.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setSelectedMindNode({ node: ch, color: selectedMindNode.color })}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs transition hover:border-brand-300 hover:bg-brand-50/50"
                            >
                              <div className="font-medium text-slate-900">{ch.label}</div>
                              {ch.summary && (
                                <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{ch.summary}</div>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Bấm vào một nút trên sơ đồ để xem tóm tắt nội dung và nhảy tới trang tương ứng.
                    </p>
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
