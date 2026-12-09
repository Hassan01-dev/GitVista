// README cards: self-contained SVG images of the year ring, heatmap and crew.
// Images in a README can't run scripts or load fonts, so everything is inlined and
// falls back to system fonts. Pure functions: data in, SVG string out.
import { arc } from "d3-shape";
import { interpolateRgbBasis } from "d3-interpolate";
import { CREW_COLORS } from "./crew.ts";
import type { DayActivity } from "./history.ts";

export type Theme = "dark" | "light";
export interface CardCrew {
  login: string;
  avatar: string | null; // data: URI
  commits: number;
}

const THEMES = {
  dark: {
    bg: "#09101a", border: "#2a3749", ink: "#e6e9ee", muted: "#8794a7", empty: "#141e2c",
    rule: "rgba(135,148,167,0.22)", accent: "#E0B463",
    heat: interpolateRgbBasis(["#16233a", "#1f5f63", "#45D6B5", "#E0B463"]),
  },
  light: {
    bg: "#ffffff", border: "#d1d9e0", ink: "#1f2328", muted: "#59636e", empty: "#eef1f4",
    rule: "rgba(89,99,110,0.25)", accent: "#b7801a",
    heat: interpolateRgbBasis(["#cdeee5", "#7fd8c2", "#26a68a", "#0f6b5a"]),
  },
};
const SERIF = "Spectral, Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const num = (n: number) => n.toLocaleString("en-US");
const month = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

