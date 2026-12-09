"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import type { FileNode } from "@/lib/atlas";
import { blobUrl, rawUrl } from "@/lib/github";
import { isBinary, isImage } from "@/lib/languages";
import { fmtBytes } from "@/lib/format";

const MAX_FETCH = 2 * 1024 * 1024;
const MAX_HIGHLIGHT = 300 * 1024;
const NAME_LANGS: Record<string, string> = { dockerfile: "docker", makefile: "make", gemfile: "ruby", rakefile: "ruby" };

type Body =
  | { kind: "loading" }
  | { kind: "html"; html: string; lines: number }
  | { kind: "plain"; text: string; lines: number }
  | { kind: "note"; text: string }
  | { kind: "image" };

/** Mount with key={file.path} so each file starts from a fresh loading state.
 * Source files are fetched from raw.githubusercontent.com: no API quota, lazy, one at a time. */
export function SourcePanel({
  owner,
  repo,
  gitRef,
  file,
  onClose,
}: {
  owner: string;
  repo: string;
  gitRef: string;
  file: FileNode;
  onClose: () => void;
}) {
  const [body, setBody] = useState<Body>({ kind: "loading" });
  const [copied, setCopied] = useState(false);
  const raw = rawUrl(owner, repo, gitRef, file.path);

  useEffect(() => {
    const ctl = new AbortController();
    (async () => {
      if (file.submodule) return setBody({ kind: "note", text: "This is a submodule: a pointer to another repository." });
      if (isImage(file.name)) return setBody({ kind: "image" });
      if (isBinary(file.name)) return setBody({ kind: "note", text: "Binary file. Open it on GitHub to download it." });
      if (file.size > MAX_FETCH)
        return setBody({ kind: "note", text: `This file is ${fmtBytes(file.size)}, too large to preview here.` });
      const res = await fetch(raw, { signal: ctl.signal });
      if (!res.ok) return setBody({ kind: "note", text: `GitHub returned ${res.status} for this file.` });
      const text = await res.text();
      if (text.slice(0, 8000).includes("\0")) return setBody({ kind: "note", text: "Binary file. Open it on GitHub to download it." });
      const lines = text.split("\n").length;
      if (text.length > MAX_HIGHLIGHT) return setBody({ kind: "plain", text, lines });
      const { codeToHtml, bundledLanguages } = await import("shiki");
      const lang = NAME_LANGS[file.name.toLowerCase()] ?? (file.ext in bundledLanguages ? file.ext : "text");
      // Shiki escapes every token, so repository content can't inject markup.
      const html = await codeToHtml(text, { lang, theme: "github-dark-default" });
      if (!ctl.signal.aborted) setBody({ kind: "html", html, lines });
    })().catch((e) => {
      if (!ctl.signal.aborted) setBody({ kind: "note", text: `Couldn't load this file (${e.message ?? e}).` });
    });
    return () => ctl.abort();
  }, [raw, file]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-3 border-b border-coast px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm text-ink">{file.name}</p>
          <p className="mt-0.5 truncate font-mono text-xs text-muted" title={file.path}>
            {file.path}
          </p>
          <p className="mt-1 flex items-center gap-2 text-xs text-muted">
            <span className="h-2 w-2 rounded-sm" style={{ background: file.lang.color }} />
            {file.lang.name} · {fmtBytes(file.size)}
            {"lines" in body && ` · ${body.lines.toLocaleString()} lines`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-muted">
          <button
            onClick={() => navigator.clipboard.writeText(file.path).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1200)))}
            className="rounded p-1.5 hover:bg-land-2 hover:text-ink"
            aria-label="Copy path"
            title="Copy path"
          >
            {copied ? <Check size={15} className="text-tide" /> : <Copy size={15} />}
          </button>
          <a
            href={blobUrl(owner, repo, gitRef, file.path)}
            target="_blank"
            rel="noreferrer"
            className="rounded p-1.5 hover:bg-land-2 hover:text-ink"
            aria-label="Open on GitHub"
            title="Open on GitHub"
          >
            <ExternalLink size={15} />
          </a>
          <button onClick={onClose} className="rounded p-1.5 hover:bg-land-2 hover:text-ink" aria-label="Close file" title="Close (Esc)">
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto text-[12.5px] leading-[1.6]">
        {body.kind === "loading" && (
          <div className="space-y-2 p-4" aria-label="Loading file">
            {[70, 45, 85, 60, 30, 75].map((w, i) => (
              <div key={i} className="h-3 animate-pulse rounded bg-land-2" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        {body.kind === "html" && (
          <div className="py-3 pr-4 font-mono [&_pre]:!bg-transparent" dangerouslySetInnerHTML={{ __html: body.html }} />
        )}
        {body.kind === "plain" && <pre className="p-4 font-mono whitespace-pre text-ink/90">{body.text}</pre>}
        {body.kind === "note" && <p className="p-5 text-sm text-muted">{body.text}</p>}
        {body.kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={raw} alt={file.name} className="m-4 max-w-[calc(100%-2rem)] rounded border border-coast bg-[repeating-conic-gradient(#1a2433_0_25%,#141d2a_0_50%)] bg-[length:16px_16px]" />
        )}
      </div>
    </div>
  );
}
