import type { TreeEntry } from "./github.ts";
import { extOf, langOf, OTHER, SUBMODULE, type Lang } from "./languages.ts";

export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number; // bytes (folders: sum of contents)
  ext: string;
  lang: Lang; // files: own language; folders: the language with the most bytes inside
  files: number;
  dirs: number;
  depth: number;
  submodule?: boolean;
  parent?: FileNode;
  children?: FileNode[];
}

export interface Atlas {
  root: FileNode;
  /** Every real path, including folders folded into a compact chain like "src/main/java". */
  byPath: Map<string, FileNode>;
  stats: AtlasStats;
}

export interface AtlasStats {
  files: number;
  folders: number;
  bytes: number;
  languages: { lang: Lang; bytes: number; files: number }[];
  extensions: { ext: string; files: number }[];
  largestFiles: FileNode[];
  largestFolders: FileNode[];
  deepestFile: FileNode | null;
  busiestFolder: FileNode | null;
}

// Building the atlas for a 100k-path tree takes a moment: do it once per tree per session,
// shared by every lens.
const cache = new WeakMap<object, Atlas>();
export function atlasOf(tree: { entries: TreeEntry[] }, repoName: string): Atlas {
  let a = cache.get(tree);
  if (!a) cache.set(tree, (a = buildAtlas(tree.entries, repoName)));
  return a;
}

export function buildAtlas(entries: TreeEntry[], repoName: string): Atlas {
  const mk = (name: string, path: string, isDir: boolean): FileNode => ({
    name, path, isDir, size: 0, ext: "", lang: OTHER, files: 0, dirs: 0, depth: 0,
    ...(isDir ? { children: [] } : {}),
  });
  const root = mk(repoName, "", true);
  const dirs = new Map<string, FileNode>([["", root]]);
  const dir = (path: string): FileNode => {
    let d = dirs.get(path);
    if (d) return d;
    const i = path.lastIndexOf("/");
    d = mk(path.slice(i + 1), path, true);
    dir(i < 0 ? "" : path.slice(0, i)).children!.push(d);
    dirs.set(path, d);
    return d;
  };

  const allFiles: FileNode[] = [];
  for (const e of entries) {
    if (e.type === "tree") {
      dir(e.path);
      continue;
    }
    const i = e.path.lastIndexOf("/");
    const f = mk(e.path.slice(i + 1), e.path, false);
    f.size = e.size ?? 0;
    f.ext = extOf(f.name);
    f.lang = e.type === "commit" ? SUBMODULE : langOf(f.name);
    f.submodule = e.type === "commit";
    dir(i < 0 ? "" : e.path.slice(0, i)).children!.push(f);
    allFiles.push(f);
  }

  const langByName = new Map(allFiles.map((f) => [f.lang.name, f.lang]));
  const byPath = new Map<string, FileNode>();
  const langTotals = new Map<string, { lang: Lang; bytes: number; files: number }>();
  const allDirs: FileNode[] = [];

  // Fold single-folder chains (src/main/java/org/x) into one region so labels don't stack,
  // then total sizes bottom-up.
  const finish = (n: FileNode, depth: number, aliases: string[]): Map<string, number> => {
    while (n !== root && n.children!.length === 1 && n.children![0].isDir) {
      aliases.push(n.path);
      const only = n.children![0];
      only.name = `${n.name}/${only.name}`;
      n = Object.assign(n, { ...only, name: only.name });
    }
    n.depth = depth;
    for (const a of aliases) byPath.set(a, n);
    byPath.set(n.path, n);
    if (n !== root) allDirs.push(n);
    const bytesByLang = new Map<string, number>();
    for (const c of n.children!) {
      c.parent = n;
      if (c.isDir) {
        const sub = finish(c, depth + 1, []);
        n.size += c.size;
        n.files += c.files;
        n.dirs += c.dirs + 1;
        for (const [k, v] of sub) bytesByLang.set(k, (bytesByLang.get(k) ?? 0) + v);
      } else {
        c.depth = depth + 1;
        byPath.set(c.path, c);
        n.size += c.size;
        n.files += 1;
        bytesByLang.set(c.lang.name, (bytesByLang.get(c.lang.name) ?? 0) + c.size);
      }
    }
    let best = "", bestBytes = -1;
    for (const [k, v] of bytesByLang) {
      if (v > bestBytes) {
        best = k;
        bestBytes = v;
      }
    }
    n.lang = langByName.get(best) ?? OTHER;
    n.children!.sort((a, b) => b.size - a.size);
    return bytesByLang;
  };
  finish(root, 0, []);

  for (const f of allFiles) {
    const t = langTotals.get(f.lang.name) ?? { lang: f.lang, bytes: 0, files: 0 };
    t.bytes += f.size;
    t.files += 1;
    langTotals.set(f.lang.name, t);
  }
  const extCount = new Map<string, number>();
  for (const f of allFiles) extCount.set(f.ext || "(none)", (extCount.get(f.ext || "(none)") ?? 0) + 1);

  const top = <T,>(xs: T[], by: (x: T) => number, n: number) =>
    [...xs].sort((a, b) => by(b) - by(a)).slice(0, n);

  return {
    root,
    byPath,
    stats: {
      files: allFiles.length,
      folders: dirs.size - 1,
      bytes: root.size,
      languages: top([...langTotals.values()], (l) => l.bytes, 99),
      extensions: top([...extCount], ([, n]) => n, 10).map(([ext, files]) => ({ ext, files })),
      largestFiles: top(allFiles, (f) => f.size, 8),
      // Skip wrapper folders (one sub-folder holds ≥75% of them) so the list isn't one chain repeated.
      largestFolders: top(
        allDirs.filter((d) => !d.children!.some((c) => c.isDir && c.size >= d.size * 0.75)),
        (d) => d.size,
        8,
      ),
      deepestFile: top(allFiles, (f) => f.path.split("/").length, 1)[0] ?? null,
      busiestFolder: top(allDirs, (d) => d.children!.length, 1)[0] ?? null,
    },
  };
}

/** Nearest node for a path: exact match, otherwise the closest existing ancestor. */
export function resolvePath(atlas: Atlas, path: string): FileNode {
  let p = path.replace(/^\/+|\/+$/g, "");
  while (p) {
    const n = atlas.byPath.get(p);
    if (n) return n;
    p = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
  }
  return atlas.root;
}

export function ancestors(n: FileNode): FileNode[] {
  const out: FileNode[] = [];
  for (let p: FileNode | undefined = n; p; p = p.parent) out.unshift(p);
  return out;
}
