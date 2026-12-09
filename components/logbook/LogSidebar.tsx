"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { CrewHistory } from "@/lib/crew";
import { getCommit, type Commit, type CommitDetail, type DayActivity } from "@/lib/history";
import { YearRing } from "@/components/logbook/YearRing";
import { Avatar } from "@/components/logbook/Avatar";
import { colorOf, binWeeks, sumBins } from "@/components/logbook/River";
import { describeError } from "@/components/Status";
import { fmtNum } from "@/lib/format";

export type Loadable<T> = { state: "loading" } | { state: "error"; err: unknown } | { state: "ok"; data: T };

const WEEK = 7 * 864e5;
const SURVEY_N = 20;
const fmtMonth = (t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

export function LogSidebar({
  owner,
  repo,
  activity,
  history,
  count,
  loaded,
  onAuthor,
  onRange,
}: {
  owner: string;
  repo: string;
  activity: Loadable<DayActivity[]>;
  history: Loadable<CrewHistory>;
  count: number | null;
  loaded: Commit[];
  onAuthor: (login: string) => void;
  onRange: (range: [Date, Date]) => void;
}) {
  const h = history.state === "ok" ? history.data : null;
  const peak = h ? h.total.indexOf(Math.max(...h.total)) : -1;
  const recent = h ? h.crew.filter((m) => m.first >= h.weeks.length - 52) : [];
  const yearTotal = activity.state === "ok" ? activity.data.reduce((s, w) => s + w.total, 0) : null;

  return (
    <div className="space-y-7 p-5 text-sm">
      <Section title="The year at a glance" hint="last 52 weeks, every author">
        {activity.state === "ok" ? (
          <>
            <YearRing weeks={activity.data} onWeek={(t) => onRange([new Date(t), new Date(t + WEEK)])} />
            <p className="mt-1 text-center text-xs text-muted">Each spoke is a week, oldest at the top. Click one to read it.</p>
          </>
        ) : (
          <Pending what="the year" s={activity} />
        )}
      </Section>

      <Section title="Voyage">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Fact k="Commits on this branch" v={count === null ? "…" : fmtNum(count)} />
          <Fact k="Last 52 weeks" v={yearTotal === null ? "…" : fmtNum(yearTotal)} />
          <Fact k="First recorded week" v={h?.weeks.length ? fmtMonth(h.weeks[0]) : "…"} />
          <Fact
            k="Busiest week"
            v={
              h && peak >= 0 ? (
                <button
                  onClick={() => onRange([new Date(h.weeks[peak]), new Date(h.weeks[peak] + WEEK)])}
                  className="text-left hover:text-brass"
                  title="Show that week's commits"
                >
                  {fmtNum(h.total[peak])} commits
                  <span className="block text-xs text-muted">
                    {new Date(h.weeks[peak]).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
                  </span>
                </button>
              ) : (
                "…"
              )
            }
          />
        </dl>
      </Section>

      <Section title="Crew" hint="by commits, all time">
        {h ? (
          <>
            <ul className="-mx-1.5">
              {h.crew.slice(0, 10).map((m) => (
                <li key={m.login ?? m.total}>
                  <button
                    onClick={() => m.login && onAuthor(m.login)}
                    disabled={!m.login}
                    className="flex w-full items-center gap-2.5 rounded px-1.5 py-1 text-left hover:bg-land-2 disabled:cursor-default"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: colorOf(h, m.login) }} />
                    <Avatar src={m.avatar} name={m.login ?? "?"} size={20} />
                    <span className="min-w-0 flex-1 truncate">{m.login ?? "deleted user"}</span>
                    {m.series && <Spark h={h} series={m.series} color={colorOf(h, m.login)} />}
                    <span className="w-14 text-right text-xs tabular-nums text-muted">{fmtNum(m.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              GitHub tracks the top {fmtNum(h.crew.length)} contributors here
              {count ? `; together they account for ${Math.min(100, Math.round((h.covered / count) * 100))}% of this branch's commits` : ""}.
              Commits by anyone else appear only in the log.
            </p>
          </>
        ) : (
          <Pending what="the crew" s={history} />
        )}
      </Section>

      {h && recent.length > 0 && (
        <Section title="New crew" hint={`first commit in the last year · ${recent.length}`}>
          <div className="flex flex-wrap gap-1.5">
            {recent.slice(0, 24).map((m) => (
              <button
                key={m.login ?? m.total}
                onClick={() => m.login && onAuthor(m.login)}
                title={`${m.login ?? "deleted user"} · ${m.total} commits`}
                className="rounded-full ring-brass/60 hover:ring-2"
              >
                <Avatar src={m.avatar} name={m.login ?? "?"} size={26} />
              </button>
            ))}
          </div>
          {recent.length > 24 && <p className="mt-2 text-xs text-muted">and {recent.length - 24} more among the tracked contributors.</p>}
        </Section>
      )}

      <Survey owner={owner} repo={repo} commits={loaded.slice(0, SURVEY_N)} />
    </div>
  );
}

/** Opt-in: fetch file lists for the newest commits shown and rank what they touched. */
function Survey({ owner, repo, commits }: { owner: string; repo: string; commits: Commit[] }) {
  const [state, setState] = useState<
    { s: "idle" } | { s: "running"; done: number } | { s: "done"; details: CommitDetail[] } | { s: "error"; err: unknown }
  >({ s: "idle" });

  async function run() {
    const details: CommitDetail[] = [];
    setState({ s: "running", done: 0 });
    try {
      for (let i = 0; i < commits.length; i += 4) {
        details.push(...(await Promise.all(commits.slice(i, i + 4).map((c) => getCommit(owner, repo, c.sha)))));
        setState({ s: "running", done: details.length });
      }
      setState({ s: "done", details });
    } catch (err) {
      setState({ s: "error", err });
    }
  }

  const files = new Map<string, number>();
  const folders = new Map<string, number>();
  let adds = 0, dels = 0;
  if (state.s === "done")
    for (const d of state.details) {
      adds += d.additions;
      dels += d.deletions;
      const seen = new Set<string>();
      for (const f of d.files) {
        files.set(f.path, (files.get(f.path) ?? 0) + 1);
        // Up to two folder levels deep: "packages/react", "src", or "(root)".
        const segs = f.path.split("/").slice(0, -1);
        const folder = segs.length ? segs.slice(0, 2).join("/") : "(root)";
        if (!seen.has(folder)) {
          seen.add(folder);
          folders.set(folder, (folders.get(folder) ?? 0) + 1);
        }
      }
    }
  const rank = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);

  return (
    <Section title="Hot spots" hint={state.s === "done" ? `in the ${state.details.length} newest commits shown` : undefined}>
      {state.s === "idle" && (
        <>
          <p className="text-xs leading-relaxed text-muted">
            See which files and folders the newest {commits.length || SURVEY_N} commits in the log touched. This reads each
            commit&apos;s file list, which uses {commits.length || SURVEY_N} of your 60 hourly GitHub requests.
          </p>
          <button
            onClick={run}
            disabled={!commits.length}
            className="mt-3 rounded-md border border-coast px-3 py-1.5 text-sm hover:border-brass/50 disabled:opacity-40"
          >
            Survey {commits.length || SURVEY_N} commits
          </button>
        </>
      )}
      {state.s === "running" && (
        <p className="text-xs text-muted" role="status">
          Reading commit {state.done} of {commits.length}…
        </p>
      )}
      {state.s === "error" && <p className="text-xs text-red-300">{describeError(state.err, repo).body}</p>}
      {state.s === "done" && (
        <div className="space-y-4">
          <p className="text-xs text-muted">
            <span className="text-tide">+{fmtNum(adds)}</span> <span className="text-[#E58B6D]">−{fmtNum(dels)}</span> lines across{" "}
            {fmtNum(files.size)} files
          </p>
          <Ranked title="Folders" rows={rank(folders, 6)} total={state.details.length} />
          <Ranked title="Files" rows={rank(files, 8)} total={state.details.length} />
        </div>
      )}
    </Section>
  );
}

function Ranked({ title, rows, total }: { title: string; rows: [string, number][]; total: number }) {
  return (
    <div>
      <p className="mb-1 text-xs text-muted">{title}, by commits touching them</p>
      <ul>
        {rows.map(([path, n]) => (
          <li key={path} className="py-0.5">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={path}>
                {path}
              </span>
              <span className="text-xs tabular-nums text-muted">
                {n}/{total}
              </span>
            </span>
            <span className="mt-0.5 block h-[3px] rounded-full bg-coast/50">
              <span className="block h-full rounded-full bg-brass/70" style={{ width: `${(n / total) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A tiny river of one person's monthly commits across the whole history. */
function Spark({ h, series, color }: { h: CrewHistory; series: number[]; color: string }) {
  const { starts, of } = binWeeks(h.weeks, "month");
  const v = sumBins(series, of, starts.length);
  const max = Math.max(1, ...v);
  const W = 64, H = 16;
  const d = v.map((n, i) => `${i ? "L" : "M"}${((i / Math.max(1, v.length - 1)) * W).toFixed(1)},${(H - (n / max) * H).toFixed(1)}`).join("");
  return (
    <svg width={W} height={H} className="shrink-0" aria-hidden>
      <path d={`${d}L${W},${H}L0,${H}Z`} fill={color} fillOpacity={0.35} />
      <path d={d} fill="none" stroke={color} strokeWidth={1} />
    </svg>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-baseline gap-2">
        <span className="font-serif text-base italic">{title}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </h3>
      {children}
    </section>
  );
}

function Fact({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="mt-0.5 tabular-nums">{v}</dd>
    </div>
  );
}

function Pending({ what, s }: { what: string; s: Loadable<unknown> }) {
  if (s.state === "error")
    return (
      <p className="flex gap-2 text-xs leading-relaxed text-muted">
        <TriangleAlert size={14} className="mt-0.5 shrink-0 text-brass" />
        Couldn&apos;t load {what}: {describeError(s.err, "this repository").body}
      </p>
    );
  return <div className="h-24 animate-pulse rounded-md bg-land" aria-label={`Loading ${what}`} />;
}
