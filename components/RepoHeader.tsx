import Link from "next/link";
import { CircleDot, Clock, ExternalLink, GitBranch, GitFork, Star } from "lucide-react";
import { Brand } from "@/components/Brand";
import { EmbedDialog, type EmbedCard } from "@/components/EmbedDialog";
import type { Repo } from "@/lib/github";
import { fmtAgo, fmtCompact } from "@/lib/format";

/** The repo README cards (drawn by /api/card). */
export const REPO_CARDS = [
  ["overview", "Overview", "Stars, forks, open issues and pull requests, languages, licence. A pin for the top of a README.", "overview"],
  ["ring", "Year ring", "The last 52 weeks of commits as a dial, one spoke per week.", "commit activity"],
  ["heatmap", "Heatmap", "The same 52 weeks as a calendar grid.", "commit activity"],
  ["tides", "Tides", "Commits per month over the last 52 weeks.", "commits per month"],
  ["rhythm", "Week rhythm", "Commits by weekday over the last 52 weeks, as a wind rose.", "commits by weekday"],
  ["crew", "Crew", "The top 10 contributors by commits, all time.", "top contributors"],
  ["languages", "Languages", "Code size by language, as GitHub counts it: docs, lockfiles and data files are left out.", "languages"],
] as const;
export type RepoCard = (typeof REPO_CARDS)[number][0];

const repoCards = (owner: string, name: string): EmbedCard[] =>
  REPO_CARDS.map(([kind, title, hint, alt]) => ({ kind, title, hint, src: `/api/card/${owner}/${name}/${kind}.svg`, alt: `${owner}/${name} ${alt}` }));

// [id, label, path under /owner/repo]; null path = not built yet.
const LENSES = [
  ["atlas", "Atlas", ""],
  ["logbook", "Logbook", "/commits"],
  ["imports", "Imports", "/imports"],
  ["crew", "Crew", "/crew"],
] as const;

export function RepoHeader({ owner, name, repo, lens }: { owner: string; name: string; repo?: Repo; lens: string }) {
  return (
    <header className="border-b border-coast bg-sea">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 pb-2">
        <Brand />
        <span className="text-coast" aria-hidden>/</span>
        <div className="flex min-w-0 items-center gap-2">
          {repo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${repo.avatarUrl}&s=48`} alt="" width={20} height={20} className="rounded" />
          )}
          <h1 className="truncate text-[15px]">
            <span className="text-muted">{owner} / </span>
            <span className="font-medium">{repo?.name ?? name}</span>
          </h1>
          {repo && (
            <span className="rounded-full border border-coast px-2 text-[11px] capitalize text-muted">{repo.visibility}</span>
          )}
          {repo?.archived && <span className="rounded-full border border-brass/40 px-2 text-[11px] text-brass">Archived</span>}
        </div>
        {repo && (
          <div className="ml-auto flex items-center gap-4 overflow-x-auto text-xs text-muted [scrollbar-width:none]">
            <Stat icon={<Star size={13} />} label={`${fmtCompact(repo.stars)} stars`} />
            <Stat icon={<GitFork size={13} />} label={`${fmtCompact(repo.forks)} forks`} />
            <Stat icon={<CircleDot size={13} />} label={`${fmtCompact(repo.openIssues)} open`} title="Open issues and pull requests" />
            <Stat icon={<GitBranch size={13} />} label={repo.defaultBranch} title="Default branch" />
            <Stat icon={<Clock size={13} />} label={`pushed ${fmtAgo(repo.pushedAt)}`} />
            <a href={repo.htmlUrl} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 hover:text-ink">
              GitHub <ExternalLink size={12} />
            </a>
          </div>
        )}
        {repo && <EmbedDialog cards={repoCards(repo.owner, repo.name)} href={`/${repo.owner}/${repo.name}/commits`} />}
      </div>
      <div className="flex items-end gap-5 px-4">
        <nav className="flex gap-5 text-sm" aria-label="Lenses">
          {LENSES.map(([id, label, path]) =>
            path === null ? (
              <span key={id} className="cursor-default pb-2.5 text-muted/60" title="Charting next">
                {label}
              </span>
            ) : (
              <Link
                key={id}
                href={`/${owner}/${name}${path}`}
                aria-current={lens === id ? "page" : undefined}
                className={`pb-2 ${lens === id ? "border-b-2 border-brass font-medium" : "pb-2.5 text-muted hover:text-ink"}`}
              >
                {label}
              </Link>
            ),
          )}
        </nav>
        {repo?.description && (
          <p className="ml-auto hidden max-w-[50%] truncate pb-2.5 text-xs text-muted lg:block" title={repo.description}>
            {repo.language && <span className="text-ink/70">{repo.language} · </span>}
            {repo.description}
          </p>
        )}
      </div>
    </header>
  );
}

function Stat({ icon, label, title }: { icon: React.ReactNode; label: string; title?: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1" title={title}>
      {icon}
      {label}
    </span>
  );
}
