"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A card SVG shown inline on the page, with instant hover (or tap) readouts. The cards
 * carry their readouts as <title> elements (which README images ignore); here they are
 * moved to data-tip so the browser's slow native tooltip doesn't double up.
 */
export function CardSvg({ svg, className }: { svg: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string; left: boolean } | null>(null);

  useEffect(() => {
    box.current?.querySelectorAll("svg title").forEach((t) => {
      const parent = t.parentElement;
      if (!parent || parent.tagName.toLowerCase() === "svg") return; // keep the card's own label
      parent.setAttribute("data-tip", t.textContent ?? "");
      t.remove();
    });
  }, [svg]);

  function show(e: React.MouseEvent) {
    const el = (e.target as Element).closest("[data-tip]");
    const b = box.current?.getBoundingClientRect();
    if (!el || !b) return setTip(null);
    const x = e.clientX - b.left;
    setTip({ x, y: e.clientY - b.top, text: el.getAttribute("data-tip") ?? "", left: x > b.width / 2 });
  }

  return (
    <div ref={box} className="relative max-w-full" onMouseMove={show} onClick={show} onMouseLeave={() => setTip(null)}>
      <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />
      {tip && (
        <div
          role="status"
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-coast bg-sea/95 px-2.5 py-1.5 text-xs text-ink shadow-lg"
          style={{ left: tip.x, top: tip.y, transform: `translate(${tip.left ? "-100%" : "0"}, -130%)` }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}
