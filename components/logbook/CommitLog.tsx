"use client";

import { useEffect, useState } from "react";
import { GitMerge } from "lucide-react";
import { listCommits, type Commit, type CommitFilter } from "@/lib/history";
import { describeError } from "@/components/Status";
import { Avatar } from "@/components/logbook/Avatar";

/** Mount with a key per filter so each query starts fresh. Pages of 100, loaded on request. */
export function CommitLog({
  owner,
  repo,
  gitRef,
  filter,
  selected,
  onOpen,
  onAuthor,
  onLoaded,
  onClear,
}: {
  owner: string;
  repo: string;
  gitRef: string;
  filter: CommitFilter;
  selected: string | null;
  onOpen: (c: Commit) => void;
  onAuthor: (login: string) => void;
  onLoaded: (commits: Commit[]) => void;
  onClear: () => void;
}) {
  const [commits, setCommits] = useState<Commit[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    let live = true;
    listCommits(owner, repo, gitRef, filter, page).then(
      (r) => {
        if (!live) return;
        setCommits((prev) => (page === 1 ? r.commits : [...prev, ...r.commits]));
        setHasMore(r.hasMore);
        setBusy(false);
      },
      (e) => live && (setErr(e), setBusy(false)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => onLoaded(commits), [commits, onLoaded]);

  // Group by local calendar day of the commit date (as GitHub does): it follows log order.
  const days: { label: string; commits: Commit[] }[] = [];
  for (const c of commits) {
    const label = new Date(c.committedAt).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (days.at(-1)?.label === label) days.at(-1)!.commits.push(c);
    else days.push({ label, commits: [c] });
  }

  if (err && !commits.length) {
    const { title, body } = describeError(err, `${owner}/${repo}`);
    return (
      <div className="p-6">
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted">{body}</p>
      </div>
    );
  }

  return (
    <div className="pb-6">
      {days.map((d, i) => (
        <section key={`${i}-${d.label}`}>
          <h3 className="sticky top-0 z-[1] flex items-baseline justify-between border-b border-coast/60 bg-sea/95 px-4 py-2 backdrop-blur-sm">
            <span className="font-serif text-[15px] italic">{d.label}</span>
            <span className="text-xs text-muted">
              {d.commits.length} commit{d.commits.length > 1 ? "s" : ""}
            </span>
          </h3>
          <ul>
            {d.commits.map((c) => (
              <li key={c.sha}>
                <div
                  className={`group flex items-start gap-3 px-4 py-2.5 hover:bg-land ${c.sha === selected ? "bg-brass/10" : ""}`}
                >
                  <button
                    onClick={() => c.login && onAuthor(c.login)}
                    disabled={!c.login}
                    title={c.login ? `Show only ${c.login}'s commits` : undefined}
                    className="mt-0.5 shrink-0 rounded-full disabled:cursor-default"
                  >
                    <Avatar src={c.avatar} name={c.authorName} size={22} />
                  </button>
                  <button onClick={() => onOpen(c)} className="min-w-0 flex-1 text-left">
                    <span className={`block truncate text-sm ${c.parents.length > 1 ? "text-muted" : "text-ink"}`}>{c.title}</span>
                    <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                      <span className="truncate">{c.login ?? c.authorName}</span>
                      <span title={`Authored ${new Date(c.date).toLocaleString("en-GB")}`}>
                        {new Date(c.committedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      {c.parents.length > 1 && (
                        <span className="flex items-center gap-1">
                          <GitMerge size={11} /> merge
                        </span>
                      )}
                    </span>
                  </button>
                  <code className="mt-0.5 shrink-0 font-mono text-[11px] text-muted group-hover:text-ink/80">{c.sha.slice(0, 7)}</code>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {busy && (
        <div className="space-y-3 px-4 py-4" aria-label="Loading commits">
          {[80, 60, 72, 50].map((w, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-[22px] w-[22px] animate-pulse rounded-full bg-land-2" />
              <div className="h-3 animate-pulse rounded bg-land-2" style={{ width: `${w}%` }} />
            </div>
          ))}
        </div>
      )}
      {!busy && !commits.length && (
        <div className="p-6 text-sm text-muted">
          No commits match these filters.{" "}
          <button onClick={onClear} className="text-ink underline underline-offset-2">
            Clear filters
          </button>
        </div>
      )}
      {!busy && hasMore && (
        <div className="px-4 pt-4">
          <button
            onClick={() => (setBusy(true), setPage(page + 1))}
            className="w-full rounded-md border border-coast py-2 text-sm text-muted hover:border-brass/50 hover:text-ink"
          >
            Load 100 older commits
          </button>
          {err ? <p className="mt-2 text-xs text-red-300">{describeError(err, repo).body}</p> : null}
        </div>
      )}
      {!busy && !hasMore && commits.length > 0 && !filter.author && !filter.since && !filter.until && (
        <p className="px-4 pt-5 text-center font-serif text-sm italic text-muted">That&apos;s the first entry in the log.</p>
      )}
    </div>
  );
}
