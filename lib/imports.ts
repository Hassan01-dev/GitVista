// Import graph from real source: parse import statements, then keep an edge only when the
// target resolves to a file that actually exists in the repo. Everything else is counted,
// never guessed: packages from outside the repo, and in-repo-looking imports we couldn't match.
// Pure (no fetching), so it runs anywhere and is tested in engine.test.ts.

export const PARSEABLE = /\.(?:[cm]?[jt]sx?|py|go|rb|java|kts?|c|cc|cpp|cxx|h|hh|hpp|hxx|rs)$/;
export const SKIP = /(?:^|\/)(?:node_modules|vendor|third_party|dist|build)\/|\.min\.js$|\.d\.ts$/;

export interface RepoIndex {
  files: Set<string>; // every file path in the repo
  packages: Map<string, { dir: string; main?: string }>; // workspace package name → folder ("" = root)
  aliases: { from: string; to: string[] }[]; // tsconfig "paths", e.g. "@/*" → ["src/*"]
  goModules: { dir: string; module: string }[];
}

export interface ImportGraph {
  nodes: string[]; // files in scope (Go: package folders, ending in "/")
  edges: [number, number][]; // importer → imported, both in scope, deduplicated
  external: { name: string; files: number }[]; // outside the repo, by how many files import it
  elsewhere: { path: string; files: number }[]; // repo folders outside the scope, by importing files
  unresolved: number; // relative or in-repo-looking imports that match no file
  parsed: number;
}

const JS_EXT = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
const ext = (p: string) => p.slice(p.lastIndexOf(".") + 1);
const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/") + 1); // "" or "a/b/"

/** "a/b/../c/./d" → "a/c/d"; null if it climbs above the root. */
export function normalize(path: string): string | null {
  const out: string[] = [];
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (!out.length) return null;
      out.pop();
    } else out.push(seg);
  }
  return out.join("/");
}

type Spec = { spec: string; kind: "js" | "py" | "go" | "rb-rel" | "rb" | "jvm" | "c-local" | "c-sys" | "rs-mod"; names?: string[] };

