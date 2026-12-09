import { notFound } from "next/navigation";
import { RepoFrame } from "@/components/RepoFrame";
import { parseRepoInput } from "@/lib/parse";

export default async function RepoLayout({ children, params }: LayoutProps<"/[owner]/[repo]">) {
  const { owner, repo } = await params;
  const ref = parseRepoInput(`${owner}/${repo}`);
  if (!ref) notFound();
  return (
    <RepoFrame key={`${ref.owner}/${ref.repo}`} owner={ref.owner} repo={ref.repo}>
      {children}
    </RepoFrame>
  );
}
