import type { NextRequest } from "next/server";
import { ghServer, NAME } from "@/lib/gh-server";
import { crewCard, heatmapCard, messageCard, ringCard, type CardCrew, type Theme } from "@/lib/cards";
import type { DayActivity } from "@/lib/history";

// README cards: /api/card/{owner}/{repo}/{ring|heatmap|crew}.svg?theme=light
// Served from the CDN cache for hours, so a popular README costs a handful of API calls.
export const maxDuration = 30;

const LONG = "public, max-age=3600, s-maxage=14400, stale-while-revalidate=86400";
const SHORT = "public, max-age=60, s-maxage=60";

class CardError extends Error {}

export async function GET(req: NextRequest, ctx: RouteContext<"/api/card/[owner]/[repo]/[kind]">) {
  const { owner, repo, kind: file } = await ctx.params;
  const kind = file.replace(/\.svg$/, "");
  const theme: Theme = req.nextUrl.searchParams.get("theme") === "light" ? "light" : "dark";
  const name = `${owner}/${repo}`;
  if (!NAME.test(owner) || !NAME.test(repo) || !["ring", "heatmap", "crew"].includes(kind))
    return svg(messageCard("RepoScope", "Unknown card. Use ring, heatmap or crew.", theme), SHORT, 404);

  try {
    const body =
      kind === "crew"
        ? crewCard(name, await loadCrew(owner, repo), theme)
        : (kind === "ring" ? ringCard : heatmapCard)(name, await loadActivity(owner, repo), theme);
    return svg(body, LONG);
  } catch (e) {
    const msg = e instanceof CardError ? e.message : "Couldn't reach GitHub. Try again shortly.";
    return svg(messageCard(name, msg, theme), SHORT);
  }
}

function svg(body: string, cache: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": cache,
      // If someone opens the image directly, nothing in it may run or load.
      "content-security-policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    },
  });
}

async function get(path: string): Promise<Response> {
  const res = await ghServer(path);
  if (res.ok) return res;
  if (res.status === 404) throw new CardError("No public repository with that name.");
  if (res.status === 403 || res.status === 429) throw new CardError("GitHub's hourly limit is used up. Back soon.");
  throw new CardError(`GitHub returned ${res.status}.`);
}

async function loadActivity(owner: string, repo: string): Promise<DayActivity[]> {
  // GitHub computes these stats on demand and answers 202 until they're ready.
  for (let i = 0; i < 3; i++) {
    const res = await get(`repos/${owner}/${repo}/stats/commit_activity`);
    if (res.status === 204) return [];
    if (res.status === 200) {
      const raw: { week: number; days: number[]; total: number }[] = await res.json();
      return Array.isArray(raw) ? raw.map((w) => ({ week: w.week * 1000, days: w.days, total: w.total })) : [];
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new CardError("GitHub is still counting commits. Check back in a minute.");
}

async function loadCrew(owner: string, repo: string): Promise<CardCrew[]> {
  const res = await get(`repos/${owner}/${repo}/contributors?per_page=10`);
  if (res.status === 204) return [];
  const raw: { login: string; avatar_url: string; contributions: number }[] = await res.json();
  return Promise.all(
    raw.map(async (p) => ({ login: p.login, commits: p.contributions, avatar: await inline(p.avatar_url) })),
  );
}

/** Avatars must be embedded: images inside an SVG <img> can't load other URLs. */
async function inline(url: string): Promise<string | null> {
  try {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}s=44`);
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/png";
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}
