"use client";

import { useMemo, useRef, useState } from "react";
import type { MindMapNode } from "@/lib/types";
import { Icon } from "../icons";

interface PositionedNode {
  node: MindMapNode;
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  parentX?: number;
  parentY?: number;
  parentW?: number;
  hasChildren: boolean;
  collapsed: boolean;
}

const BRANCH_COLORS = [
  "#0284c7",
  "#0d9488",
  "#2563eb",
  "#d97706",
  "#db2777",
  "#7c3aed",
  "#059669",
];

function computeMindMapLayout(
  root: MindMapNode,
  collapsedIds: Set<string>,
): { nodes: PositionedNode[]; width: number; height: number } {
  const nodes: PositionedNode[] = [];
  const rowGap = 66;
  const colX = [50, 370, 740, 1120];

  const countLeaves = (n: MindMapNode): number => {
    const kids = n.children ?? [];
    if (!kids.length || collapsedIds.has(n.id)) return 1;
    return kids.reduce((sum, c) => sum + countLeaves(c), 0);
  };

  let maxRight = 900;
  let maxBottom = 500;

  const visit = (
    node: MindMapNode,
    depth: number,
    yStart: number,
    color: string,
    parent?: { x: number; y: number; w: number },
  ) => {
    const span = countLeaves(node);
    const centerY = yStart + ((span - 1) * rowGap) / 2;
    const x = colX[Math.min(depth, colX.length - 1)];
    const labelLen = node.label.length;
    const w =
      depth === 0
        ? Math.max(220, Math.min(280, labelLen * 8.4 + 44))
        : Math.max(190, Math.min(290, labelLen * 7.6 + 48));
    const h = depth === 0 ? 56 : 44;
    const kids = node.children ?? [];
    const isCollapsed = collapsedIds.has(node.id);

    nodes.push({
      node,
      depth,
      x,
      y: centerY,
      w,
      h,
      color,
      parentX: parent?.x,
      parentY: parent?.y,
      parentW: parent?.w,
      hasChildren: kids.length > 0,
      collapsed: isCollapsed,
    });

    maxRight = Math.max(maxRight, x + w + 80);
    maxBottom = Math.max(maxBottom, centerY + h + 70);

    if (!isCollapsed && kids.length > 0) {
      let curY = yStart;
      kids.forEach((child, idx) => {
        const childSpan = countLeaves(child);
        const childColor = depth === 0 ? BRANCH_COLORS[idx % BRANCH_COLORS.length] : color;
        visit(child, depth + 1, curY, childColor, { x, y: centerY, w });
        curY += childSpan * rowGap;
      });
    }
  };

  visit(root, 0, 70, "#0284c7");
  return { nodes, width: maxRight, height: Math.max(460, maxBottom) };
}

