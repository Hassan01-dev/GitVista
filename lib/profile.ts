// A GitHub user's public profile, from one GraphQL request (1 point of the token's 5,000/h).
// Server-only: GraphQL needs the token. Everything shown is GitHub's own numbers.
import { cache } from "react";
import { ghGraphql } from "./gh-server.ts";
import type { DayActivity } from "./history.ts";

export interface ProfileRepo {
  name: string;
  description: string | null;
  stars: number;
  forks: number;
  language: { name: string; color: string } | null;
  archived: boolean;
}
export interface Language {
  name: string;
  color: string;
  bytes: number;
}
export interface Voyage {
  repo: string; // owner/name
  stars: number;
  language: { name: string; color: string } | null;
  commits: number; // commits, or pull requests for `ports`
}
export interface ContributionMix {
  commits: number;
  pullRequests: number;
  reviews: number;
  issues: number;
  newRepos: number;
  private: number; // counted by GitHub but not itemised (the user shows private activity)
}
export interface Profile {
  login: string;
  name: string | null;
  bio: string | null;
  avatarUrl: string;
  url: string;
  company: string | null;
  location: string | null;
  websiteUrl: string | null;
  createdAt: string;
  followers: number;
  following: number;
  repoCount: number; // public, owned, not forks
  repos: ProfileRepo[]; // the 100 most-starred of those
  stars: number; // sum over `repos`
  languages: Language[]; // bytes summed over `repos`, largest first
  calendar: DayActivity[]; // last ~53 weeks, Sunday-first
  daily: { date: string; count: number }[]; // the same days in order, ending today
  contributions: number;
  mix: ContributionMix;
  voyages: Voyage[]; // public repos they committed to in the last year, most commits first
  ports: Voyage[]; // public repos owned by others that they opened pull requests to, last year
}

export type ProfileProblem = "not-found" | "organization" | "no-token" | "rate-limited" | "unavailable";
export class ProfileError extends Error {
  kind: ProfileProblem;
  constructor(kind: ProfileProblem) {
    super(kind);
    this.kind = kind;
  }
}

const QUERY = `query($login: String!) {
  repositoryOwner(login: $login) { __typename }
  user(login: $login) {
    login name bio avatarUrl url company location websiteUrl createdAt
    followers { totalCount } following { totalCount }
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100, orderBy: { field: STARGAZERS, direction: DESC }) {
      totalCount
      nodes {
        name description stargazerCount forkCount isArchived
        primaryLanguage { name color }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
      }
    }
    contributionsCollection {
      totalCommitContributions totalPullRequestContributions totalPullRequestReviewContributions
      totalIssueContributions totalRepositoryContributions restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date weekday contributionCount } } }
      commitContributionsByRepository(maxRepositories: 12) {
        repository { nameWithOwner isPrivate stargazerCount primaryLanguage { name color } }
        contributions { totalCount }
      }
      pullRequestContributionsByRepository(maxRepositories: 25) {
        repository { nameWithOwner isPrivate stargazerCount primaryLanguage { name color } }
        contributions { totalCount }
      }
    }
  }
}`;

type Lang = { name: string; color: string | null } | null;
type RawByRepo = {
  repository: { nameWithOwner: string; isPrivate: boolean; stargazerCount: number; primaryLanguage: Lang };
  contributions: { totalCount: number };
};
interface Raw {
  repositoryOwner: { __typename: string } | null;
  user: {
    login: string; name: string | null; bio: string | null; avatarUrl: string; url: string;
    company: string | null; location: string | null; websiteUrl: string | null; createdAt: string;
    followers: { totalCount: number }; following: { totalCount: number };
    repositories: {
      totalCount: number;
      nodes: {
        name: string; description: string | null; stargazerCount: number; forkCount: number; isArchived: boolean;
        primaryLanguage: Lang;
        languages: { edges: { size: number; node: { name: string; color: string | null } }[] };
      }[];
    };
    contributionsCollection: {
      totalCommitContributions: number; totalPullRequestContributions: number; totalPullRequestReviewContributions: number;
      totalIssueContributions: number; totalRepositoryContributions: number; restrictedContributionsCount: number;
      contributionCalendar: { totalContributions: number; weeks: { contributionDays: { date: string; weekday: number; contributionCount: number }[] }[] };
      commitContributionsByRepository: RawByRepo[];
      pullRequestContributionsByRepository?: RawByRepo[];
    };
  } | null;
}

