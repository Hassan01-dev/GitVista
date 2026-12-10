// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRepoInput } from "./parse.ts";
import { buildAtlas, resolvePath } from "./atlas.ts";

test("parses the ways people paste GitHub repos", () => {
  const ok = (s: string, owner: string, repo: string, rest: string[] = []) =>
    assert.deepEqual(parseRepoInput(s), { owner, repo, rest }, s);
  ok("https://github.com/facebook/react", "facebook", "react");
  ok("github.com/facebook/react/", "facebook", "react");
  ok("http://www.github.com/vercel/next.js.git", "vercel", "next.js");
  ok("git@github.com:rails/rails.git", "rails", "rails");
  ok("django/django", "django", "django");
  ok("https://github.com/facebook/react/tree/main/packages/react?x=1#y", "facebook", "react", ["tree", "main", "packages", "react"]);
  ok("https://github.com/a/b/blob/v1.0/src/my%20file.ts", "a", "b", ["blob", "v1.0", "src", "my file.ts"]);
  for (const bad of ["", "react", "https://gitlab.com/a/b", "github.com/-bad/x", "a/.."]) assert.equal(parseRepoInput(bad), null, bad);
});

test("builds a folded, totalled map from a flat tree", () => {
  const a = buildAtlas(
    [
      { path: "src", type: "tree" },
      { path: "src/main", type: "tree" },
      { path: "src/main/java", type: "tree" },
      { path: "src/main/java/App.java", type: "blob", size: 300 },
      { path: "src/main/java/Util.java", type: "blob", size: 100 },
      { path: "README.md", type: "blob", size: 50 },
      { path: "vendor/lib", type: "commit" },
    ],
    "demo",
  );
  assert.equal(a.stats.files, 4);
  assert.equal(a.stats.bytes, 450);
  const chain = a.root.children!.find((c) => c.isDir && c.files === 2)!;
  assert.equal(chain.name, "src/main/java");
  assert.equal(chain.path, "src/main/java");
  assert.equal(resolvePath(a, "src/main"), chain); // folded folders still resolve
  assert.equal(resolvePath(a, "src/main/java/Nope.java"), chain);
  assert.equal(chain.lang.name, "Java");
  assert.equal(a.root.lang.name, "Java");
  assert.equal(a.stats.largestFiles[0].name, "App.java");
});

import { reduceCrew } from "./crew.ts";

test("reduces contributor stats into an aligned, trimmed river", () => {
  const W = 604800;
  const weeks = (cs: number[], lines = false) =>
    cs.map((c, i) => ({ w: 1000 * W + i * W, a: lines ? c * 10 : 0, d: lines ? c : 0, c }));
  const h = reduceCrew([
    { total: 3, author: { login: "b", avatar_url: "", html_url: "" }, weeks: weeks([0, 0, 1, 2]) },
    { total: 5, author: { login: "a", avatar_url: "", html_url: "" }, weeks: weeks([0, 3, 0, 2]) },
    { total: 1, author: null, weeks: weeks([0, 0, 0, 1]) },
    { total: 0, author: { login: "idle", avatar_url: "", html_url: "" }, weeks: weeks([0, 0, 0, 0]) },
  ]);
  assert.deepEqual(h.total, [3, 1, 5]); // leading empty week trimmed
  assert.equal(h.weeks[0], (1000 * W + W) * 1000);
  assert.deepEqual(h.crew.map((m) => m.login), ["a", "b", null]); // idle dropped, sorted by total
  assert.deepEqual(h.crew[0].series, [3, 0, 2]);
  assert.equal(h.crew[1].first, 1);
  assert.equal(h.covered, 9);
  assert.equal(h.additions, null); // big-repo style: no line counts
  assert.deepEqual(reduceCrew([{ total: 2, author: null, weeks: weeks([1, 1], true) }]).additions, [10, 10]);
  assert.equal(reduceCrew([]).weeks.length, 0);
});

import { crewCard, ringCard } from "./cards.ts";

