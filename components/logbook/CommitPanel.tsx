"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Map as MapIcon, X } from "lucide-react";
import { getCommit, type CommitDetail } from "@/lib/history";
import { describeError } from "@/components/Status";
import { Avatar } from "@/components/logbook/Avatar";
import { repoHref } from "@/lib/parse";
import { fmtAgo, fmtNum } from "@/lib/format";

const STATUS: Record<string, [string, string]> = {
  added: ["A", "text-tide"],
  removed: ["D", "text-[#E58B6D]"],
  modified: ["M", "text-brass"],
  renamed: ["R", "text-[#8E9BFF]"],
  copied: ["C", "text-[#8E9BFF]"],
};

/** One commit in full. Mount with key={sha}: costs one GitHub request, then cached. */
export function CommitPanel({
  owner,
  repo,
  sha,
  onClose,
  onAuthor,
}: {
  owner: string;
  repo: string;
  sha: string;
  onClose: () => void;
  onAuthor: (login: string) => void;
}) {
  const [c, setC] = useState<CommitDetail | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    getCommit(owner, repo, sha).then(
      (d) => live && setC(d),
      (e) => live && setErr(e),
    );
    return () => {
      live = false;
    };
  }, [owner, repo, sha]);

  const body = c?.message.split("\n").slice(1).join("\n").trim();
  const total = c ? c.additions + c.deletions || 1 : 1;
  const maxFile = c ? Math.max(1, ...c.files.map((f) => f.additions + f.deletions)) : 1;
  const files = c ? [...c.files].sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions)) : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-coast px-4 py-3">
        <span className="font-serif italic">Entry</span>
        <code className="font-mono text-xs text-muted">{sha.slice(0, 7)}</code>
        <div className="ml-auto flex items-center gap-1 text-muted">
          <button
            onClick={() => navigator.clipboard.writeText(sha).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1200)))}
            className="rounded p-1.5 hover:bg-land-2 hover:text-ink"
            aria-label="Copy full SHA"
            title="Copy full SHA"
          >
            {copied ? <Check size={15} className="text-tide" /> : <Copy size={15} />}
          </button>
          <a
            href={`https://github.com/${owner}/${repo}/commit/${sha}`}
            target="_blank"
            rel="noreferrer"
            className="rounded p-1.5 hover:bg-land-2 hover:text-ink"
            aria-label="Open on GitHub"
            title="Open on GitHub"
          >
            <ExternalLink size={15} />
          </a>
          <button onClick={onClose} className="rounded p-1.5 hover:bg-land-2 hover:text-ink" aria-label="Close" title="Close (Esc)">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {err ? (
          <div className="p-5">
            <p className="font-medium">{describeError(err, `commit ${sha.slice(0, 7)}`).title}</p>
            <p className="mt-1 text-sm text-muted">{describeError(err, sha).body}</p>
          </div>
        ) : !c ? (
          <div className="space-y-3 p-5" aria-label="Loading commit">
            {[90, 70, 40, 85, 60].map((w, i) => (
              <div key={i} className="h-3 animate-pulse rounded bg-land-2" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : (
          <div className="space-y-5 p-5">
            <div>
              <h2 className="text-[15px] leading-snug font-medium">{c.title}</h2>
              {body && <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-muted">{body}</p>}
            </div>

            <div className="flex items-center gap-3 text-sm">
              <Avatar src={c.avatar} name={c.authorName} size={28} />
              <div className="min-w-0">
                <p className="truncate">
                  {c.login ? (
                    <button onClick={() => onAuthor(c.login!)} className="hover:text-brass" title={`Show only ${c.login}'s commits`}>
                      {c.authorName}
                    </button>
                  ) : (
                    c.authorName
                  )}
                  {c.login && c.login !== c.authorName && <span className="text-muted"> @{c.login}</span>}
                </p>
                <p className="text-xs text-muted" title={new Date(c.date).toString()}>
                  {new Date(c.date).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {fmtAgo(c.date)}
                  {c.committerName && c.committerName !== c.authorName && ` · committed by ${c.committerName}`}
                </p>
              </div>
            </div>

            <div>
              <p className="flex items-baseline gap-3 text-sm">
                <span className="text-tide">+{fmtNum(c.additions)}</span>
                <span className="text-[#E58B6D]">−{fmtNum(c.deletions)}</span>
                <span className="text-muted">
                  {fmtNum(c.files.length)} file{c.files.length === 1 ? "" : "s"}
                </span>
                {c.parents.length > 1 && <span className="text-muted">· merge of {c.parents.length} parents</span>}
              </p>
              <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-coast/50">
                <span className="bg-tide" style={{ width: `${(c.additions / total) * 100}%` }} />
                <span className="bg-[#E58B6D]" style={{ width: `${(c.deletions / total) * 100}%` }} />
              </div>
            </div>

            {files.length > 0 && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs text-muted">
                  <MapIcon size={12} /> Files open in Atlas as they were at this commit
                </p>
                <ul className="-mx-2">
                  {files.map((f) => {
                    const [letter, tone] = STATUS[f.status] ?? ["·", "text-muted"];
                    // A deleted file only exists in the parent commit.
                    const at = f.status === "removed" ? c.parents[0] : c.sha;
                    const slash = f.path.lastIndexOf("/");
                    return (
                      <li key={f.path}>
                        <Link
                          href={at ? repoHref(owner, repo, ["blob", at, ...f.path.split("/")]) : "#"}
                          className="flex items-center gap-2 rounded px-2 py-1 text-[12.5px] hover:bg-land-2"
                          title={f.previous ? `${f.previous} → ${f.path}` : f.path}
                        >
                          <span className={`w-3 shrink-0 font-mono text-[11px] ${tone}`}>{letter}</span>
                          <span className="min-w-0 flex-1 truncate font-mono">
                            <span className="text-muted">{slash >= 0 ? f.path.slice(0, slash + 1) : ""}</span>
                            {f.path.slice(slash + 1)}
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums">
                            <span className="text-tide">+{f.additions}</span> <span className="text-[#E58B6D]">−{f.deletions}</span>
                          </span>
                          <span className="hidden h-1 w-10 shrink-0 overflow-hidden rounded-full bg-coast/50 sm:flex">
                            <span className="bg-tide" style={{ width: `${(f.additions / maxFile) * 100}%` }} />
                            <span className="bg-[#E58B6D]" style={{ width: `${(f.deletions / maxFile) * 100}%` }} />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {c.files.length >= 300 && (
                  <p className="mt-2 text-xs text-muted">GitHub lists at most 300 files per commit. See the rest on GitHub.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
