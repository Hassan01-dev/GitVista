// README cards: self-contained SVG images for repos (ring, heatmap, crew) and people
// (ring, heatmap, compass, languages, islands, voyages). The profile page shows the same SVGs.
// Images in a README can't run scripts or load fonts, so everything is inlined and
// falls back to system fonts. Pure functions: data in, SVG string out.
import { arc } from "d3-shape";
import { hierarchy, pack } from "d3-hierarchy";
import { interpolateRgbBasis } from "d3-interpolate";
import { CREW_COLORS } from "./crew.ts";
import type { DayActivity } from "./history.ts";
import type { ContributionMix, Language, Profile, ProfileRepo, Voyage } from "./profile.ts";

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
const plural = (n: number, unit: string) => `${num(n)} ${unit}${n === 1 ? "" : "s"}`;
const dayLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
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
export function ringCard(repo: string, weeks: DayActivity[], t: Theme, unit = "commit", caption = `${unit} activity, last 52 weeks`): string {
  const c = THEMES[t];
  const W = 340, H = 400, CX = 170, CY = 222, R0 = 62, R1 = 128, GAP = 0.3;
  const total = weeks.reduce((s, w) => s + w.total, 0);
  const label = `${repo}: ${plural(total, unit)} in the last year`;
  if (!total) return frame(t, W, H, repo, caption, empty(t, W, H, CY, `No ${unit}s in the last year`), label);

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
      cells += `<path d="${cell({ w: wi, d })}" fill="${v ? c.heat(Math.sqrt(v / max)) : c.empty}"><title>${plural(v, unit)} on ${dayLabel(w.week + d * 864e5)}</title></path>`;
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
<text y="12" text-anchor="middle" font-size="9.5" fill="${c.muted}">${unit}s this year</text>
<text y="25" text-anchor="middle" font-size="8.5" fill="${c.muted}">busiest on ${busiest(weeks)}s</text>
</g>`;
  return frame(t, W, H, repo, caption, body, label);
}

/** The same 52 weeks as a calendar grid: columns are weeks, rows weekdays. */
export function heatmapCard(repo: string, weeks: DayActivity[], t: Theme, unit = "commit", prefix = ""): string {
  const c = THEMES[t];
  const P = 15, S = 12, X = 52, Y = 84;
  const W = X + Math.max(weeks.length, 1) * P + 20 - (P - S), H = Y + 7 * P + 44;
  const total = weeks.reduce((s, w) => s + w.total, 0);
  const label = `${repo}: ${plural(total, unit)} in the last year`;
  const caption = prefix + (total ? `${plural(total, unit)} in the last year, busiest on ${busiest(weeks)}s` : `${unit} activity, last 52 weeks`);
  if (!total) return frame(t, W, H, repo, caption, empty(t, W, H, Y + 50, `No ${unit}s in the last year`), label);

  const max = Math.max(...weeks.flatMap((w) => w.days));
  const fill = (v: number) => (v ? c.heat(Math.sqrt(v / max)) : c.empty);
  let cells = "", months = "";
  weeks.forEach((w, wi) => {
    w.days.forEach((v, d) => {
      cells += `<rect x="${X + wi * P}" y="${Y + d * P}" width="${S}" height="${S}" rx="2.5" fill="${fill(v)}"><title>${plural(v, unit)} on ${dayLabel(w.week + d * 864e5)}</title></rect>`;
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

/** Rows of "lead · name · bar · count": the crew and voyages cards. */
function barRows(t: Theme, W: number, Y: number, items: { lead: (cy: number, i: number) => string; name: string; value: number; color: string }[]) {
  const c = THEMES[t], ROW = 30, BX = 210, BW = 170;
  const max = items[0]?.value || 1;
  return items
    .map((p, i) => {
      const cy = Y + i * ROW + 11;
      const name = p.name.length > 20 ? p.name.slice(0, 19) + "…" : p.name;
      return `${p.lead(cy, i)}
<text x="52" y="${cy + 4}" font-size="13" fill="${c.ink}">${esc(name)}<title>${esc(p.name)}</title></text>
<rect x="${BX}" y="${cy - 4}" width="${BW}" height="8" rx="4" fill="${c.empty}"/>
<rect x="${BX}" y="${cy - 4}" width="${Math.max(4, (p.value / max) * BW).toFixed(1)}" height="8" rx="4" fill="${p.color}"/>
<text x="${W - 20}" y="${cy + 4}" text-anchor="end" font-size="12" fill="${c.muted}">${num(p.value)}</text>`;
    })
    .join("\n");
}

/** Top contributors by commits on the default branch, all time, as GitHub counts them. */
export function crewCard(repo: string, crew: CardCrew[], t: Theme): string {
  const c = THEMES[t];
  const W = 460, Y = 72;
  const H = Y + Math.max(crew.length, 1) * 30 + 30;
  const label = `${repo}: top ${crew.length} contributors by commits`;
  const caption = "top contributors by commits, all time";
  if (!crew.length) return frame(t, W, H, repo, caption, empty(t, W, H, Y + 20, "No contributors yet"), label);
  const rows = barRows(
    t, W, Y,
    crew.map((p, i) => ({
      name: p.login,
      value: p.commits,
      color: CREW_COLORS[i % CREW_COLORS.length],
      lead: (cy) => {
        const face = p.avatar
          ? `<clipPath id="a${i}"><circle cx="31" cy="${cy}" r="11"/></clipPath><image href="${p.avatar}" x="20" y="${cy - 11}" width="22" height="22" clip-path="url(#a${i})"/>`
          : `<circle cx="31" cy="${cy}" r="11" fill="${c.empty}"/><text x="31" y="${cy + 4}" text-anchor="middle" font-size="10" fill="${c.muted}">${esc(p.login.slice(0, 1).toUpperCase())}</text>`;
        return `${face}<circle cx="31" cy="${cy}" r="11.5" fill="none" stroke="${CREW_COLORS[i % CREW_COLORS.length]}" stroke-opacity="0.7"/>`;
      },
    })),
  );
  return frame(t, W, H, repo, caption, `<g font-family="${SANS}">${rows}</g>`, label);
}

/** Public repos someone committed to in the last year, most commits first. */
export function voyagesCard(title: string, caption: string, owner: string, voyages: Voyage[], t: Theme, none = "No public commits in the last year"): string {
  const c = THEMES[t];
  const list = voyages.slice(0, 10);
  const W = 460, Y = 72;
  const H = Y + Math.max(list.length, 1) * 30 + 30;
  const label = `${title}: ${caption}`;
  if (!list.length) return frame(t, W, H, title, caption, empty(t, W, H, Y + 20, none), label);
  const rows = barRows(
    t, W, Y,
    list.map((v) => ({
      name: v.repo.toLowerCase().startsWith(`${owner.toLowerCase()}/`) ? v.repo.slice(owner.length + 1) : v.repo,
      value: v.commits,
      color: v.language?.color ?? c.muted,
      lead: (cy) => `<circle cx="31" cy="${cy}" r="6" fill="${v.language?.color ?? c.empty}"><title>${esc(v.language?.name ?? "No language")}</title></circle>`,
    })),
  );
  return frame(t, W, H, title, caption, `<g font-family="${SANS}">${rows}</g>`, label);
}

/** Commits, pull requests, reviews and issues as the four points of a compass rose. */
export function compassCard(title: string, caption: string, mix: ContributionMix, t: Theme): string {
  const c = THEMES[t];
  const W = 420, H = 404, CX = 210, CY = 214, R = 96, MIN = 22, HALF = 12;
  const arms = [
    ["Commits", mix.commits, "#45D6B5", 0],
    ["Pull requests", mix.pullRequests, "#8E9BFF", 90],
    ["Code reviews", mix.reviews, "#E0B463", 180],
    ["Issues", mix.issues, "#E58B6D", 270],
  ] as const;
  const total = arms.reduce((s, a) => s + a[1], 0);
  const label = `${title}: ${arms.map(([n, v]) => `${num(v)} ${n.toLowerCase()}`).join(", ")}`;
  if (!total) return frame(t, W, H, title, caption, empty(t, W, H, CY, "No public contributions in the last year"), label);

  const max = Math.max(...arms.map((a) => a[1]));
  const ticks = Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI, r2 = i % 16 === 0 ? R + 4 : i % 4 === 0 ? R + 9 : R + 12;
    return `<line x1="${(Math.sin(a) * (R + 14)).toFixed(1)}" y1="${(-Math.cos(a) * (R + 14)).toFixed(1)}" x2="${(Math.sin(a) * r2).toFixed(1)}" y2="${(-Math.cos(a) * r2).toFixed(1)}"/>`;
  }).join("");
  const points = arms
    .map(([name, v, color, deg]) => {
      const len = v ? MIN + (R - MIN) * Math.sqrt(v / max) : 6;
      return `<g transform="rotate(${deg})"><title>${num(v)} ${name.toLowerCase()} in the last year</title>
<path d="M0 0 L${-HALF} ${-HALF} L0 ${-len.toFixed(1)} Z" fill="${color}"/>
<path d="M0 0 L${HALF} ${-HALF} L0 ${-len.toFixed(1)} Z" fill="${color}" fill-opacity="0.55"/></g>`;
    })
    .join("");
  const tip = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
  const labels = arms
    .map(([name, v, , deg]) => {
      const [x, y] = tip(deg, R + 24);
      const anchor = deg === 90 ? "start" : deg === 270 ? "end" : "middle";
      const dy = deg === 0 ? -22 : deg === 180 ? 10 : -4;
      return `<text x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}" font-size="10" fill="${c.muted}">${name}</text>
