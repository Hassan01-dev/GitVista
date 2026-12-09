import { notFound } from "next/navigation";
import { AtlasLens } from "@/components/atlas/AtlasLens";
import { Logbook } from "@/components/logbook/Logbook";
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
  if (!ref) return { title: "RepoScope" };
  return { title: `${ref.owner}/${ref.repo} · RepoScope ${isLogbook(ref.rest) ? "Logbook" : "Atlas"}` };
}

// Mirrors GitHub's URLs: /o/r, /o/r/tree/..., /o/r/blob/... → Atlas; /o/r/commits[/ref], /o/r/commit/sha → Logbook.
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
  return <AtlasLens owner={ref.owner} repo={ref.repo} rest={ref.rest} />;
}
