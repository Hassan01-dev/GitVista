"use client";

import { useRef, useState } from "react";
import { CodeXml, X } from "lucide-react";
import { CopyEmbed, embedSnippet, type EmbedFormat } from "@/components/CopyEmbed";
import { Segmented } from "@/components/Segmented";

export interface EmbedCard {
  kind: string;
  title: string;
  hint: string;
  src: string; // path of the SVG, e.g. /api/card/o/r/ring.svg
  alt: string;
}

const FORMATS: [EmbedFormat, string][] = [
  ["readme", "README"],
  ["markdown", "Markdown"],
  ["url", "Image URL"],
];
const ABOUT: Record<EmbedFormat, string> = {
  readme: "For README.md and GitHub profiles. Follows the reader's light or dark mode.",
  markdown: "For places that don't allow HTML (some docs sites, forums). Always the dark card.",
  url: "The image itself, for websites, slides or anywhere that takes an image link. Add ?theme=light for light.",
};

/** "Embed" button + dialog listing every card with a preview and a copy-ready snippet. */
export function EmbedDialog({ cards, href }: { cards: EmbedCard[]; href: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<EmbedFormat>("readme");
  const origin = open ? window.location.origin : "";
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(origin);

  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
        className="flex shrink-0 items-center gap-1.5 rounded-md border border-brass/50 bg-brass/10 px-2.5 py-1 text-xs font-medium text-brass hover:border-brass hover:bg-brass/20"
      >
        <CodeXml size={14} /> Add to README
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
                <h2 id="embed-title" className="font-serif text-xl italic">Embed a card</h2>
                <p className="mt-1 max-w-[62ch] text-sm text-muted">
                  Each card is an image that refreshes every few hours and links back here.
                </p>
              </div>
              <button onClick={() => ref.current?.close()} className="ml-auto text-muted hover:text-ink" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Segmented value={format} onChange={setFormat} options={FORMATS} label="Snippet format" />
              <p className="text-xs text-muted">{ABOUT[format]}</p>
            </div>
            {local && (
              <p className="mt-3 rounded-md border border-brass/40 px-3 py-2 text-xs text-brass">
                These links point to your local server, so they won&apos;t load on GitHub. Copy them from the deployed site.
              </p>
            )}
            <div className="mt-4 grid gap-6">
              {cards.map((c) => (
                <section key={c.kind} className="grid gap-3 border-t border-coast pt-4">
                  <div>
                    <h3 className="font-serif text-base italic">{c.title}</h3>
                    <p className="mb-3 text-xs text-muted">{c.hint}</p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={origin + c.src} alt={`${c.title} card preview`} loading="lazy" className="max-h-72 max-w-full" />
                  </div>
                  <pre className="overflow-x-auto rounded-md border border-coast bg-sea p-3 font-mono text-[11px] leading-relaxed text-muted">
                    {embedSnippet(format, origin, href, c.src, c.alt)}
                  </pre>
                  <CopyEmbed href={href} src={c.src} alt={c.alt} format={format} label="Copy snippet" />
                </section>
              ))}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
