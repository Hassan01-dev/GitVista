"use client";

import { useState } from "react";
import { arc } from "d3-shape";
import { interpolateRgbBasis } from "d3-interpolate";
import type { DayActivity } from "@/lib/history";
import { fmtNum } from "@/lib/format";

const SIZE = 300;
const C = SIZE / 2;
const R0 = 62;
const R1 = 128;
const GAP = 0.3; // radians left open at 12 o'clock for the weekday key
const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
const heat = interpolateRgbBasis(["#16233a", "#1f5f63", "#45D6B5", "#E0B463"]);

/**
 * The last 52 weeks as a compass dial: each spoke is a week (oldest at the top, running
 * clockwise to now), each ring a weekday from Sunday (inside) to Saturday (outside).
 */
export function YearRing({ weeks, onWeek }: { weeks: DayActivity[]; onWeek: (start: number) => void }) {
  const [hover, setHover] = useState<{ w: number; d: number } | null>(null);
  if (!weeks.length) return <p className="text-sm text-muted">No commit activity in the last year.</p>;

  const max = Math.max(1, ...weeks.flatMap((w) => w.days));
  const step = (2 * Math.PI - GAP) / weeks.length;
  const rw = (R1 - R0) / 7;
  const cell = arc<{ w: number; d: number }>()
    .innerRadius((c) => R0 + c.d * rw + 0.6)
    .outerRadius((c) => R0 + (c.d + 1) * rw - 0.6)
    .startAngle((c) => GAP / 2 + c.w * step + 0.012)
    .endAngle((c) => GAP / 2 + (c.w + 1) * step - 0.012);
  const total = weeks.reduce((s, w) => s + w.total, 0);
  const byDay = DAYS.map((_, d) => weeks.reduce((s, w) => s + w.days[d], 0));
  const busiestDay = byDay.indexOf(Math.max(...byDay));
  const dayName = (d: number) =>
    new Date(Date.UTC(2024, 0, 7 + d)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });

  // Month names where a new month begins.
  const months: { a: number; label: string }[] = [];
  weeks.forEach((w, i) => {
    const d = new Date(w.week);
    const prev = i ? new Date(weeks[i - 1].week) : null;
    if (!prev || prev.getUTCMonth() !== d.getUTCMonth())
      months.push({ a: GAP / 2 + i * step, label: d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) });
  });

  const hw = hover ? weeks[hover.w] : null;
  const hoverDate = hw ? new Date(hw.week + hover!.d * 864e5) : null;

  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block w-full" role="img" aria-label={`${fmtNum(total)} commits in the last 52 weeks`}>
        <g transform={`translate(${C},${C})`}>
          <circle r={R1 + 3} fill="none" stroke="rgba(135,148,167,0.18)" />
          <circle r={R0 - 3} fill="none" stroke="rgba(135,148,167,0.18)" />
          {weeks.map((w, wi) =>
            w.days.map((v, d) => (
              <path
                key={`${wi}-${d}`}
                d={cell({ w: wi, d }) ?? ""}
                fill={v ? heat(Math.sqrt(v / max)) : "#111a27"}
                stroke={hover?.w === wi && hover.d === d ? "#F1EBDD" : "none"}
                className="cursor-pointer"
                onMouseEnter={() => setHover({ w: wi, d })}
                onMouseLeave={() => setHover(null)}
                onClick={() => onWeek(w.week)}
              />
            )),
          )}
          {months.map((m) => (
            <text
              key={m.a}
              x={Math.sin(m.a) * (R1 + 13)}
              y={-Math.cos(m.a) * (R1 + 13)}
              textAnchor="middle"
              dy="0.35em"
              className="fill-muted text-[9px]"
            >
              {m.label}
            </text>
          ))}
          {DAYS.map((d, i) => (
            <text key={i} x={0} y={-(R0 + (i + 0.5) * rw)} dy="0.35em" textAnchor="middle" className="fill-muted/80 text-[7px]">
              {d}
            </text>
          ))}
          {/* "Now" needle at the end of the dial */}
          <line
            x1={Math.sin(2 * Math.PI - GAP / 2) * (R0 - 6)}
            y1={-Math.cos(2 * Math.PI - GAP / 2) * (R0 - 6)}
            x2={Math.sin(2 * Math.PI - GAP / 2) * (R1 + 6)}
            y2={-Math.cos(2 * Math.PI - GAP / 2) * (R1 + 6)}
            stroke="#E0B463"
          />
          {hoverDate ? (
            <>
              <text textAnchor="middle" y={-6} className="fill-ink font-serif text-[22px]">
                {fmtNum(hw!.days[hover!.d])}
              </text>
              <text textAnchor="middle" y={12} className="fill-muted text-[9.5px]">
                {hw!.days[hover!.d] === 1 ? "commit" : "commits"} on{" "}
                {hoverDate.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
              </text>
            </>
          ) : (
            <>
              <text textAnchor="middle" y={-6} className="fill-ink font-serif text-[24px]">
                {fmtNum(total)}
              </text>
              <text textAnchor="middle" y={11} className="fill-muted text-[9.5px]">
                commits this year
              </text>
              <text textAnchor="middle" y={24} className="fill-muted/80 text-[8.5px]">
                busiest on {dayName(busiestDay)}s
              </text>
            </>
          )}
        </g>
      </svg>
    </div>
  );
}
