"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { Atlas, FileNode } from "@/lib/atlas";
import { fmtBytes, fmtNum } from "@/lib/format";

/** Sidebar of real, clickable facts about the terrain. */
export function FieldGuide({
  atlas,
  unexplored,
  hiLang,
  onLang,
  onGo,
}: {
  atlas: Atlas;
  unexplored: string[];
  hiLang: string | null;
  onLang: (l: string | null) => void;
  onGo: (n: FileNode) => void;
}) {
  const { stats } = atlas;
  const [allLangs, setAllLangs] = useState(false);
  const langs = allLangs ? stats.languages : stats.languages.slice(0, 8);
  const total = stats.bytes || 1;

  return (
    <div className="space-y-7 p-5 text-sm">
      <dl className="grid grid-cols-3 gap-3">
        {[
          ["Files", fmtNum(stats.files)],
          ["Folders", fmtNum(stats.folders)],
          ["Size", fmtBytes(stats.bytes)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-0.5 text-lg tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {unexplored.length > 0 && (
        <p className="flex gap-2 rounded-md border border-brass/30 bg-brass/5 p-3 text-xs leading-relaxed text-ink/85">
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-brass" />
          <span>
            This repository is too large to chart in full within GitHub&apos;s request limits.{" "}
            {fmtNum(unexplored.length)} folder{unexplored.length > 1 ? "s were" : " was"} left unsurveyed, so totals
            are lower than the real ones.
          </span>
        </p>
      )}

      <Section title="Languages" hint="by bytes · click to highlight">
        <div className="mb-3 flex h-2 overflow-hidden rounded-full bg-coast/50">
          {stats.languages.map((l) => (
            <span
              key={l.lang.name}
              title={l.lang.name}
              style={{ width: `${(l.bytes / total) * 100}%`, background: l.lang.color }}
              className={hiLang && hiLang !== l.lang.name ? "opacity-20" : ""}
            />
          ))}
        </div>
        <ul>
          {langs.map((l) => {
            const on = hiLang === l.lang.name;
            return (
              <li key={l.lang.name}>
                <button
                  onClick={() => onLang(on ? null : l.lang.name)}
                  aria-pressed={on}
                  className={`flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-land-2 ${
                    on ? "bg-land-2" : ""
                  } ${hiLang && !on ? "opacity-50" : ""}`}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: l.lang.color }} />
                  <span className="truncate">{l.lang.name}</span>
                  <span className="ml-auto text-xs tabular-nums text-muted">{fmtNum(l.files)} files</span>
                  <span className="w-12 text-right tabular-nums">
                    {((l.bytes / total) * 100).toFixed(l.bytes / total < 0.1 ? 1 : 0)}%
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {stats.languages.length > 8 && (
          <button onClick={() => setAllLangs(!allLangs)} className="mt-1 px-1.5 text-xs text-muted hover:text-ink">
            {allLangs ? "Show fewer" : `Show all ${stats.languages.length}`}
          </button>
        )}
      </Section>

      <Section title="Landmarks">
        <ul className="space-y-1">
          {stats.largestFiles[0] && (
            <Landmark label="Highest peak" detail={fmtBytes(stats.largestFiles[0].size)} n={stats.largestFiles[0]} onGo={onGo} />
          )}
          {stats.deepestFile && (
            <Landmark
              label="Deepest trench"
              detail={`${stats.deepestFile.path.split("/").length} levels down`}
              n={stats.deepestFile}
              onGo={onGo}
            />
          )}
          {stats.busiestFolder && (
            <Landmark
              label="Busiest square"
              detail={`${fmtNum(stats.busiestFolder.children!.length)} items`}
              n={stats.busiestFolder}
              onGo={onGo}
            />
          )}
        </ul>
      </Section>

      <Section title="Largest regions">
        <Ranked items={stats.largestFolders} total={total} onGo={onGo} />
      </Section>

      <Section title="Largest files">
        <Ranked items={stats.largestFiles} total={total} onGo={onGo} />
      </Section>

      <Section title="File types" hint="by count">
        <div className="flex flex-wrap gap-1.5">
          {stats.extensions.map((e) => (
            <span key={e.ext} className="rounded border border-coast px-2 py-0.5 font-mono text-xs text-ink/80">
              {e.ext === "(none)" ? "no ext" : `.${e.ext}`} <span className="text-muted">{fmtNum(e.files)}</span>
            </span>
          ))}
        </div>
      </Section>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-baseline gap-2">
        <span className="font-serif text-base italic">{title}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </h3>
      {children}
    </section>
  );
}

function Landmark({ label, detail, n, onGo }: { label: string; detail: string; n: FileNode; onGo: (n: FileNode) => void }) {
  return (
    <li>
      <button onClick={() => onGo(n)} className="w-full rounded px-1.5 py-1.5 text-left hover:bg-land-2">
        <span className="flex justify-between text-xs text-muted">
          <span>{label}</span>
          <span>{detail}</span>
        </span>
        <span className="mt-0.5 block truncate font-mono text-[12px]" title={n.path}>
          {n.path}
        </span>
      </button>
    </li>
  );
}

function Ranked({ items, total, onGo }: { items: FileNode[]; total: number; onGo: (n: FileNode) => void }) {
  const max = items[0]?.size || 1;
  return (
    <ul>
      {items.map((n) => (
        <li key={n.path}>
          <button onClick={() => onGo(n)} className="group w-full rounded px-1.5 py-1 text-left hover:bg-land-2" title={n.path}>
            <span className="flex items-baseline gap-2">
              <span className="truncate font-mono text-[12px]">{n.path}</span>
              <span className="ml-auto shrink-0 text-xs tabular-nums text-muted">{fmtBytes(n.size)}</span>
            </span>
            <span className="mt-1 block h-[3px] rounded-full bg-coast/50">
              <span
                className="block h-full rounded-full"
                style={{ width: `${(n.size / max) * 100}%`, background: n.lang.color, opacity: 0.8 }}
                title={`${((n.size / total) * 100).toFixed(1)}% of the repository`}
              />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
