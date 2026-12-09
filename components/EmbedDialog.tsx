"use client";

import { useRef, useState } from "react";
import { Check, CodeXml, Copy, X } from "lucide-react";

const CARDS = [
  ["ring", "Year ring", "The last 52 weeks as a dial, one spoke per week.", "commit activity"],
  ["heatmap", "Heatmap", "The same 52 weeks as a calendar grid.", "commit activity"],
  ["crew", "Crew", "The top 10 contributors by commits, all time.", "top contributors"],
] as const;

/** "Embed" button + dialog: README snippets for the server-drawn SVG cards. */
export function EmbedDialog({ owner, repo }: { owner: string; repo: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const origin = open ? window.location.origin : "";
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(origin);
  const src = (kind: string) => `${origin}/api/card/${owner}/${repo}/${kind}.svg`;
  const snippet = (kind: string, alt: string) =>
    `<a href="${origin}/${owner}/${repo}/commits"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="${src(kind)}">
  <img alt="${owner}/${repo} ${alt}" src="${src(kind)}?theme=light">
</picture></a>`;

  async function copy(kind: string, text: string, pre: HTMLElement | null) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
    } catch {
      // Clipboard blocked (some in-app browsers, plain http): select it for ⌘C instead.
      if (pre) getSelection()?.selectAllChildren(pre);
      setCopied(`${kind}:selected`);
    }
    setTimeout(() => setCopied((k) => (k?.startsWith(kind) ? null : k)), 2400);
  }

  return (
    <>
      <button
        onClick={() => (setOpen(true), ref.current?.showModal())}
        className="flex shrink-0 items-center gap-1 hover:text-ink"
      >
        <CodeXml size={13} /> Embed
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === ref.current && ref.current.close()}
        aria-labelledby="embed-title"
        className="m-auto max-h-[90dvh] w-[min(900px,calc(100%-2rem))] rounded-xl border border-coast bg-land p-0 text-ink backdrop:bg-black/60"
      >
        {open && (
          <div className="p-5">
            <div className="flex items-start gap-4">
              <div>
                <h2 id="embed-title" className="font-serif text-xl italic">Add to a README</h2>
                <p className="mt-1 max-w-[62ch] text-sm text-muted">
                  Each card is an image that refreshes every few hours. Paste a snippet into a repo&apos;s README.md or your
                  profile README. It follows the reader&apos;s light or dark mode and links back here.
                </p>
              </div>
              <button onClick={() => ref.current?.close()} className="ml-auto text-muted hover:text-ink" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            {local && (
              <p className="mt-3 rounded-md border border-brass/40 px-3 py-2 text-xs text-brass">
                These links point to your local server, so they won&apos;t load on GitHub. Copy them from the deployed site.
              </p>
            )}
            <div className="mt-4 grid gap-6">
              {CARDS.map(([kind, title, hint, alt]) => {
                const text = snippet(kind, alt);
                return (
                  <section key={kind} className="grid gap-3 border-t border-coast pt-4">
                    <div>
                      <h3 className="font-serif text-base italic">{title}</h3>
                      <p className="mb-3 text-xs text-muted">{hint}</p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src(kind)} alt={`${title} card preview`} className="max-h-72 max-w-full" />
                    </div>
                    <div className="flex min-w-0 flex-col gap-2">
                      <pre className="overflow-x-auto rounded-md border border-coast bg-sea p-3 font-mono text-[11px] leading-relaxed text-muted">
                        {text}
                      </pre>
                      <button
                        onClick={(e) => copy(kind, text, e.currentTarget.previousElementSibling as HTMLElement)}
                        className="flex items-center gap-1.5 self-start rounded-md border border-coast px-3 py-1.5 text-xs hover:border-brass hover:text-brass"
                      >
                        {copied?.startsWith(kind) ? <Check size={13} /> : <Copy size={13} />}
                        {copied === kind ? "Copied" : copied === `${kind}:selected` ? "Selected: press ⌘C or Ctrl+C" : "Copy snippet"}
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
