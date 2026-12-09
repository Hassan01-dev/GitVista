"use client";

import { CopyEmbed } from "@/components/CopyEmbed";
import { useRepo } from "@/components/RepoFrame";
import { REPO_CARDS, type RepoCard } from "@/components/RepoHeader";

/** A titled sidebar section; `embed` adds a Copy for README button for that repo card. */
export function SideSection({ title, hint, embed, children }: { title: string; hint?: string; embed?: RepoCard; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-baseline gap-2">
        <span className="font-serif text-base italic">{title}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </h3>
      {children}
      {embed && <Embed kind={embed} />}
    </section>
  );
}

function Embed({ kind }: { kind: RepoCard }) {
  const repo = useRepo();
  const alt = REPO_CARDS.find((c) => c[0] === kind)![3];
  return (
    <div className="mt-3">
      <CopyEmbed href={`/${repo.owner}/${repo.name}/commits`} src={`/api/card/${repo.owner}/${repo.name}/${kind}.svg`} alt={`${repo.owner}/${repo.name} ${alt}`} />
    </div>
  );
}