<text x="${x.toFixed(1)}" y="${(y + dy + 17).toFixed(1)}" text-anchor="${anchor}" font-family="${SERIF}" font-size="17" fill="${c.ink}">${num(v)}</text>`;
    })
    .join("");
  const note = mix.private
    ? `<text x="20" y="${H - 12}" font-family="${SANS}" font-size="10.5" fill="${c.muted}">+ ${plural(mix.private, "private contribution")}, not itemised</text>`
    : "";
  const body = `<g transform="translate(${CX},${CY})" font-family="${SANS}">
<circle r="${R + 14}" fill="none" stroke="${c.rule}"/><circle r="${R}" fill="none" stroke="${c.rule}" stroke-dasharray="2 4"/>
<g stroke="${c.rule}">${ticks}</g>
${points}
<circle r="4" fill="${c.bg}" stroke="${c.accent}" stroke-width="1.5"/>
${labels}
</g>${note}`;
  return frame(t, W, H, title, caption, body, label);
}

/** Share of code by language, summed over the repos given (bytes, as GitHub measures them). */
export function languagesCard(title: string, caption: string, langs: Language[], t: Theme, unlisted = 0): string {
  const c = THEMES[t];
  const W = 460, X = 20, BW = W - 40, Y = 70;
  const sum = langs.reduce((s, l) => s + l.bytes, 0) + unlisted;
  const top = langs.slice(0, 8);
  const rest = sum - top.reduce((s, l) => s + l.bytes, 0);
  const shown = rest > 0 ? [...top, { name: "Other", color: c.muted, bytes: rest }] : top;
  const rows = Math.ceil(shown.length / 2);
  const H = Y + 14 + 22 + rows * 22 + 26;
  const label = `${title}: ${shown.map((l) => `${l.name} ${pct(l.bytes, sum).replace("&lt;", "under ")}`).join(", ")}`;
  if (!sum) return frame(t, W, 140, title, caption, empty(t, W, 140, 100, "No code in public repos yet"), `${title}: none`);

  let x = X;
  const band = shown
    .map((l) => {
      const w = (l.bytes / sum) * BW;
      const r = `<rect x="${x.toFixed(1)}" y="${Y}" width="${Math.max(w - 1.5, 0.5).toFixed(1)}" height="14" fill="${l.color}"><title>${esc(l.name)} ${pct(l.bytes, sum)}</title></rect>`;
      x += w;
      return r;
    })
    .join("");
  const list = shown
    .map((l, i) => {
      const cx = X + (i % 2) * (BW / 2 + 10), cy = Y + 14 + 26 + Math.floor(i / 2) * 22;
      return `<circle cx="${cx + 5}" cy="${cy - 4}" r="5" fill="${l.color}"/>
