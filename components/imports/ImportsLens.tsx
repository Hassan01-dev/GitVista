"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUp, ChevronRight, FolderOpen } from "lucide-react";
import { useRepo } from "@/components/RepoFrame";
import { Failure, Surveying } from "@/components/Status";
import { SideSection } from "@/components/SideSection";
import { RouteMap } from "@/components/imports/RouteMap";
import { Segmented } from "@/components/Segmented";
import { getTree, once, rawUrl, type RepoTree } from "@/lib/github";
import { buildGraph, byFolder, loops, PARSEABLE, parseTsPaths, SKIP, type ImportGraph, type RepoIndex } from "@/lib/imports";
import { fmtNum } from "@/lib/format";
import { repoHref } from "@/lib/parse";

/** Files read per survey. Raw file reads cost no API quota, but reading takes time. */
const CAP = 800;
const FOLDERS_FROM = 200;
const MAX_BYTES = 256 * 1024; // bigger files are almost always generated

type Survey = { graph: ImportGraph; failed: number; skipped: number };

/** Run `f` over items, `n` at a time. */
async function pool<T, R>(items: T[], n: number, f: (t: T) => Promise<R>, tick: () => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await f(items[i]);
        tick();
      }
    }),
  );
  return out;
}

const raw = (owner: string, repo: string, ref: string, path: string) =>
  fetch(rawUrl(owner, repo, ref, path)).then((r) => (r.ok ? r.text() : null), () => null);

/** Package names, tsconfig paths and Go modules, so imports can be matched to real files. */
function repoIndex(owner: string, repo: string, ref: string, tree: RepoTree, scope: string): Promise<RepoIndex> {
  return once(`imports-index:${owner}/${repo}@${ref}:${scope}`, async () => {
    const files = new Set(tree.entries.filter((e) => e.type === "blob").map((e) => e.path));
    const pick = (re: RegExp, max: number) =>
      [...files].filter((f) => re.test(f) && !SKIP.test(f)).sort((a, b) => a.split("/").length - b.split("/").length).slice(0, max);
    // tsconfig/jsconfig on the way from the root down to the scope
    const configs = pick(/(?:^|\/)[tj]sconfig\.json$/, 400).filter((f) => scope.startsWith(f.slice(0, f.lastIndexOf("/") + 1)));
    const [pkgs, tsc, gomods] = await Promise.all([
      Promise.all(pick(/(?:^|\/)package\.json$/, 80).map(async (f) => ({ f, text: await raw(owner, repo, ref, f) }))),
      Promise.all(configs.map(async (f) => ({ f, text: await raw(owner, repo, ref, f) }))),
      Promise.all(pick(/(?:^|\/)go\.mod$/, 10).map(async (f) => ({ f, text: await raw(owner, repo, ref, f) }))),
    ]);
    const packages: RepoIndex["packages"] = new Map();
    for (const { f, text } of pkgs) {
      try {
        const j = JSON.parse(text ?? "");
        if (typeof j.name === "string") packages.set(j.name, { dir: f.slice(0, -"package.json".length).replace(/\/$/, ""), main: j.source ?? j.module ?? j.main });
      } catch {}
    }
    return {
      files,
      packages,
      aliases: tsc.flatMap(({ f, text }) => (text ? parseTsPaths(text, f.slice(0, f.lastIndexOf("/") + 1)) : [])),
      goModules: gomods.flatMap(({ f, text }) => {
        const m = /^module\s+(\S+)/m.exec(text ?? "");
        return m ? [{ dir: f.slice(0, -"go.mod".length).replace(/\/$/, ""), module: m[1] }] : [];
      }),
    };
  });
}

const sourcesIn = (tree: RepoTree, scope: string) => {
  const prefix = scope ? scope + "/" : "";
  return tree.entries.filter((e) => e.type === "blob" && e.path.startsWith(prefix) && PARSEABLE.test(e.path) && !SKIP.test(e.path));
};

