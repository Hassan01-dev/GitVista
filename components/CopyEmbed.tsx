"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export type EmbedFormat = "readme" | "markdown" | "url";

/**
 * How a card is pasted: README html follows the reader's GitHub theme, Markdown suits places
 * that strip html, and the bare image URL works on any website.
 */
export function embedSnippet(format: EmbedFormat, origin: string, href: string, src: string, alt: string) {
  const url = origin + src;
  if (format === "url") return url;
  if (format === "markdown") return `[![${alt}](${url})](${origin}${href})`;
  return `<a href="${origin}${href}"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="${url}">
  <img alt="${alt}" src="${url}?theme=light">
</picture></a>`;
}

const isLocal = (origin: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(origin);

/** Copies a card's README snippet. Where the clipboard is blocked, shows it selected instead. */
export function CopyEmbed({
  href,
  src,
  alt,
  format = "readme",
  label = "Copy for README",
}: {
  href: string;
  src: string;
  alt: string;
  format?: EmbedFormat;
  label?: string;
}) {
  const [state, setState] = useState<{ s: "idle" | "copied" | "manual"; text: string; local?: boolean }>({ s: "idle", text: "" });
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state.s === "manual") box.current?.select();
  }, [state]);

  async function copy() {
    const origin = window.location.origin;
    const text = embedSnippet(format, origin, href, src, alt);
    try {
      await navigator.clipboard.writeText(text);
      setState({ s: "copied", text, local: isLocal(origin) });
      setTimeout(() => setState((v) => (v.s === "copied" ? { s: "idle", text: "" } : v)), 2400);
    } catch {
      setState({ s: "manual", text, local: isLocal(origin) });
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <button
        onClick={copy}
        className="flex items-center gap-1.5 self-start rounded-md border border-coast px-3 py-1.5 text-xs text-muted hover:border-brass hover:text-brass"
      >
        {state.s === "copied" ? <Check size={13} /> : <Copy size={13} />}
        {state.s === "copied" ? "Copied" : label}
      </button>
      {state.s === "manual" && (
        <>
          <p className="text-xs text-muted">Your browser blocked copying. Press ⌘C or Ctrl+C:</p>
          <textarea ref={box} readOnly value={state.text} rows={4} className="w-full rounded-md border border-coast bg-sea p-2 font-mono text-[11px] text-muted" />
        </>
      )}
      {state.s !== "idle" && state.local && (
        <p className="text-xs text-brass">This links to your local server, so it won&apos;t load on GitHub. Copy it from the deployed site.</p>
      )}
    </div>
  );
}
