"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, ChevronRight, FolderOpen } from "lucide-react";
import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { useRepo } from "@/components/RepoFrame";
import { describeError, Failure, Surveying } from "@/components/Status";
import { SideSection } from "@/components/SideSection";
import { Avatar } from "@/components/logbook/Avatar";
import { atlasOf, resolvePath, type FileNode } from "@/lib/atlas";
import { CREW_COLORS } from "@/lib/crew";
import { busFactor, MAX_REGIONS, SAMPLE, type RegionCrew } from "@/lib/crewmap";
import { fmtBytes, fmtNum } from "@/lib/format";
import { getTree, GitHubError, once } from "@/lib/github";
import { repoHref } from "@/lib/parse";

const QUIET = "#3a4659";

/**
 * The regions to survey: the scope's folders, opening up any one folder that holds most of the
 * bytes (a monorepo's packages/, a src/) so the map shows meaningful parts, at most MAX_REGIONS.
 */
function pickRegions(node: FileNode): FileNode[] {
  const dirs = (n: FileNode) => (n.children ?? []).filter((c) => c.isDir && !c.submodule && c.size > 0);
  let regions = dirs(node);
  for (let i = 0; i < 4 && regions.length < 6; i++) {
    const total = regions.reduce((s, r) => s + r.size, 0);
    const big = regions.reduce<FileNode | null>((b, r) => (!b || r.size > b.size ? r : b), null);
    if (!big || big.size < total * 0.5 || !dirs(big).length) break;
    regions = [...regions.filter((r) => r !== big), ...dirs(big)];
  }
  return regions.sort((a, b) => b.size - a.size).slice(0, MAX_REGIONS);
}

async function loadCrew(owner: string, repo: string, ref: string, paths: string[]): Promise<RegionCrew[]> {
  const q = new URLSearchParams({ ref });
  for (const p of paths) q.append("p", p);
  const url = `/api/crew/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}?${q}`;
  return once(url, async () => {
    const res = await fetch(url);
    if (res.status === 429) throw new GitHubError("rate-limited", 429);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new GitHubError(body.message ?? `GitHub returned ${res.status}`, res.status);
    return body.regions as RegionCrew[];
  });
}

export function CrewLens({ owner, repo, scope: rawScope }: { owner: string; repo: string; scope: string }) {
  const info = useRepo();
  const scope = rawScope.replace(/^\/+|\/+$/g, "");
  const ref = info.defaultBranch;
  const [state, setState] = useState<{ s: "loading"; msg: string } | { s: "error"; err: unknown } | { s: "ok"; node: FileNode; regions: FileNode[]; crew: RegionCrew[] }>({
    s: "loading",
    msg: "Reading every path…",
  });

  useEffect(() => {
    let live = true;
    (async () => {
      const tree = await getTree(owner, repo, ref, (msg) => live && setState({ s: "loading", msg }));
      const atlas = atlasOf(tree, info.name);
      const node = scope ? resolvePath(atlas, scope) : atlas.root;
      const regions = pickRegions(node.isDir ? node : atlas.root);
      if (!live) return;
      if (!regions.length) return setState({ s: "ok", node, regions, crew: [] });
      setState({ s: "loading", msg: `Asking GitHub who worked on ${regions.length} regions… (one request, a few seconds)` });
      const crew = await loadCrew(owner, repo, ref, regions.map((r) => r.path));
      if (live) setState({ s: "ok", node, regions, crew });
    })().catch((err) => live && setState({ s: "error", err }));
    return () => {
      live = false;
    };
  }, [owner, repo, ref, scope, info.name]);

  if (state.s === "loading") return <Surveying title={`Mustering the crew of ${scope || `${owner}/${repo}`}`} msg={state.msg} />;
  if (state.s === "error") {
    const e = state.err;
    if (e instanceof GitHubError && e.status === 503) return <Note owner={owner} repo={repo} title="Crew needs a GitHub token" body={e.message} />;
    if (e instanceof GitHubError && e.status === 429) {
      const d = describeError(new GitHubError("rate-limited", 429), "");
      return <Note owner={owner} repo={repo} title={d.title} body="This site's hourly GitHub allowance is used up. Try again in a while." />;
    }
    return <Failure owner={owner} repo={repo} err={e} />;
  }
  if (!state.regions.length)
    return <Note owner={owner} repo={repo} title="No folders to survey here" body="Crew compares folders. This one holds only files; open it in Atlas instead." scope={scope} />;
  return <CrewView key={scope} owner={owner} repo={repo} refName={ref} scope={scope} regions={state.regions} crew={state.crew} />;
}