<text x="${cx + 18}" y="${cy}" font-size="12.5" fill="${c.ink}">${esc(l.name)}</text>
<text x="${cx + BW / 2 - 20}" y="${cy}" text-anchor="end" font-size="12" fill="${c.muted}">${pct(l.bytes, sum)}</text>`;
    })
    .join("");
  return frame(
    t, W, H, title, caption,
    `<clipPath id="band"><rect x="${X}" y="${Y}" width="${BW}" height="14" rx="7"/></clipPath><g clip-path="url(#band)">${band}</g><g font-family="${SANS}">${list}</g>`,
    label,
  );
}
const pct = (n: number, of: number) => {
  const p = (n / of) * 100;
  return p < 1 ? "&lt;1%" : `${p < 10 ? p.toFixed(1) : Math.round(p)}%`; // already escaped
};

/** Repos as an archipelago: each island's area is its stars (+1, so new repos still show). */
export function islandsCard(title: string, caption: string, owner: string, repos: ProfileRepo[], t: Theme): string {
  const c = THEMES[t];
  const W = 460, H = 470, X = 20, Y = 66, PW = 420, PH = 380;
  const list = repos.slice(0, 30);
  const label = `${title}: ${list.map((r) => `${r.name} (${num(r.stars)} stars)`).join(", ")}`;
  if (!list.length) return frame(t, W, H, title, caption, empty(t, W, H, H / 2, "No public repos yet"), label);

  type Node = { children?: ProfileRepo[] } & Partial<ProfileRepo>;
  const root = pack<Node>().size([PW, PH]).padding(5)(
    hierarchy<Node>({ children: list }).sum((d) => (d.children ? 0 : (d.stars ?? 0) + 1)),
  );
  const isles = root
    .leaves()
    .map((n) => {
      const r = n.data as ProfileRepo, x = X + n.x, y = Y + n.y, rad = n.r;
      const color = r.language?.color ?? c.muted;
      const fs = Math.min(Math.max(rad / 4.5, 11), 22); // bigger islands, bigger names
      const fit = Math.floor((rad * 2 - 8) / (fs * 0.6));
      const name = r.name.length > fit ? r.name.slice(0, Math.max(fit - 1, 1)) + "…" : r.name;
      const halo = `stroke="${c.bg}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"`;
      const text =
        rad >= 22
          ? `<text x="${x.toFixed(1)}" y="${(y + (rad >= 34 ? -fs * 0.1 : fs * 0.35)).toFixed(1)}" text-anchor="middle" font-size="${fs.toFixed(1)}" fill="${c.ink}" ${halo}>${esc(name)}</text>` +
            (rad >= 34
              ? `<text x="${x.toFixed(1)}" y="${(y + fs * 1.15).toFixed(1)}" text-anchor="middle" font-size="${(fs * 0.85).toFixed(1)}" fill="${c.ink}" fill-opacity="0.85" ${halo}>★ ${compact(r.stars)}</text>`
              : "")
          : "";
      return `<a href="/${esc(owner)}/${esc(r.name)}"><title>${esc(r.name)}: ${plural(r.stars, "star")}${r.language ? `, ${esc(r.language.name)}` : ""}</title>
