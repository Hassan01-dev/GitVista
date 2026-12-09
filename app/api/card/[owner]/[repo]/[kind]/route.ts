import type { NextRequest } from "next/server";
import { ghGraphql, ghServer, inlineImage, NAME } from "@/lib/gh-server";
import { CACHE_LONG as LONG, CACHE_SHORT as SHORT, crewCard, heatmapCard, languagesCard, messageCard, repoOverviewCard, rhythmCard, ringCard, svgResponse as svg, tidesCard, type CardCrew, type Theme } from "@/lib/cards";
import type { DayActivity } from "@/lib/history";

// README cards: /api/card/{owner}/{repo}/{overview|ring|heatmap|tides|rhythm|crew|languages}.svg?theme=light
// Served from the CDN cache for hours, so a popular README costs a handful of API calls.
export const maxDuration = 30;


class CardError extends Error {}
const KINDS = ["overview", "ring", "heatmap", "tides", "rhythm", "crew", "languages"];

export async function GET(req: NextRequest, ctx: RouteContext<"/api/card/[owner]/[repo]/[kind]">) {
  const { owner, repo, kind: file } = await ctx.params;
  const kind = file.replace(/\.svg$/, "");
  const theme: Theme = req.nextUrl.searchParams.get("theme") === "light" ? "light" : "dark";
  const name = `${owner}/${repo}`;
  if (!NAME.test(owner) || !NAME.test(repo) || !KINDS.includes(kind))
    return svg(messageCard("RepoScope", `Unknown card. Use ${KINDS.join(", ")}.`, theme), SHORT, 404);

  try {
    const body =
      kind === "crew"
        ? crewCard(name, await loadCrew(owner, repo), theme)
        : kind === "languages"
          ? await languages(owner, repo, name, theme)
          : kind === "overview"
            ? repoOverviewCard(await overview(owner, repo), theme)
          : kind === "tides"
            ? tidesCard(name, "commits per month, last 52 weeks", await loadActivity(owner, repo), theme)
          : kind === "rhythm"
            ? rhythmCard(name, "commits by weekday, last 52 weeks", await loadActivity(owner, repo), theme)
            : (kind === "ring" ? ringCard : heatmapCard)(name, await loadActivity(owner, repo), theme);
    return svg(body, LONG);
  } catch (e) {
    const msg = e instanceof CardError ? e.message : "Couldn't reach GitHub. Try again shortly.";
    return svg(messageCard(name, msg, theme), SHORT);
  }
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
    raw.map(async (p) => ({ login: p.login, commits: p.contributions, avatar: await inlineImage(p.avatar_url, 44) })),
  );
}

async function languages(owner: string, repo: string, name: string, theme: Theme): Promise<string> {
  type Raw = { repository: { languages: { totalSize: number; edges: { size: number; node: { name: string; color: string | null } }[] } } | null };
  const res = await ghGraphql<Raw>(
    `query($o: String!, $r: String!) { repository(owner: $o, name: $r) {
      languages(first: 8, orderBy: { field: SIZE, direction: DESC }) { totalSize edges { size node { name color } } } } }`,
    { o: owner, r: repo },
  );
  if (res.status === 401) throw new CardError("This RepoScope server has no GITHUB_TOKEN set.");
  if (res.status === 403 || res.status === 429) throw new CardError("GitHub's hourly limit is used up. Back soon.");
  const l = res.data?.repository?.languages;
  if (!l) throw new CardError("No public repository with that name.");
  const langs = l.edges.map((e) => ({ name: e.node.name, color: e.node.color ?? "#8794a7", bytes: e.size }));
  const listed = langs.reduce((s, x) => s + x.bytes, 0);
  return languagesCard(name, "languages by code size, as GitHub counts them (no docs or lockfiles)", langs, theme, Math.max(0, l.totalSize - listed));
}

async function overview(owner: string, repo: string) {
  type Raw = {
    repository: {
      nameWithOwner: string; description: string | null; stargazerCount: number; forkCount: number; isArchived: boolean;
      createdAt: string; pushedAt: string; licenseInfo: { spdxId: string | null; name: string } | null;
      issues: { totalCount: number }; pullRequests: { totalCount: number };
      languages: { totalSize: number; edges: { size: number; node: { name: string; color: string | null } }[] };
    } | null;
  };
  const res = await ghGraphql<Raw>(
    `query($o: String!, $r: String!) { repository(owner: $o, name: $r) {
      nameWithOwner description stargazerCount forkCount isArchived createdAt pushedAt licenseInfo { spdxId name }
      issues(states: OPEN) { totalCount } pullRequests(states: OPEN) { totalCount }
      languages(first: 6, orderBy: { field: SIZE, direction: DESC }) { totalSize edges { size node { name color } } } } }`,
    { o: owner, r: repo },
  );
  if (res.status === 401) throw new CardError("This RepoScope server has no GITHUB_TOKEN set.");
  if (res.status === 403 || res.status === 429) throw new CardError("GitHub's hourly limit is used up. Back soon.");
  const r = res.data?.repository;
  if (!r) throw new CardError("No public repository with that name.");
  return {
    name: `${owner}/${repo}`,
    description: r.description,
    stars: r.stargazerCount,
    forks: r.forkCount,
    issues: r.issues.totalCount,
    pulls: r.pullRequests.totalCount,
    license: r.licenseInfo ? (r.licenseInfo.spdxId && r.licenseInfo.spdxId !== "NOASSERTION" ? r.licenseInfo.spdxId : r.licenseInfo.name) : null,
    createdAt: r.createdAt,
    pushedAt: r.pushedAt,
    archived: r.isArchived,
    languages: r.languages.edges.map((e) => ({ name: e.node.name, color: e.node.color ?? "#8794a7", bytes: e.size })),
    langTotal: r.languages.totalSize,
  };
}