/** Card frame: background, repo name in the corner, a caption and a small credit. */
function frame(t: Theme, w: number, h: number, repo: string, caption: string, body: string, label: string) {
  const c = THEMES[t];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="${c.bg}" stroke="${c.border}"/>
<text x="20" y="32" font-family="${SERIF}" font-style="italic" font-size="17" fill="${c.ink}">${esc(repo)}</text>
<text x="20" y="50" font-family="${SANS}" font-size="11" fill="${c.muted}">${esc(caption)}</text>
<text x="${w - 16}" y="${h - 12}" text-anchor="end" font-family="${SERIF}" font-style="italic" font-size="10.5" fill="${c.muted}">RepoScope</text>
${body}
</svg>`;
}

const busiest = (weeks: DayActivity[]) => {
  const byDay = [0, 1, 2, 3, 4, 5, 6].map((d) => weeks.reduce((s, w) => s + w.days[d], 0));
  return DAY_NAMES[byDay.indexOf(Math.max(...byDay))];
};
const empty = (t: Theme, w: number, h: number, y: number, msg: string) =>
  `<text x="${w / 2}" y="${y}" text-anchor="middle" font-family="${SERIF}" font-style="italic" font-size="14" fill="${THEMES[t].muted}">${esc(msg)}</text>`;

/** The last 52 weeks as a dial: spokes are weeks (clockwise to now), rings are weekdays. */
export function ringCard(repo: string, weeks: DayActivity[], t: Theme): string {
  const c = THEMES[t];
  const W = 340, H = 400, CX = 170, CY = 222, R0 = 62, R1 = 128, GAP = 0.3;
  const total = weeks.reduce((s, w) => s + w.total, 0);
  const label = `${repo}: ${num(total)} commits in the last 52 weeks`;
  if (!total) return frame(t, W, H, repo, "commit activity, last 52 weeks", empty(t, W, H, CY, "No commits in the last year"), label);

  const max = Math.max(...weeks.flatMap((w) => w.days));
  const step = (2 * Math.PI - GAP) / weeks.length;
  const rw = (R1 - R0) / 7;
  const cell = arc<{ w: number; d: number }>()
    .innerRadius((x) => R0 + x.d * rw + 0.6)
    .outerRadius((x) => R0 + (x.d + 1) * rw - 0.6)
    .startAngle((x) => GAP / 2 + x.w * step + 0.012)
    .endAngle((x) => GAP / 2 + (x.w + 1) * step - 0.012);
  const at = (a: number, r: number) => `x="${(Math.sin(a) * r).toFixed(1)}" y="${(-Math.cos(a) * r).toFixed(1)}"`;

  let cells = "";
  weeks.forEach((w, wi) =>
    w.days.forEach((v, d) => {
      cells += `<path d="${cell({ w: wi, d })}" fill="${v ? c.heat(Math.sqrt(v / max)) : c.empty}"/>`;
    }),
  );
  let labels = "";
  weeks.forEach((w, i) => {
    if (i && month(weeks[i - 1].week) === month(w.week)) return;
    labels += `<text ${at(GAP / 2 + i * step, R1 + 13)} dy="0.35em" text-anchor="middle">${month(w.week)}</text>`;
  });
  const end = 2 * Math.PI - GAP / 2;
  const body = `<g transform="translate(${CX},${CY})" font-family="${SANS}">
<circle r="${R1 + 3}" fill="none" stroke="${c.rule}"/><circle r="${R0 - 3}" fill="none" stroke="${c.rule}"/>
${cells}
<g font-size="9" fill="${c.muted}">${labels}</g>
<g font-size="7" fill="${c.muted}" text-anchor="middle">${"SMTWTFS".split("").map((d, i) => `<text x="0" y="${-(R0 + (i + 0.5) * rw)}" dy="0.35em">${d}</text>`).join("")}</g>
<line x1="${Math.sin(end) * (R0 - 6)}" y1="${-Math.cos(end) * (R0 - 6)}" x2="${Math.sin(end) * (R1 + 6)}" y2="${-Math.cos(end) * (R1 + 6)}" stroke="${c.accent}"/>
<text y="-6" text-anchor="middle" font-family="${SERIF}" font-size="26" fill="${c.ink}">${num(total)}</text>
<text y="12" text-anchor="middle" font-size="9.5" fill="${c.muted}">commits this year</text>
<text y="25" text-anchor="middle" font-size="8.5" fill="${c.muted}">busiest on ${busiest(weeks)}s</text>
</g>`;
  return frame(t, W, H, repo, "commit activity, last 52 weeks", body, label);
}

/** The same 52 weeks as a calendar grid: columns are weeks, rows weekdays. */
export function heatmapCard(repo: string, weeks: DayActivity[], t: Theme): string {
  const c = THEMES[t];
  const P = 15, S = 12, X = 52, Y = 84;
  const W = X + Math.max(weeks.length, 1) * P + 20 - (P - S), H = Y + 7 * P + 44;
  const total = weeks.reduce((s, w) => s + w.total, 0);
  const label = `${repo}: ${num(total)} commits in the last 52 weeks`;
  const caption = total ? `${num(total)} commits in the last year, busiest on ${busiest(weeks)}s` : "commit activity, last 52 weeks";
  if (!total) return frame(t, W, H, repo, caption, empty(t, W, H, Y + 50, "No commits in the last year"), label);

  const max = Math.max(...weeks.flatMap((w) => w.days));
  const fill = (v: number) => (v ? c.heat(Math.sqrt(v / max)) : c.empty);
  let cells = "", months = "";
  weeks.forEach((w, wi) => {
    w.days.forEach((v, d) => {
      cells += `<rect x="${X + wi * P}" y="${Y + d * P}" width="${S}" height="${S}" rx="2.5" fill="${fill(v)}"/>`;
    });
    if (wi && month(weeks[wi - 1].week) !== month(w.week)) months += `<text x="${X + wi * P}" y="${Y - 8}">${month(w.week)}</text>`;
  });
  const days = [1, 3, 5].map((d) => `<text x="${X - 8}" y="${Y + d * P + S - 2}" text-anchor="end">${DAY_NAMES[d].slice(0, 3)}</text>`).join("");
  const ly = H - 26;
  const legend = [0, 0.25, 0.5, 0.75, 1]
    .map((v, i) => `<rect x="${X + 34 + i * P}" y="${ly}" width="${S}" height="${S}" rx="2.5" fill="${v ? c.heat(v) : c.empty}"/>`)
    .join("");
  const body = `<g font-family="${SANS}" font-size="10" fill="${c.muted}">${months}${days}
<text x="${X}" y="${ly + 10}">Less</text>${legend}<text x="${X + 34 + 5 * P + 4}" y="${ly + 10}">More</text></g>
${cells}`;
  return frame(t, W, H, repo, caption, body, label);
}

/** Top contributors by commits on the default branch, all time, as GitHub counts them. */
export function crewCard(repo: string, crew: CardCrew[], t: Theme): string {
  const c = THEMES[t];
  const W = 460, Y = 72, ROW = 30, BX = 210, BW = 170;
  const H = Y + Math.max(crew.length, 1) * ROW + 30;
  const label = `${repo}: top ${crew.length} contributors by commits`;
  const caption = "top contributors by commits, all time";
  if (!crew.length) return frame(t, W, H, repo, caption, empty(t, W, H, Y + 20, "No contributors yet"), label);

  const max = crew[0].commits || 1;
  const rows = crew
    .map((p, i) => {
      const y = Y + i * ROW, cy = y + 11, color = CREW_COLORS[i % CREW_COLORS.length];
      const name = p.login.length > 20 ? p.login.slice(0, 19) + "…" : p.login;
      const face = p.avatar
        ? `<clipPath id="a${i}"><circle cx="31" cy="${cy}" r="11"/></clipPath><image href="${p.avatar}" x="20" y="${cy - 11}" width="22" height="22" clip-path="url(#a${i})"/>`
        : `<circle cx="31" cy="${cy}" r="11" fill="${c.empty}"/><text x="31" y="${cy + 4}" text-anchor="middle" font-size="10" fill="${c.muted}">${esc(p.login.slice(0, 1).toUpperCase())}</text>`;
      return `${face}<circle cx="31" cy="${cy}" r="11.5" fill="none" stroke="${color}" stroke-opacity="0.7"/>
<text x="52" y="${cy + 4}" font-size="13" fill="${c.ink}">${esc(name)}</text>
<rect x="${BX}" y="${cy - 4}" width="${BW}" height="8" rx="4" fill="${c.empty}"/>
<rect x="${BX}" y="${cy - 4}" width="${Math.max(4, (p.commits / max) * BW).toFixed(1)}" height="8" rx="4" fill="${color}"/>
<text x="${W - 20}" y="${cy + 4}" text-anchor="end" font-size="12" fill="${c.muted}">${num(p.commits)}</text>`;
    })
    .join("\n");
  return frame(t, W, H, repo, caption, `<g font-family="${SANS}">${rows}</g>`, label);
}

/** Shown in place of a card when GitHub can't supply the data (README images can't show errors). */
export function messageCard(repo: string, msg: string, t: Theme): string {
  return frame(t, 380, 96, repo, msg, "", `${repo}: ${msg}`);
}
