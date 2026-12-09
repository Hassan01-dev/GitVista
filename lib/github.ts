// GitHub access, straight from the browser. Each visitor spends their own anonymous
// quota (60 req/h per IP); once that runs out, requests go through /api/gh, which uses
// the server's GITHUB_TOKEN (5,000 req/h shared by all visitors).

export interface Repo {
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  stars: number;
  forks: number;
  openIssues: number;
  language: string | null;
  pushedAt: string;
  visibility: string;
  archived: boolean;
  fork: boolean;
  avatarUrl: string;
  htmlUrl: string;
  homepage: string | null;
}

export interface TreeEntry {
  path: string;
  type: "blob" | "tree" | "commit";
  size?: number;
}

export interface RepoTree {
  ref: string;
  sha: string;
  entries: TreeEntry[];
  /** Folders whose contents GitHub would not hand over within our request budget. */
  unexplored: string[];
}

export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
    public resetAt?: number,
  ) {
    super(message);
  }
}

const API = "https://api.github.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Turn a failed response into a GitHubError ("rate-limited" when the quota is spent). */
async function toError(res: Response): Promise<GitHubError> {
  const remaining = res.headers.get("x-ratelimit-remaining");
  if ((res.status === 403 || res.status === 429) && (remaining === "0" || res.status === 429))
    return new GitHubError("rate-limited", res.status, Number(res.headers.get("x-ratelimit-reset")) * 1000 || undefined);
  const body = await res.json().catch(() => ({}));
  return new GitHubError(body.message ?? `GitHub returned ${res.status}`, res.status);
}

/** The same GitHub path, fetched by our server (see app/api/gh). */
export async function viaServer(path: string): Promise<Response> {
  const res = await fetch("/api/gh" + path);
  if (res.ok) return res;
  throw await toError(res);
}

/** Fetch with retries and friendly errors. Resolves with any 2xx response (including 202). */
export async function request(path: string): Promise<Response> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(600 * 2 ** attempt);
    let res: Response;
    try {
      res = await fetch(API + path, { headers: { Accept: "application/vnd.github+json" } });
    } catch (e) {
      last = e; // network blip: retry
      continue;
    }
    if (res.ok) return res;
    if (res.status >= 500) {
      last = new GitHubError(`GitHub returned ${res.status}`, res.status);
      continue;
    }
    const err = await toError(res);
    if (err.message !== "rate-limited") throw err;
    // The visitor's own quota is spent: let the server try. If it can't either, report
    // whichever limit resets first.
    return viaServer(path).catch((e) => {
      if (e instanceof GitHubError && e.message === "rate-limited" && e.resetAt && err.resetAt)
        err.resetAt = Math.min(err.resetAt, e.resetAt);
      throw err;
    });
  }
  throw last instanceof GitHubError ? last : new GitHubError("Could not reach GitHub", 0);
}

export const gh = <T,>(path: string): Promise<T> => request(path).then((r) => r.json());

// One promise per resource: tab switches and re-renders reuse it; failures are forgotten.
const memo = new Map<string, Promise<unknown>>();
export function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn();
    memo.set(key, p);
    p.catch(() => memo.delete(key));
  }
  return p;
}

export const enc = (ref: string) => ref.split("/").map(encodeURIComponent).join("/");

export function getRepo(owner: string, repo: string): Promise<Repo> {
  return once(`repo:${owner}/${repo}`.toLowerCase(), async () => {
    const r = await gh<RawRepo>(`/repos/${owner}/${repo}`);
    return {
      owner: r.owner.login,
      name: r.name,
      fullName: r.full_name,
      description: r.description,
      defaultBranch: r.default_branch,
      stars: r.stargazers_count,
      forks: r.forks_count,
      openIssues: r.open_issues_count,
      language: r.language,
      pushedAt: r.pushed_at,
      visibility: r.visibility ?? (r.private ? "private" : "public"),
      archived: r.archived,
      fork: r.fork,
      avatarUrl: r.owner.avatar_url,
      htmlUrl: r.html_url,
      homepage: r.homepage || null,
    };
  });
}

interface RawRepo {
  owner: { login: string; avatar_url: string };
  name: string;
  full_name: string;
  description: string | null;
  default_branch: string;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  language: string | null;
  pushed_at: string;
  visibility?: string;
  private: boolean;
  archived: boolean;
  fork: boolean;
  html_url: string;
  homepage: string | null;
}

interface RawTree {
  sha: string;
  truncated: boolean;
  tree: { path: string; type: TreeEntry["type"]; size?: number; sha: string }[];
}

// Extra requests one giant repo may spend; the anonymous quota is only 60/hour.
const FALLBACK_BUDGET = 24;

export function getTree(
  owner: string,
  repo: string,
  ref: string,
  onProgress?: (msg: string) => void,
): Promise<RepoTree> {
  return once(`tree:${owner}/${repo}@${ref}`.toLowerCase(), async () => {
    const base = `/repos/${owner}/${repo}/git/trees/`;
    const full = await gh<RawTree>(`${base}${enc(ref)}?recursive=1`);
    const strip = (t: RawTree["tree"], prefix: string): TreeEntry[] =>
      t.map((e) => ({ path: prefix + e.path, type: e.type, size: e.size }));
    if (!full.truncated) return { ref, sha: full.sha, entries: strip(full.tree, ""), unexplored: [] };

    // Too big for one response: walk folder by folder, recursing into any subtree that
    // is itself truncated, until the request budget runs out.
    let budget = FALLBACK_BUDGET;
    const entries: TreeEntry[] = [];
    const unexplored: string[] = [];
    const queue: { sha: string; prefix: string }[] = [{ sha: full.sha, prefix: "" }];
    while (queue.length) {
      const batch = queue.splice(0, 4);
      await Promise.all(
        batch.map(async ({ sha, prefix }) => {
          const here = prefix.replace(/\/$/, "");
          if (budget-- <= 0) return void unexplored.push(here);
          const deep = await gh<RawTree>(`${base}${sha}?recursive=1`);
          if (!deep.truncated) return void entries.push(...strip(deep.tree, prefix));
          if (budget-- <= 0) return void unexplored.push(here);
          const flat = await gh<RawTree>(`${base}${sha}`);
          entries.push(...strip(flat.tree, prefix));
          for (const e of flat.tree)
            if (e.type === "tree") queue.push({ sha: e.sha, prefix: `${prefix}${e.path}/` });
        }),
      );
      onProgress?.(`Charting in sections… ${entries.length.toLocaleString()} paths so far`);
    }
    return { ref, sha: full.sha, entries, unexplored };
  });
}

export function rawUrl(owner: string, repo: string, ref: string, path: string) {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${enc(ref)}/${enc(path)}`;
}

export function blobUrl(owner: string, repo: string, ref: string, path: string) {
  return `https://github.com/${owner}/${repo}/blob/${enc(ref)}/${enc(path)}`;
}
