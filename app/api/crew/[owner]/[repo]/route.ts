import type { NextRequest } from "next/server";
import { ghGraphql, NAME } from "@/lib/gh-server";
import { MAX_REGIONS, SAMPLE, type RegionCrew } from "@/lib/crewmap";

// One GraphQL request (1 point): for each folder, the authors of its last 100 commits, merges
// skipped (they credit whoever pressed the button). No all-time totals: counting every commit
// per folder makes GitHub time out on big repos. Cached for an hour.
export const maxDuration = 30;

type Node = { committedDate: string; parents: { totalCount: number }; author: { name: string | null; user: { login: string; avatarUrl: string } | null } | null };
type Raw = { repository: { object: Record<string, { nodes: Node[] }> | null } | null };

export async function GET(req: NextRequest, ctx: RouteContext<"/api/crew/[owner]/[repo]">) {
  const { owner, repo } = await ctx.params;
  const q = req.nextUrl.searchParams;
  const ref = q.get("ref") ?? "";
  const paths = q.getAll("p");
  const bad =
    !NAME.test(owner) || !NAME.test(repo) || !/^[\w./-]{1,200}$/.test(ref) || !paths.length || paths.length > MAX_REGIONS ||
    paths.some((p) => !p || p.length > 300 || /[\0\n]/.test(p) || p.split("/").some((s) => s === ".." || s === "."));
  if (bad) return Response.json({ message: "Bad request" }, { status: 400 });

  const fields = paths
    .map((_, i) => `r${i}: history(first: ${SAMPLE}, path: $p${i}) { nodes { committedDate parents { totalCount } author { name user { login avatarUrl } } } }`)
    .join("\n");
  const query = `query($o: String!, $r: String!, $ref: String!, ${paths.map((_, i) => `$p${i}: String!`).join(", ")}) {
    repository(owner: $o, name: $r) { object(expression: $ref) { ... on Commit { ${fields} } } } }`;
  const res = await ghGraphql<Raw>(query, { o: owner, r: repo, ref, ...Object.fromEntries(paths.map((p, i) => [`p${i}`, p])) });

  if (res.status === 401) return Response.json({ message: "This server has no GITHUB_TOKEN set, which Crew needs." }, { status: 503 });
  if (res.status === 403 || res.status === 429) return Response.json({ message: "rate-limited" }, { status: 429 });
  const obj = res.data?.repository?.object;
  if (!obj) return Response.json({ message: res.data?.repository ? "Branch not found" : "Not Found" }, { status: 404 });

  const regions: RegionCrew[] = paths.map((path, i) => {
    const h = obj[`r${i}`];
    const commits = (h?.nodes ?? []).filter((n) => n.parents.totalCount < 2);
    const people = new Map<string, RegionCrew["people"][number]>();
    for (const c of commits) {
      const login = c.author?.user?.login ?? null;
      const name = c.author?.name ?? "unknown";
      const key = login ?? `name:${name.toLowerCase()}`;
      const p = people.get(key) ?? { key, login, name, avatar: c.author?.user?.avatarUrl ?? null, commits: 0 };
      p.commits++;
      people.set(key, p);
    }
    return {
      path,
      sampled: commits.length,
      since: commits.at(-1)?.committedDate ?? null,
      people: [...people.values()].sort((a, b) => b.commits - a.commits),
    };
  });
  return Response.json(
    { regions },
    { headers: { "cache-control": "public, max-age=900, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
