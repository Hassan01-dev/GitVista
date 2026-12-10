import type { NextRequest } from "next/server";
import { ghServer, NAME } from "@/lib/gh-server";

// Server-side route to the GitHub API, for two cases:
// 1. A visitor's own anonymous quota (60/h) is spent: the browser retries here, where
//    GITHUB_TOKEN raises the limit to 5,000/h shared by everyone.
// 2. Contributor stats for big repos: GitHub stalls on those multi-megabyte payloads when
//    the client allows brotli/zstd or sends an Origin header, which browsers always do.
// Only the read-only, public-repo endpoints the app uses are allowed, so this can't be
// used as an open proxy. Bytes stream through unparsed (fits Workers' free CPU limit).
export const maxDuration = 60; // GitHub can take ~10s to start answering for big repos

const ALLOWED = /^(|commits|commits\/[0-9a-f]{4,64}|git\/trees\/.+|stats\/(commit_activity|contributors))$/;

export async function GET(req: NextRequest, ctx: RouteContext<"/api/gh/[...path]">) {
  const [root, owner, repo, ...rest] = (await ctx.params).path;
  if (root !== "repos" || !NAME.test(owner ?? "") || !NAME.test(repo ?? "") || !ALLOWED.test(rest.join("/")))
    return Response.json({ message: "Not an allowed GitHub request" }, { status: 400 });

  const path = ["repos", owner, repo, ...rest].map(encodeURIComponent).join("/");
  const res = await ghServer(path + req.nextUrl.search);
  const out = new Headers({
    "content-type": res.headers.get("content-type") ?? "application/json",
    // Stats (up to ~50 MB for Rails) change slowly: one trip through the function per repo per day.
    "cache-control": res.status !== 200 ? "no-store" : rest[0] === "stats" ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400" : "public, max-age=300, s-maxage=3600",
  });
  for (const h of ["link", "x-ratelimit-remaining", "x-ratelimit-reset"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers: out });
}
