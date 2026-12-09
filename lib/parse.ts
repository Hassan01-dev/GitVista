// Turns anything a person might paste (full URL, tree/blob link, ssh remote, "owner/repo")
// into a repo identity plus the GitHub-style rest of the path (e.g. ["tree", "main", "src"]).

export interface RepoRef {
  owner: string;
  repo: string;
  rest: string[];
}

export const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9_.-]{1,100}$/;

export function parseRepoInput(input: string): RepoRef | null {
  let s = input.trim();
  if (!s) return null;
  s = s.replace(/^git@github\.com:/i, "github.com/");
  s = s.replace(/^(?:git\+)?(?:https?|ssh|git):\/\//i, "").replace(/^www\./i, "");
  s = s.replace(/^github\.com\//i, "");
  s = s.split(/[?#]/)[0];
  const parts = s.split("/").filter(Boolean).map(safeDecode);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (!OWNER.test(owner) || !REPO.test(repo) || repo === "." || repo === "..") return null;
  return { owner, repo, rest: parts.slice(2) };
}

/** A pasted profile link or bare username ("github.com/torvalds", "@torvalds"). */
export function parseOwnerInput(input: string): string | null {
  const s = input.trim().replace(/^@/, "").replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").split(/[?#]/)[0].replace(/\/+$/, "");
  return OWNER.test(s) ? s : null;
}

export function repoHref(owner: string, repo: string, rest: string[] = []): string {
  return "/" + [owner, repo, ...rest].map(encodeURIComponent).join("/");
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
