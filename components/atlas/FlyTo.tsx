"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { File, Folder, Search } from "lucide-react";
import type { Atlas, FileNode } from "@/lib/atlas";
import { fmtBytes } from "@/lib/format";

/** ⌘K: type any part of a path, press Enter, and the map flies there. */
export function FlyTo({ atlas, onGo, onClose }: { atlas: Atlas; onGo: (n: FileNode) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const nodes = useMemo(() => [...new Set(atlas.byPath.values())].filter((n) => n !== atlas.root), [atlas]);

  const results = useMemo(() => {
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return atlas.stats.largestFolders.slice(0, 8);
    const last = tokens[tokens.length - 1];
    const scored: [number, FileNode][] = [];
    for (const n of nodes) {
      const p = n.path.toLowerCase();
      if (!tokens.every((t) => p.includes(t))) continue;
      const name = n.name.toLowerCase();
      const score = name === last ? 0 : name.startsWith(last) ? 1 : name.includes(last) ? 2 : 3;
      scored.push([score * 1000 + Math.min(p.length, 999), n]);
    }
    return scored.sort((a, b) => a[0] - b[0]).slice(0, 60).map(([, n]) => n);
  }, [q, nodes, atlas]);

  useEffect(() => {
    list.current?.children[i]?.scrollIntoView({ block: "nearest" });
  }, [i]);

  function key(e: React.KeyboardEvent) {
    const n = Math.max(results.length, 1);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setI((i + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
    } else if (e.key === "Enter" && results[i]) onGo(results[i]);
    else if (e.key === "Escape") onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-sea/70 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Fly to a file or folder"
        className="w-full max-w-xl overflow-hidden rounded-xl border border-coast bg-land shadow-2xl shadow-black/60"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <label className="flex items-center gap-3 border-b border-coast px-4">
          <Search size={16} className="text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setI(0);
            }}
            onKeyDown={key}
            placeholder="Fly to a file or folder…"
            className="h-12 flex-1 bg-transparent font-mono text-sm outline-none placeholder:text-muted/70"
            role="combobox"
            aria-expanded
            aria-controls="flyto-results"
            aria-activedescendant={results[i] ? `fly-${i}` : undefined}
          />
          <kbd className="rounded border border-coast px-1.5 text-[11px] text-muted">esc</kbd>
        </label>
        {!q && <p className="px-4 pt-3 text-xs text-muted">Largest regions</p>}
        <ul ref={list} id="flyto-results" role="listbox" className="max-h-[50vh] overflow-auto p-1.5">
          {results.map((n, idx) => (
            <li
              key={n.path}
              id={`fly-${idx}`}
              role="option"
              aria-selected={idx === i}
              onMouseMove={() => setI(idx)}
              onClick={() => onGo(n)}
              className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${idx === i ? "bg-land-2" : ""}`}
            >
              {n.isDir ? <Folder size={15} className="shrink-0 text-brass/80" /> : <File size={15} className="shrink-0 text-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13px]">{n.name}</span>
                <span className="block truncate font-mono text-[11px] text-muted">{n.path}</span>
              </span>
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: n.lang.color }} />
              <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted">{fmtBytes(n.size)}</span>
            </li>
          ))}
          {!results.length && <li className="px-3 py-6 text-center text-sm text-muted">No paths contain “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}
