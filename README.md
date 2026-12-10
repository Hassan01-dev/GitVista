# GitVista

Swap `github.com` for `gitvista.com` in any GitHub link and the repository opens as a map.

```
github.com/facebook/react/tree/main/packages   →   gitvista.com/facebook/react/tree/main/packages
```

<a href="https://gitvista.com/Hassan01-dev/GitVista"><picture>
  <source media="(prefers-color-scheme: light)" srcset="https://gitvista.com/api/card/Hassan01-dev/GitVista/overview.svg?theme=light">
  <img alt="GitVista overview card for this repository" src="https://gitvista.com/api/card/Hassan01-dev/GitVista/overview.svg">
</picture></a>

<a href="https://gitvista.com/Hassan01-dev/GitVista"><picture>
  <source media="(prefers-color-scheme: light)" srcset="https://gitvista.com/api/card/Hassan01-dev/GitVista/tides.svg?theme=light">
  <img alt="Commits per month in this repository" src="https://gitvista.com/api/card/Hassan01-dev/GitVista/tides.svg">
</picture></a> <a href="https://gitvista.com/Hassan01-dev/GitVista"><picture>
  <source media="(prefers-color-scheme: light)" srcset="https://gitvista.com/api/card/Hassan01-dev/GitVista/languages.svg?theme=light">
  <img alt="Languages in this repository" src="https://gitvista.com/api/card/Hassan01-dev/GitVista/languages.svg">
</picture></a>

These cards are GitVista's own README widgets, drawn live for this repository. Every repo and profile page has an **Add to README** button that gives you the same snippet:

```html
<a href="https://gitvista.com/OWNER/REPO"><picture>
  <source media="(prefers-color-scheme: light)" srcset="https://gitvista.com/api/card/OWNER/REPO/overview.svg?theme=light">
  <img alt="OWNER/REPO on GitVista" src="https://gitvista.com/api/card/OWNER/REPO/overview.svg">
</picture></a>
```

## Any GitHub link works

Replace the host and keep the rest of the path:

| GitHub | GitVista |
| --- | --- |
| `github.com/{user}` (also `?tab=…`, `/orgs/{org}/…`) | the profile page |
| `github.com/{o}/{r}`, `/tree/{branch}/{path}`, `/blob/{branch}/{file}` | Atlas, opened on that branch, folder or file (branch names with `/` work) |
| `/blame/…`, `/raw/…`, `/edit/…` | redirected to the same file in Atlas |
| `/commits`, `/commits/{branch}`, `/commit/{sha}` | Logbook |
| `/pulls`, `/issues`, `/pull/12/files`, `/actions`, `/releases`, anything else | redirected (308) to the repo |

Links shared on social sites and chat apps unfurl with an Open Graph image of the repo (stars, forks, open issues and PRs, languages) or the person (avatar, contributions, stars, followers, languages), from `/api/og/{owner}[/{repo}]`. Same single GraphQL request as the overview card, CDN-cached for hours.

## Atlas (live)

Atlas draws a repository as a zoomable map on a single `<canvas>`:

- Folders are regions with borders, files are plots. Area is proportional to bytes.
- Colour by **Language** (Linguist-style colours) or **Depth** (hypsometric tints: deep nesting climbs toward "snow").
- Folder names are lettered across their regions and retreat into a header band once their sub-regions are big enough to carry names of their own. File names appear when there's room.
- Click a region to fly one level deeper. Click a readable file to open its source. `Esc` goes up a level.
- `⌘K` or `/` opens **Fly to**: type any part of a path and press Enter.
- The minimap and scale square (how many bytes a 12 px square holds at this zoom) sit bottom right.
- The **Index** view is the same tree as a virtualised folder list.
- The **Field guide** sidebar shows files, folders, total size, language share (click to highlight), landmarks (largest file, deepest file, busiest folder), largest regions, largest files and file types.
- The address bar always holds a GitHub-shaped deep link (`/tree/<ref>/<path>` or `/blob/<ref>/<path>`) to what you're looking at.

## Logbook (live)

The project's history, at `/owner/repo/commits` (also `/commits/<ref>` and `/commit/<sha>`, like GitHub):

- **The river**: a streamgraph of every week since the first commit. Each of the 10 most active people is a stream with their name lettered along it, and everyone else shares one grey stream. Group by weeks or months. Drag across it to pick a date range; click a stream to follow one person. The busiest week or month is flagged in brass.
- **The tide** (repos under 10k commits): lines added rise above a waterline, lines removed sink below it.
- **The year ring**: the last 52 weeks as a compass dial, one spoke per week and one ring per weekday. Click a spoke to read that week.
- **The log**: commits grouped by day, 100 at a time with "Load older", filtered on GitHub's side by person and date range.
- **An entry**: opening a commit shows its message, author and committer, +/− lines and changed files. Each file opens in Atlas *as the repo was at that commit*.
- **Sidebar**: commit count, first recorded week, busiest week, the crew (top 10 with lifetime sparklines and share of commits), people whose first commit was in the last year, and an opt-in "Hot spots" survey of the files and folders the newest 20 commits touched.

