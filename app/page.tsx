import Link from "next/link";
import { SITE } from "@/lib/site";
import { Brand } from "@/components/Brand";
import { RepoInput } from "@/components/RepoInput";

const EXAMPLES = ["facebook/react", "vercel/next.js", "rails/rails", "django/django", "torvalds/linux", "gaearon"];

const STEPS = [
  ["Paste a link", "Any GitHub URL works: a profile, a repo, a branch, a folder, even a single file. Or just a username."],
  ["We read the tree", "Two requests to GitHub fetch every path and size. Nothing is stored on our side."],
  ["Fly around", "Folders become regions, files become plots sized by their bytes. Zoom until names appear."],
];

// What search engines and AI assistants read about the site (schema.org).
const JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "GitVista",
  url: SITE,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any (web browser)",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  description:
    "Free GitHub README widgets (repo stats, contribution heatmap, streaks, languages, contributors) and interactive visualizations of any public repository: a code map, commit history, import graph and who works where.",
  featureList: ["GitHub README stats cards", "Profile README widgets", "Contribution heatmap and streaks", "Repository code map", "Commit history river", "Import graph", "Code ownership by folder"],
}).replace(/</g, "\\u003c");

const LENSES = [
  ["Atlas", "The whole repository as a zoomable map, coloured by language.", true],
  ["Logbook", "The whole history as a river of contributors, plus every commit in order.", true],
  ["Profiles", "Paste a username for their year, their repos as islands, their languages and more.", true],
  ["Import graph", "Which files depend on which, parsed from real import statements.", true],
  ["Crew", "Who works where, from the folders their recent commits touch.", true],
] as const;

export default function Home() {
  return (
    <div className="graticule flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <Brand />
        <a href="https://docs.github.com/rest" className="text-sm text-muted hover:text-ink">
          Built on the GitHub API
        </a>
      </header>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON_LD }} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6">
        <section className="pt-[12vh] pb-20">
          <h1 className="font-serif text-5xl leading-[1.05] tracking-tight sm:text-6xl">
            See inside any codebase.
          </h1>

          <p className="mt-6 font-mono text-[15px] text-muted" aria-label="github.com/facebook/react becomes gitvista.com/facebook/react">
            <span className="text-ink">git</span>
            <span className="swap-out">hub</span>
            <span className="swap-in text-brass">vista</span>
            <span className="text-ink">.com/facebook/react</span>
          </p>

          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            Type a username or owner/repository, or paste any GitHub link. A repository becomes a map you can fly over
            and a history you can read. A username becomes a profile of charts you can drop into a README.
          </p>

          <div className="mt-9 max-w-2xl">
            <RepoInput />
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="mr-1 text-muted">Try</span>
              {EXAMPLES.map((r) => (
                <Link
                  key={r}
                  href={`/${r}`}
                  className="rounded-md border border-coast px-2.5 py-1 font-mono text-[13px] text-ink/85 hover:border-brass/50 hover:text-ink"
                >
                  {r}
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="grid gap-10 border-t border-coast/70 py-14 md:grid-cols-[1fr_1.1fr]">
          <div>
            <h2 className="font-serif text-2xl">How a map gets made</h2>
            <ol className="mt-6 space-y-5">
              {STEPS.map(([title, body], i) => (
                <li key={title} className="flex gap-4">
                  <span className="mt-0.5 font-mono text-sm text-brass">{i + 1}</span>
                  <div>
                    <p className="font-medium">{title}</p>
                    <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h2 className="font-serif text-2xl">Lenses</h2>
            <ul className="mt-6 divide-y divide-coast/70 border-y border-coast/70">
              {LENSES.map(([name, body, live]) => (
                <li key={name} className="flex items-baseline justify-between gap-6 py-3.5">
                  <div>
                    <p className={live ? "font-medium" : "font-medium text-ink/60"}>{name}</p>
                    <p className="mt-0.5 text-sm text-muted">{body}</p>
                  </div>
                  <span className={`shrink-0 text-xs ${live ? "text-tide" : "text-muted/70"}`}>
                    {live ? "Live" : "Charting next"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap justify-between gap-3 px-6 py-8 text-sm text-muted">
        <span>GitVista reads public repositories only. Nothing you open is stored.</span>
        <span>Free and open source.</span>
      </footer>
    </div>
  );
}
