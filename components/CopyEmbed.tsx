"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

/** README snippet for a card: follows the reader's GitHub theme and links back to RepoScope. */
export function embedSnippet(origin: string, href: string, src: string, alt: string) {
  return `<a href="${origin}${href}"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="${origin}${src}">
  <img alt="${alt}" src="${origin}${src}?theme=light">
</picture></a>`;
}

const isLocal = (origin: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(origin);

/** Copies a card's README snippet. Where the clipboard is blocked, shows it selected instead. */
export function CopyEmbed({ href, src, alt, label = "Copy for README" }: { href: string; src: string; alt: string; label?: string }) {
  const [state, setState] = useState<{ s: "idle" | "copied" | "manual"; text: string; local?: boolean }>({ s: "idle", text: "" });
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state.s === "manual") box.current?.select();
  }, [state]);

  async function copy() {
    const origin = window.location.origin;
    const text = embedSnippet(origin, href, src, alt);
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