## README cards

The **Add to README** button in every repo and profile header lists every card, with snippets as README html (follows the reader's theme), Markdown, or a bare image URL for websites. The year ring, crew and languages widgets also have their own **Copy for README** button. Repo cards:

| Card | URL | Data |
| --- | --- | --- |
| Overview | `/api/card/{owner}/{repo}/overview.svg` | one GraphQL request: stars, forks, open issues and PRs, languages, licence |
| Year ring | `/api/card/{owner}/{repo}/ring.svg` | `stats/commit_activity` |
| Tides | `/api/card/{owner}/{repo}/tides.svg` | `stats/commit_activity`, summed per month |
| Heatmap | `/api/card/{owner}/{repo}/heatmap.svg` | `stats/commit_activity` |
| Week rhythm | `/api/card/{owner}/{repo}/rhythm.svg` | `stats/commit_activity` (same request as the ring) |
| Crew | `/api/card/{owner}/{repo}/crew.svg` | `contributors?per_page=10`, avatars inlined |
| Languages | `/api/card/{owner}/{repo}/languages.svg` | one GraphQL request (GitHub's language count) |

Add `?theme=light` for the light version. The copied snippet uses `<picture>` so it follows the reader's GitHub theme. Cards are plain SVG drawn on the server (fonts fall back to system ones, avatars are embedded, nothing runs), and they are CDN-cached for 4 hours, so a busy README costs a few API calls, not one per view. If GitHub can't supply the data, the card says why instead of showing a broken image.

## Profiles (live)

Paste a username or profile link (or go to `/username`) for a person's page: their header stats and six charts, each one also a README card.

| Card | What it shows |
| --- | --- |
| Overview (`overview`) | headline numbers (contributions, stars, followers, repos, longest streak, top language) with the avatar embedded |
| Tides (`tides`) | contributions per month, last 12 months |
| Year at a glance (`ring`) | the last 12 months of contributions as a dial |
| Contribution compass (`compass`) | commits, pull requests, code reviews and issues as the four points of a compass, with private contributions noted but not itemised |
| Contribution calendar (`heatmap`) | the same year as a grid |
| Archipelago (`islands`) | their 30 most-starred repos as islands, area = stars, colour = language; each opens in Atlas |
| Languages (`languages`) | code size by language, summed over their (up to 100 most-starred) public repos |
| Voyages (`voyages`) | the public repos they committed to in the last year. Private repos are never named |
| Streaks (`streaks`) | longest and current runs of active days, active days, best day, and the year as a strip |
| Week rhythm (`rhythm`) | contributions by weekday as a wind rose |
| Ports of call (`ports`) | other people's public repos they opened pull requests to this year |

Card URLs: `/api/profile-card/{username}/{card}.svg`, with `?theme=light` for light. All of it comes from **one GitHub GraphQL request** (1 point of 5,000/hour), so profiles need `GITHUB_TOKEN`. Pages are cached for an hour per person and cards for 4 hours on the CDN. Organizations get a short notice instead (their charts are their repos).

## Imports (live)

`/{owner}/{repo}/imports?in={folder}`. Reads up to 800 source files straight from `raw.githubusercontent.com` (no API quota) and parses real import statements: JS/TS (with workspace package names and tsconfig `paths`), Python, Go (per package, via `go.mod`), Ruby `require`, Java/Kotlin, C/C++ `#include`, Rust `mod`. An edge is drawn only when the target file exists in the tree; outside packages and unmatched imports are counted, never guessed. Bigger repos get a folder chooser. The map is hierarchical edge bundling; the sidebar lists the most imported files, heaviest importers, import loops, outside packages and other folders imported. Ruby `autoload` is not followed, so Rails looks sparse.

## Crew (live)

`/{owner}/{repo}/crew?in={folder}`. One server-side GraphQL request (`/api/crew`, 1 point, CDN-cached an hour) asks for the authors of the last 100 non-merge commits touching each of up to 20 folders. A treemap sized by bytes, tinted by each folder's leading author; click a person to see their share everywhere, click a folder for its crew and "bus factor" (people needed to cover half its recent commits). Needs `GITHUB_TOKEN`.

## How data is fetched

Everything comes from GitHub at view time. Nothing is invented or stored.

| What | Where | Cost |
| --- | --- | --- |
| Repo metadata | `GET /repos/{o}/{r}` | 1 API request |
| Every path and size | `GET /repos/{o}/{r}/git/trees/{ref}?recursive=1` | 1 API request |
| Trees GitHub truncates (e.g. Linux) | folder-by-folder walk | ≤ 24 extra requests; leftovers are reported as "unsurveyed" |
| File source | `raw.githubusercontent.com` | 0 API requests, fetched only when you open a file |
| Logbook: commit count | `commits?per_page=1`, read the `Link` header | 1 |
| Logbook: the log | `commits?sha=&author=&since=&until=` | 1 per 100 commits |
| Logbook: year ring | `stats/commit_activity` | 1 |
| Logbook: river | `stats/contributors` (top 500 people, all time) | 1; parsed in a Web Worker |
| Logbook: one commit | `commits/{sha}` | 1, only when opened |

Requests go **from the browser straight to GitHub**, so each visitor uses their own anonymous quota (60 requests/hour per IP) and the Worker does almost no work. Responses are shared in memory per page session (switching views never refetches), and the browser's HTTP cache honours GitHub's `ETag`/`max-age`.

**The one server route, `/api/gh/...`,** forwards only the read-only GitHub endpoints above and streams the bytes through unparsed (within the Workers free-plan CPU limit). It is used in two cases:
- **A visitor's 60/hour runs out.** The request is retried here, where `GITHUB_TOKEN` gives 5,000/hour shared by everyone. Only when both are spent does the visitor see the "limit used up" message.
- **Contributor stats for repos with 10,000+ commits.** These are tens of megabytes (51 MB for Rails), and GitHub stalls on them when the client accepts brotli/zstd or sends an `Origin` header, which every browser does. The server asks for gzip instead.

GitHub's statistics have limits, and the UI states them where they apply: they cover the top 500 contributors on the default branch, and they have no line counts for 10k+ commit repos.

Tested against facebook/react (7.3k files), rails/rails (5k), django/django (7.1k), vercel/next.js (36k) and torvalds/linux (97k, truncated → sectional walk).

## Develop

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # URL parsing, atlas building, contributor stats, cards, profile shaping
npm run lint
```

## Deploy to Cloudflare Workers (free plan)

Uses the [OpenNext Cloudflare adapter](https://opennext.js.org/cloudflare). No bindings, databases or secrets are required.

```bash
npx wrangler login
npm run preview    # build and run in the local Workers runtime
npm run deploy     # build and deploy to <name>.<subdomain>.workers.dev
```

Configuration lives in `wrangler.jsonc` (worker name, compatibility flags) and `open-next.config.ts`. The current bundle is about 2.7 MiB gzipped, under the free plan's 3 MiB limit.

### Environment variables

| Name | Required | Used for |
| --- | --- | --- |
| `GITHUB_TOKEN` | Recommended (required for profiles) | Profiles (GitHub's GraphQL API has no anonymous access), README cards, and the `/api/gh` fallback: 5,000 requests/hour once a visitor's own 60 run out, and the River for 10k+ commit repos. Without it, the server only has its own anonymous 60/hour. A fine-grained token with "Public repositories (read-only)" and no permissions is enough. |

| `NEXT_PUBLIC_SITE_URL` | No | Absolute base for Open Graph images, `sitemap.xml` and `robots.txt`. Defaults to `https://gitvista.com`. |

Requests start in the visitor's browser with their own quota. Set the token with `npx wrangler secret put GITHUB_TOKEN`, or in `.dev.vars` / `.env.local` locally. It is never sent to the browser.

## Layout

```
app/                         routes: home + /[owner]/[repo]/[[...rest]]
components/atlas/AtlasLens.tsx Atlas loading, page state, URL sync
components/atlas/MapView.tsx canvas treemap, zoom/fly, labels, minimap, hit testing
components/atlas/*           IndexView, FieldGuide, SourcePanel, FlyTo
components/logbook/*         Logbook page, River, YearRing, CommitLog, CommitPanel, LogSidebar
components/RepoFrame.tsx     shared header + repo metadata for every lens (fetched once)
app/api/gh/[...path]         allowlisted GitHub pass-through (quota fallback, big stats)
app/api/card/...             repo README cards as SVG; drawing lives in lib/cards.ts
app/api/profile-card/...     people README cards (same renderers)
app/api/og/[[...path]]       Open Graph images (next/og)
app/llms.txt, sitemap.ts, robots.ts  what AI assistants and search engines read (llms.txt lists every card URL)
next.config.ts               redirects for GitHub pages without a lens
app/[owner]/page.tsx         profile page (server-rendered, cached an hour)
lib/profile.ts               one GraphQL request → Profile
lib/gh-server.ts             server-side GitHub fetch + GraphQL with the token
lib/history.ts               commits, counts, stats (202 polling), commit details
lib/crew.ts                  contributor-stats reducer (runs in lib/crew.worker.ts)
lib/github.ts                GitHub fetches, retries, rate-limit errors, dedup, truncation fallback
lib/atlas.ts                 flat tree → folded hierarchy + statistics
lib/languages.ts             extension → language + colour
lib/parse.ts                 any pasted GitHub URL → owner/repo/rest
```