test("cards escape repo text and state what they count", () => {
  const svg = crewCard("a/b", [{ login: '<img a="y">', avatar: null, commits: 3 }], "dark");
  assert.ok(!svg.includes("<img"), "names must be escaped");
  assert.ok(svg.includes("&lt;img a=&quot;y&quot;&gt;"));
  const week = { week: Date.UTC(2026, 0, 4), days: [0, 2, 0, 0, 1, 0, 0], total: 3 };
  const ring = ringCard("a/b", [week], "light");
  assert.ok(ring.includes(">3</text>") && ring.includes("busiest on Mondays"));
  assert.ok(ringCard("a/b", [], "dark").includes("No commits in the last year"));
});

import { shapeProfile } from "./profile.ts";
import { languagesCard, PROFILE_CARDS } from "./cards.ts";

test("shapes a GraphQL profile without inventing or leaking anything", () => {
  const day = (date: string, weekday: number, contributionCount: number) => ({ date, weekday, contributionCount });
  const p = shapeProfile({
    login: "ada", name: "", bio: null, avatarUrl: "x", url: "u", company: null, location: null, websiteUrl: null,
    createdAt: "2015-01-01T00:00:00Z", followers: { totalCount: 1 }, following: { totalCount: 2 },
    repositories: {
      totalCount: 2,
      nodes: [
        { name: "a", description: null, stargazerCount: 5, forkCount: 0, isArchived: false, primaryLanguage: { name: "Go", color: "#0f0" },
          languages: { edges: [{ size: 300, node: { name: "Go", color: "#0f0" } }, { size: 100, node: { name: "Rare", color: null } }] } },
        { name: "b", description: null, stargazerCount: 2, forkCount: 0, isArchived: true, primaryLanguage: null,
          languages: { edges: [{ size: 200, node: { name: "Go", color: "#0f0" } }] } },
      ],
    },
    contributionsCollection: {
      totalCommitContributions: 3, totalPullRequestContributions: 0, totalPullRequestReviewContributions: 0,
      totalIssueContributions: 0, totalRepositoryContributions: 0, restrictedContributionsCount: 0,
      contributionCalendar: { totalContributions: 3, weeks: [{ contributionDays: [day("2026-12-08", 2, 1), day("2026-12-09", 3, 2)] }] },
      commitContributionsByRepository: [
        { repository: { nameWithOwner: "ada/secret", isPrivate: true, stargazerCount: 0, primaryLanguage: null }, contributions: { totalCount: 9 } },
        { repository: { nameWithOwner: "ada/a", isPrivate: false, stargazerCount: 5, primaryLanguage: null }, contributions: { totalCount: 3 } },
      ],
    },
  });
  assert.equal(p.name, null); // empty name falls back to the login on the page
  assert.equal(p.stars, 7);
  assert.deepEqual(p.languages.map((l) => [l.name, l.bytes]), [["Go", 500], ["Rare", 100]]);
  assert.deepEqual(p.calendar[0].days, [0, 0, 1, 2, 0, 0, 0]); // partial week padded, Sunday-first
  assert.equal(p.calendar[0].week, Date.parse("2026-12-06")); // the Sunday before
  assert.deepEqual(p.voyages.map((v) => v.repo), ["ada/a"]); // private repo never named
  for (const render of Object.values(PROFILE_CARDS)) assert.ok(render(p, "dark").startsWith("<svg"));
  // "<1%" must be escaped or the SVG is invalid
  assert.ok(!languagesCard("L", "c", [{ name: "A", color: "#000", bytes: 999 }, { name: "B", color: "#111", bytes: 1 }], "dark").includes("<1%"));
});

import { streaks } from "./cards.ts";

test("streaks count runs of active days, and a quiet today doesn't end the current one", () => {
  const d = (counts: number[]) => counts.map((count, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, count }));
  const s = streaks(d([1, 1, 0, 2, 3, 4, 0, 1, 1, 0]));
  assert.deepEqual([s.longest.len, s.longest.start, s.current, s.active, s.best.count], [3, 3, 2, 7, 4]);
  assert.equal(streaks(d([1, 0, 0])).current, 0);
  assert.equal(streaks([]).longest.len, 0);
});

import { buildGraph, extractImports, loops, byFolder, parseTsPaths, type RepoIndex } from "./imports.ts";

