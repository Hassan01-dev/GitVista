"use client";

import { useCallback, useEffect, useState } from "react";
import { GitBranch, X } from "lucide-react";
import { useRepo } from "@/components/RepoFrame";
import { Segmented } from "@/components/Segmented";
import { River, type Grain } from "@/components/logbook/River";
import { CommitLog } from "@/components/logbook/CommitLog";
import { CommitPanel } from "@/components/logbook/CommitPanel";
import { LogSidebar, type Loadable } from "@/components/logbook/LogSidebar";
import { Avatar } from "@/components/logbook/Avatar";
import { describeError } from "@/components/Status";
import type { CrewHistory } from "@/lib/crew";
import {
  BIG_REPO,
  countCommits,
  getCrewHistory,
  getYearActivity,
  type Commit,
  type CommitFilter,
  type DayActivity,
} from "@/lib/history";
import { repoHref } from "@/lib/parse";
import { fmtNum } from "@/lib/format";

const day = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function Logbook({
  owner,
  repo,
  rest,
  initialFilter,
}: {
  owner: string;
  repo: string;
  rest: string[];
  initialFilter: CommitFilter;
}) {
  const info = useRepo();
  // /commits/<ref> follows GitHub; refs may contain slashes.
  const ref = rest[0] === "commits" && rest.length > 1 ? rest.slice(1).join("/") : info.defaultBranch;
  const [filter, setFilter] = useState<CommitFilter>(initialFilter);
  const [selected, setSelected] = useState<string | null>(rest[0] === "commit" ? (rest[1] ?? null) : null);
  const [grain, setGrain] = useState<Grain | null>(null);
  const [history, setHistory] = useState<Loadable<CrewHistory>>({ state: "loading" });
  const [activity, setActivity] = useState<Loadable<DayActivity[]>>({ state: "loading" });
  const [count, setCount] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Commit[]>([]);

  // Each source loads independently, so one failure never blanks the page.
  useEffect(() => {
    let live = true;
    // The commit count decides how to fetch contributor stats (see BIG_REPO).
    countCommits(owner, repo, info.defaultBranch)
      .catch(() => BIG_REPO)
      .then((n) => getCrewHistory(owner, repo, n >= BIG_REPO))
      .then(
        (data) => live && setHistory({ state: "ok", data }),
        (err) => live && setHistory({ state: "error", err }),
      );
    getYearActivity(owner, repo).then(
      (data) => live && setActivity({ state: "ok", data }),
      (err) => live && setActivity({ state: "error", err }),
    );
    countCommits(owner, repo, ref).then(
      (n) => live && setCount(n),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [owner, repo, ref, info.defaultBranch]);

  // Shareable, GitHub-shaped URL for the current view.
  useEffect(() => {
    const q = new URLSearchParams();
    if (filter.author) q.set("author", filter.author);
    if (filter.since) q.set("since", filter.since);
    if (filter.until) q.set("until", filter.until);
    const path = selected
      ? repoHref(owner, repo, ["commit", selected])
      : repoHref(owner, repo, ref === info.defaultBranch ? ["commits"] : ["commits", ...ref.split("/")]);
    const url = path + (q.size ? `?${q}` : "");
    if (url !== location.pathname + location.search) window.history.replaceState(window.history.state, "", url);
  }, [filter, selected, owner, repo, ref, info.defaultBranch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement).closest("input,textarea")) setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setAuthor = useCallback((author: string | null) => setFilter((f) => ({ ...f, author: author ?? undefined })), []);
  const setRange = useCallback(
    (r: [Date, Date] | null) => setFilter((f) => ({ ...f, since: r ? day(r[0]) : undefined, until: r ? day(r[1]) : undefined })),
    [],
  );
  const onLoaded = useCallback((c: Commit[]) => setLoaded(c), []);

  const h = history.state === "ok" ? history.data : null;
  const years = h?.weeks.length ? (h.weeks[h.weeks.length - 1] - h.weeks[0]) / (365 * 864e5) : 0;
  const g: Grain = grain ?? (years > 3 ? "month" : "week");
  const filterKey = `${ref}|${filter.author ?? ""}|${filter.since ?? ""}|${filter.until ?? ""}`;
  const followed = filter.author ? (h?.crew.find((m) => m.login === filter.author) ?? loaded.find((c) => c.login === filter.author)) : null;
  const openCommit = loaded.find((c) => c.sha === selected);

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <main className="flex min-w-0 flex-1 flex-col lg:min-h-0">
        <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-coast px-3 py-1.5">
          <span className="flex items-center gap-1.5 text-sm text-muted">
            <GitBranch size={14} />
            <span className="font-mono text-[13px] text-ink">{ref}</span>
            {count !== null && <span>· {fmtNum(count)} commits</span>}
          </span>
          {filter.author && (
            <Chip onClear={() => setAuthor(null)} label={`Stop following ${filter.author}`}>
              <Avatar
                src={followed && "avatar" in followed ? followed.avatar : null}
                name={filter.author}
                size={16}
              />
              {filter.author}
            </Chip>
          )}
          {(filter.since || filter.until) && (
            <Chip onClear={() => setRange(null)} label="Clear date range">
              {filter.since ? fmtDay(filter.since) : "start"} – {filter.until ? fmtDay(filter.until) : "now"}
            </Chip>
          )}
          <span className="ml-auto">
            <Segmented
              value={g}
              onChange={setGrain}
              options={[
                ["week", "Weeks"],
                ["month", "Months"],
              ]}
              label="River grouping"
            />
          </span>
        </div>

        <section className="shrink-0 border-b border-coast px-4 pt-3 pb-2">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="font-serif text-lg italic">The river</h2>
            <p className="text-xs text-muted">
              Drag to choose dates · click a stream to follow one person
            </p>
          </div>
          {history.state === "ok" ? (
            <>
              <River
                history={history.data}
                grain={g}
                filter={filter}
                markDate={openCommit?.committedAt}
                onAuthor={setAuthor}
                onRange={setRange}
              />
              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                Commits per {g} by the {fmtNum(history.data.crew.length)} contributors GitHub tracks, on the default branch.
                {filter.author && !history.data.crew.some((m) => m.login === filter.author && m.series) &&
                  ` ${filter.author} isn't among the most active ${Math.min(40, history.data.crew.length)}, so they have no stream of their own.`}
                {!history.data.additions &&
                  " Line counts aren't shown: GitHub stops computing them for repositories with 10,000+ commits. Open any commit to see its own."}
              </p>
            </>
          ) : history.state === "error" ? (
            <p className="py-8 text-sm text-muted">
              Couldn&apos;t chart the river: {describeError(history.err, `${owner}/${repo}`).body} The log below still works.
            </p>
          ) : (
            <div className="flex h-[190px] items-center justify-center rounded-md bg-land/60 sm:h-[250px]" role="status">
              <p className="font-serif text-sm italic text-muted">Charting every week of history…</p>
            </div>
          )}
        </section>

        <div className="min-h-[50vh] flex-1 lg:min-h-0 lg:overflow-auto">
          <CommitLog
            key={filterKey}
            owner={owner}
            repo={repo}
            gitRef={ref}
            filter={filter}
            selected={selected}
            onOpen={(c) => setSelected(c.sha)}
            onAuthor={setAuthor}
            onLoaded={onLoaded}
            onClear={() => setFilter({})}
          />
        </div>
      </main>

      <aside
        className={`border-coast bg-sea lg:w-[400px] lg:min-h-0 lg:border-l xl:w-[440px] ${
          selected ? "fixed inset-0 z-40 lg:static lg:overflow-hidden" : "border-t lg:overflow-auto lg:border-t-0"
        }`}
      >
        {selected ? (
          <CommitPanel key={selected} owner={owner} repo={repo} sha={selected} onClose={() => setSelected(null)} onAuthor={setAuthor} />
        ) : (
          <LogSidebar
            owner={owner}
            repo={repo}
            activity={activity}
            history={history}
            count={count}
            loaded={loaded}
            onAuthor={setAuthor}
            onRange={setRange}
          />
        )}
      </aside>
    </div>
  );
}

function Chip({ children, onClear, label }: { children: React.ReactNode; onClear: () => void; label: string }) {
  return (
    <span className="flex h-7 items-center gap-1.5 rounded-full border border-brass/40 bg-brass/10 pr-1 pl-2 text-xs text-ink">
      {children}
      <button onClick={onClear} aria-label={label} title={label} className="rounded-full p-0.5 text-muted hover:text-ink">
        <X size={12} />
      </button>
    </span>
  );
}
