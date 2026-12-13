"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  GraphConcept,
  GraphConceptType,
  GraphDocNode,
  KnowledgeGraphResult,
} from "@/lib/types";
import { Icon } from "../icons";

export type SelectedGraphTarget =
  | { kind: "doc"; doc: GraphDocNode }
  | { kind: "concept"; concept: GraphConcept };

interface LayoutNode {
  key: string;
  kind: "doc" | "concept";
  x: number;
  y: number;
  color: string;
  label: string;
  doc?: GraphDocNode;
  concept?: GraphConcept;
}

const CONCEPT_TYPE_META: Record<GraphConceptType, { label: string; color: string }> = {
  CONCEPT: { label: "Khái niệm", color: "#6366f1" },
  TECHNOLOGY: { label: "Công nghệ", color: "#0284c7" },
  ENTITY: { label: "Thực thể", color: "#059669" },
  POLICY: { label: "Quy định", color: "#d97706" },
  METRIC: { label: "Số liệu", color: "#db2777" },
};

function computeInitialPositions(graph: KnowledgeGraphResult): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const cx = 600;
  const cy = 380;

  // Ánh xạ mỗi tài liệu vào cụm màu đầu tiên chứa nó
  const docClusterIdx = new Map<string, number>();
  graph.clusters.forEach((cl, ci) => {
    cl.documentIds.forEach((docId) => {
      if (!docClusterIdx.has(docId)) docClusterIdx.set(docId, ci);
    });
  });

  const clusterCount = Math.max(1, graph.clusters.length);
  const clusterCenters = graph.clusters.map((_, ci) => {
    if (clusterCount === 1) return { x: cx, y: cy };
    const angle = (ci / clusterCount) * Math.PI * 2 - Math.PI / 2;
    const radius = clusterCount <= 3 ? 210 : 250;
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * (radius * 0.78),
    };
  });

  // Gom tài liệu theo cụm để xếp thành vòng quanh tâm cụm
  const groupedDocs = new Map<number, GraphDocNode[]>();
  graph.documents.forEach((doc) => {
    const ci = docClusterIdx.get(doc.id) ?? 0;
    groupedDocs.set(ci, [...(groupedDocs.get(ci) ?? []), doc]);
  });

  groupedDocs.forEach((docs, ci) => {
    const center = clusterCenters[ci] ?? { x: cx, y: cy };
    const count = docs.length;
    docs.forEach((doc, idx) => {
      if (count === 1) {
        positions[`doc:${doc.id}`] = { x: center.x, y: center.y };
      } else {
        const angle = (idx / count) * Math.PI * 2 + ci * 0.6;
        const r = Math.min(160, 85 + count * 14);
        positions[`doc:${doc.id}`] = {
          x: center.x + Math.cos(angle) * r,
          y: center.y + Math.sin(angle) * (r * 0.85),
        };
      }
    });
  });

  // Đặt node khái niệm tại trọng tâm các tài liệu nó kết nối (+ đẩy nhẹ tránh đè)
  graph.concepts.forEach((concept, idx) => {
    const linked = concept.documentIds
      .map((id) => positions[`doc:${id}`])
      .filter(Boolean);
    let baseX = cx;
    let baseY = cy;
    if (linked.length > 0) {
      baseX = linked.reduce((s, p) => s + p.x, 0) / linked.length;
      baseY = linked.reduce((s, p) => s + p.y, 0) / linked.length;
    }
    const jitterAngle = (idx / Math.max(1, graph.concepts.length)) * Math.PI * 2;
    const jitterR = linked.length === 1 ? 82 : 42 + (idx % 3) * 22;
    positions[`concept:${concept.id}`] = {
      x: baseX + Math.cos(jitterAngle) * jitterR,
      y: baseY + Math.sin(jitterAngle) * jitterR,
    };
  });

  // Vòng lặp giãn nhẹ tránh đè nhau
  const keys = Object.keys(positions);
  for (let iter = 0; iter < 35; iter++) {
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = positions[keys[i]];
        const b = positions[keys[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const minDist = keys[i].startsWith("doc:") && keys[j].startsWith("doc:") ? 128 : 92;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.28;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }
  }

  return positions;
}