test("import graph: real statements, real files only", () => {
  const files = new Set([
    "src/a.ts", "src/b.tsx", "src/util/index.ts", "src/c.js", "packages/shared/x.js", "packages/shared/package.json",
    "app/__init__.py", "app/models.py", "app/views.py", "app/sub/__init__.py", "app/sub/deep.py",
    "go.mod", "pkg/store/store.go", "pkg/store/store_test.go", "cmd/main.go",
    "lib/gem/core.rb", "lib/gem.rb", "rb/x.rb", "rb/y.rb",
    "src/main/java/com/acme/Foo.java", "src/main/java/com/acme/Bar.java",
    "c/a.c", "c/a.h", "rs/lib.rs", "rs/net.rs", "rs/net/tcp.rs",
  ]);
  const repo: RepoIndex = {
    files,
    packages: new Map([["shared", { dir: "packages/shared" }]]),
    aliases: parseTsPaths('{ // comment\n "compilerOptions": { "paths": { "@/*": ["./src/*"], }, } }', ""),
    goModules: [{ dir: "", module: "example.com/m" }],
  };
  const src = (path: string, text: string) => ({ path, text });
  const g = buildGraph([
    src("src/a.ts", `import b from "./b";\nimport { u } from './util';\nimport type X from "@/c";\nimport React from "react";\n// import gone from "./gone";\nimport s from "shared/x";\nimport missing from "./nope";`),
    src("src/b.tsx", `export * from "./a"; const c = require("./c.js");`),
    src("src/util/index.ts", ""),
    src("src/c.js", ""),
    src("app/views.py", `"""\nimport fake\n"""\nfrom . import models\nfrom .sub import deep\nimport os, app.models as m\nfrom app.sub import thing`),
    src("app/models.py", "from app.sub.deep import thing"),
    src("cmd/main.go", `import (\n  "fmt"\n  "example.com/m/pkg/store"\n)`),
    src("pkg/store/store.go", ""),
    src("rb/x.rb", `require_relative "y"\nrequire "gem/core"\n# require "nothing"\nrequire "json"`),
    src("src/main/java/com/acme/Foo.java", `import com.acme.Bar;\nimport java.util.List;\nimport static com.acme.Bar.helper;`),
    src("c/a.c", `#include "a.h"\n#include <stdio.h>`),
    src("rs/lib.rs", `mod net;\npub mod missing;`),
    src("rs/net.rs", `mod tcp;`),
  ], repo, "");
  const e = new Set(g.edges.map(([a, b]) => `${g.nodes[a]} -> ${g.nodes[b]}`));
  for (const want of [
    "src/a.ts -> src/b.tsx", "src/a.ts -> src/util/index.ts", "src/a.ts -> src/c.js", "src/b.tsx -> src/a.ts", "src/b.tsx -> src/c.js",
    "app/views.py -> app/models.py", "app/views.py -> app/sub/deep.py", "app/models.py -> app/sub/deep.py",
    "cmd/ -> pkg/store/", "rb/x.rb -> rb/y.rb", "src/main/java/com/acme/Foo.java -> src/main/java/com/acme/Bar.java",
    "c/a.c -> c/a.h", "rs/lib.rs -> rs/net.rs", "rs/net.rs -> rs/net/tcp.rs",
  ]) assert.ok(e.has(want), want);
  assert.ok(![...e].some((x) => x.includes("gone")), "commented-out imports add nothing");
  assert.ok(e.has("src/a.ts -> packages/shared/x.js"), "workspace package resolves to its folder");
  const ext = new Map(g.external.map((x) => [x.name, x.files]));
  for (const name of ["react", "os", "fmt", "json", "java.util", "stdio.h"]) assert.ok(ext.has(name), name);
  assert.ok(!ext.has("fake"), "imports inside docstrings are ignored");
  assert.equal(g.unresolved, 2); // ./nope and mod missing
  const f = byFolder(["src/a/x.ts", "src/a/y.ts", "src/b/z.ts", "src/top.ts", "src/go/"], [[0, 1], [0, 2], [1, 2], [3, 0], [2, 4]], "src/");
  assert.deepEqual(f.nodes, ["src/a/", "src/b/", "src/top.ts", "src/go/"]);
  assert.deepEqual(f.edges, [[0, 1], [2, 0], [1, 3]]); // a→a dropped, a→b once
  assert.deepEqual(loops(g.nodes.length, g.edges).map((l) => l.length), [2]); // a.ts <-> b.tsx
  assert.equal(extractImports("x.ts", 'const u = "http://x"; import a from "./a"').length, 1);
});
