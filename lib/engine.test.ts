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
