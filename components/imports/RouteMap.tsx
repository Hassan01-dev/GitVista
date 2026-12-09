"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { cluster, hierarchy, type HierarchyPointNode } from "d3-hierarchy";
import { curveBundle, lineRadial } from "d3-shape";
import { CREW_COLORS } from "@/lib/crew";

type Tree = { name: string; path: string; children?: Tree[]; leaf?: number };
const SIZE = 1000;

/** Nested folders from node paths (relative to the scope), leaves carrying their node index. */
function nest(nodes: string[], prefix: string): Tree {
  const root: Tree = { name: "", path: "", children: [] };
  nodes.forEach((full, i) => {
    const rel = full.slice(prefix.length);
    const isDir = rel.endsWith("/"); // a Go package
    const parts = rel.replace(/\/$/, "").split("/");
    let at = root;
    parts.forEach((seg, k) => {
      const last = k === parts.length - 1;
      if (last) {
        at.children!.push({ name: seg + (isDir ? "/" : ""), path: full, leaf: i });
        return;
      }
      let next = at.children!.find((c) => c.leaf === undefined && c.name === seg);
      if (!next) at.children!.push((next = { name: seg, path: prefix + parts.slice(0, k + 1).join("/"), children: [] }));
      at = next;
    });
  });
  return root;
}

/**
 * Hierarchical edge bundling: files around the rim grouped by folder, each import drawn as a
 * curve bent through the folder tree, so routes between the same regions travel together.
 */
export const RouteMap = memo(function RouteMap({
  nodes,
  edges,
  prefix,
  selected,
  onSelect,
  onHover,
}: {
  nodes: string[];
  edges: [number, number][];
  prefix: string;
  selected: number | null;
  onSelect: (i: number | null) => void;
  onHover: (i: number | null) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const { leaves, groups, paths, R, labels } = useMemo(() => {
    const labels = nodes.length <= 320;
    const R = SIZE / 2 - (labels ? 150 : 40);
    const root = cluster<Tree>()
      .size([2 * Math.PI, R])
      .separation((a, b) => (a.parent === b.parent ? 1 : 2))(
      hierarchy(nest(nodes, prefix)).sort((a, b) => a.data.name.localeCompare(b.data.name)),
    );
    const leaves: HierarchyPointNode<Tree>[] = [];
    root.leaves().forEach((l) => (leaves[l.data.leaf!] = l));
    // Colour by the top-level region inside the scope.
    const tops = root.children ?? [];
    const groups = tops.map((t, i) => {
      const ls = t.leaves();
      return { name: t.data.name, color: CREW_COLORS[i % CREW_COLORS.length], a0: ls[0].x, a1: ls[ls.length - 1].x, node: t };
    });
    const line = lineRadial<HierarchyPointNode<Tree>>()
      .curve(curveBundle.beta(0.85))
      .radius((d) => d.y)
      .angle((d) => d.x);
    const paths = edges.map(([s, t]) => line(leaves[s].path(leaves[t])) ?? "");
    return { leaves, groups, paths, R, labels };
  }, [nodes, edges, prefix]);

  const colorOf = useMemo(() => {
    const m = new Map<HierarchyPointNode<Tree>, string>();
    for (const g of groups) for (const l of g.node.leaves()) m.set(l as HierarchyPointNode<Tree>, g.color);
    return (l: HierarchyPointNode<Tree>) => m.get(l) ?? "#8794a7";
  }, [groups]);

  // Focus is applied by toggling classes, so thousands of curves aren't re-rendered on every hover.
  const focus = useRef<number | null>(null);
  function setFocus(i: number | null) {
    const el = svg.current;
    if (!el || focus.current === i) return;
    el.querySelectorAll(".out,.in,.on").forEach((n) => n.classList.remove("out", "in", "on"));
    focus.current = i;
    el.classList.toggle("focus", i !== null);
    if (i === null) return;
    el.querySelectorAll(`[data-s="${i}"]`).forEach((n) => n.classList.add("out"));
    el.querySelectorAll(`[data-t="${i}"]`).forEach((n) => n.classList.add("in"));
    el.querySelector(`[data-n="${i}"]`)?.classList.add("on");
  }
  useEffect(() => {
    focus.current = -1; // force re-apply
    setFocus(selected);
  }, [selected, paths]);

  const deg = (a: number) => (a * 180) / Math.PI - 90;
  return (
    <svg
      ref={svg}
      viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
      className="routes h-full w-full select-none"
      role="img"
      aria-label={`${nodes.length} files and ${edges.length} import routes`}
      onMouseLeave={() => (setFocus(selected), onHover(null))}
    >
      <circle r={R + 8} fill="none" stroke="rgba(135,148,167,0.12)" />
      {groups.map((g) => {
        const r = R + (labels ? 132 : 22);
        const a0 = g.a0 - 0.004, a1 = g.a1 + 0.004;
        const big = a1 - a0 > Math.PI ? 1 : 0;
        const p = (a: number) => `${Math.sin(a) * r} ${-Math.cos(a) * r}`;
        const mid = (g.a0 + g.a1) / 2;
        return (
          <g key={g.name}>
            <path d={`M${p(a0)} A${r} ${r} 0 ${big} 1 ${p(a1)}`} fill="none" stroke={g.color} strokeWidth={3} strokeOpacity={0.7} />
            {a1 - a0 > 0.12 && (
              <text
                transform={`rotate(${deg(mid)}) translate(${r + 8},0)${mid > Math.PI ? " rotate(180)" : ""}`}
                textAnchor={mid > Math.PI ? "end" : "start"}
                dy="0.35em"
                className="fill-ink font-serif text-[15px] italic"
              >
                {g.name}
              </text>
            )}
          </g>
        );
      })}
      <g fill="none">
        {paths.map((d, i) => (
          <path key={i} d={d} data-s={edges[i][0]} data-t={edges[i][1]} className="route" />
        ))}
      </g>
      {leaves.map((l, i) =>
        l ? (
          <g
            key={i}
            data-n={i}
            transform={`rotate(${deg(l.x)}) translate(${l.y},0)`}
            className="cursor-pointer"
            onMouseEnter={() => (setFocus(i), onHover(i))}
            onClick={() => onSelect(selected === i ? null : i)}
          >
            <circle r={labels ? 2.6 : 2} fill={colorOf(l)} />
            <circle r={7} fill="transparent" />
            {labels && (
              <text
                x={l.x > Math.PI ? -6 : 6}
                dy="0.32em"
                transform={l.x > Math.PI ? "rotate(180)" : undefined}
                textAnchor={l.x > Math.PI ? "end" : "start"}
                className="leaf fill-muted text-[9.5px]"
              >
                {l.data.name}
              </text>
            )}
          </g>
        ) : null,
      )}
    </svg>
  );
});
