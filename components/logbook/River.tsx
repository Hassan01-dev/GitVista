"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { area, curveMonotoneX, stack, stackOffsetWiggle, stackOrderInsideOut } from "d3-shape";
import { scaleLinear, scaleTime } from "d3-scale";
import { pointer, select } from "d3-selection";
import { brushX } from "d3-brush";
import type { CrewHistory, CrewMember } from "@/lib/crew";
import type { CommitFilter } from "@/lib/history";
import { fmtNum } from "@/lib/format";

export type Grain = "week" | "month";

// Stream colours by crew rank: distinct, mid-luminance, readable under dark lettering.
export const CREW_COLORS = [
  "#E0B463", "#45D6B5", "#8E9BFF", "#E58B6D", "#9BC46B", "#C99AE8",
  "#62B5E5", "#F0A85C", "#D97BAA", "#7FCDB0", "#C2A982", "#93A7C4",
];
const REST = "#33405a";
const HIGHLIGHT = "#F1EBDD";
const K = 10;
const WEEK = 7 * 864e5;

interface Layer {
  key: string;
  login: string | null;
  label: string;
  color: string;
  weekly: number[];
}

export const colorOf = (h: CrewHistory, login: string | null) => {
  const rank = h.crew.findIndex((m) => m.login === login);
  return rank >= 0 && rank < CREW_COLORS.length ? CREW_COLORS[rank] : HIGHLIGHT;
};