export function MindMapCanvas({
  root,
  selectedId,
  onSelectNode,
}: {
  root: MindMapNode;
  selectedId: string | null;
  onSelectNode: (node: MindMapNode, branchColor: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panDrag = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const layout = useMemo(() => computeMindMapLayout(root, collapsedIds), [root, collapsedIds]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${root.label.replace(/[^\w\s-]/g, "").trim() || "mindmap"}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-200 bg-[radial-gradient(#e4e4e7_1px,transparent_1px)] [background-size:20px_20px] bg-slate-50/60 select-none">
      {/* Thanh điều khiển */}
      <div className="absolute right-2.5 top-2.5 z-10 flex max-w-[calc(100%-1.25rem)] flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur-xs sm:right-3 sm:top-3">
        <button
          type="button"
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
          onClick={() => setZoom((z) => Math.min(1.9, +(z + 0.15).toFixed(2)))}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          +
        </button>
        <span className="h-4 w-px bg-slate-200" />
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
            setCollapsedIds(new Set());
          }}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          <Icon name="refresh" size={12} /> Mở tất cả
        </button>
        <button
          type="button"
          onClick={handleExportSvg}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-brand-700 hover:bg-brand-50"
        >
          <Icon name="download" size={12} /> Xuất SVG
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.target === svgRef.current) {
            panDrag.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            };
          }
        }}
        onPointerMove={(e) => {
          const d = panDrag.current;
          const svg = svgRef.current;
          if (!d || !svg) return;
          const rect = svg.getBoundingClientRect();
          const dx = ((e.clientX - d.startX) / rect.width) * layout.width;
          const dy = ((e.clientY - d.startY) / rect.height) * layout.height;
          setPan({ x: d.origX + dx, y: d.origY + dy });
        }}
        onPointerUp={() => {
          panDrag.current = null;
        }}
        onPointerLeave={() => {
          panDrag.current = null;
        }}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.1 : -0.1;
          setZoom((z) => Math.max(0.55, Math.min(1.9, +(z + delta).toFixed(2))));
        }}
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Đường cong nối Bezier */}
          {layout.nodes
            .filter((n) => n.parentX !== undefined && n.parentY !== undefined && n.parentW !== undefined)
            .map((n) => {
              const x1 = n.parentX! + n.parentW!;
              const y1 = n.parentY!;
              const x2 = n.x;
              const y2 = n.y;
              const cx1 = x1 + (x2 - x1) * 0.52;
              const cx2 = x2 - (x2 - x1) * 0.45;
              return (
                <path
                  key={`edge-${n.node.id}`}
                  d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={n.color}
                  strokeOpacity={0.55}
                  strokeWidth={n.depth === 1 ? 2.4 : 1.6}
                />
              );
            })}

          {/* Các Node */}
          {layout.nodes.map((n) => {
            const isSelected = selectedId === n.node.id;
            const isRoot = n.depth === 0;
            const maxChars = isRoot ? 28 : 34;
            const text =
              n.node.label.length > maxChars
                ? `${n.node.label.slice(0, maxChars - 2)}…`
                : n.node.label;
            return (
              <g
                key={n.node.id}
                transform={`translate(${n.x}, ${n.y - n.h / 2})`}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(n.node, n.color);
                }}
              >
                <rect
                  width={n.w}
                  height={n.h}
                  rx={isRoot ? 14 : 10}
                  fill={isRoot ? n.color : "#ffffff"}
                  stroke={isSelected ? n.color : isRoot ? n.color : "#cbd5e1"}
                  strokeWidth={isSelected ? 2.8 : 1.5}
                  style={{ filter: "drop-shadow(0 2px 6px rgba(15,23,42,0.08))" }}
                />
                {!isRoot && (
                  <rect width={5} height={n.h} rx={2.5} fill={n.color} />
                )}
                <text
                  x={isRoot ? 16 : 14}
                  y={n.h / 2 + 4}
                  fontSize={isRoot ? 15 : 13.5}
                  fontWeight={isRoot ? 700 : 600}
                  fill={isRoot ? "#ffffff" : "#0f172a"}
                >
                  {text}
                </text>

                {n.node.pageHint && (
                  <g transform={`translate(${n.w - 36}, -8)`}>
                    <rect width={34} height={16} rx={8} fill="#e0f2fe" stroke="#bae6fd" />
                    <text x={17} y={11} textAnchor="middle" fontSize={9} fontWeight={600} fill="#01579b">
                      Tr.{n.node.pageHint}
                    </text>
                  </g>
                )}

                {n.hasChildren && (
                  <g
                    transform={`translate(${n.w}, ${n.h / 2})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(n.node.id);
                    }}
                  >
                    <circle
                      r={9}
                      fill="#ffffff"
                      stroke={n.color}
                      strokeWidth={1.6}
                    />
                    <text
                      textAnchor="middle"
                      y={3.5}
                      fontSize={12}
                      fontWeight={700}
                      fill={n.color}
                    >
                      {n.collapsed ? "+" : "−"}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
