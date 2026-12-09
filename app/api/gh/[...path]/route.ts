import type { NextRequest } from "next/server";

// Server-side route to the GitHub API, for two cases:
// 1. A visitor's own anonymous quota (60/h) is spent: the browser retries here, where
//    GITHUB_TOKEN raises the limit to 5,000/h shared by everyone.
// 2. Contributor stats for big repos: GitHub stalls on those multi-megabyte payloads when
//    the client allows brotli/zstd or sends an Origin header, which browsers always do.
// Only the read-only, public-repo endpoints the app uses are allowed, so this can't be
// used as an open proxy. Bytes stream through unparsed (fits Workers' free CPU limit).
export const maxDuration = 60; // GitHub can take ~10s to start answering for big repos

const NAME = /^[\w.-]+$/;
const ALLOWED = /^(|commits|commits\/[0-9a-f]{4,64}|git\/trees\/.+|stats\/(commit_activity|contributors))$/;

export async function GET(req: NextRequest, ctx: RouteContext<"/api/gh/[...path]">) {
  const [root, owner, repo, ...rest] = (await ctx.params).path;
  if (root !== "repos" || !NAME.test(owner ?? "") || !NAME.test(repo ?? "") || !ALLOWED.test(rest.join("/")))
    return Response.json({ message: "Not an allowed GitHub request" }, { status: 400 });

  const path = ["repos", owner, repo, ...rest].map(encodeURIComponent).join("/");
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "Accept-Encoding": "gzip",
    "User-Agent": "RepoScope",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const res = await fetch(`https://api.github.com/${path}${req.nextUrl.search}`, { headers });
  const out = new Headers({
    "content-type": res.headers.get("content-type") ?? "application/json",
    "cache-control": res.status === 200 ? "public, max-age=300, s-maxage=3600" : "no-store",
  });
  for (const h of ["link", "x-ratelimit-remaining", "x-ratelimit-reset"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers: out });
}
