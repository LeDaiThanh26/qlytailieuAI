"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn, errMsg, flattenFolders } from "@/lib/utils";
import type {
  DocumentItem,
  DocumentMindMapResult,
  GraphConceptType,
  KnowledgeGraphResult,
  MindMapNode,
} from "@/lib/types";
import { useDriveUI } from "../drive/drive-ui";
import { FileIcon } from "../drive/file-bits";
import {
  CONCEPT_TYPE_META,
  KnowledgeGraphCanvas,
  type SelectedGraphTarget,
} from "../drive/knowledge-graph-canvas";
import { MindMapCanvas } from "../drive/mind-map-canvas";
import { Icon } from "../icons";
import { Badge, Button, EmptyState, ErrorBox, Loading, inputCls } from "../ui";
import { PageHeader } from "./page-header";

export function KnowledgeMapView() {
  const params = useSearchParams();
  const router = useRouter();
  const ui = useDriveUI();

  const paramMode = params.get("mode") === "mindmap" ? "mindmap" : "graph";
  const paramDocId = params.get("docId") ?? "";

  const [mode, setMode] = useState<"graph" | "mindmap">(paramMode);

  // Dữ liệu nền: danh sách tài liệu, thư mục, danh mục
  const owned = useAsync(() => api.documents.list({ size: 500 }), [], ["documents"]);
  const shared = useAsync(() => api.shares.sharedWithMe(), [], ["shares"]);
  const foldersRes = useAsync(() => api.folders.list(), [], ["folders"]);
  const categoriesRes = useAsync(() => api.categories.list(), [], ["categories"]);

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
  const flatFolders = useMemo(() => flattenFolders(foldersRes.data ?? []), [foldersRes.data]);

  // --------- Trạng thái Knowledge Graph ---------
  const [folderId, setFolderId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [graphData, setGraphData] = useState<KnowledgeGraphResult | null>(null);
  const [graphBusy, setGraphBusy] = useState(false);
  const [graphError, setGraphError] = useState<Error | null>(null);
  const [selectedGraph, setSelectedGraph] = useState<SelectedGraphTarget | null>(null);
  const [activeClusterId, setActiveClusterId] = useState<string | null>(null);
  const [activeConceptType, setActiveConceptType] = useState<GraphConceptType | "ALL">("ALL");
  const [graphSearch, setGraphSearch] = useState("");
  const autoBuiltGraph = useRef(false);

  // --------- Trạng thái Mind Map ---------
  const [mindDocId, setMindDocId] = useState(paramDocId);
  const [mindMapData, setMindMapData] = useState<DocumentMindMapResult | null>(null);
  const [mindBusy, setMindBusy] = useState(false);
  const [mindError, setMindError] = useState<Error | null>(null);
  const [selectedMindNode, setSelectedMindNode] = useState<{ node: MindMapNode; color: string } | null>(null);
  const lastAutoMindDoc = useRef("");

  useEffect(() => {
    setMode(paramMode);
  }, [paramMode]);

  useEffect(() => {
    if (paramDocId) {
      setMindDocId(paramDocId);
    } else if (!mindDocId && docs.length > 0) {
      setMindDocId(docs[0].id);
    }
  }, [paramDocId, docs, mindDocId]);

  const generateGraph = useCallback(async () => {
    setGraphBusy(true);
    setGraphError(null);
    setSelectedGraph(null);
    setActiveClusterId(null);
    try {
      const res = await api.processing.knowledgeGraph({
        folderId: folderId || null,
        categoryId: categoryId || null,
        maxDocuments: 25,
      });
      setGraphData(res);
    } catch (e) {
      setGraphError(e instanceof Error ? e : new Error(errMsg(e)));
    } finally {
      setGraphBusy(false);
    }
  }, [folderId, categoryId]);

  const generateMindMap = useCallback(async (targetDocId: string) => {
    if (!targetDocId) return;
    setMindBusy(true);
    setMindError(null);
    setSelectedMindNode(null);
    try {
      const res = await api.processing.mindMap(targetDocId);
      setMindMapData(res);
      setSelectedMindNode({ node: res.root, color: "#4f46e5" });
    } catch (e) {
      setMindError(e instanceof Error ? e : new Error(errMsg(e)));
    } finally {
      setMindBusy(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "graph" && !autoBuiltGraph.current && !owned.loading && docs.length > 0) {
      autoBuiltGraph.current = true;
      void generateGraph();
    }
  }, [mode, owned.loading, docs.length, generateGraph]);

  useEffect(() => {
    if (mode === "mindmap" && mindDocId && lastAutoMindDoc.current !== mindDocId) {
      lastAutoMindDoc.current = mindDocId;
      void generateMindMap(mindDocId);
    }
  }, [mode, mindDocId, generateMindMap]);

  const openMindMapForDoc = (id: string) => {
    setMindDocId(id);
    setMode("mindmap");
    lastAutoMindDoc.current = id;
    void generateMindMap(id);
  };

  const activeMindDoc = mindDocId ? docById.get(mindDocId) : undefined;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon="map"
        title="Bản đồ tri thức & Sơ đồ tư duy"
        description="Khám phá mạng lưới khái niệm kết nối giữa các tài liệu và biến tài liệu dài thành cây tư duy trực quan"
        actions={
          <div className="flex flex-wrap rounded-xl border border-slate-200 bg-slate-100/80 p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode("graph")}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition sm:flex-initial",
                mode === "graph"
                  ? "bg-white text-brand-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900",
              )}
            >
              <Icon name="map" size={14} />
              Bản đồ tri thức
            </button>
            <button
              type="button"
              onClick={() => setMode("mindmap")}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition sm:flex-initial",
                mode === "mindmap"
                  ? "bg-white text-brand-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900",
              )}
            >
              <Icon name="compass" size={14} />
              Sơ đồ tư duy
            </button>
          </div>
        }
      />

      {owned.loading ? (
        <Loading label="Đang tải danh sách tài liệu..." />
      ) : docs.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon="map"
            title="Chưa có tài liệu đã xử lý AI"
            description="Hãy tải lên tài liệu (PDF, Word, Excel, ảnh OCR...) và chờ hệ thống trích xuất xong để dựng bản đồ tri thức."
          />
        </div>
      ) : mode === "graph" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          {/* Thanh lọc & điều khiển Graph */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="w-full sm:w-48">
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className={cn(inputCls, "h-9 py-1 text-xs")}
                aria-label="Lọc theo thư mục"
              >
                <option value="">Tất cả thư mục</option>
                {flatFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {"— ".repeat(f.depth)}
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-full sm:w-48">
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={cn(inputCls, "h-9 py-1 text-xs")}
                aria-label="Lọc theo danh mục"
              >
                <option value="">Tất cả danh mục</option>
                {(categoriesRes.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              size="sm"
              variant="primary"
              icon="sparkles"
              loading={graphBusy}
              onClick={() => void generateGraph()}
            >
              {graphData ? "Phân tích lại bản đồ" : "Tạo bản đồ tri thức"}
            </Button>

            {graphData && (
              <>
                <div className="relative w-full min-w-0 sm:ml-auto sm:w-52">
                  <Icon
                    name="search"
                    size={13}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={graphSearch}
                    onChange={(e) => setGraphSearch(e.target.value)}
                    placeholder="Lọc node theo tên..."
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 focus:border-brand-500 focus:outline-none"
                  />
                </div>
                <select
                  value={activeConceptType}
                  onChange={(e) => setActiveConceptType(e.target.value as GraphConceptType | "ALL")}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-brand-500 focus:outline-none sm:w-auto"
                >
                  <option value="ALL">Mọi loại khái niệm</option>
                  {Object.entries(CONCEPT_TYPE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          {graphData && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-100 bg-brand-50/40 px-3.5 py-2.5 text-xs text-slate-700">
              <div className="flex items-start gap-2">
                <Icon name="sparkles" size={15} className="mt-0.5 shrink-0 text-brand-600" />
                <span>{graphData.overview}</span>
              </div>
              {graphData.clusters.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveClusterId(null)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 transition",
                      activeClusterId === null
                        ? "bg-slate-900 text-white ring-slate-900"
                        : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50",
                    )}
                  >
                    Tất cả ({graphData.documents.length})
                  </button>
                  {graphData.clusters.map((cl) => (
                    <button
                      key={cl.id}
                      type="button"
                      onClick={() => setActiveClusterId((prev) => (prev === cl.id ? null : cl.id))}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 transition",
                        activeClusterId === cl.id
                          ? "bg-white text-slate-900 ring-slate-900 shadow-xs"
                          : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cl.color }} />
                      {cl.label} ({cl.documentIds.length})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {graphError ? (
            <ErrorBox error={graphError} onRetry={() => void generateGraph()} />
          ) : graphBusy ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-slate-50/50">
              <Loading label="AI đang đọc kho tài liệu và kết nối các khái niệm thành bản đồ tri thức..." />
            </div>
          ) : !graphData || graphData.documents.length === 0 ? (
            <EmptyState
              icon="map"
              title="Chưa tạo được bản đồ tri thức"
              description={graphData?.overview || "Hãy chọn thư mục khác hoặc kiểm tra tài liệu đã trích xuất nội dung."}
            />
          ) : (
            <div className="flex flex-1 flex-col gap-3 lg:min-h-[520px] lg:flex-row lg:overflow-hidden">
              <div className="h-[380px] min-w-0 sm:h-[460px] lg:h-auto lg:flex-1">
                <KnowledgeGraphCanvas
                  graph={graphData}
                  selected={selectedGraph}
                  onSelect={setSelectedGraph}
                  activeClusterId={activeClusterId}
                  activeConceptType={activeConceptType}
                  searchQuery={graphSearch}
                />
              </div>

              {/* Inspector Panel bên phải (xếp xuống dưới trên mobile/tablet) */}
              <aside className="flex max-h-[380px] w-full shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:max-h-none lg:w-[340px]">
                <div className="border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">Chi tiết nút tri thức</h3>
                  <p className="text-[11px] text-slate-500">
                    {graphData.documents.length} tài liệu · {graphData.concepts.length} khái niệm · {graphData.relations.length} liên kết
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                  {!selectedGraph ? (
                    <div className="space-y-3 text-xs text-slate-600">
                      <p className="leading-relaxed">
                        Bấm vào bất kỳ <b>Tài liệu</b> hoặc <b>Khái niệm</b> nào trên bản đồ để xem mô tả, các tài liệu liên kết và mở nhanh.
                      </p>
                      <div className="space-y-1.5 pt-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Khái niệm nổi bật
                        </div>
                        {graphData.concepts.slice(0, 6).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedGraph({ kind: "concept", concept: c })}
                            className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:bg-slate-50"
                          >
                            <span className="truncate font-medium text-slate-800">{c.label}</span>
                            <Badge tone="blue" className="text-[10px]">
                              {c.documentIds.length} tài liệu
                            </Badge>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : selectedGraph.kind === "doc" ? (
                    (() => {
                      const gDoc = selectedGraph.doc;
                      const fullDoc = docById.get(gDoc.id);
                      const relatedConcepts = graphData.concepts.filter((c) =>
                        c.documentIds.includes(gDoc.id),
                      );
                      const relatedEdges = graphData.relations.filter(
                        (r) => r.sourceDocId === gDoc.id || r.targetDocId === gDoc.id,
                      );
                      return (
                        <div className="space-y-4">
                          <div className="flex items-start gap-2.5">
                            {fullDoc && <FileIcon doc={fullDoc} boxed size={18} />}
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-slate-900">{gDoc.title}</div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                <Badge tone="gray">{(gDoc.format || "DOC").toUpperCase()}</Badge>
                                {gDoc.categories.map((cat) => (
                                  <Badge key={cat} tone="blue">
                                    {cat}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          </div>

                          {gDoc.summary && (
                            <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                              {gDoc.summary}
                            </p>
                          )}

                          <div className="flex flex-wrap gap-2">
                            {fullDoc && (
                              <Button
                                size="sm"
                                variant="primary"
                                icon="eye"
                                onClick={() => ui.preview(fullDoc)}
                              >
                                Xem tài liệu
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="soft"
                              icon="compass"
                              onClick={() => openMindMapForDoc(gDoc.id)}
                            >
                              Sơ đồ tư duy
                            </Button>
                            {fullDoc && (
                              <Button
                                size="sm"
                                icon="sparkles"
                                onClick={() => ui.askAI(fullDoc)}
                              >
                                Hỏi AI
                              </Button>
                            )}
                          </div>

                          {relatedConcepts.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                Khái niệm liên quan ({relatedConcepts.length})
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {relatedConcepts.map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => setSelectedGraph({ kind: "concept", concept: c })}
                                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-brand-300 hover:text-brand-700"
                                  >
                                    {c.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {relatedEdges.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                Liên kết tới tài liệu khác
                              </div>
                              <div className="space-y-1.5">
                                {relatedEdges.map((r, i) => {
                                  const otherId = r.sourceDocId === gDoc.id ? r.targetDocId : r.sourceDocId;
                                  const other = graphData.documents.find((x) => x.id === otherId);
                                  if (!other) return null;
                                  return (
                                    <button
                                      key={i}
                                      type="button"
                                      onClick={() => setSelectedGraph({ kind: "doc", doc: other })}
                                      className="w-full rounded-lg border border-slate-200 p-2 text-left text-xs hover:bg-slate-50"
                                    >
                                      <div className="font-medium text-slate-900">{other.title}</div>
                                      <div className="mt-0.5 text-[11px] text-brand-700">{r.label}</div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    (() => {
                      const c = selectedGraph.concept;
                      const meta = CONCEPT_TYPE_META[c.type] ?? CONCEPT_TYPE_META.CONCEPT;
                      const linkedDocs = graphData.documents.filter((d) =>
                        c.documentIds.includes(d.id),
                      );
                      return (
                        <div className="space-y-4">
                          <div>
                            <span
                              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
                              style={{ backgroundColor: meta.color }}
                            >
                              {meta.label}
                            </span>
                            <h4 className="mt-2 text-base font-bold text-slate-900">{c.label}</h4>
                            {c.description && (
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                                {c.description}
                              </p>
                            )}
                          </div>

                          <div className="space-y-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                              Xuất hiện trong {linkedDocs.length} tài liệu
                            </div>
                            {linkedDocs.map((ld) => {
                              const full = docById.get(ld.id);
                              return (
                                <div
                                  key={ld.id}
                                  className="rounded-xl border border-slate-200 p-2.5 text-xs"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSelectedGraph({ kind: "doc", doc: ld })}
                                    className="font-semibold text-slate-900 hover:text-brand-700"
                                  >
                                    {ld.title}
                                  </button>
                                  {ld.summary && (
                                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                                      {ld.summary}
                                    </p>
                                  )}
                                  <div className="mt-2 flex gap-1.5">
                                    {full && (
                                      <button
                                        type="button"
                                        onClick={() => ui.preview(full, { focusText: c.label, jumpKey: Date.now() })}
                                        className="rounded-md bg-brand-50 px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-100"
                                      >
                                        Mở xem
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openMindMapForDoc(ld.id)}
                                      className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                                    >
                                      Mind Map
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>
              </aside>
            </div>
          )}
        </div>
      ) : (
        /* ---------------- CHẾ ĐỘ SƠ ĐỒ TƯ DUY TÀI LIỆU ---------------- */
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <label className="text-xs font-semibold text-slate-700">Chọn tài liệu:</label>
            <div className="w-full min-w-0 sm:min-w-[240px] sm:flex-1 sm:max-w-md">
              <select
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
              <Button
                size="sm"
                icon="eye"
                onClick={() => ui.preview(activeMindDoc)}
              >
                Xem tài liệu gốc
              </Button>
            )}
          </div>

          {mindError ? (
            <ErrorBox error={mindError} onRetry={() => void generateMindMap(mindDocId)} />
          ) : mindBusy ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-slate-50/50">
              <Loading label="AI đang hệ thống hóa tài liệu thành Sơ đồ tư duy..." />
            </div>
          ) : !mindMapData ? (
            <EmptyState
              icon="compass"
              title="Chọn tài liệu để vẽ Sơ đồ tư duy"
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

              <aside className="flex max-h-[380px] w-full shrink-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:max-h-none lg:w-[330px]">
                <div className="border-b border-slate-100 px-4 py-3">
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
                          <h4 className="text-sm font-bold text-slate-900">
                            {selectedMindNode.node.label}
                          </h4>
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
                              onClick={() =>
                                setSelectedMindNode({ node: ch, color: selectedMindNode.color })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs hover:bg-slate-50"
                            >
                              <div className="font-medium text-slate-900">{ch.label}</div>
                              {ch.summary && (
                                <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                                  {ch.summary}
                                </div>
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
