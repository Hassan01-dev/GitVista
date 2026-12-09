"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { ancestors, type FileNode } from "@/lib/atlas";
import { fmtBytes, fmtNum } from "@/lib/format";

const ROW = 30;

/** The same territory as a classic folder tree, virtualised so 100k paths stay smooth. */
export function IndexView({
  root,
  focus,
  selected,
  onOpen,
  onFocus,
}: {
  root: FileNode;
  focus: FileNode;
  selected: FileNode | null;
  onOpen: (n: FileNode) => void;
  onFocus: (n: FileNode) => void;
}) {
  const [open, setOpen] = useState(() => new Set(ancestors(selected ?? focus)));
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(600);
  const box = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const out: { n: FileNode; depth: number }[] = [];
    const walk = (n: FileNode, depth: number) => {
      for (const c of n.children ?? []) {
        out.push({ n: c, depth });
        if (c.isDir && open.has(c)) walk(c, depth + 1);
      }
    };
    walk(root, 0);
    return out;
  }, [root, open]);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    const target = rows.findIndex((r) => r.n === (selected ?? focus));
    if (target > 0) el.scrollTop = Math.max(0, target * ROW - el.clientHeight / 3);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = Math.max(0, Math.floor(top / ROW) - 10);
  const last = Math.min(rows.length, Math.ceil((top + height) / ROW) + 10);

  function toggle(n: FileNode) {
    const next = new Set(open);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    setOpen(next);
    onFocus(n);
  }

  return (
    <div
      ref={box}
      className="absolute inset-0 overflow-auto"
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
      role="tree"
      aria-label="Repository files"
    >
      <div style={{ height: rows.length * ROW }} className="relative">
        {rows.slice(first, last).map(({ n, depth }, i) => {
          const share = n.parent && n.parent.size ? n.size / n.parent.size : 0;
          const isSel = n === selected;
          return (
            <button
              key={n.path}
              role="treeitem"
              aria-expanded={n.isDir ? open.has(n) : undefined}
              aria-selected={isSel}
              onClick={() => (n.isDir ? toggle(n) : onOpen(n))}
              style={{ top: (first + i) * ROW, paddingLeft: 12 + depth * 16 }}
              className={`absolute inset-x-0 flex h-[30px] items-center gap-2 pr-4 text-left text-[13px] hover:bg-land-2 ${
                isSel ? "bg-brass/10 text-ink" : "text-ink/85"
              }`}
            >
              <ChevronRight
                size={14}
                className={`shrink-0 text-muted transition-transform ${n.isDir ? "" : "invisible"} ${
                  open.has(n) ? "rotate-90" : ""
                }`}
              />
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: n.lang.color }} />
              <span className={`truncate font-mono ${n.isDir ? "text-ink" : ""}`}>{n.name}</span>
              {n.isDir && <span className="shrink-0 text-xs text-muted">{fmtNum(n.files)}</span>}
              <span className="ml-auto flex shrink-0 items-center gap-2">
                <span className="hidden h-1 w-16 overflow-hidden rounded-full bg-coast/60 sm:block">
                  <span className="block h-full bg-muted/70" style={{ width: `${Math.max(2, share * 100)}%` }} />
                </span>
                <span className="w-16 text-right text-xs tabular-nums text-muted">{fmtBytes(n.size)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