/** Import statements in one file, comments removed first so commented-out code adds nothing. */
export function extractImports(path: string, text: string): Spec[] {
  const out: Spec[] = [];
  const all = (re: RegExp, src: string, f: (m: RegExpExecArray) => void) => {
    for (let m = re.exec(src); m; m = re.exec(src)) f(m);
  };
  const e = ext(path);
  if (/^[cm]?[jt]sx?$/.test(e)) {
    const s = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\"'`])\/\/.*$/gm, "$1");
    const add = (m: RegExpExecArray) => void out.push({ spec: m[1], kind: "js" });
    all(/\bimport\s+(?:type\s+|typeof\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"'\n]+)["']/g, s, add);
    all(/\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+["']([^"'\n]+)["']/g, s, add);
    all(/\b(?:require|import)\s*\(\s*["']([^"'\n]+)["']\s*\)/g, s, add);
  } else if (e === "py") {
    const s = text.replace(/("""|''')[\s\S]*?\1/g, "").replace(/#.*$/gm, "");
    all(/^[ \t]*from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n]+)/gm, s, (m) =>
      out.push({ spec: m[1], kind: "py", names: m[2].replace(/[()\\]/g, "").split(",").map((n) => n.trim().split(/\s+/)[0]).filter(Boolean) }),
    );
    all(/^[ \t]*import[ \t]+([^\n]+)/gm, s, (m) => {
      for (const part of m[1].split(",")) {
        const mod = part.trim().split(/\s+/)[0];
        if (/^[\w.]+$/.test(mod)) out.push({ spec: mod, kind: "py" });
      }
    });
  } else if (e === "go") {
    const s = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    all(/\bimport\s*\(([\s\S]*?)\)/g, s, (m) => all(/"([^"\n]+)"/g, m[1], (q) => void out.push({ spec: q[1], kind: "go" })));
    all(/\bimport\s+(?:[\w.]+\s+)?"([^"\n]+)"/g, s, (m) => void out.push({ spec: m[1], kind: "go" }));
  } else if (e === "rb") {
    const s = text.replace(/^=begin[\s\S]*?^=end/gm, "").replace(/#.*$/gm, "");
    all(/\brequire_relative\s*\(?\s*["']([^"'\n]+)["']/g, s, (m) => void out.push({ spec: m[1], kind: "rb-rel" }));
    all(/\brequire\s*\(?\s*["']([^"'\n]+)["']/g, s, (m) => void out.push({ spec: m[1], kind: "rb" }));
  } else if (e === "java" || e === "kt" || e === "kts") {
    const s = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    all(/^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+)(\.\*)?/gm, s, (m) => {
      if (!m[2]) out.push({ spec: m[1], kind: "jvm" });
    });
  } else if (e === "rs") {
    const s = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    all(/^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?mod[ \t]+(\w+)[ \t]*;/gm, s, (m) => void out.push({ spec: m[1], kind: "rs-mod" }));
  } else {
    const s = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    all(/^[ \t]*#[ \t]*include[ \t]*"([^"\n]+)"/gm, s, (m) => void out.push({ spec: m[1], kind: "c-local" }));
    all(/^[ \t]*#[ \t]*include[ \t]*<([^>\n]+)>/gm, s, (m) => void out.push({ spec: m[1], kind: "c-sys" }));
  }
  return out;
}

/** Index of files by name, for languages that import by a path suffix (Java, C headers). */
function byName(files: Set<string>) {
  const m = new Map<string, string[]>();
  for (const f of files) {
    const n = f.slice(f.lastIndexOf("/") + 1);
    const list = m.get(n);
    if (list) list.push(f);
    else m.set(n, [f]);
  }
  return m;
}

type Target = { file: string } | { external: string } | { unresolved: true } | null; // null: ignore

export function makeResolver(repo: RepoIndex) {
  const { files } = repo;
  const names = byName(files);
  const first = (cands: (string | null)[]) => cands.find((c) => c !== null && files.has(c)) ?? null;
  const jsCandidates = (p: string) => {
    const base = p.replace(/\/$/, "");
    const swapped = /\.(m|c)?jsx?$/.test(base) ? JS_EXT.map((x) => base.replace(/\.(m|c)?jsx?$/, x)) : [];
    return [base, ...JS_EXT.map((x) => base + x), ...swapped, ...JS_EXT.map((x) => `${base}/index${x}`)];
  };
  // When a name could be several files, prefer the one sharing the longest folder prefix with the importer.
  const nearest = (from: string, cands: string[]) => {
    if (cands.length === 1) return cands[0];
    const score = (c: string) => {
      let i = 0;
      while (i < c.length && c[i] === from[i]) i++;
      return c.slice(0, i).lastIndexOf("/");
    };
    const sorted = [...cands].sort((a, b) => score(b) - score(a));
    return score(sorted[0]) > score(sorted[1]) ? sorted[0] : null; // a tie is a guess: refuse
  };
  // Python packages: the folders that hold each top-level package name.
  const pyRoots = new Map<string, string[]>();
  for (const f of files) {
    const m = /^(.*\/)?(\w+)\/__init__\.py$/.exec(f) ?? /^(.*\/)?(?!__init__\.)(\w+)\.py$/.exec(f);
    if (!m) continue;
    const root = m[1] ?? "";
    if (root.split("/").length > 3) continue; // packages live near the top (root, src/, lib/...)
    const list = pyRoots.get(m[2]) ?? [];
    if (!list.includes(root)) list.push(root);
    pyRoots.set(m[2], list);
  }
  const goDirs = new Set([...files].filter((f) => f.endsWith(".go")).map(dirOf));
  const libDirs = [...new Set([...files].filter((f) => f.endsWith(".rb")).map((f) => /^(.*?\blib\/)/.exec(f)?.[1]).filter(Boolean) as string[])];

  return function resolve(from: string, s: Spec): Target[] {
    const dir = dirOf(from);
    switch (s.kind) {
      case "js": {
        if (s.spec.startsWith(".")) {
          const p = normalize(dir + s.spec);
          const f = p === null ? null : first(jsCandidates(p));
          return [f ? { file: f } : { unresolved: true }];
        }
        if (s.spec.startsWith("/")) return [{ unresolved: true }];
        for (const a of repo.aliases) {
          const star = a.from.endsWith("*");
          const prefix = star ? a.from.slice(0, -1) : a.from;
          if (star ? !s.spec.startsWith(prefix) : s.spec !== a.from) continue;
          const tail = star ? s.spec.slice(prefix.length) : "";
          for (const to of a.to) {
            const p = normalize(star ? to.replace("*", tail) : to);
            const f = p === null ? null : first(jsCandidates(p));
            if (f) return [{ file: f }];
          }
          return [{ unresolved: true }];
        }
        const parts = s.spec.split("/");
        const name = s.spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
        const pkg = repo.packages.get(name);
        if (!pkg) return [{ external: name }];
        const rest = s.spec.slice(name.length + 1);
        const root = pkg.dir ? pkg.dir + "/" : "";
        const f = rest
          ? first(jsCandidates(root + rest))
          : first([...(pkg.main ? jsCandidates(normalize(root + pkg.main) ?? "") : []), ...jsCandidates(root + "index"), ...jsCandidates(root + "src/index")]);
        return [f ? { file: f } : { unresolved: true }];
      }
      case "py": {
        const dots = /^\.*/.exec(s.spec)![0].length;
        const mod = s.spec.slice(dots).split(".").filter(Boolean);
        let bases: string[];
        if (dots) {
          let b: string | null = dir;
          for (let i = 1; i < dots && b !== null; i++) b = normalize(b + "..");
          if (b === null) return [{ unresolved: true }];
          bases = [b && !b.endsWith("/") ? b + "/" : b];
        } else {
          const roots = pyRoots.get(mod[0]);
          if (!roots) return [{ external: mod[0] }];
          const r = roots.length === 1 ? roots[0] : nearest(from, roots.map((x) => x + mod[0] + "/"))?.slice(0, -(mod[0].length + 1));
          if (r === undefined || r === null) return [{ unresolved: true }];
          bases = [r];
        }
        const modFile = (parts: string[]) => {
          const p = bases[0] + parts.join("/");
          return first([`${p}.py`, `${p}/__init__.py`]);
        };
        const out: Target[] = [];
        const m = mod.length ? modFile(mod) : first([`${bases[0]}__init__.py`]);
        if (m) out.push({ file: m });
        for (const n of s.names ?? []) {
          if (n === "*") continue;
          const sub = modFile([...mod, n]); // "from pkg import submodule"
          if (sub) out.push({ file: sub });
        }
        return out.length ? out : [{ unresolved: true }];
      }
      case "go": {
        for (const g of repo.goModules) {
          if (s.spec !== g.module && !s.spec.startsWith(g.module + "/")) continue;
          const d = (g.dir ? g.dir + "/" : "") + s.spec.slice(g.module.length + 1);
          const pkgDir = d.replace(/\/$/, "") + "/";
          return [goDirs.has(pkgDir) ? { file: pkgDir } : { unresolved: true }];
        }
        return [{ external: s.spec.split("/").slice(0, s.spec.includes(".") ? 3 : 1).join("/") }];
      }
      case "rb-rel": {
        const p = normalize(dir + s.spec);
        const f = p === null ? null : first([p, p + ".rb"]);
        return [f ? { file: f } : { unresolved: true }];
      }
      case "rb": {
        const hits = libDirs.map((l) => l + s.spec + (s.spec.endsWith(".rb") ? "" : ".rb")).filter((f) => files.has(f));
        if (!hits.length) return [{ external: s.spec.split("/")[0] }];
        const f = nearest(from, hits);
        return [f ? { file: f } : { unresolved: true }];
      }
      case "jvm": {
        const parts = s.spec.split(".");
        for (let k = parts.length; k >= 2; k--) {
          const rel = parts.slice(0, k).join("/");
          for (const x of [".java", ".kt"]) {
            const n = parts[k - 1] + x;
            const hits = (names.get(n) ?? []).filter((f) => f === rel + x || f.endsWith("/" + rel + x));
            if (hits.length) {
              const f = nearest(from, hits);
              return [f ? { file: f } : { unresolved: true }];
            }
          }
          if (k < parts.length - 1) break; // only allow dropping a static member or nested class
        }
        return [{ external: parts.slice(0, 2).join(".") }];
      }
      case "c-local": {
        const local = normalize(dir + s.spec);
        if (local !== null && files.has(local)) return [{ file: local }];
        const n = s.spec.slice(s.spec.lastIndexOf("/") + 1);
        const hits = (names.get(n) ?? []).filter((f) => f === s.spec || f.endsWith("/" + s.spec));
        if (!hits.length) return [{ unresolved: true }];
        const f = nearest(from, hits);
        return [f ? { file: f } : { unresolved: true }];
      }
      case "c-sys": {
        const hits = (names.get(s.spec.slice(s.spec.lastIndexOf("/") + 1)) ?? []).filter((f) => f.endsWith("/" + s.spec) || f === s.spec);
        if (hits.length === 1) return [{ file: hits[0] }]; // a repo header included with <...>
        return [{ external: s.spec.split("/")[0] }];
      }
      case "rs-mod": {
        const base = from.slice(from.lastIndexOf("/") + 1);
        const here = /^(mod|lib|main)\.rs$/.test(base) ? dir : `${dir}${base.slice(0, -3)}/`;
        const f = first([`${here}${s.spec}.rs`, `${here}${s.spec}/mod.rs`]);
        return [f ? { file: f } : { unresolved: true }];
      }
    }
  };
}

/** Go files are grouped by package (their folder); everything else is a node per file. */
export const nodeOf = (path: string) => (path.endsWith(".go") ? dirOf(path) : path);

export function buildGraph(sources: { path: string; text: string }[], repo: RepoIndex, scope: string): ImportGraph {
  const resolve = makeResolver(repo);
  const prefix = scope ? scope.replace(/\/$/, "") + "/" : "";
  const inScope = (p: string) => p.startsWith(prefix);
  const index = new Map<string, number>();
  const nodes: string[] = [];
  const id = (p: string) => {
    let i = index.get(p);
    if (i === undefined) {
      i = nodes.push(p) - 1;
      index.set(p, i);
    }
    return i;
  };
  for (const s of sources) id(nodeOf(s.path));

  const edges = new Set<string>();
  const external = new Map<string, Set<string>>();
  const elsewhere = new Map<string, Set<string>>();
  let unresolved = 0;
  for (const src of sources) {
    const from = nodeOf(src.path);
    for (const spec of extractImports(src.path, src.text)) {
      for (const t of resolve(src.path, spec)) {
        if (!t) continue;
        if ("unresolved" in t) unresolved++;
        else if ("external" in t) (external.get(t.external) ?? external.set(t.external, new Set()).get(t.external)!).add(from);
        else {
          const to = nodeOf(t.file);
          if (to === from) continue;
          if (inScope(to)) edges.add(`${index.get(from)}>${id(to)}`); // real file, even if not parsed (e.g. .json)
          else if (!inScope(to)) {
            // grouped by the folder at the scope's own depth, e.g. packages/shared for scope packages/react
            const top = to.split("/").slice(0, prefix.split("/").length - 1).join("/") || to;
            (elsewhere.get(top) ?? elsewhere.set(top, new Set()).get(top)!).add(from);
          }
        }
      }
    }
  }
  const count = (m: Map<string, Set<string>>) => [...m].map(([k, v]) => [k, v.size] as const).sort((a, b) => b[1] - a[1]);
  return {
    nodes,
    edges: [...edges].map((e) => e.split(">").map(Number) as [number, number]),
    external: count(external).map(([name, files]) => ({ name, files })),
    elsewhere: count(elsewhere).map(([path, files]) => ({ path, files })),
    unresolved,
    parsed: sources.length,
  };
}

/**
 * The same routes between folders instead of files: each file joins its own folder (files at the
 * scope's top level stay as they are), routes inside one folder are dropped, the rest deduplicated.
 */
export function byFolder(nodes: string[], edges: [number, number][], prefix: string): { nodes: string[]; edges: [number, number][] } {
  const group = (n: string) => (n.endsWith("/") || dirOf(n) === prefix ? n : dirOf(n));
  const out: string[] = [];
  const index = new Map<string, number>();
  const map = nodes.map((n) => {
    const g = group(n);
    if (!index.has(g)) index.set(g, out.push(g) - 1);
    return index.get(g)!;
  });
  const seen = new Set<string>();
  const folded: [number, number][] = [];
  for (const [a, b] of edges) {
    const e: [number, number] = [map[a], map[b]];
    if (e[0] !== e[1] && !seen.has(`${e[0]}>${e[1]}`)) {
      seen.add(`${e[0]}>${e[1]}`);
      folded.push(e);
    }
  }
  return { nodes: out, edges: folded };
}

/** Groups of files that import each other in a loop (strongly connected components, size ≥ 2). */
export function loops(n: number, edges: [number, number][]): number[][] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) adj[a].push(b);
  let i = 0;
  const idx = new Array<number>(n).fill(-1), low = new Array<number>(n).fill(0), on = new Array<boolean>(n).fill(false);
  const stack: number[] = [], out: number[][] = [];
  // Iterative Tarjan: big graphs would overflow the call stack.
  for (let s = 0; s < n; s++) {
    if (idx[s] !== -1) continue;
    const work: [number, number][] = [[s, 0]];
    while (work.length) {
      const top = work[work.length - 1];
      const [v, k] = top;
      if (k === 0) {
        idx[v] = low[v] = i++;
        stack.push(v);
        on[v] = true;
      }
      if (k < adj[v].length) {
        top[1]++;
        const w = adj[v][k];
        if (idx[w] === -1) work.push([w, 0]);
        else if (on[w]) low[v] = Math.min(low[v], idx[w]);
        continue;
      }
      work.pop();
      if (work.length) low[work[work.length - 1][0]] = Math.min(low[work[work.length - 1][0]], low[v]);
      if (low[v] === idx[v]) {
        const comp: number[] = [];
        let w: number;
        do {
          w = stack.pop()!;
          on[w] = false;
          comp.push(w);
        } while (w !== v);
        if (comp.length > 1) out.push(comp);
      }
    }
  }
  return out.sort((a, b) => b.length - a.length);
}

/** tsconfig/jsconfig "paths" (comments and trailing commas allowed, as tsc allows them). */
export function parseTsPaths(text: string, dir: string): RepoIndex["aliases"] {
  try {
    const json = JSON.parse(text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"])\/\/.*$/gm, "$1").replace(/,(\s*[}\]])/g, "$1"));
    const o = json.compilerOptions ?? {};
    const base = normalize(dir + (o.baseUrl ?? ".")) ?? "";
    return Object.entries((o.paths ?? {}) as Record<string, string[]>).map(([from, to]) => ({
      from,
      to: to.map((t) => (base ? base + "/" : "") + t.replace(/^\.\//, "")),
    }));
  } catch {
    return [];
  }
}