/** Week → bin mapping for the chosen grain. Months are calendar months (UTC). */
export function binWeeks(weeks: number[], grain: Grain) {
  if (grain === "week") return { starts: weeks, of: weeks.map((_, i) => i) };
  const starts: number[] = [];
  const of: number[] = [];
  let lastKey = -1;
  for (const w of weeks) {
    const d = new Date(w);
    const key = d.getUTCFullYear() * 12 + d.getUTCMonth();
    if (key !== lastKey) {
      starts.push(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
      lastKey = key;
    }
    of.push(starts.length - 1);
  }
  return { starts, of };
}

export function sumBins(weekly: number[], of: number[], n: number) {
  const out = new Array<number>(n).fill(0);
  weekly.forEach((v, i) => (out[of[i]] += v));
  return out;
}

const fmtBin = (t: number, grain: Grain) =>
  grain === "month"
    ? new Date(t).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
    : `Week of ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;

/**
 * The River: a streamgraph of the whole history, one stream per person, names lettered
 * along the streams. Drag to pick a date range; click a stream to follow that person.
 */
export function River({
  history,
  grain,
  filter,
  markDate,
  onAuthor,
  onRange,
}: {
  history: CrewHistory;
  grain: Grain;
  filter: CommitFilter;
  markDate?: string;
  onAuthor: (login: string | null) => void;
  onRange: (range: [Date, Date] | null) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const brushRef = useRef<SVGGElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<{ i: number; px: number } | null>(null);
  const H = w < 640 ? 190 : 250;
  const AXIS = 22;
  const tide = history.additions && history.deletions;
  const TIDE_H = 54;

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const model = useMemo(() => {
    const { starts, of } = binWeeks(history.weeks, grain);
    const n = starts.length;
    const withSeries = history.crew.filter((m) => m.series);
    const shown: CrewMember[] = withSeries.slice(0, K);
    const followed = withSeries.find((m) => m.login && m.login === filter.author);
    if (followed && !shown.includes(followed)) shown.push(followed);
    const layers: Layer[] = shown.map((m) => ({
      key: m.login ?? `ghost-${m.total}`,
      login: m.login,
      label: m.login ?? "deleted user",
      color: colorOf(history, m.login),
      weekly: m.series!,
    }));
    // Everyone else = all tracked commits minus the named streams (never negative).
    const restWeekly = history.total.map((t, i) => Math.max(0, t - layers.reduce((s, l) => s + l.weekly[i], 0)));
    layers.push({ key: "__rest", login: null, label: "everyone else", color: REST, weekly: restWeekly });

    const binned = layers.map((l) => sumBins(l.weekly, of, n));
    const rows = starts.map((_, i) => Object.fromEntries(layers.map((l, j) => [l.key, binned[j][i]])));
    const series = stack<Record<string, number>>()
      .keys(layers.map((l) => l.key))
      .offset(stackOffsetWiggle)
      .order(stackOrderInsideOut)(rows);
    const totals = sumBins(history.total, of, n);
    let busiest = 0;
    totals.forEach((v, i) => {
      if (v > totals[busiest]) busiest = i;
    });
    const lo = Math.min(...series.flatMap((s) => s.map((p) => p[0])));
    const hi = Math.max(...series.flatMap((s) => s.map((p) => p[1])));
    const adds = tide ? sumBins(history.additions!, of, n) : null;
    const dels = tide ? sumBins(history.deletions!, of, n) : null;
    return { starts, layers, binned, series, totals, busiest, lo, hi, adds, dels, followed };
  }, [history, grain, filter.author, tide]);

  const end = model.starts.length
    ? model.starts[model.starts.length - 1] + (grain === "week" ? WEEK : 30 * 864e5)
    : 1; // empty history renders a note below, never a chart
  const x = scaleTime()
    .domain([model.starts[0] ?? 0, end])
    .range([0, Math.max(w, 1)]);
  const y = scaleLinear().domain([model.lo, model.hi]).range([H - AXIS - 4, 26]);
  const mid = (i: number) => x(model.starts[i]) + (x(model.starts[i + 1] ?? end) - x(model.starts[i])) / 2;
  const shape = area<[number, number]>()
    .x((_, i) => mid(i))
    .y0((p) => y(p[0]))
    .y1((p) => y(p[1]))
    .curve(curveMonotoneX);

  // Keep latest callbacks for the d3 brush without re-binding it every render.
  const cb = useRef({ onAuthor, onRange, model, x, y, filter });
  useEffect(() => {
    cb.current = { onAuthor, onRange, model, x, y, filter };
  });

  const binAt = (px: number) => {
    const t = x.invert(px).getTime();
    let i = model.starts.findIndex((s) => s > t) - 1;
    if (i < 0) i = t >= model.starts[0] ? model.starts.length - 1 : 0;
    return i;
  };

  useEffect(() => {
    if (!w || !brushRef.current) return;
    const g = select(brushRef.current);
    const brush = brushX<unknown>()
      .extent([
        [0, 0],
        [w, H - AXIS],
      ])
      .on("end", (e) => {
        if (!e.sourceEvent) return; // programmatic move
        const { onAuthor, onRange, model, x, y, filter } = cb.current;
        if (e.selection) {
          const [a, b] = e.selection as [number, number];
          return onRange([x.invert(a), x.invert(b)]);
        }
        // A click, not a drag: follow the stream under the pointer (or stop following).
        const [px, py] = pointer(e.sourceEvent, brushRef.current);
        const t = x.invert(px).getTime();
        let i = model.starts.findIndex((s) => s > t) - 1;
        if (i < 0) i = model.starts.length - 1;
        const v = y.invert(py);
        const hit = model.series.find((s) => Math.min(s[i][0], s[i][1]) <= v && v <= Math.max(s[i][0], s[i][1]));
        const login = model.layers.find((l) => l.key === hit?.key)?.login ?? null;
        if (filter.since || filter.until) onRange(null);
        onAuthor(login && login !== filter.author ? login : null);
      });
    g.call(brush);
    const since = filter.since ? x(new Date(filter.since)) : null;
    const until = filter.until ? x(new Date(filter.until)) : null;
    brush.move(g, since !== null || until !== null ? [since ?? 0, until ?? w] : null);
    return () => void g.on(".brush", null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, H, filter.since, filter.until, model]);

  if (!model.starts.length)
    return <p className="py-10 text-sm text-muted">GitHub has no contributor statistics for this repository yet.</p>;

  // Stream names, lettered at each stream's widest point, map-style.
  const labels = model.series.flatMap((s) => {
    const layer = model.layers.find((l) => l.key === s.key)!;
    let best = -1, thick = 0;
    s.forEach((p, i) => {
      const px = mid(i);
      const t = y(p[0]) - y(p[1]);
      if (px > 40 && px < w - 40 && t > thick) {
        thick = t;
        best = i;
      }
    });
    if (best < 0 || thick < 15) return [];
    const size = Math.max(11, Math.min(17, thick * 0.55));
    return [{ key: s.key, x: mid(best), y: (y(s[best][0]) + y(s[best][1])) / 2, size, text: layer.label }];
  });
  const years = x.ticks(Math.max(2, Math.floor(w / 90)));
  const spanYears = (end - model.starts[0]) / (365 * 864e5);
  const tickFmt = (d: Date) =>
    spanYears > 2 ? String(d.getUTCFullYear()) : d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  const peak = model.busiest;
  const peakX = mid(peak);
  const peakTop = y(Math.max(...model.series.map((s) => s[peak][1])));
  const mark = markDate ? x(new Date(markDate)) : null;
  const dimmed = (l: Layer) => !!filter.author && l.login !== filter.author;

  const h = hover && model.starts[hover.i] !== undefined ? hover.i : null;
  const top =
    h === null
      ? []
      : model.layers
          .map((l, j) => ({ l, v: model.binned[j][h] }))
          .filter((d) => d.v > 0)
          .sort((a, b) => b.v - a.v)
          .slice(0, 5);

  return (
    <div ref={wrap} className="relative select-none">
      {w > 0 && (
        <svg
          width={w}
          height={H}
          className="river block overflow-visible"
          onMouseMove={(e) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
            setHover({ i: binAt(px), px });
          }}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label="Commits over time per contributor. Drag to choose a date range, click a stream to follow one person."
        >
          {years.map((d) => (
            <g key={+d}>
              <line x1={x(d)} x2={x(d)} y1={10} y2={H - AXIS} stroke="rgba(135,148,167,0.08)" />
              <text x={x(d) + 4} y={H - 7} className="fill-muted text-[11px]">
                {tickFmt(d)}
              </text>
            </g>
          ))}
          {model.series.map((s) => {
            const l = model.layers.find((l) => l.key === s.key)!;
            return (
              <path
                key={s.key}
                d={shape(s as unknown as [number, number][]) ?? ""}
                fill={l.color}
                fillOpacity={dimmed(l) ? 0.13 : l.key === "__rest" ? 0.9 : 0.88}
                stroke="#09101a"
                strokeWidth={0.6}
                style={{ transition: "fill-opacity 200ms" }}
              />
            );
          })}
          {labels.map((t) => {
            const l = model.layers.find((l) => l.key === t.key)!;
            return (
              <text
                key={t.key}
                x={t.x}
                y={t.y}
                dy="0.35em"
                textAnchor="middle"
                className="pointer-events-none font-serif italic"
                style={{ fontSize: t.size }}
                fill={l.key === "__rest" ? "rgba(236,230,214,0.7)" : "rgba(9,16,26,0.85)"}
                opacity={dimmed(l) ? 0.25 : 1}
              >
                {t.text}
              </text>
            );
          })}
          <g className="pointer-events-none">
            <line x1={peakX} x2={peakX} y1={16} y2={peakTop} stroke="#E0B463" strokeDasharray="2 3" />
            <text
              x={Math.min(Math.max(peakX, 70), w - 70)}
              y={11}
              textAnchor="middle"
              className="fill-brass text-[11px]"
            >
              Busiest {grain}: {fmtNum(model.totals[peak])} commits
            </text>
          </g>
          {mark !== null && mark >= 0 && mark <= w && (
            <g className="pointer-events-none">
              <line x1={mark} x2={mark} y1={20} y2={H - AXIS} stroke={HIGHLIGHT} strokeWidth={1.5} />
              <circle cx={mark} cy={20} r={3.5} fill={HIGHLIGHT} />
            </g>
          )}
          {h !== null && (
            <line className="pointer-events-none" x1={mid(h)} x2={mid(h)} y1={20} y2={H - AXIS} stroke="rgba(241,235,221,0.5)" />
          )}
          <g ref={brushRef} />
        </svg>
      )}
      {w > 0 && tide && model.adds && model.dels && (
        <Tide w={w} h={TIDE_H} adds={model.adds} dels={model.dels} mid={mid} hover={h} />
      )}
      {h !== null && hover && (
        <div
          className="pointer-events-none absolute top-6 z-10 w-56 rounded-md border border-coast bg-land/95 px-3 py-2 text-xs shadow-lg shadow-black/40"
          style={{ left: Math.min(Math.max(hover.px + 14, 0), w - 232) }}
        >
          <p className="text-ink">{fmtBin(model.starts[h], grain)}</p>
          <p className="mb-1.5 text-muted">
            {fmtNum(model.totals[h])} commits
            {model.adds && model.dels && ` · +${fmtNum(model.adds[h])} −${fmtNum(model.dels[h])} lines`}
          </p>
          {top.map(({ l, v }) => (
            <p key={l.key} className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-sm" style={{ background: l.color }} />
              <span className="truncate">{l.label}</span>
              <span className="ml-auto tabular-nums text-muted">{fmtNum(v)}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Sea level: lines added rise above the waterline, lines removed sink below it. */
function Tide({
  w,
  h,
  adds,
  dels,
  mid,
  hover,
}: {
  w: number;
  h: number;
  adds: number[];
  dels: number[];
  mid: (i: number) => number;
  hover: number | null;
}) {
  const max = Math.max(1, ...adds, ...dels);
  const y = scaleLinear().domain([-max, max]).range([h - 2, 2]);
  const up = area<number>().x((_, i) => mid(i)).y0(y(0)).y1((v) => y(Math.sqrt(v / max) * max)).curve(curveMonotoneX);
  const down = area<number>().x((_, i) => mid(i)).y0(y(0)).y1((v) => y(-Math.sqrt(v / max) * max)).curve(curveMonotoneX);
  return (
    <svg width={w} height={h} className="mt-1 block" aria-label="Lines added and removed over time">
      <path d={up(adds) ?? ""} fill="#45D6B5" fillOpacity={0.55} />
      <path d={down(dels) ?? ""} fill="#E58B6D" fillOpacity={0.55} />
      <line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke="rgba(236,230,214,0.25)" />
      {hover !== null && <line x1={mid(hover)} x2={mid(hover)} y1={0} y2={h} stroke="rgba(241,235,221,0.5)" />}
      <text x={4} y={11} className="fill-tide text-[10px]">lines added (√ scale)</text>
      <text x={4} y={h - 4} className="fill-[#E58B6D] text-[10px]">lines removed</text>
    </svg>
  );
}
