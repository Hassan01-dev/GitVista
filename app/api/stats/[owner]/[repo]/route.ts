import type { NextRequest } from "next/server";
import { parseRepoInput } from "@/lib/parse";

// GitHub can take ~10s to start answering for big repos; give the stream room on Vercel.
export const maxDuration = 60;

// Pass-through for GitHub's contributor statistics, used only for big repositories.
// GitHub stalls on these large payloads when the client allows brotli/zstd or sends an
// Origin header, which browsers always do. Here we ask for gzip and stream the bytes
// through untouched (no parsing, so it fits the Workers free-plan CPU limit).
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/stats/[owner]/[repo]">) {
  const { owner, repo } = await ctx.params;
  const ref = parseRepoInput(`${owner}/${repo}`);
  if (!ref) return Response.json({ message: "Not a repository" }, { status: 400 });

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "Accept-Encoding": "gzip",
    "User-Agent": "RepoScope",
  };
  // Optional: without a token, every visitor shares this server's 60 requests/hour.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const res = await fetch(`https://api.github.com/repos/${ref.owner}/${ref.repo}/stats/contributors`, { headers });
  const out = new Headers({
    "content-type": "application/json",
    "cache-control": res.status === 200 ? "public, max-age=3600, s-maxage=21600" : "no-store",
  });
  for (const h of ["x-ratelimit-remaining", "x-ratelimit-reset"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers: out });
}
