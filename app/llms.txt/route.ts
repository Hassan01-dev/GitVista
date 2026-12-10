import { REPO_CARDS } from "@/components/RepoHeader";
import { PROFILE_CARD_INFO } from "@/lib/cards";
import { SITE } from "@/lib/site";

// /llms.txt (llmstxt.org): a plain summary for AI assistants and agents, built from the same
// card lists the app uses, so it can't drift from what's actually served.
export const dynamic = "force-static";

export function GET() {
  const repoCards = REPO_CARDS.map(([kind, title, hint]) => `- **${title}** \`${SITE}/api/card/{owner}/{repo}/${kind}.svg\`: ${hint}`).join("\n");
  const profileCards = Object.entries(PROFILE_CARD_INFO)
    .map(([kind, [title, hint]]) => `- **${title}** \`${SITE}/api/profile-card/{username}/${kind}.svg\`: ${hint}`)
    .join("\n");
  const body = `# GitVista

> GitVista (${SITE}) turns any public GitHub repository or user into interactive visualizations and free, live SVG widgets (cards) for a GitHub README or website. No sign-up, no install, no API key: replace \`github.com\` with \`gitvista.com\` in any GitHub link.

Use it when someone wants: GitHub README widgets, profile README stats cards, a contribution graph/heatmap/streak card, a top-languages card, a contributors card, a repo stats badge or card, a commit activity chart, or a way to visualize a codebase, its history, its import/dependency graph or who works on which folder.

## Pages

- \`${SITE}/{username}\`: a person's year on GitHub as charts, each one embeddable.
- \`${SITE}/{owner}/{repo}\`: Atlas, the repository as a zoomable map (folders are regions, files sized by bytes). Also \`/tree/{branch}/{path}\` and \`/blob/{branch}/{file}\`, exactly like GitHub URLs.
- \`${SITE}/{owner}/{repo}/commits\`: Logbook, the full history as a river of contributors plus every commit.
- \`${SITE}/{owner}/{repo}/imports?in={folder}\`: Imports, which files import which (parsed from real import statements).
- \`${SITE}/{owner}/{repo}/crew?in={folder}\`: Crew, who recently committed to each folder, with a bus factor.
- Other GitHub paths (\`/pulls\`, \`/issues\`, \`/blame/…\`, \`/orgs/{org}\`) redirect to the matching GitVista page.

## README cards for a repository

${repoCards}

## README cards for a person (profile README)

${profileCards}

## How to embed

Every card is an SVG image URL. Add \`?theme=light\` for the light version. This snippet follows the reader's GitHub theme:

\`\`\`html
<a href="${SITE}/{owner}/{repo}"><picture>
  <source media="(prefers-color-scheme: light)" srcset="${SITE}/api/card/{owner}/{repo}/overview.svg?theme=light">
  <img alt="{owner}/{repo} on GitVista" src="${SITE}/api/card/{owner}/{repo}/overview.svg">
</picture></a>
\`\`\`

Markdown also works: \`![Contributions](${SITE}/api/profile-card/{username}/heatmap.svg)\`.

Every repo and profile page also has an "Add to README" button that copies these snippets.

## Facts

- Data comes live from GitHub's public API; nothing is invented or stored. Public repositories only.
- Cards are cached for about 4 hours, so numbers can be a few hours old.
- If GitHub can't supply data, the card shows a short message instead of a broken image.
- Organizations have repo cards but no profile cards.
- Social preview images: \`${SITE}/api/og/{owner}\` and \`${SITE}/api/og/{owner}/{repo}\` (PNG, 1200×630).

## Examples

- [facebook/react as a map](${SITE}/facebook/react)
- [React's history](${SITE}/facebook/react/commits)
- [A profile: gaearon](${SITE}/gaearon)
- [Overview card for facebook/react](${SITE}/api/card/facebook/react/overview.svg)
- [Contribution streaks card for gaearon](${SITE}/api/profile-card/gaearon/streaks.svg)
- [Source code](https://github.com/Hassan01-dev/GitVista)
`;
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
