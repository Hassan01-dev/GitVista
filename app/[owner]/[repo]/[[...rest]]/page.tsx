import { notFound } from "next/navigation";
import { AtlasLens } from "@/components/atlas/AtlasLens";
import { Logbook } from "@/components/logbook/Logbook";
import { ImportsLens } from "@/components/imports/ImportsLens";
import { CrewLens } from "@/components/crew/CrewLens";
import { parseRepoInput } from "@/lib/parse";

type Props = PageProps<"/[owner]/[repo]/[[...rest]]">;

async function refFrom(params: Props["params"]) {
  const { owner, repo, rest = [] } = await params;
  return parseRepoInput([owner, repo, ...rest].join("/"));
}

const isLogbook = (rest: string[]) => rest[0] === "commits" || rest[0] === "commit";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export async function generateMetadata({ params }: Props) {
  const ref = await refFrom(params);
  if (!ref) return { title: "GitVista" };
  const lens = isLogbook(ref.rest) ? "Logbook" : ref.rest[0] === "imports" ? "Imports" : ref.rest[0] === "crew" ? "Crew" : "Atlas";
  const title = `${ref.owner}/${ref.repo} · GitVista ${lens}`;
  const image = `/api/og/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  const description = `${ref.owner}/${ref.repo} as a map of its code, its history and the people who wrote it.`;
  return { title, description, openGraph: { title, description, images: image }, twitter: { card: "summary_large_image", title, images: image } };
}

// Mirrors GitHub's URLs: /o/r, /o/r/tree/..., /o/r/blob/... → Atlas; /o/r/commits[/ref], /o/r/commit/sha → Logbook.
// Other GitHub pages (pulls, issues, blame…) are redirected in next.config.ts.
// Our own: /o/r/imports?in=<folder> → Imports; /o/r/crew?in=<folder> → Crew.
export default async function RepoPage({ params, searchParams }: Props) {
  const ref = await refFrom(params);
  if (!ref) notFound();
  if (isLogbook(ref.rest)) {
    const q = await searchParams;
    return (
      <Logbook
        owner={ref.owner}
        repo={ref.repo}
        rest={ref.rest}
        initialFilter={{ author: one(q.author), since: one(q.since), until: one(q.until) }}
      />
    );
  }
  if (ref.rest[0] === "imports" || ref.rest[0] === "crew") {
    const scope = one((await searchParams).in) ?? "";
    return ref.rest[0] === "imports" ? (
      <ImportsLens owner={ref.owner} repo={ref.repo} scope={scope} />
    ) : (
      <CrewLens owner={ref.owner} repo={ref.repo} scope={scope} />
    );
  }
  return <AtlasLens owner={ref.owner} repo={ref.repo} rest={ref.rest} />;
}
