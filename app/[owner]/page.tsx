import { notFound } from "next/navigation";
import { Building2, ExternalLink, Link2, MapPin } from "lucide-react";
import { Brand } from "@/components/Brand";
import { CardSvg } from "@/components/CardSvg";
import { CopyEmbed } from "@/components/CopyEmbed";
import { EmbedDialog } from "@/components/EmbedDialog";
import { PROFILE_CARD_INFO, PROFILE_CARDS, type ProfileCard } from "@/lib/cards";
import { fmtCompact, fmtNum } from "@/lib/format";
import { OWNER } from "@/lib/parse";
import { getProfile, ProfileError, type Profile } from "@/lib/profile";

// Generated on first visit, then served from cache for an hour: one GitHub request per person per hour.
export const revalidate = 3600;
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/[owner]">) {
  const { owner } = await params;
  const title = `${owner} · GitVista`;
  const image = `/api/og/${encodeURIComponent(owner)}`;
  const description = `${owner}'s year on GitHub as charts, each one ready for a README.`;
  return { title, description, openGraph: { title, description, images: image }, twitter: { card: "summary_large_image", title, images: image } };
}

export default async function ProfilePage({ params }: PageProps<"/[owner]">) {
  const { owner } = await params;
  if (!OWNER.test(owner)) notFound();
  let p: Profile;
  try {
    p = await getProfile(owner);
  } catch (e) {
    if (e instanceof ProfileError && e.kind === "not-found") notFound();
    if (e instanceof ProfileError && (e.kind === "organization" || e.kind === "no-token")) return <Notice owner={owner} kind={e.kind} />;
    throw e; // rate limits and outages: not cached, see error.tsx
  }

  // Cards shrink to fit; the wide heatmap scrolls sideways instead (its cells would be unreadable).
  const card = (kind: ProfileCard) => (
    <figure className="flex min-w-0 max-w-full flex-col items-start gap-3">
      <CardSvg
        svg={PROFILE_CARDS[kind](p, "dark", kind === "overview" ? `${p.avatarUrl}&s=112` : null)}
        className={`card-svg max-w-full [&>svg]:h-auto ${kind === "heatmap" ? "overflow-x-auto [&>svg]:max-w-none" : "[&>svg]:max-w-full"}`}
      />
      <CopyEmbed href={`/${p.login}`} src={`/api/profile-card/${p.login}/${kind}.svg`} alt={`${p.login}: ${PROFILE_CARD_INFO[kind][0]}`} />
    </figure>
  );
  const joined = new Date(p.createdAt).getUTCFullYear();

  return (
    <div className="min-h-dvh">
      <header className="flex items-center gap-4 border-b border-coast px-4 py-3">
        <Brand />
        <span className="text-coast" aria-hidden>/</span>
        <span className="text-[15px] font-medium">{p.login}</span>
        <div className="ml-auto flex items-center gap-4 text-xs text-muted">
          <EmbedDialog
            href={`/${p.login}`}
            cards={(Object.keys(PROFILE_CARD_INFO) as ProfileCard[]).map((kind) => ({
              kind,
              title: PROFILE_CARD_INFO[kind][0],
              hint: PROFILE_CARD_INFO[kind][1],
              src: `/api/profile-card/${p.login}/${kind}.svg`,
              alt: `${p.login}: ${PROFILE_CARD_INFO[kind][0]}`,
            }))}
          />
          <a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-ink">
            GitHub <ExternalLink size={12} />
          </a>
        </div>
      </header>

      <main className="graticule mx-auto max-w-[1280px] px-4 pb-16 sm:px-8">
        <section className="flex flex-col gap-6 py-10 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${p.avatarUrl}&s=192`} alt="" width={96} height={96} className="rounded-full ring-1 ring-coast" />
          <div className="min-w-0">
            <h1 className="font-serif text-4xl italic">{p.name ?? p.login}</h1>
            <p className="mt-1 text-sm text-muted">
              {p.name && <span className="text-ink/80">@{p.login} · </span>}on GitHub since {joined}
            </p>
            {p.bio && <p className="mt-3 max-w-[64ch] text-[15px] text-ink/90">{p.bio}</p>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
              {p.location && <Meta icon={<MapPin size={14} />}>{p.location}</Meta>}
              {p.company && <Meta icon={<Building2 size={14} />}>{p.company}</Meta>}
              {p.websiteUrl && (
                <Meta icon={<Link2 size={14} />}>
                  <a href={/^https?:\/\//.test(p.websiteUrl) ? p.websiteUrl : `https://${p.websiteUrl}`} target="_blank" rel="noreferrer nofollow" className="hover:text-ink">
                    {p.websiteUrl.replace(/^https?:\/\//, "")}
                  </a>
                </Meta>
              )}
            </div>
          </div>
          <dl className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-3 sm:ml-auto">
            <Stat n={p.followers} label="followers" />
            <Stat n={p.following} label="following" />
            <Stat n={p.repoCount} label="public repos" />
            <Stat n={p.stars} label={p.repoCount > 100 ? "stars, top 100 repos" : "stars"} />
          </dl>
        </section>

        <p className="mb-6 max-w-[72ch] text-sm text-muted">
          Every chart here is also an image for a README. Copy one and paste it into your profile README (the repository
          named after your username) or any project&apos;s. It follows the reader&apos;s light or dark mode and refreshes every
          few hours. Hover a chart to read it; “Add to README” at the top has Markdown and image-link versions too.
        </p>

        <div className="grid items-start gap-x-8 gap-y-10 lg:grid-cols-2">
          {card("ring")}
          {card("compass")}
          <div className="min-w-0 lg:col-span-2">{card("heatmap")}</div>
          {card("overview")}
          {card("tides")}
          {card("streaks")}
          {card("rhythm")}
          <div className="grid min-w-0 gap-10">
            {card("islands")}
            {card("voyages")}
          </div>
          <div className="grid min-w-0 gap-10">
            {card("languages")}
            {card("ports")}
          </div>
        </div>
      </main>
    </div>
  );
}

function Meta({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      {icon}
      {children}
    </span>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd title={fmtNum(n)}>
        <span className="font-serif text-2xl">{fmtCompact(n)}</span>
        <span className="ml-1.5 text-xs text-muted">{label}</span>
      </dd>
    </div>
  );
}

function Notice({ owner, kind }: { owner: string; kind: "organization" | "no-token" }) {
  return (
    <div className="graticule flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-lg">
        <Brand />
        <h1 className="mt-8 font-serif text-3xl">{kind === "organization" ? `${owner} is an organization` : "Profiles need a GitHub token"}</h1>
        <p className="mt-3 text-muted">
          {kind === "organization"
            ? "Profile charts are for people. Open one of its repositories instead, like github.com/" + owner + "/<repository>."
            : "This server has no GITHUB_TOKEN set. GitHub only serves contribution data to signed-in requests."}
        </p>
      </div>
    </div>
  );
}