const NO_COLOR = "#8794a7"; // GitHub has no colour for some languages
const lang = (l: Lang) => (l ? { name: l.name, color: l.color ?? NO_COLOR } : null);

/** One fetch per login per request (page + metadata share it). */
export const getProfile = cache(async (login: string): Promise<Profile> => {
  const res = await ghGraphql<Raw>(QUERY, { login });
  if (res.status === 401) throw new ProfileError("no-token");
  if (res.status === 403 || res.status === 429 || res.errors?.some((e) => e.type === "RATE_LIMITED"))
    throw new ProfileError("rate-limited");
  if (!res.data) throw new ProfileError("unavailable");
  const u = res.data.user;
  if (!u) throw new ProfileError(res.data.repositoryOwner?.__typename === "Organization" ? "organization" : "not-found");
  return shapeProfile(u);
});

// Never name private repositories, even if the server's token could see them.
const byRepo = (list: RawByRepo[]): Voyage[] =>
  list
    .filter((v) => !v.repository.isPrivate)
    .map((v) => ({
      repo: v.repository.nameWithOwner,
      stars: v.repository.stargazerCount,
      language: lang(v.repository.primaryLanguage),
      commits: v.contributions.totalCount,
    }));

/** Pure: raw GraphQL user → Profile. Exported for tests. */
export function shapeProfile(u: NonNullable<Raw["user"]>): Profile {
  const repos = u.repositories.nodes.map((r) => ({
    name: r.name,
    description: r.description,
    stars: r.stargazerCount,
    forks: r.forkCount,
    language: lang(r.primaryLanguage),
    archived: r.isArchived,
  }));

  const bytes = new Map<string, Language>();
  for (const r of u.repositories.nodes)
    for (const e of r.languages.edges) {
      const l = bytes.get(e.node.name) ?? { name: e.node.name, color: e.node.color ?? NO_COLOR, bytes: 0 };
      l.bytes += e.size;
      bytes.set(e.node.name, l);
    }

  const c = u.contributionsCollection;
  const calendar: DayActivity[] = c.contributionCalendar.weeks.map((w) => {
    const first = w.contributionDays[0];
    const days = [0, 0, 0, 0, 0, 0, 0];
    for (const d of w.contributionDays) days[d.weekday] = d.contributionCount;
    return {
      week: Date.parse(first.date) - first.weekday * 864e5,
      days,
      total: days.reduce((a, b) => a + b, 0),
    };
  });

  return {
    login: u.login,
    name: u.name || null,
    bio: u.bio || null,
    avatarUrl: u.avatarUrl,
    url: u.url,
    company: u.company || null,
    location: u.location || null,
    websiteUrl: u.websiteUrl || null,
    createdAt: u.createdAt,
    followers: u.followers.totalCount,
    following: u.following.totalCount,
    repoCount: u.repositories.totalCount,
    repos,
    stars: repos.reduce((s, r) => s + r.stars, 0),
    languages: [...bytes.values()].sort((a, b) => b.bytes - a.bytes),
    calendar,
    contributions: c.contributionCalendar.totalContributions,
    mix: {
      commits: c.totalCommitContributions,
      pullRequests: c.totalPullRequestContributions,
      reviews: c.totalPullRequestReviewContributions,
      issues: c.totalIssueContributions,
      newRepos: c.totalRepositoryContributions,
      private: c.restrictedContributionsCount,
    },
    daily: c.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
    voyages: byRepo(c.commitContributionsByRepository),
    ports: byRepo(c.pullRequestContributionsByRepository ?? [])
      .filter((v) => !v.repo.toLowerCase().startsWith(`${u.login.toLowerCase()}/`))
      .sort((a, b) => b.commits - a.commits),
  };
}
