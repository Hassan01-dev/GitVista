"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronRight, Maximize2, Search } from "lucide-react";
import { useRepo } from "@/components/RepoFrame";
import { Failure, Surveying } from "@/components/Status";
import { Segmented } from "@/components/Segmented";
import { MapView, type ColorMode, type MapHandle } from "@/components/atlas/MapView";
import { IndexView } from "@/components/atlas/IndexView";
import { FieldGuide } from "@/components/atlas/FieldGuide";
import { SourcePanel } from "@/components/atlas/SourcePanel";
import { FlyTo } from "@/components/atlas/FlyTo";
import { ancestors, buildAtlas, resolvePath, type Atlas, type FileNode } from "@/lib/atlas";
import { getTree, GitHubError, type Repo, type RepoTree } from "@/lib/github";
import { repoHref } from "@/lib/parse";

type State =
  | { kind: "loading"; msg: string }
  | { kind: "error"; err: unknown }
  | { kind: "ready"; tree: RepoTree; atlas: Atlas; startPath: string };

// Building the atlas for a 100k-path tree takes a moment: do it once per tree per session.
const atlasCache = new WeakMap<RepoTree, Atlas>();

export function AtlasLens({ owner, repo, rest }: { owner: string; repo: string; rest: string[] }) {
  const info = useRepo();
  const [state, setState] = useState<State>({ kind: "loading", msg: "Reading every path and size…" });

  useEffect(() => {
    let live = true;
    const say = (msg: string) => live && setState({ kind: "loading", msg });
    (async () => {
      const r = info;
      // github.com/o/r/tree/<ref>/<path>: refs may contain slashes, so try the shortest first.
      let tree: RepoTree | undefined;
      let path = "";
      if ((rest[0] === "tree" || rest[0] === "blob") && rest.length > 1) {
        for (let i = 1; i < rest.length && i <= 4 && !tree; i++) {
          try {
            tree = await getTree(owner, repo, rest.slice(1, 1 + i).join("/"), say);
            path = rest.slice(1 + i).join("/");
          } catch (e) {
            if (!(e instanceof GitHubError) || (e.status !== 404 && e.status !== 422)) throw e;
          }
        }
      }
      tree ??= await getTree(owner, repo, r.defaultBranch, say);
      let atlas = atlasCache.get(tree);
      if (!atlas) {
        say(`Drawing ${tree.entries.length.toLocaleString()} paths…`);
        await new Promise((res) => setTimeout(res, 16));
        atlas = buildAtlas(tree.entries, r.name);
        atlasCache.set(tree, atlas);
      }
      if (live) setState({ kind: "ready", tree, atlas, startPath: path });
    })().catch((err) => live && setState({ kind: "error", err }));
    return () => {
      live = false;
    };
  }, [owner, repo, rest, info]);

  if (state.kind === "loading") return <Surveying title={`Surveying ${owner}/${repo}`} msg={state.msg} />;
  if (state.kind === "error") return <Failure owner={owner} repo={repo} err={state.err} />;
  return <AtlasView owner={owner} repo={repo} info={info} tree={state.tree} atlas={state.atlas} startPath={state.startPath} />;
}