export function ImportsLens({ owner, repo, scope: rawScope }: { owner: string; repo: string; scope: string }) {
  const info = useRepo();
  const scope = rawScope.replace(/^\/+|\/+$/g, "");
  const ref = info.defaultBranch;
  const [tree, setTree] = useState<RepoTree | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState("Reading every path…");

  useEffect(() => {
    let live = true;
    getTree(owner, repo, ref, (m) => live && setMsg(m)).then(
      (t) => live && setTree(t),
      (e) => live && setErr(e),
    );
    return () => {
      live = false;
    };
  }, [owner, repo, ref]);

  if (err) return <Failure owner={owner} repo={repo} err={err} />;
  if (!tree) return <Surveying title={`Surveying ${owner}/${repo}`} msg={msg} />;
  const sources = sourcesIn(tree, scope);
  if (!sources.length)
    return <Empty owner={owner} repo={repo} scope={scope} text="No source files here that GitVista can read imports from (JavaScript, TypeScript, Python, Go, Ruby, Java, Kotlin, C, C++ or Rust)." />;
  if (sources.length > CAP) return <Chooser owner={owner} repo={repo} tree={tree} scope={scope} total={sources.length} />;
  return <Survey key={scope} owner={owner} repo={repo} refName={ref} tree={tree} scope={scope} />;
}

function Survey({ owner, repo, refName, tree, scope }: { owner: string; repo: string; refName: string; tree: RepoTree; scope: string }) {
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<Survey | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const todo = useMemo(() => sourcesIn(tree, scope), [tree, scope]);

  useEffect(() => {
    let live = true;
    once(`imports:${owner}/${repo}@${refName}:${scope}`, async () => {
      const index = await repoIndex(owner, repo, refName, tree, scope);
      const small = todo.filter((e) => (e.size ?? 0) <= MAX_BYTES);
      const texts = await pool(small, 16, (e) => raw(owner, repo, refName, e.path), () => live && setDone((d) => d + 1));
      const sources = small.flatMap((e, i) => (texts[i] === null ? [] : [{ path: e.path, text: texts[i]! }]));
      return { graph: buildGraph(sources, index, scope), failed: small.length - sources.length, skipped: todo.length - small.length };
    }).then(
      (r) => live && setResult(r),
      (e) => live && setErr(e),
    );
    return () => {
      live = false;
    };
  }, [owner, repo, refName, tree, scope, todo]);

  if (err) return <Failure owner={owner} repo={repo} err={err} />;
  if (!result)
    return (
      <Surveying
        title={`Tracing imports in ${scope || repo}`}
        msg={`Reading ${fmtNum(Math.min(done, todo.length))} of ${fmtNum(todo.length)} files (straight from GitHub's file server, no API quota)`}
      />
    );
  return <RoutesView owner={owner} repo={repo} refName={refName} scope={scope} survey={result} />;
}

