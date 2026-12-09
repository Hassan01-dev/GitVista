"use client";

import { Mark } from "@/components/Brand";
import { RepoInput } from "@/components/RepoInput";
import { GitHubError } from "@/lib/github";

export function Surveying({ title, msg }: { title: string; msg: string }) {
  return (
    <div className="graticule flex flex-1 items-center justify-center p-8">
      <div className="flex flex-col items-center text-center" role="status">
        <Mark size={44} className="animate-spin text-muted [animation-duration:4s] motion-reduce:animate-none" />
        <p className="mt-5 font-serif text-2xl italic">{title}</p>
        <p className="mt-2 text-sm text-muted">{msg}</p>
      </div>
    </div>
  );
}

export function describeError(err: unknown, what: string) {
  const e = err instanceof GitHubError ? err : null;
  if (e?.message === "rate-limited") {
    const at = e.resetAt ? new Date(e.resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "within the hour";
    return {
      title: "GitHub's hourly limit is used up",
      body: `Anonymous visitors get 60 GitHub requests an hour per network, and yours are spent. It resets at ${at}.`,
    };
  }
  if (e?.status === 404) return { title: `We can't see ${what}`, body: "Check the spelling. Private repositories aren't supported yet." };
  if (e?.status === 409) return { title: "This repository is empty", body: "There are no commits yet, so there's nothing to chart." };
  return { title: "GitHub didn't answer", body: `${(err as Error)?.message ?? err}. Try again in a moment.` };
}

export function Failure({ owner, repo, err }: { owner: string; repo: string; err: unknown }) {
  const { title, body } = describeError(err, `${owner}/${repo}`);
  return (
    <div className="graticule flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <h2 className="font-serif text-3xl">{title}</h2>
        <p className="mt-3 text-muted">{body}</p>
        <div className="mt-8">
          <p className="mb-2 text-sm text-muted">Open another repository</p>
          <RepoInput compact />
        </div>
      </div>
    </div>
  );
}