<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(rad + 3).toFixed(1)}" fill="none" stroke="${color}" stroke-opacity="0.25"/>
<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(1)}" fill="${color}" fill-opacity="${r.archived ? 0.3 : 0.75}" stroke="${color}"/>${text}</a>`;
    })
    .join("\n");
  return frame(t, W, H, title, caption, `<g font-family="${SANS}">${isles}</g>`, label);
}
const compact = (n: number) => Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** Shown in place of a card when GitHub can't supply the data (README images can't show errors). */
export function messageCard(repo: string, msg: string, t: Theme): string {
  return frame(t, 380, 96, repo, msg, "", `${repo}: ${msg}`);
}

/** Activity by weekday as a wind rose: one petal per day, length by √count. */
export function rhythmCard(title: string, caption: string, weeks: DayActivity[], t: Theme, unit = "commit"): string {
  const c = THEMES[t];
  const W = 340, H = 372, CX = 170, CY = 212, R0 = 16, R = 100;
  const by = [0, 1, 2, 3, 4, 5, 6].map((d) => weeks.reduce((s, w) => s + w.days[d], 0));
  const total = by.reduce((a, b) => a + b, 0);
  const label = `${title}: ${DAY_NAMES.map((d, i) => `${d} ${num(by[i])}`).join(", ")}`;
  if (!total) return frame(t, W, H, title, caption, empty(t, W, H, CY, `No ${unit}s in the last year`), label);

  const max = Math.max(...by), top = by.indexOf(max);
  const step = (2 * Math.PI) / 7;
  const petal = arc<number>()
    .innerRadius(R0)
    .outerRadius((d) => R0 + (R - R0) * Math.sqrt(by[d] / max))
    .startAngle((d) => d * step - step / 2 + 0.05)
    .endAngle((d) => d * step + step / 2 - 0.05)
    .cornerRadius(3);
  const petals = by
    .map((v, d) => `<path d="${petal(d)}" fill="${c.heat(Math.sqrt(v / max))}"${d === top ? ` stroke="${c.accent}" stroke-width="1.5"` : ""}><title>${plural(v, unit)} on ${DAY_NAMES[d]}s, last 12 months</title></path>`)
    .join("");
  const labels = by
    .map((v, d) => {
      const a = d * step, x = Math.sin(a) * (R + 22), y = -Math.cos(a) * (R + 22);
      return `<text x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="middle" font-size="10" fill="${c.muted}">${DAY_NAMES[d].slice(0, 3)}</text>
<text x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" text-anchor="middle" font-size="11" fill="${c.ink}">${compact(v)}</text>`;
    })
    .join("");
  const body = `<g transform="translate(${CX},${CY})" font-family="${SANS}">
${[1 / 3, 2 / 3, 1].map((f) => `<circle r="${(R0 + (R - R0) * f).toFixed(1)}" fill="none" stroke="${c.rule}" stroke-dasharray="2 3"/>`).join("")}
${petals}<circle r="${R0 - 4}" fill="none" stroke="${c.rule}"/>${labels}</g>`;
  return frame(t, W, H, title, caption, body, label);
}