function RoutesView({ owner, repo, refName, scope, survey }: { owner: string; repo: string; refName: string; scope: string; survey: Survey }) {
  const prefix = scope ? scope + "/" : "";
  // Past a couple of hundred files the rim gets crowded: start with folders, files one click away.
  const [unit, setUnit] = useState<"files" | "folders">(survey.graph.nodes.length > FOLDERS_FROM ? "folders" : "files");
  const graph = useMemo(
    () => (unit === "folders" ? { ...survey.graph, ...byFolder(survey.graph.nodes, survey.graph.edges, prefix) } : survey.graph),
    [survey.graph, unit, prefix],
  );
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const switchUnit = (u: "files" | "folders") => {
    setSelected(null);
    setHover(null);
    setUnit(u);
  };

  const { outs, ins, cycles } = useMemo(() => {
    const outs: number[][] = graph.nodes.map(() => []);
    const ins: number[][] = graph.nodes.map(() => []);
    for (const [a, b] of graph.edges) {
      outs[a].push(b);
      ins[b].push(a);
    }
    return { outs, ins, cycles: loops(graph.nodes.length, graph.edges) };
  }, [graph]);

  const rank = (deg: number[][]) =>
    deg.map((l, i) => [i, l.length] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const short = (i: number) => graph.nodes[i].slice(prefix.length) || graph.nodes[i];
  const focus = hover ?? selected;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section className="relative flex min-h-[70vh] min-w-0 flex-1 flex-col border-b border-coast lg:min-h-0 lg:border-r lg:border-b-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-coast px-4 py-2.5 text-sm">
          <Crumbs owner={owner} repo={repo} scope={scope} />
          <span className="text-xs text-muted">
            {fmtNum(graph.nodes.length)} {unit === "files" ? "files" : "folders and top-level files"} · {fmtNum(graph.edges.length)} routes · hover {unit === "files" ? "a file" : "a folder"}, click to pin it
          </span>
          <span className="ml-auto flex items-center gap-3 text-xs text-muted">
            <Segmented
              value={unit}
              onChange={switchUnit}
              options={[
                ["folders", "Folders"],
                ["files", "Files"],
              ]}
              label="Show routes between"
            />
            <Key color="#45d6b5" label="imports" />
            <Key color="#e0b463" label="imported by" />
          </span>
        </div>
        <div className="graticule relative min-h-0 flex-1 p-2">
          {graph.edges.length ? (
            <RouteMap nodes={graph.nodes} edges={graph.edges} prefix={prefix} selected={selected} onSelect={setSelected} onHover={setHover} />
          ) : (
            <p className="p-8 text-center font-serif text-lg italic text-muted">These files don&apos;t import each other.</p>
          )}
          {focus !== null && (
            <div className="pointer-events-none absolute top-3 left-4 max-w-[70%] rounded-md border border-coast bg-sea/90 px-3 py-2 text-xs">
              <p className="truncate font-mono text-ink">{short(focus)}</p>
              <p className="mt-0.5 text-muted">
                imports {outs[focus].length} · imported by {ins[focus].length}
              </p>
            </div>
          )}
        </div>
      </section>

      <aside className="min-h-0 w-full shrink-0 overflow-y-auto lg:w-[360px]">
        <div className="space-y-7 p-5 text-sm">
          {selected !== null ? (
            <Detail
              path={graph.nodes[selected]}
              short={short}
              outs={outs[selected]}
              ins={ins[selected]}
              onPick={setSelected}
              onClose={() => setSelected(null)}
              atlas={repoHref(owner, repo, [graph.nodes[selected].endsWith("/") ? "tree" : "blob", refName, ...graph.nodes[selected].replace(/\/$/, "").split("/")])}
            />
          ) : (
            <>
              <SideSection title="Routes" hint={scope ? `inside ${scope}` : "whole repository"}>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <Fact k="Files read" v={fmtNum(graph.parsed)} />
                  <Fact k="Import routes" v={fmtNum(graph.edges.length)} />
                  <Fact k="Loops" v={fmtNum(cycles.length)} />
                  <Fact k="Couldn't match" v={fmtNum(graph.unresolved)} />
                </dl>
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  A route is an import statement that points at a file which exists in this repository. Imports built at
                  runtime or through build-tool aliases GitVista can&apos;t see are counted under &ldquo;couldn&apos;t match&rdquo;
                  and left off the map.
                  {survey.skipped > 0 && ` ${survey.skipped} files over 256 KB were skipped as likely generated.`}
                  {survey.failed > 0 && ` ${survey.failed} files couldn't be downloaded.`}
                </p>
              </SideSection>
              <List title="Busiest ports" hint="most imported" rows={rank(ins)} short={short} onPick={setSelected} />
              <List title="Heaviest importers" hint="import the most" rows={rank(outs)} short={short} onPick={setSelected} />
              {cycles.length > 0 && (
                <SideSection title="Loops" hint="files that import each other in a circle">
                  <ul className="space-y-2">
                    {cycles.slice(0, 5).map((c, i) => (
                      <li key={i}>
                        <button onClick={() => setSelected(c[0])} className="text-left hover:text-brass">
                          <span className="tabular-nums text-muted">{c.length} files: </span>
                          <span className="font-mono text-xs">{c.slice(0, 3).map(short).join(", ")}{c.length > 3 ? ", …" : ""}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </SideSection>
              )}
              {graph.external.length > 0 && (
                <SideSection title="From outside" hint="packages and libraries, by files using them">
                  <Bars rows={graph.external.slice(0, 12).map((x) => [x.name, x.files])} />
                </SideSection>
              )}
              {graph.elsewhere.length > 0 && (
                <SideSection title="Elsewhere in this repo" hint="other folders this region imports">
                  <Bars
                    rows={graph.elsewhere.slice(0, 8).map((x) => [x.path, x.files])}
                    href={(p) => `${repoHref(owner, repo, ["imports"])}?in=${encodeURIComponent(p.replace(/\/[^/]*\.[^/]*$/, ""))}`}
                  />
                </SideSection>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function Detail({
  path,
  short,
  outs,
  ins,
  onPick,
  onClose,
  atlas,
}: {
  path: string;
  short: (i: number) => string;
  outs: number[];
  ins: number[];
  onPick: (i: number) => void;
  onClose: () => void;
  atlas: string;
}) {
  const list = (ids: number[], color: string) =>
    ids.length ? (
      <ul className="-mx-1.5">
        {[...ids].sort((a, b) => short(a).localeCompare(short(b))).map((i) => (
          <li key={i}>
            <button onClick={() => onPick(i)} className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-land-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
              <span className="min-w-0 truncate font-mono text-xs">{short(i)}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-xs text-muted">None in this region.</p>
    );
  return (
    <>
      <div>
        <button onClick={onClose} className="mb-3 text-xs text-muted hover:text-ink">
          ← All routes
        </button>
        <p className="break-all font-mono text-[13px] text-ink">{path}</p>
        <Link href={atlas} className="mt-2 inline-flex items-center gap-1 text-xs text-brass hover:underline">
          <FolderOpen size={12} /> Open in Atlas
        </Link>
      </div>
      <SideSection title="Imports" hint={`${outs.length}`}>{list(outs, "#45d6b5")}</SideSection>
      <SideSection title="Imported by" hint={`${ins.length}`}>{list(ins, "#e0b463")}</SideSection>
    </>
  );
}

function List({ title, hint, rows, short, onPick }: { title: string; hint: string; rows: (readonly [number, number])[]; short: (i: number) => string; onPick: (i: number) => void }) {
  if (!rows.length) return null;
  const max = rows[0][1];
  return (
    <SideSection title={title} hint={hint}>
      <ul className="-mx-1.5">
        {rows.map(([i, n]) => (
          <li key={i}>
            <button onClick={() => onPick(i)} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 rounded px-1.5 py-1 text-left hover:bg-land-2">
              <span className="min-w-0 truncate font-mono text-xs">{short(i)}</span>
              <span className="text-xs tabular-nums text-muted">{n}</span>
              <span className="col-span-2 mt-1 h-0.5 rounded bg-land-2">
                <span className="block h-full rounded bg-tide/70" style={{ width: `${(n / max) * 100}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </SideSection>
  );
}

function Bars({ rows, href }: { rows: [string, number][]; href?: (name: string) => string }) {
  const max = rows[0]?.[1] || 1;
  return (
    <ul className="space-y-1.5">
      {rows.map(([name, n]) => (
        <li key={name} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
          {href ? (
            <Link href={href(name)} className="min-w-0 truncate font-mono text-xs hover:text-brass">
              {name}
            </Link>
          ) : (
            <span className="min-w-0 truncate font-mono text-xs">{name}</span>
          )}
          <span className="text-xs tabular-nums text-muted">{n}</span>
          <span className="col-span-2 h-0.5 rounded bg-land-2">
            <span className="block h-full rounded bg-brass/60" style={{ width: `${(n / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Big repos: pick a region small enough to read. Only real folders, with real file counts. */
function Chooser({ owner, repo, tree, scope, total }: { owner: string; repo: string; tree: RepoTree; scope: string; total: number }) {
  const prefix = scope ? scope + "/" : "";
  const counts = new Map<string, number>();
  let loose = 0;
  for (const e of sourcesIn(tree, scope)) {
    const rest = e.path.slice(prefix.length);
    const i = rest.indexOf("/");
    if (i < 0) loose++;
    else counts.set(rest.slice(0, i), (counts.get(rest.slice(0, i)) ?? 0) + 1);
  }
  const rows = [...counts].sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] ?? 1;
  return (
    <div className="graticule flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-2xl">
        <Crumbs owner={owner} repo={repo} scope={scope} />
        <h2 className="mt-4 font-serif text-3xl">Pick a region to trace</h2>
        <p className="mt-2 text-muted">
          {scope || repo} has {fmtNum(total)} source files. GitVista reads up to {fmtNum(CAP)} at a time, so choose a
          folder. Imports into the rest of the repo are still listed.
        </p>
        <ul className="mt-6 space-y-1">
          {rows.map(([name, n]) => {
            const path = prefix + name;
            const fits = n <= CAP;
            return (
              <li key={name}>
                <Link
                  href={`${repoHref(owner, repo, ["imports"])}?in=${encodeURIComponent(path)}`}
                  className="group grid grid-cols-[1fr_auto_auto] items-center gap-x-4 rounded-md border border-transparent px-3 py-2 hover:border-coast hover:bg-land"
                >
                  <span className="min-w-0 truncate font-mono text-sm">{name}/</span>
                  <span className="text-xs tabular-nums text-muted">{fmtNum(n)} files</span>
                  <span className="flex w-24 items-center justify-end gap-1 text-xs text-muted group-hover:text-brass">
                    {fits ? "Trace" : "Look inside"} <ChevronRight size={13} />
                  </span>
                  <span className="col-span-3 mt-1.5 h-0.5 rounded bg-land-2">
                    <span className={`block h-full rounded ${fits ? "bg-tide/60" : "bg-muted/40"}`} style={{ width: `${(n / max) * 100}%` }} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {loose > 0 && <p className="mt-4 text-xs text-muted">Plus {fmtNum(loose)} files directly in {scope || "the root"}.</p>}
      </div>
    </div>
  );
}

function Crumbs({ owner, repo, scope }: { owner: string; repo: string; scope: string }) {
  const parts = scope ? scope.split("/") : [];
  const base = repoHref(owner, repo, ["imports"]);
  return (
    <nav className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-xs text-muted" aria-label="Region">
      {parts.length > 0 && (
        <Link href={parts.length > 1 ? `${base}?in=${encodeURIComponent(parts.slice(0, -1).join("/"))}` : base} className="mr-1 hover:text-ink" aria-label="Up one folder">
          <ArrowUp size={13} />
        </Link>
      )}
      <Link href={base} className="hover:text-ink">
        {repo}
      </Link>
      {parts.map((p, i) => (
        <span key={i} className="flex items-center gap-1">
          /
          <Link href={`${base}?in=${encodeURIComponent(parts.slice(0, i + 1).join("/"))}`} className={i === parts.length - 1 ? "text-ink" : "hover:text-ink"}>
            {p}
          </Link>
        </span>
      ))}
    </nav>
  );
}

function Empty({ owner, repo, scope, text }: { owner: string; repo: string; scope: string; text: string }) {
  return (
    <div className="graticule flex flex-1 items-center justify-center p-6">
      <div className="max-w-lg">
        <Crumbs owner={owner} repo={repo} scope={scope} />
        <p className="mt-4 font-serif text-2xl italic">Nothing to trace</p>
        <p className="mt-2 text-muted">{text}</p>
      </div>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="font-serif text-xl">{v}</dd>
    </div>
  );
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-0.5 w-4 rounded" style={{ background: color }} />
      {label}
    </span>
  );
}
