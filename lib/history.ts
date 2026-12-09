// Commit history from GitHub, fetched progressively and memoised per session.
import { enc, GitHubError, gh, once, request } from "./github.ts";
import type { CrewHistory } from "./crew.ts";

export interface Commit {
  sha: string;
  title: string;
  message: string;
  authorName: string;
  login: string | null;
  avatar: string | null;
  date: string; // author date, ISO
  committedAt: string; // committer date: the order the log is in
  url: string;
  parents: string[];
}

export interface CommitFile {
  path: string;
  previous?: string;
  status: string; // added | removed | modified | renamed | copied | changed | unchanged
  additions: number;
  deletions: number;
}

export interface CommitDetail extends Commit {
  committerName: string;
  additions: number;
  deletions: number;
  files: CommitFile[];
}

export interface CommitFilter {
  author?: string;
  since?: string; // ISO date
  until?: string;
}

export interface DayActivity {
  week: number; // week start (Sunday), ms
  days: number[]; // Sun..Sat
  total: number;
}

interface RawCommit {
  sha: string;
  html_url: string;
  parents: { sha: string }[];
  author: { login: string; avatar_url: string } | null;
  commit: {
    message: string;
    author: { name: string; date: string } | null;
    committer: { name: string; date: string } | null;
  };
  stats?: { additions: number; deletions: number };
  files?: { filename: string; previous_filename?: string; status: string; additions: number; deletions: number }[];
}

const toCommit = (r: RawCommit): Commit => ({
  sha: r.sha,
  title: r.commit.message.split("\n")[0],
  message: r.commit.message,
  authorName: r.commit.author?.name ?? r.author?.login ?? "Unknown",
  login: r.author?.login ?? null,
  avatar: r.author?.avatar_url ?? null,
  date: r.commit.author?.date ?? r.commit.committer?.date ?? "",
  committedAt: r.commit.committer?.date ?? r.commit.author?.date ?? "",
  url: r.html_url,
  parents: r.parents.map((p) => p.sha),
});

export const PAGE = 100;

export function listCommits(owner: string, repo: string, ref: string, f: CommitFilter, page: number) {
  const q = new URLSearchParams({ sha: ref, per_page: String(PAGE), page: String(page) });
  if (f.author) q.set("author", f.author);
  if (f.since) q.set("since", f.since);
  if (f.until) q.set("until", f.until);
  return once(`commits:${owner}/${repo}?${q}`, async () => {
    const res = await request(`/repos/${owner}/${repo}/commits?${q}`);
    const raw: RawCommit[] = await res.json();
    return { commits: raw.map(toCommit), hasMore: /rel="next"/.test(res.headers.get("link") ?? "") };
  });
}

/** Exact commit count for a ref, read from the last-page number of a 1-per-page listing. */
export function countCommits(owner: string, repo: string, ref: string): Promise<number> {
  return once(`count:${owner}/${repo}@${ref}`, async () => {
    const res = await request(`/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(ref)}&per_page=1`);
    const last = /[?&]page=(\d+)>; rel="last"/.exec(res.headers.get("link") ?? "");
    return last ? Number(last[1]) : ((await res.json()) as unknown[]).length;
  });
}

export function getCommit(owner: string, repo: string, sha: string): Promise<CommitDetail> {
  return once(`commit:${owner}/${repo}@${sha}`, async () => {
    const r = await gh<RawCommit>(`/repos/${owner}/${repo}/commits/${enc(sha)}`);
    return {
      ...toCommit(r),
      committerName: r.commit.committer?.name ?? "",
      additions: r.stats?.additions ?? 0,
      deletions: r.stats?.deletions ?? 0,
      files: (r.files ?? []).map((f) => ({
        path: f.filename,
        previous: f.previous_filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
      })),
    };
  });
}

/** GitHub computes stats lazily: 202 means "come back shortly". */
async function stats(path: string, get: (p: string) => Promise<Response> = request): Promise<Response> {
  for (let i = 0; i < 5; i++) {
    const res = await get(path);
    if (res.status !== 202) return res;
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw new GitHubError("GitHub is still computing these statistics. Try again in a minute.", 202);
}

export function getYearActivity(owner: string, repo: string): Promise<DayActivity[]> {
  return once(`activity:${owner}/${repo}`, async () => {
    const res = await stats(`/repos/${owner}/${repo}/stats/commit_activity`);
    if (res.status === 204) return [];
    const raw: { week: number; days: number[]; total: number }[] = await res.json();
    return Array.isArray(raw) ? raw.map((w) => ({ week: w.week * 1000, days: w.days, total: w.total })) : [];
  });
}

/** Via our own /api/stats route: see the note there on why big repos need it. */
async function viaServer(path: string): Promise<Response> {
  const res = await fetch(path);
  if (res.ok) return res;
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0")
    throw new GitHubError("rate-limited", res.status, Number(res.headers.get("x-ratelimit-reset")) * 1000 || undefined);
  const body = await res.json().catch(() => ({}));
  throw new GitHubError(body.message ?? `GitHub returned ${res.status}`, res.status);
}

/** Repos past this many commits have multi-megabyte stats that browsers can't fetch reliably. */
export const BIG_REPO = 10_000;

export function getCrewHistory(owner: string, repo: string, big: boolean): Promise<CrewHistory> {
  return once(`crew:${owner}/${repo}`, async () => {
    const res = big
      ? await stats(`/api/stats/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, viaServer)
      : await stats(`/repos/${owner}/${repo}/stats/contributors`);
    const buf = res.status === 204 ? new TextEncoder().encode("[]").buffer : await res.arrayBuffer();
    const worker = new Worker(new URL("./crew.worker.ts", import.meta.url), { type: "module" });
    return new Promise<CrewHistory>((resolve, reject) => {
      worker.onmessage = (e) => {
        worker.terminate();
        if (e.data.error) reject(new Error(e.data.error));
        else resolve(e.data.ok);
      };
      worker.onerror = (e) => {
        worker.terminate();
        reject(new Error(e.message || "Couldn't read contributor statistics"));
      };
      worker.postMessage(buf, [buf as ArrayBuffer]);
    });
  });
}
