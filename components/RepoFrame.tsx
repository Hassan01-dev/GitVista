"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { RepoHeader } from "@/components/RepoHeader";
import { Failure, Surveying } from "@/components/Status";
import { getRepo, type Repo } from "@/lib/github";

const RepoCtx = createContext<Repo | null>(null);

/** Repo metadata for the lens below; only rendered once it has loaded. */
export const useRepo = () => useContext(RepoCtx)!;

/** Shared by every lens: loads repo metadata once and keeps the header across lens switches. */
export function RepoFrame({ owner, repo, children }: { owner: string; repo: string; children: React.ReactNode }) {
  const [info, setInfo] = useState<Repo>();
  const [err, setErr] = useState<unknown>();
  const segment = usePathname().split("/")[3];
  const lens = segment === "commits" || segment === "commit" ? "logbook" : segment === "imports" || segment === "crew" ? segment : "atlas";

  useEffect(() => {
    let live = true;
    getRepo(owner, repo).then(
      (r) => live && setInfo(r),
      (e) => live && setErr(e),
    );
    return () => {
      live = false;
    };
  }, [owner, repo]);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <RepoHeader owner={owner} name={repo} repo={info} lens={lens} />
      {err ? (
        <Failure owner={owner} repo={repo} err={err} />
      ) : info ? (
        <RepoCtx value={info}>{children}</RepoCtx>
      ) : (
        <Surveying title={`Surveying ${owner}/${repo}`} msg="Finding the repository…" />
      )}
    </div>
  );
}