export function KnowledgeGraphCanvas({
  graph,
  selected,
  onSelect,
  activeClusterId,
  activeConceptType,
  searchQuery,
}: {
  graph: KnowledgeGraphResult;
  selected: SelectedGraphTarget | null;
  onSelect: (target: SelectedGraphTarget | null) => void;
  activeClusterId: string | null;
  activeConceptType: GraphConceptType | "ALL";
  searchQuery: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const dragRef = useRef<
    | { type: "node"; key: string; startX: number; startY: number; origX: number; origY: number }
    | { type: "pan"; startX: number; startY: number; origPanX: number; origPanY: number }
    | null
  >(null);

  useEffect(() => {
    setPositions(computeInitialPositions(graph));
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [graph]);

  const docColorMap = useMemo(() => {
    const map = new Map<string, string>();
    graph.clusters.forEach((cl) => {
      cl.documentIds.forEach((id) => {
        if (!map.has(id)) map.set(id, cl.color || "#4f46e5");
      });
    });
    return map;
  }, [graph.clusters]);

  const nodes = useMemo<LayoutNode[]>(() => {
    const res: LayoutNode[] = [];
    graph.documents.forEach((d) => {
      const p = positions[`doc:${d.id}`] ?? { x: 600, y: 380 };
      res.push({
        key: `doc:${d.id}`,
        kind: "doc",
        x: p.x,
        y: p.y,
        color: docColorMap.get(d.id) ?? "#4f46e5",
        label: d.title,
        doc: d,
      });
    });
    graph.concepts.forEach((c) => {
      const p = positions[`concept:${c.id}`] ?? { x: 600, y: 380 };
      res.push({
        key: `concept:${c.id}`,
        kind: "concept",
        x: p.x,
        y: p.y,
        color: CONCEPT_TYPE_META[c.type]?.color ?? "#6366f1",
        label: c.label,
        concept: c,
      });
    });
    return res;
  }, [graph.documents, graph.concepts, positions, docColorMap]);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);

  const clusterDocSet = useMemo(() => {
    if (!activeClusterId) return null;
    const cl = graph.clusters.find((c) => c.id === activeClusterId);
    return cl ? new Set(cl.documentIds) : null;
  }, [activeClusterId, graph.clusters]);

  const visibleNodeKeys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const set = new Set<string>();
    nodes.forEach((n) => {
      if (n.kind === "doc" && n.doc) {
        if (clusterDocSet && !clusterDocSet.has(n.doc.id)) return;
        if (q && !n.label.toLowerCase().includes(q)) return;
        set.add(n.key);
      } else if (n.kind === "concept" && n.concept) {
        if (activeConceptType !== "ALL" && n.concept.type !== activeConceptType) return;
        if (clusterDocSet && !n.concept.documentIds.some((id) => clusterDocSet.has(id))) return;
        if (q && !n.label.toLowerCase().includes(q)) return;
        set.add(n.key);
      }
    });
    return set;
  }, [nodes, clusterDocSet, activeConceptType, searchQuery]);

  const focusKey =
    hoveredKey ??
    (selected ? (selected.kind === "doc" ? `doc:${selected.doc.id}` : `concept:${selected.concept.id}`) : null);

  const neighborKeys = useMemo(() => {
    if (!focusKey) return null;
    const set = new Set<string>([focusKey]);
    graph.concepts.forEach((c) => {
      const ck = `concept:${c.id}`;
      c.documentIds.forEach((dId) => {
        const dk = `doc:${dId}`;
        if (focusKey === ck) set.add(dk);
        if (focusKey === dk) set.add(ck);
      });
    });
    graph.relations.forEach((r) => {
      const sk = `doc:${r.sourceDocId}`;
      const tk = `doc:${r.targetDocId}`;
      if (focusKey === sk) set.add(tk);
      if (focusKey === tk) set.add(sk);
    });
    return set;
  }, [focusKey, graph.concepts, graph.relations]);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const viewX = ((clientX - rect.left) / rect.width) * 1200;
    const viewY = ((clientY - rect.top) / rect.height) * 760;
    return {
      x: (viewX - pan.x) / zoom,
      y: (viewY - pan.y) / zoom,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.type === "node") {
      const pt = toSvgCoords(e.clientX, e.clientY);
      const dx = pt.x - d.startX;
      const dy = pt.y - d.startY;
      setPositions((prev) => ({
        ...prev,
        [d.key]: { x: d.origX + dx, y: d.origY + dy },
      }));
    } else if (d.type === "pan") {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = ((e.clientX - d.startX) / rect.width) * 1200;
      const dy = ((e.clientY - d.startY) / rect.height) * 760;
      setPan({ x: d.origPanX + dx, y: d.origPanY + dy });
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-200 bg-[radial-gradient(#e4e4e7_1px,transparent_1px)] [background-size:20px_20px] bg-slate-50/60 select-none">
      {/* Điều khiển Zoom / Reset */}
      <div className="absolute right-2.5 top-2.5 z-10 flex max-w-[calc(100%-1.25rem)] flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur-xs sm:right-3 sm:top-3">
        <button
          type="button"
          title="Thu nhỏ"
          onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          −
        </button>
        <span className="min-w-11 text-center text-xs font-medium text-slate-600">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          title="Phóng to"
          onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          +
        </button>
        <span className="h-4 w-px bg-slate-200" />
        <button
          type="button"
          title="Căn giữa lại"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
            setPositions(computeInitialPositions(graph));
          }}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          <Icon name="refresh" size={12} /> Căn lại
        </button>
      </div>

      {/* Chú giải góc trái dưới */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 flex max-w-[calc(100%-1.25rem)] flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-[11px] text-slate-600 shadow-xs backdrop-blur-xs sm:bottom-3 sm:left-3 sm:gap-3">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
          <span className="h-3 w-4 rounded border-2 border-brand-600 bg-white" /> Tài liệu
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
          <span className="h-3 w-3 rounded-full bg-brand-500" /> Khái niệm / Thực thể
        </span>
        <span className="hidden text-slate-400 sm:inline">· Kéo node để sắp xếp · Bấm để xem chi tiết</span>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 1200 760"
        className="h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.target === svgRef.current) {
            onSelect(null);
            dragRef.current = {
              type: "pan",
              startX: e.clientX,
              startY: e.clientY,
              origPanX: pan.x,
              origPanY: pan.y,
            };
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
        }}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.1 : -0.1;
          setZoom((z) => Math.max(0.55, Math.min(2.1, +(z + delta).toFixed(2))));
        }}
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Cạnh nối Tài liệu <-> Khái niệm */}
          {graph.concepts.map((concept) => {
            const ck = `concept:${concept.id}`;
            const cNode = nodeMap.get(ck);
            if (!cNode || !visibleNodeKeys.has(ck)) return null;
            return concept.documentIds.map((docId) => {
              const dk = `doc:${docId}`;
              const dNode = nodeMap.get(dk);
              if (!dNode || !visibleNodeKeys.has(dk)) return null;
              const isHighlighted = !neighborKeys || (neighborKeys.has(ck) && neighborKeys.has(dk));
              return (
                <line
                  key={`${ck}-${dk}`}
                  x1={cNode.x}
                  y1={cNode.y}
                  x2={dNode.x}
                  y2={dNode.y}
                  stroke={isHighlighted ? cNode.color : "#cbd5e1"}
                  strokeWidth={isHighlighted && neighborKeys ? 2 : 1.25}
                  strokeDasharray="4 4"
                  strokeOpacity={isHighlighted ? 0.65 : 0.18}
                />
              );
            });
          })}

          {/* Cạnh nối Tài liệu <-> Tài liệu */}
          {graph.relations.map((rel, idx) => {
            const sk = `doc:${rel.sourceDocId}`;
            const tk = `doc:${rel.targetDocId}`;
            const sNode = nodeMap.get(sk);
            const tNode = nodeMap.get(tk);
            if (!sNode || !tNode || !visibleNodeKeys.has(sk) || !visibleNodeKeys.has(tk)) return null;
            const isHighlighted = !neighborKeys || (neighborKeys.has(sk) && neighborKeys.has(tk));
            const midX = (sNode.x + tNode.x) / 2;
            const midY = (sNode.y + tNode.y) / 2 - 18;
            return (
              <g key={`rel-${idx}`} opacity={isHighlighted ? 1 : 0.16}>
                <path
                  d={`M ${sNode.x} ${sNode.y} Q ${midX} ${midY} ${tNode.x} ${tNode.y}`}
                  fill="none"
                  stroke={isHighlighted && neighborKeys ? "#4f46e5" : "#94a3b8"}
                  strokeWidth={Math.max(1.5, rel.strength)}
                />
                {isHighlighted && neighborKeys && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-Math.min(80, rel.label.length * 3.4 + 10)}
                      y={-10}
                      width={Math.min(160, rel.label.length * 6.8 + 20)}
                      height={18}
                      rx={6}
                      fill="#ffffff"
                      stroke="#c7d2fe"
                    />
                    <text
                      textAnchor="middle"
                      y={2.5}
                      fontSize={10}
                      fontWeight={600}
                      fill="#4338ca"
                    >
                      {rel.label.length > 24 ? `${rel.label.slice(0, 22)}...` : rel.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Render Concept Nodes */}
          {nodes
            .filter((n) => n.kind === "concept" && visibleNodeKeys.has(n.key))
            .map((n) => {
              const c = n.concept!;
              const isSelected = selected?.kind === "concept" && selected.concept.id === c.id;
              const isDim = neighborKeys && !neighborKeys.has(n.key);
              const r = 14 + (c.importance || 3) * 3;
              const shortLbl = c.label.length > 22 ? `${c.label.slice(0, 20)}…` : c.label;
              return (
                <g
                  key={n.key}
                  transform={`translate(${n.x}, ${n.y})`}
                  opacity={isDim ? 0.22 : 1}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredKey(n.key)}
                  onMouseLeave={() => setHoveredKey((k) => (k === n.key ? null : k))}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = toSvgCoords(e.clientX, e.clientY);
                    dragRef.current = {
                      type: "node",
                      key: n.key,
                      startX: pt.x,
                      startY: pt.y,
                      origX: n.x,
                      origY: n.y,
                    };
                    onSelect({ kind: "concept", concept: c });
                  }}
                >
                  {isSelected && (
                    <circle r={r + 7} fill={n.color} fillOpacity={0.18} stroke={n.color} strokeWidth={1.5} />
                  )}
                  <circle
                    r={r}
                    fill={n.color}
                    fillOpacity={0.16}
                    stroke={n.color}
                    strokeWidth={isSelected ? 2.8 : 1.8}
                  />
                  <circle r={Math.max(5, r * 0.42)} fill={n.color} />
                  <g transform={`translate(0, ${r + 14})`}>
                    <rect
                      x={-(shortLbl.length * 3.3 + 8)}
                      y={-10}
                      width={shortLbl.length * 6.6 + 16}
                      height={18}
                      rx={6}
                      fill="rgba(255,255,255,0.92)"
                      stroke={isSelected ? n.color : "#e2e8f0"}
                    />
                    <text textAnchor="middle" y={2.5} fontSize={10.5} fontWeight={600} fill="#1e293b">
                      {shortLbl}
                    </text>
                  </g>
                </g>
              );
            })}

          {/* Render Document Nodes */}
          {nodes
            .filter((n) => n.kind === "doc" && visibleNodeKeys.has(n.key))
            .map((n) => {
              const doc = n.doc!;
              const isSelected = selected?.kind === "doc" && selected.doc.id === doc.id;
              const isDim = neighborKeys && !neighborKeys.has(n.key);
              const shortTitle = doc.title.length > 24 ? `${doc.title.slice(0, 22)}…` : doc.title;
              const boxW = Math.max(128, Math.min(188, shortTitle.length * 6.8 + 36));
              const boxH = 42;
              return (
                <g
                  key={n.key}
                  transform={`translate(${n.x}, ${n.y})`}
                  opacity={isDim ? 0.22 : 1}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredKey(n.key)}
                  onMouseLeave={() => setHoveredKey((k) => (k === n.key ? null : k))}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const pt = toSvgCoords(e.clientX, e.clientY);
                    dragRef.current = {
                      type: "node",
                      key: n.key,
                      startX: pt.x,
                      startY: pt.y,
                      origX: n.x,
                      origY: n.y,
                    };
                    onSelect({ kind: "doc", doc });
                  }}
                >
                  <rect
                    x={-boxW / 2}
                    y={-boxH / 2}
                    width={boxW}
                    height={boxH}
                    rx={11}
                    fill="#ffffff"
                    stroke={isSelected ? n.color : "#cbd5e1"}
                    strokeWidth={isSelected ? 2.6 : 1.5}
                    style={{ filter: "drop-shadow(0 2px 6px rgba(15,23,42,0.08))" }}
                  />
                  <rect
                    x={-boxW / 2}
                    y={-boxH / 2}
                    width={6}
                    height={boxH}
                    rx={3}
                    fill={n.color}
                  />
                  <text
                    x={-boxW / 2 + 16}
                    y={-3}
                    fontSize={11.5}
                    fontWeight={600}
                    fill="#0f172a"
                  >
                    {shortTitle}
                  </text>
                  <text
                    x={-boxW / 2 + 16}
                    y={12}
                    fontSize={9.5}
                    fontWeight={500}
                    fill="#64748b"
                  >
                    {(doc.format || "DOC").toUpperCase()}
                    {doc.categories[0] ? ` · ${doc.categories[0].slice(0, 16)}` : ""}
                  </text>
                </g>
              );
            })}
        </g>
      </svg>
    </div>
  );
}

export { CONCEPT_TYPE_META };
