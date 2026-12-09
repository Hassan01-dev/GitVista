// Reduces GitHub's /stats/contributors payload (up to ~50 MB for big repos) to what the
// River needs. Pure, so it runs in a Web Worker and in tests alike.

// Colours by crew rank (River streams, crew card): distinct, mid-luminance.
export const CREW_COLORS = [
  "#E0B463", "#45D6B5", "#8E9BFF", "#E58B6D", "#9BC46B", "#C99AE8",
  "#62B5E5", "#F0A85C", "#D97BAA", "#7FCDB0", "#C2A982", "#93A7C4",
];

export interface RawContributor {
  total: number;
  author: { login: string; avatar_url: string; html_url: string } | null;
  weeks: { w: number; a: number; d: number; c: number }[];
}

export interface CrewMember {
  login: string | null; // null: GitHub account was deleted
  avatar: string | null;
  url: string | null;
  total: number;
  first: number; // index into weeks of their first commit
  last: number;
  series?: number[]; // weekly commits, only for the top SERIES_N people
}

export interface CrewHistory {
  weeks: number[]; // week start, ms since epoch
  total: number[]; // commits per week across everyone GitHub tracks
  additions: number[] | null; // null when GitHub omits line counts (10k+ commit repos)
  deletions: number[] | null;
  crew: CrewMember[]; // by total commits, descending
  rest: number[]; // weekly commits of everyone without their own series
  covered: number; // commits accounted for by these people
}

export const SERIES_N = 40;

export function reduceCrew(raw: RawContributor[]): CrewHistory {
  const empty: CrewHistory = { weeks: [], total: [], additions: null, deletions: null, crew: [], rest: [], covered: 0 };
  if (!Array.isArray(raw) || !raw.length) return empty;

  const weekSet = new Set<number>();
  for (const c of raw) for (const w of c.weeks) weekSet.add(w.w);
  const weeks = [...weekSet].sort((a, b) => a - b);
  const at = new Map(weeks.map((w, i) => [w, i]));
  const n = weeks.length;
  const zeros = () => new Array<number>(n).fill(0);
  const total = zeros(), add = zeros(), del = zeros(), rest = zeros();
  let lines = false;

  const people = raw.filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  const crew: CrewMember[] = people.map((c, rank) => {
    const series = zeros();
    let first = -1, last = -1;
    for (const w of c.weeks) {
      const i = at.get(w.w)!;
      series[i] += w.c;
      total[i] += w.c;
      add[i] += w.a;
      del[i] += w.d;
      if (w.a || w.d) lines = true;
      if (w.c) {
        if (first < 0 || i < first) first = i;
        if (i > last) last = i;
      }
    }
    if (rank >= SERIES_N) for (let i = 0; i < n; i++) rest[i] += series[i];
    return {
      login: c.author?.login ?? null,
      avatar: c.author?.avatar_url ?? null,
      url: c.author?.html_url ?? null,
      total: c.total,
      first,
      last,
      ...(rank < SERIES_N ? { series } : {}),
    };
  });

  // GitHub pads from repo creation; start the river at the first commit.
  const start = Math.max(0, total.findIndex((v) => v > 0));
  const cut = <T,>(xs: T[]) => xs.slice(start);
  for (const m of crew) {
    m.first -= start;
    m.last -= start;
    if (m.series) m.series = cut(m.series);
  }
  return {
    weeks: cut(weeks).map((w) => w * 1000),
    total: cut(total),
    additions: lines ? cut(add) : null,
    deletions: lines ? cut(del) : null,
    crew,
    rest: cut(rest),
    covered: people.reduce((s, c) => s + c.total, 0),
  };
}
