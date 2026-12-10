import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Every public repo and person is a page, so only the front door and the home page's examples are
// listed; the rest is found through links, like GitHub itself.
const REPOS = ["facebook/react", "vercel/next.js", "rails/rails", "django/django", "torvalds/linux"];
const PEOPLE = ["gaearon"];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE, changeFrequency: "weekly", priority: 1 },
    ...REPOS.flatMap((r) =>
      ["", "/commits", "/imports", "/crew"].map((lens) => ({ url: `${SITE}/${r}${lens}`, changeFrequency: "daily" as const, priority: lens ? 0.5 : 0.8 })),
    ),
    ...PEOPLE.map((p) => ({ url: `${SITE}/${p}`, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
