import { ghGraphql } from "@/lib/gh-server";
import type { RepoOverview } from "@/lib/cards";

/** A problem worth showing to a reader as-is (missing repo, no token, limit used up). */
export class GitHubProblem extends Error {}

/** One GraphQL request (1 point): the numbers behind the overview card and the repo's social image. */
export async function getRepoOverview(owner: string, repo: string): Promise<RepoOverview> {
  type Raw = {
    repository: {
      description: string | null; stargazerCount: number; forkCount: number; isArchived: boolean;
      createdAt: string; pushedAt: string; licenseInfo: { spdxId: string | null; name: string } | null;
      issues: { totalCount: number }; pullRequests: { totalCount: number };
      languages: { totalSize: number; edges: { size: number; node: { name: string; color: string | null } }[] };
    } | null;
  };
  const res = await ghGraphql<Raw>(
    `query($o: String!, $r: String!) { repository(owner: $o, name: $r) {
      description stargazerCount forkCount isArchived createdAt pushedAt licenseInfo { spdxId name }
      issues(states: OPEN) { totalCount } pullRequests(states: OPEN) { totalCount }
      languages(first: 6, orderBy: { field: SIZE, direction: DESC }) { totalSize edges { size node { name color } } } } }`,
    { o: owner, r: repo },
  );
  if (res.status === 401) throw new GitHubProblem("This GitVista server has no GITHUB_TOKEN set.");
  if (res.status === 403 || res.status === 429) throw new GitHubProblem("GitHub's hourly limit is used up. Back soon.");
  const r = res.data?.repository;
  if (!r) throw new GitHubProblem("No public repository with that name.");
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