/** Runs of consecutive active days. Today may still be in progress, so a quiet today doesn't end the current run. */
export function streaks(daily: { date: string; count: number }[]) {
  let longest = { len: 0, start: -1, end: -1 }, run = 0, start = 0;
  daily.forEach((d, i) => {
    if (!d.count) return void (run = 0);
    if (!run) start = i;
    run++;
    if (run > longest.len) longest = { len: run, start, end: i };
  });
  let i = daily.length - 1, current = 0;
  if (i >= 0 && !daily[i].count) i--;
  for (; i >= 0 && daily[i].count; i--) current++;
  const best = daily.reduce((b, d) => (d.count > b.count ? d : b), { date: "", count: 0 });
  return { longest, current, active: daily.filter((d) => d.count).length, best };
}

export function streaksCard(title: string, caption: string, daily: { date: string; count: number }[], t: Theme, unit = "contribution"): string {
  const c = THEMES[t];
  const W = 460, H = 240, X = 20, SW = 420, SY = 164, SH = 34;
  const s = streaks(daily);
  const label = `${title}: longest streak ${plural(s.longest.len, "day")}, current ${plural(s.current, "day")}, active on ${s.active} of ${daily.length} days`;
  const short = (i: number) => new Date(Date.parse(daily[i].date)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const stat = (x: number, n: number, unitWord: string, name: string, sub: string) =>
    `<text x="${x}" y="98" fill="${c.ink}"><tspan font-family="${SERIF}" font-size="32">${num(n)}</tspan><tspan font-size="12" fill="${c.muted}"> ${unitWord}</tspan></text>
<text x="${x}" y="118" font-size="11.5" fill="${c.ink}">${name}</text>
<text x="${x}" y="134" font-size="10.5" fill="${c.muted}">${sub}</text>`;
  const max = Math.max(1, ...daily.map((d) => d.count));
  const bw = SW / Math.max(daily.length, 1);
  const bars = daily
    .map((d, i) => {
      const h = d.count ? 3 + (SH - 3) * Math.sqrt(d.count / max) : 1.5;
      return `<rect x="${(X + i * bw).toFixed(2)}" y="${(SY + SH - h).toFixed(1)}" width="${Math.max(bw - 0.4, 0.6).toFixed(2)}" height="${h.toFixed(1)}" fill="${d.count ? c.heat(Math.sqrt(d.count / max)) : c.empty}"><title>${plural(d.count, unit)} on ${dayLabel(Date.parse(d.date))}</title></rect>`;
    })
    .join("");
  const run = s.longest.len
    ? `<rect x="${(X + s.longest.start * bw).toFixed(1)}" y="${SY + SH + 4}" width="${Math.max(s.longest.len * bw, 2).toFixed(1)}" height="2.5" rx="1" fill="${c.accent}"><title>Longest streak: ${s.longest.len} days</title></rect>`
    : "";
  const body = `<g font-family="${SANS}">
${stat(X, s.longest.len, s.longest.len === 1 ? "day" : "days", "Longest streak", s.longest.len ? `${short(s.longest.start)} to ${short(s.longest.end)}` : "none yet")}
${stat(170, s.current, s.current === 1 ? "day" : "days", "Current streak", s.current ? "still going" : "starts with the next one")}
${stat(320, s.active, "days", "Active", `of the last ${daily.length}`)}
${bars}${run}
${s.best.count ? `<text x="${X}" y="${H - 12}" font-size="10.5" fill="${c.muted}">Best day: ${plural(s.best.count, unit)} on ${dayLabel(Date.parse(s.best.date))}</text>` : ""}
</g>`;
  return frame(t, W, H, title, caption, body, label);
}

/** Activity per calendar month as tide bars with a tide line over them. */
export function tidesCard(title: string, caption: string, weeks: DayActivity[], t: Theme, unit = "commit"): string {
  const c = THEMES[t];
  const W = 460, H = 250, X = 24, Y = 78, CW = 412, CH = 112;
  const buckets: { key: string; ms: number; n: number; days: number }[] = [];
  for (const w of weeks)
    w.days.forEach((v, d) => {
      const ms = w.week + d * 864e5;
      if (ms > Date.now()) return;
      const key = new Date(ms).toISOString().slice(0, 7);
      const last = buckets.at(-1);
      if (last?.key === key) {
        last.n += v;
        last.days++;
      } else buckets.push({ key, ms, n: v, days: 1 });
    });
  const total = buckets.reduce((s, b) => s + b.n, 0);
  const label = `${title}: ${buckets.map((b) => `${month(b.ms)} ${num(b.n)}`).join(", ")}`;
  if (!total) return frame(t, W, H, title, caption, empty(t, W, H, Y + 60, `No ${unit}s in the last year`), label);

  const max = Math.max(...buckets.map((b) => b.n));
  const top = buckets.reduce((a, b) => (b.n > a.n ? b : a));
  const bw = CW / buckets.length;
  const yOf = (n: number) => Y + CH - (CH - 4) * (n / max);
  const year = (ms: number) => new Date(ms).getUTCFullYear();
  const bars = buckets
    .map((b, i) => {
      const x = X + i * bw + 3, h = Y + CH - yOf(b.n);
      const partial = (i === 0 && new Date(b.ms).getUTCDate() !== 1) || i === buckets.length - 1;
      const name = `${new Date(b.ms).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })} ${year(b.ms)}`;
      return `<g><title>${plural(b.n, unit)} in ${name}${partial ? ` (${b.days} days counted)` : ""}</title>
<rect x="${x.toFixed(1)}" y="${Y}" width="${(bw - 6).toFixed(1)}" height="${CH}" fill="transparent"/>
<rect x="${x.toFixed(1)}" y="${(Y + CH - Math.max(h, 1.5)).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(h, 1.5).toFixed(1)}" rx="3" fill="${b.n ? c.heat(Math.sqrt(b.n / max)) : c.empty}"${partial ? ' fill-opacity="0.55"' : ""}/>
<text x="${(x + (bw - 6) / 2).toFixed(1)}" y="${Y + CH + 16}" text-anchor="middle">${month(b.ms)}</text>
${i === 0 || year(b.ms) !== year(buckets[i - 1].ms) ? `<text x="${(x + (bw - 6) / 2).toFixed(1)}" y="${Y + CH + 29}" text-anchor="middle" font-size="9">${year(b.ms)}</text>` : ""}</g>`;
    })
    .join("");
  const pts = buckets.map((b, i) => [X + (i + 0.5) * bw, yOf(b.n) - 6] as const);
  const tide = pts.map(([x, y], i) => {
    if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
    const [px, py] = pts[i - 1], mx = (px + x) / 2;
    return `C${mx.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join("");
  const ti = buckets.indexOf(top);
  const body = `<g font-family="${SANS}" font-size="10" fill="${c.muted}">
${[0.5, 1].map((f) => `<line x1="${X}" x2="${X + CW}" y1="${(Y + CH - (CH - 4) * f).toFixed(1)}" y2="${(Y + CH - (CH - 4) * f).toFixed(1)}" stroke="${c.rule}" stroke-dasharray="2 3"/>`).join("")}
${bars}
<path d="${tide}" fill="none" stroke="${c.accent}" stroke-width="1.5" stroke-linecap="round" opacity="0.9"/>
<text x="${pts[ti][0].toFixed(1)}" y="${(pts[ti][1] - 7).toFixed(1)}" text-anchor="middle" fill="${c.ink}" font-size="11">${compact(top.n)}</text>
</g>`;
  return frame(t, W, H, title, caption, body, label);
}

/** A row of big numbers with small labels; values are pre-formatted. */
function statGrid(t: Theme, x0: number, y0: number, colW: number, cols: number, items: { v: string; k: string; tip?: string; dot?: string }[]) {
  const c = THEMES[t];
  return items
    .map((s, i) => {
      const x = x0 + (i % cols) * colW, y = y0 + Math.floor(i / cols) * 52;
      const dot = s.dot ? `<circle cx="${x + 5}" cy="${y - 7}" r="5" fill="${s.dot}"/>` : "";
      return `<g>${s.tip ? `<title>${esc(s.tip)}</title>` : ""}${dot}<text x="${s.dot ? x + 15 : x}" y="${y}" font-family="${SERIF}" font-size="${s.dot ? 17 : 24}" fill="${c.ink}">${esc(s.v)}</text>
<text x="${x}" y="${y + 17}" font-family="${SANS}" font-size="10.5" fill="${c.muted}">${esc(s.k)}</text></g>`;
    })
    .join("\n");
}

/** A person's headline numbers, with their avatar (a data: URI in READMEs, a URL on the page). */
export function overviewCard(p: Profile, t: Theme, avatar?: string | null): string {
  const c = THEMES[t];
  const W = 460, H = 210;
  const s = streaks(p.daily);
  const lang = p.languages[0];
  const items = [
    { v: compact(p.contributions), k: "contributions, 12 months", tip: `${num(p.contributions)} contributions in the last 12 months` },
    { v: compact(p.stars), k: p.repoCount > 100 ? "stars, top 100 repos" : "stars earned", tip: `${num(p.stars)} stars` },
    { v: compact(p.followers), k: "followers", tip: `${num(p.followers)} followers` },
    { v: compact(p.repoCount), k: "public repos", tip: `${num(p.repoCount)} public repos, not forks` },
    { v: `${s.longest.len}d`, k: "longest streak", tip: `Longest run of active days: ${plural(s.longest.len, "day")}` },
    lang ? { v: lang.name, k: "top language", dot: lang.color, tip: `${lang.name}, by code size` } : { v: "n/a", k: "top language" },
  ];
  const av = avatar
    ? `<defs><clipPath id="av"><circle cx="${W - 52}" cy="44" r="28"/></clipPath></defs>
<image href="${esc(avatar)}" x="${W - 80}" y="16" width="56" height="56" clip-path="url(#av)"/><circle cx="${W - 52}" cy="44" r="28" fill="none" stroke="${c.border}"/>`
    : "";
  const label = `${p.name ?? p.login}: ${items.map((i) => `${i.v} ${i.k}`).join(", ")}`;
  return frame(t, W, H, p.name ?? p.login, `@${p.login} · on GitHub since ${new Date(p.createdAt).getUTCFullYear()}`, `${av}${statGrid(t, 20, 104, 145, 3, items)}`, label);
}

export interface RepoOverview {
  name: string; // owner/repo
  description: string | null;
  stars: number;
  forks: number;
  issues: number;
  pulls: number;
  license: string | null;
  createdAt: string;
  pushedAt: string;
  archived: boolean;
  languages: Language[];
  langTotal: number;
}

/** A repo's pin: description, headline numbers and a language strip. */
export function repoOverviewCard(r: RepoOverview, t: Theme): string {
  const c = THEMES[t];
  const W = 460, H = 214, X = 20, SW = 420, LY = 148;
  const desc = r.description ? (r.description.length > 72 ? r.description.slice(0, 70).trimEnd() + "…" : r.description) : "No description";
  const items = [
    { v: compact(r.stars), k: "stars", tip: `${num(r.stars)} stars` },
    { v: compact(r.forks), k: "forks", tip: `${num(r.forks)} forks` },
    { v: compact(r.issues), k: "open issues", tip: `${num(r.issues)} open issues` },
    { v: compact(r.pulls), k: "open pull requests", tip: `${num(r.pulls)} open pull requests` },
  ];
  let x = X, strip = "", legend = "";
  const shown = r.languages.slice(0, 6);
  shown.forEach((l) => {
    const w = (l.bytes / (r.langTotal || 1)) * SW;
    strip += `<rect x="${x.toFixed(1)}" y="${LY}" width="${Math.max(w, 1).toFixed(1)}" height="8" fill="${l.color}"><title>${esc(l.name)} ${pct(l.bytes, r.langTotal)}</title></rect>`;
    x += w;
  });
  let lx = X;
  for (const l of shown.slice(0, 4)) {
    const text = `${l.name} ${pct(l.bytes, r.langTotal)}`;
    legend += `<circle cx="${lx + 4}" cy="${LY + 26}" r="4" fill="${l.color}"/><text x="${lx + 12}" y="${LY + 30}">${esc(l.name)} <tspan fill="${c.muted}">${pct(l.bytes, r.langTotal)}</tspan></text>`;
    lx += 26 + text.length * 6;
    if (lx > X + SW - 60) break;
  }
  const d = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const foot = [r.license, `since ${new Date(r.createdAt).getUTCFullYear()}`, `last push ${d(r.pushedAt)}`, r.archived ? "archived" : null].filter(Boolean).join(" · ");
  const body = `${statGrid(t, X, 92, 105, 4, items)}
<g font-family="${SANS}" font-size="10.5" fill="${c.ink}">${strip ? `<clipPath id="ls"><rect x="${X}" y="${LY}" width="${SW}" height="8" rx="4"/></clipPath><g clip-path="url(#ls)">${strip}</g>` : ""}${legend}</g>
<text x="${X}" y="${H - 12}" font-family="${SANS}" font-size="10" fill="${c.muted}">${esc(foot)}</text>`;
  return frame(t, W, H, r.name, desc, body, `${r.name}: ${items.map((i) => `${i.v} ${i.k}`).join(", ")}`);
}

/** The people cards: title and one-line description, shared by the page and the Embed dialog. */
export const PROFILE_CARD_INFO = {
  overview: ["Overview", "Headline numbers: contributions, stars, followers, repos, longest streak, top language."],
  ring: ["Year at a glance", "The last 12 months of contributions as a dial, one spoke per week."],
  compass: ["Contribution compass", "Commits, pull requests, code reviews and issues as the points of a compass."],
  heatmap: ["Contribution calendar", "The same 12 months as a calendar grid."],
  streaks: ["Streaks", "Longest and current runs of active days, and the year as a strip."],
  rhythm: ["Week rhythm", "Contributions by weekday as a wind rose."],
  tides: ["Tides", "Contributions per month over the last year."],
  islands: ["Archipelago", "The 30 most-starred repos as islands, area by stars, colour by language."],
  languages: ["Languages", "Code size by language across their public repos."],
  voyages: ["Voyages", "Public repos they committed to this year."],
  ports: ["Ports of call", "Other people's public repos they opened pull requests to this year."],
} as const;
export type ProfileCard = keyof typeof PROFILE_CARD_INFO;
const T = (k: ProfileCard) => PROFILE_CARD_INFO[k][0];

/** Renders each people card. The profile page and /api/profile-card both use this. */
export const PROFILE_CARDS: Record<ProfileCard, (p: Profile, t: Theme, avatar?: string | null) => string> = {
  overview: (p, t, avatar) => overviewCard(p, t, avatar),
  tides: (p, t) => tidesCard(T("tides"), `${p.login} · contributions per month, last 12 months`, p.calendar, t, "contribution"),
  ring: (p, t) => ringCard(T("ring"), p.calendar, t, "contribution", `${p.login} · contributions, last 12 months`),
  compass: (p, t) => compassCard(T("compass"), `${p.login} · ${plural(p.contributions, "contribution")}, last 12 months`, p.mix, t),
  heatmap: (p, t) => heatmapCard(T("heatmap"), p.calendar, t, "contribution", `${p.login} · `),
  streaks: (p, t) => streaksCard(T("streaks"), `${p.login} · days with contributions, last 12 months`, p.daily, t),
  rhythm: (p, t) => rhythmCard(T("rhythm"), `${p.login} · contributions by weekday, last 12 months`, p.calendar, t, "contribution"),
  islands: (p, t) =>
    islandsCard(
      T("islands"),
      `${p.login} · ${p.repoCount > 30 ? `30 most-starred of ${num(p.repoCount)} repos` : plural(p.repoCount, "repo")}, area is stars`,
      p.login, p.repos, t,
    ),
  languages: (p, t) =>
    languagesCard(T("languages"), `${p.login} · by code size, ${p.repoCount > 100 ? "100 most-starred repos" : plural(p.repoCount, "public repo")}`, p.languages, t),
  voyages: (p, t) => voyagesCard(T("voyages"), `${p.login} · commits to public repos, last 12 months`, p.login, p.voyages, t),
  ports: (p, t) =>
    voyagesCard(T("ports"), `${p.login} · pull requests to others' public repos, last 12 months`, p.login, p.ports, t, "No pull requests to other repos this year"),
};

export const CACHE_LONG = "public, max-age=3600, s-maxage=14400, stale-while-revalidate=86400";
export const CACHE_SHORT = "public, max-age=60, s-maxage=60";

export function svgResponse(body: string, cache: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": cache,
      // If someone opens the image directly, nothing in it may run or load.
      "content-security-policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    },
  });
}