function AtlasView({
  owner,
  repo,
  info,
  tree,
  atlas,
  startPath,
}: {
  owner: string;
  repo: string;
  info: Repo;
  tree: RepoTree;
  atlas: Atlas;
  startPath: string;
}) {
  const start = resolvePath(atlas, startPath);
  const [focus, setFocus] = useState<FileNode>(start.isDir ? start : (start.parent ?? atlas.root));
  const [selected, setSelected] = useState<FileNode | null>(start.isDir ? null : start);
  const [view, setView] = useState<"map" | "index">("map");
  const [colorMode, setColorMode] = useState<ColorMode>("language");
  const [hiLang, setHiLang] = useState<string | null>(null);
  const [flying, setFlying] = useState(false);
  const map = useRef<MapHandle>(null);

  const go = useCallback(
    (n: FileNode) => {
      const target = n.isDir ? n : (n.parent ?? atlas.root);
      if (!n.isDir) setSelected(n);
      setFocus(target);
      map.current?.flyTo(target);
    },
    [atlas],
  );

  // Keep the address bar a real, shareable GitHub-shaped link to wherever you are.
  useEffect(() => {
    const ref = tree.ref.split("/");
    const url = selected
      ? repoHref(owner, repo, ["blob", ...ref, ...selected.path.split("/")])
      : focus.path || tree.ref !== info.defaultBranch
        ? repoHref(owner, repo, ["tree", ...ref, ...(focus.path ? focus.path.split("/") : [])])
        : repoHref(owner, repo);
    if (url !== location.pathname) history.replaceState(history.state, "", url);
  }, [focus, selected, owner, repo, tree.ref, info.defaultBranch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") return e.preventDefault(), setFlying(true);
      if (flying || (e.target as HTMLElement).closest("input,textarea")) return;
      if (e.key === "/") return e.preventDefault(), setFlying(true);
      if (e.key === "Escape") {
        if (selected) setSelected(null);
        else if (focus.parent) go(focus.parent);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flying, selected, focus, go]);

  const crumbs = ancestors(focus);
  const topLangs = atlas.stats.languages.slice(0, 6);

  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-coast px-3">
        <nav aria-label="Breadcrumbs" className="flex min-w-0 flex-1 items-center overflow-x-auto text-sm [scrollbar-width:none]">
          {crumbs.map((c, i) => (
            <span key={c.path || "/"} className="flex shrink-0 items-center">
              {i > 0 && <ChevronRight size={14} className="mx-0.5 text-coast" />}
              <button
                onClick={() => go(c)}
                aria-current={c === focus ? "location" : undefined}
                className={`rounded px-1.5 py-0.5 font-mono text-[13px] hover:bg-land-2 ${c === focus ? "text-ink" : "text-muted"}`}
              >
                {c.name}
              </button>
            </span>
          ))}
        </nav>
        <Segmented
          value={view}
          onChange={setView}
          options={[
            ["map", "Map"],
            ["index", "Index"],
          ]}
          label="View"
        />
        {view === "map" && (
          <span className="hidden md:block">
            <Segmented
              value={colorMode}
              onChange={setColorMode}
              options={[
                ["language", "Language"],
                ["elevation", "Depth"],
              ]}
              label="Colour by"
            />
          </span>
        )}
        <button
          onClick={() => setFlying(true)}
          className="flex h-8 items-center gap-2 rounded-md border border-coast px-2.5 text-sm text-muted hover:border-brass/50 hover:text-ink"
        >
          <Search size={14} />
          <span className="hidden sm:inline">Fly to</span>
          <kbd className="hidden rounded bg-land-2 px-1 text-[11px] sm:inline">⌘K</kbd>
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="relative h-[68dvh] shrink-0 lg:h-auto lg:flex-1">
          {view === "map" ? (
            <>
              <MapView
                ref={map}
                atlas={atlas}
                focus={focus}
                selected={selected}
                hiLang={hiLang}
                colorMode={colorMode}
                onFocus={setFocus}
                onOpen={setSelected}
              />
              <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-2 sm:max-w-[calc(100%-220px)]">
                <div className="pointer-events-auto flex gap-1">
                  <MapButton onClick={() => focus.parent && go(focus.parent)} disabled={!focus.parent} label="Up a level (Esc)">
                    <ArrowUp size={15} />
                  </MapButton>
                  <MapButton onClick={() => go(atlas.root)} disabled={focus === atlas.root} label="Whole map">
                    <Maximize2 size={14} />
                  </MapButton>
                </div>
                <div className="pointer-events-auto flex flex-wrap gap-1 rounded-md bg-sea/85 p-1 text-[11px] backdrop-blur-sm">
                  {colorMode === "language" ? (
                    topLangs.map(({ lang }) => (
                      <button
                        key={lang.name}
                        onClick={() => setHiLang(hiLang === lang.name ? null : lang.name)}
                        aria-pressed={hiLang === lang.name}
                        className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-land-2 ${
                          hiLang && hiLang !== lang.name ? "opacity-45" : ""
                        } ${hiLang === lang.name ? "bg-land-2" : ""}`}
                      >
                        <span className="h-2 w-2 rounded-sm" style={{ background: lang.color }} />
                        {lang.name}
                      </button>
                    ))
                  ) : (
                    <span className="flex items-center gap-2 px-1.5 py-0.5 text-muted">
                      Shallow
                      <span className="h-2 w-28 rounded-sm bg-[linear-gradient(90deg,#2e6f6a,#3f8a64,#7ea45a,#b9b362,#d3a05c,#c97c59,#b5655e,#d9d2c5)]" />
                      Deep
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <IndexView root={atlas.root} focus={focus} selected={selected} onOpen={setSelected} onFocus={setFocus} />
          )}
        </main>
        <aside
          className={`border-coast bg-sea lg:w-[400px] lg:min-h-0 lg:border-l xl:w-[460px] ${
            selected ? "fixed inset-0 z-40 lg:static lg:overflow-hidden" : "border-t lg:overflow-auto lg:border-t-0"
          }`}
        >
          {selected ? (
            <SourcePanel key={selected.path} owner={owner} repo={repo} gitRef={tree.ref} file={selected} onClose={() => setSelected(null)} />
          ) : (
            <FieldGuide atlas={atlas} unexplored={tree.unexplored} hiLang={hiLang} onLang={setHiLang} onGo={go} />
          )}
        </aside>
      </div>
      {flying && <FlyTo atlas={atlas} onClose={() => setFlying(false)} onGo={(n) => (setFlying(false), go(n))} />}
    </>
  );
}

function MapButton({ onClick, disabled, label, children }: { onClick: () => void; disabled?: boolean; label: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-md border border-coast bg-sea/85 text-muted backdrop-blur-sm hover:text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}