type Person = { key: string; login: string | null; name: string; avatar: string | null; commits: number; regions: number; color: string };

function CrewView({ owner, repo, refName, scope, regions, crew }: { owner: string; repo: string; refName: string; scope: string; regions: FileNode[]; crew: RegionCrew[] }) {
  const [focus, setFocus] = useState<string | null>(null); // person key
  const [picked, setPicked] = useState<string | null>(null); // region path
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const byPath = useMemo(() => new Map(crew.map((c) => [c.path, c])), [crew]);
  const people = useMemo(() => {
    const m = new Map<string, Person>();
    for (const r of crew)
      for (const p of r.people) {
        const x = m.get(p.key) ?? { ...p, commits: 0, regions: 0, color: QUIET };
        x.commits += p.commits;
        x.regions++;
        m.set(p.key, x);
      }
    const list = [...m.values()].sort((a, b) => b.commits - a.commits);
    list.forEach((p, i) => (p.color = i < CREW_COLORS.length ? CREW_COLORS[i] : QUIET));
    return list;
  }, [crew]);
  const personOf = useMemo(() => new Map(people.map((p) => [p.key, p])), [people]);

  const tiles = useMemo(() => {
    if (!size.w || !size.h) return [];
    // Flat leaves: FileNode has its own children, which d3 would otherwise descend into.
    type T = { node?: FileNode; children?: T[] };
    const root = treemap<T>()
      .size([size.w, size.h])
      .tile(treemapSquarify.ratio(1.2))
      .paddingInner(4)
      .round(true)(hierarchy<T>({ children: regions.map((node) => ({ node })) }).sum((d) => d.node?.size ?? 0));
    return root.leaves().map((l) => ({ node: l.data.node!, x: l.x0, y: l.y0, w: l.x1 - l.x0, h: l.y1 - l.y0 }));
  }, [regions, size]);

  const prefix = scope ? scope + "/" : "";
  const label = (path: string) => path.slice(prefix.length) || path;
  const keepers = crew
    .filter((r) => r.sampled >= 5 && busFactor(r) === 1)
    .sort((a, b) => b.sampled - a.sampled);
  const region = picked ? byPath.get(picked) : undefined;
  const regionNode = picked ? regions.find((r) => r.path === picked) : undefined;
  const crewHref = (path: string) => `${repoHref(owner, repo, ["crew"])}?in=${encodeURIComponent(path)}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section className="flex min-h-[70vh] min-w-0 flex-1 flex-col border-b border-coast lg:min-h-0 lg:border-r lg:border-b-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-coast px-4 py-2.5 text-sm">
          <Crumbs owner={owner} repo={repo} scope={scope} />
          <span className="text-xs text-muted">
            {regions.length} regions · area is size on disk · colour is who made most of the recent commits
          </span>
        </div>
        <div ref={box} className="graticule relative min-h-0 flex-1 overflow-hidden">
          {tiles.map(({ node, x, y, w, h }) => {
            const r = byPath.get(node.path);
            const lead = r?.people[0];
            const leadP = lead ? personOf.get(lead.key) : undefined;
            const share = (key: string) => (r && r.sampled ? (r.people.find((p) => p.key === key)?.commits ?? 0) / r.sampled : 0);
            const f = focus ? share(focus) : null;
            const fp = focus ? personOf.get(focus) : undefined;
            const tint =
              f !== null
                ? f > 0
                  ? `color-mix(in srgb, ${fp!.color} ${Math.round(15 + f * 65)}%, #111a27)`
                  : "#0c141f"
                : leadP
                  ? `color-mix(in srgb, ${leadP.color} 22%, #111a27)`
                  : "#111a27";
            return (
              <button
                key={node.path}
                onClick={() => setPicked(picked === node.path ? null : node.path)}
                className={`absolute overflow-hidden rounded-md border text-left transition-colors ${picked === node.path ? "border-brass" : "border-coast hover:border-muted"}`}
                style={{ left: x, top: y, width: w, height: h, background: tint }}
                title={`${label(node.path)}: ${r?.sampled ?? 0} recent commits`}
              >
                <div className="p-2.5">
                  {w > 60 && h > 26 && <p className="truncate font-serif text-[15px] italic leading-tight text-ink">{label(node.path)}</p>}
                  {f !== null && w > 60 && h > 44 && (
                    <p className="mt-1 text-xs text-ink/90">{f > 0 ? `${Math.round(f * 100)}% of recent commits` : "not in the recent commits"}</p>
                  )}
                  {f === null && lead && r && w > 110 && h > 56 && (
                    <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-ink/90">
                      <Avatar src={lead.avatar} name={lead.login ?? lead.name} size={16} />
                      <span className="truncate">{lead.login ?? lead.name}</span>
                      <span className="shrink-0 text-muted">{Math.round((lead.commits / r.sampled) * 100)}%</span>
                    </p>
                  )}
                  {f === null && r && w > 150 && h > 84 && (
                    <p className="mt-1 text-[11px] text-muted">
                      {fmtBytes(node.size)} · {r.sampled ? `${busFactor(r)} ${busFactor(r) === 1 ? "person makes" : "people make"} half` : "no recent commits"}
                    </p>
                  )}
                </div>
                {r && r.sampled > 0 && (
                  <div className="absolute inset-x-0 bottom-0 flex h-1.5">
                    {r.people.map((p) => (
                      <span
                        key={p.key}
                        style={{ width: `${(p.commits / r.sampled) * 100}%`, background: personOf.get(p.key)?.color ?? QUIET, opacity: focus && focus !== p.key ? 0.25 : 1 }}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <aside className="min-h-0 w-full shrink-0 overflow-y-auto lg:w-[360px]">
        <div className="space-y-7 p-5 text-sm">
          {region && regionNode ? (
            <>
              <div>
                <button onClick={() => setPicked(null)} className="mb-3 text-xs text-muted hover:text-ink">
                  ← All regions
                </button>
                <p className="break-all font-serif text-xl italic">{label(region.path)}</p>
                <p className="mt-1 text-xs text-muted">
                  {fmtBytes(regionNode.size)} · {fmtNum(regionNode.files)} files
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  {regionNode.children?.some((c) => c.isDir) && (
                    <Link href={crewHref(region.path)} className="flex items-center gap-1 rounded-md border border-coast px-2.5 py-1 hover:border-brass hover:text-brass">
                      Survey inside <ChevronRight size={12} />
                    </Link>
                  )}
                  <Link href={repoHref(owner, repo, ["tree", refName, ...region.path.split("/")])} className="flex items-center gap-1 rounded-md border border-coast px-2.5 py-1 hover:border-brass hover:text-brass">
                    <FolderOpen size={12} /> Open in Atlas
                  </Link>
                </div>
              </div>
              <SideSection title="Crew" hint={sampleHint(region)}>
                <PeopleList people={region.people.map((p) => ({ ...p, color: personOf.get(p.key)?.color ?? QUIET }))} total={region.sampled} focus={focus} onFocus={setFocus} />
                {region.sampled > 0 && (
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    {busFactor(region) === 1
                      ? "One person made at least half of these commits."
                      : `It takes ${busFactor(region)} people to cover half of these commits.`}
                  </p>
                )}
              </SideSection>
            </>
          ) : (
            <>
              <SideSection title="Crew" hint="across these regions, click to follow">
                <PeopleList
                  people={people.slice(0, 15).map((p) => ({ ...p, sub: `${p.regions} ${p.regions === 1 ? "region" : "regions"}` }))}
                  total={0}
                  focus={focus}
                  onFocus={setFocus}
                />
              </SideSection>
              {keepers.length > 0 && (
                <SideSection title="Keepers" hint="one person made half the recent commits">
                  <ul className="-mx-1.5">
                    {keepers.slice(0, 10).map((r) => (
                      <li key={r.path}>
                        <button onClick={() => setPicked(r.path)} className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-land-2">
                          <span className="min-w-0 flex-1 truncate font-mono text-xs">{label(r.path)}</span>
                          <Avatar src={r.people[0].avatar} name={r.people[0].login ?? r.people[0].name} size={16} />
                          <span className="max-w-[40%] truncate text-xs">{r.people[0].login ?? r.people[0].name}</span>
                          <span className="w-9 text-right text-xs tabular-nums text-muted">{Math.round((r.people[0].commits / r.sampled) * 100)}%</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </SideSection>
              )}
              <SideSection title="How this is counted">
                <p className="text-xs leading-relaxed text-muted">
                  For each region, the last {SAMPLE} commits on {refName} that touched it, without merge commits. Busy regions
                  cover weeks, quiet ones years (click a region to see its dates). People are GitHub accounts, or the
                  commit&apos;s author name when it isn&apos;t linked to one.
                  {crew.length < regions.length ? "" : ` Up to ${MAX_REGIONS} of the largest folders are shown.`}
                </p>
              </SideSection>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function sampleHint(r: RegionCrew) {
  if (!r.sampled) return "no recent commits";
  const since = r.since ? new Date(r.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
  return `${r.sampled} commits since ${since}`;
}

function PeopleList({
  people,
  total,
  focus,
  onFocus,
}: {
  people: { key: string; login: string | null; name: string; avatar: string | null; commits: number; color: string; sub?: string }[];
  total: number;
  focus: string | null;
  onFocus: (k: string | null) => void;
}) {
  const max = people[0]?.commits || 1;
  return (
    <ul className="-mx-1.5">
      {people.map((p) => (
        <li key={p.key}>
          <button
            onClick={() => onFocus(focus === p.key ? null : p.key)}
            aria-pressed={focus === p.key}
            className={`grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-2.5 rounded px-1.5 py-1 text-left hover:bg-land-2 ${focus === p.key ? "bg-land-2" : ""}`}
          >
            <Avatar src={p.avatar} name={p.login ?? p.name} size={20} />
            <span className="min-w-0">
              <span className="block truncate">
                {p.login ?? p.name}
                {p.login?.endsWith("[bot]") || p.name.endsWith("[bot]") ? <span className="ml-1 text-xs text-muted">bot</span> : null}
              </span>
              {p.sub && <span className="block text-xs text-muted">{p.sub}</span>}
            </span>
            <span className="text-right text-xs tabular-nums text-muted">
              {fmtNum(p.commits)}
              {total ? ` · ${Math.round((p.commits / total) * 100)}%` : ""}
            </span>
            <span className="col-span-3 mt-1 h-0.5 rounded bg-land-2">
              <span className="block h-full rounded" style={{ width: `${(p.commits / max) * 100}%`, background: p.color }} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Crumbs({ owner, repo, scope }: { owner: string; repo: string; scope: string }) {
  const parts = scope ? scope.split("/") : [];
  const base = repoHref(owner, repo, ["crew"]);
  const at = (i: number) => `${base}?in=${encodeURIComponent(parts.slice(0, i + 1).join("/"))}`;
  return (
    <nav className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-xs text-muted" aria-label="Region">
      {parts.length > 0 && (
        <Link href={parts.length > 1 ? at(parts.length - 2) : base} className="mr-1 hover:text-ink" aria-label="Up one folder">
          <ArrowUp size={13} />
        </Link>
      )}
      <Link href={base} className="hover:text-ink">
        {repo}
      </Link>
      {parts.map((p, i) => (
        <span key={i} className="flex items-center gap-1">
          /
          <Link href={at(i)} className={i === parts.length - 1 ? "text-ink" : "hover:text-ink"}>
            {p}
          </Link>
        </span>
      ))}
    </nav>
  );
}

function Note({ owner, repo, title, body, scope = "" }: { owner: string; repo: string; title: string; body: string; scope?: string }) {
  return (
    <div className="graticule flex flex-1 items-center justify-center p-6">
      <div className="max-w-lg">
        <Crumbs owner={owner} repo={repo} scope={scope} />
        <h2 className="mt-4 font-serif text-3xl">{title}</h2>
        <p className="mt-3 text-muted">{body}</p>
      </div>
    </div>
  );
}
