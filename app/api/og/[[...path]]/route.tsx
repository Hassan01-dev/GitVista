import { ImageResponse } from "next/og";
import { CACHE_LONG, CACHE_SHORT } from "@/lib/cards";
import { NAME } from "@/lib/gh-server";
import { fmtCompact } from "@/lib/format";
import { getRepoOverview } from "@/lib/overview";
import { OWNER } from "@/lib/parse";
import { getProfile, type Language } from "@/lib/profile";

// Social preview images (1200×630): /api/og (the site), /api/og/{owner} and /api/og/{owner}/{repo}.
// Same single GraphQL request as the overview cards, CDN-cached for hours.
export const maxDuration = 30;

const C = { sea: "#09101a", coast: "#2a3749", ink: "#e6e9ee", muted: "#8794a7", brass: "#E0B463", tide: "#45D6B5" };

type Font = { name: string; data: ArrayBuffer; style: "normal" | "italic"; weight: 400 | 500 };
let fonts: Promise<Font[] | undefined> | undefined;

// Google serves TrueType to clients that don't ask for woff2, which is what satori reads.
async function googleFont(family: string): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}`)).text();
  const url = /src: url\((.+?)\) format\('(?:opentype|truetype)'\)/.exec(css)?.[1];
  if (!url) throw new Error("no font");
  return (await fetch(url)).arrayBuffer();
}
function loadFonts() {
  fonts ??= Promise.all([googleFont("Spectral:ital,wght@1,400"), googleFont("Geist:wght@400"), googleFont("Geist:wght@500")])
    .then(([serif, sans, sansMedium]): Font[] => [
      { name: "Spectral", data: serif, style: "italic", weight: 400 },
      { name: "Geist", data: sans, style: "normal", weight: 400 },
      { name: "Geist", data: sansMedium, style: "normal", weight: 500 },
    ])
    .catch(() => (fonts = undefined)); // next/og's bundled Geist, and try again next time
  return fonts;
}

export async function GET(_req: Request, ctx: RouteContext<"/api/og/[[...path]]">) {
  const { path = [] } = await ctx.params;
  const [owner, repo] = path;
  if (!owner) {
    const site = <Frame title="See inside any codebase." text="Swap github.com for gitvista.com in any link: a repository becomes a map you can fly over, a username becomes charts for a README." />;
    return new ImageResponse(site, { width: 1200, height: 630, fonts: await loadFonts(), headers: { "Cache-Control": CACHE_LONG } });
  }
  const ok = path.length <= 2 && OWNER.test(owner) && (!repo || NAME.test(repo));
  let body: React.ReactElement;
  let cache = CACHE_LONG;
  try {
    if (!ok) throw new Error("bad name");
    body = repo ? await repoImage(owner, repo) : await profileImage(owner);
  } catch {
    // Still a good-looking preview, just without numbers we couldn't get.
    cache = CACHE_SHORT;
    body = <Frame title={ok ? (repo ? <RepoTitle owner={owner} repo={repo} /> : owner) : "GitVista"} text="See inside any codebase." />;
  }
  return new ImageResponse(body, { width: 1200, height: 630, fonts: await loadFonts(), headers: { "Cache-Control": cache } });
}

async function repoImage(owner: string, repo: string) {
  const r = await getRepoOverview(owner, repo);
  return (
    <Frame
      title={<RepoTitle owner={owner} repo={repo} />}
      text={r.description ?? undefined}
      stats={[
        ["stars", r.stars],
        ["forks", r.forks],
        ["open issues", r.issues],
        ["open pull requests", r.pulls],
      ]}
      languages={r.languages}
      langTotal={r.langTotal}
      tag={r.archived ? "archived" : r.license ?? undefined}
    />
  );
}

async function profileImage(login: string) {
  const p = await getProfile(login);
  return (
    <Frame
      title={p.name || p.login}
      subtitle={p.name ? `@${p.login}` : undefined}
      text={p.bio ?? undefined}
      avatar={`${p.avatarUrl}${p.avatarUrl.includes("?") ? "&" : "?"}s=360`}
      stats={[
        ["contributions this year", p.contributions],
        ["stars", p.stars],
        ["followers", p.followers],
        ["public repos", p.repoCount],
      ]}
      languages={p.languages.slice(0, 6)}
      langTotal={p.languages.reduce((s, l) => s + l.bytes, 0)}
    />
  );
}

function RepoTitle({ owner, repo }: { owner: string; repo: string }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap" }}>
      <span style={{ color: C.muted }}>{owner}/</span>
      <span>{repo}</span>
    </div>
  );
}

function Frame(props: {
  title: React.ReactNode;
  subtitle?: string;
  text?: string;
  avatar?: string;
  tag?: string;
  stats?: [string, number][];
  languages?: Language[];
  langTotal?: number;
}) {
  const { title, subtitle, text, avatar, tag, stats, languages = [], langTotal = 0 } = props;
  const blurb = text && text.length > 150 ? text.slice(0, 148).trimEnd() + "…" : text;
  const titleSize = typeof title === "string" && title.length > 22 ? 64 : 76;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.sea, color: C.ink, fontFamily: "Geist", padding: "56px 64px", position: "relative" }}>
      <Rings />
      <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 28, fontWeight: 500 }}>
        <Needle size={34} />
        GitVista
        {tag && <span style={{ marginLeft: 12, fontSize: 20, color: C.muted, border: `1px solid ${C.coast}`, borderRadius: 999, padding: "4px 14px" }}>{tag}</span>}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 40, marginTop: 56, maxWidth: avatar ? 1072 : 900 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- satori draws plain <img>, next/image doesn't apply */}
        {avatar && <img src={avatar} width={180} height={180} style={{ borderRadius: 999, border: `3px solid ${C.brass}` }} alt="" />}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontFamily: "Spectral", fontStyle: "italic", fontSize: titleSize, lineHeight: 1.05, letterSpacing: -1 }}>{title}</div>
          {subtitle && <div style={{ marginTop: 10, fontSize: 30, color: C.muted }}>{subtitle}</div>}
          {blurb && <div style={{ marginTop: 22, fontSize: 30, lineHeight: 1.35, color: C.muted, maxWidth: 820 }}>{blurb}</div>}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", gap: 26 }}>
        {stats && (
          <div style={{ display: "flex", gap: 56 }}>
            {stats.map(([label, n]) => (
              <div key={label} style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 46, fontWeight: 500, color: C.brass }}>{fmtCompact(n)}</span>
                <span style={{ fontSize: 22, color: C.muted }}>{label}</span>
              </div>
            ))}
          </div>
        )}
        {langTotal > 0 && languages.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden", background: C.coast }}>
              {languages.map((l) => (
                <div key={l.name} style={{ width: `${(l.bytes / langTotal) * 100}%`, background: l.color }} />
              ))}
            </div>
            <div style={{ display: "flex", gap: 28, fontSize: 21, color: C.muted }}>
              {languages.slice(0, 5).map((l) => (
                <div key={l.name} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <div style={{ width: 12, height: 12, borderRadius: 6, background: l.color }} />
                  {l.name} {Math.round((l.bytes / langTotal) * 100)}%
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** The brand's compass needle. */
function Needle({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke={C.ink} strokeOpacity=".45" />
      <circle cx="12" cy="12" r="5.5" fill="none" stroke={C.ink} strokeOpacity=".2" />
      <path d="M12 3.5 14 12h-4z" fill={C.brass} />
      <path d="M12 20.5 10 12h4z" fill={C.ink} fillOpacity=".35" />
    </svg>
  );
}

/** Faint compass rose off the top-right corner. */
function Rings() {
  return (
    <svg width="640" height="640" viewBox="0 0 640 640" style={{ position: "absolute", right: -200, top: -230 }}>
      {[300, 230, 160, 90].map((r) => (
        <circle key={r} cx="320" cy="320" r={r} fill="none" stroke={C.coast} strokeWidth="1.5" />
      ))}
      {Array.from({ length: 36 }, (_, i) => {
        const a = (i * Math.PI) / 18, r1 = i % 9 === 0 ? 270 : 288;
        return <line key={i} x1={320 + Math.cos(a) * r1} y1={320 + Math.sin(a) * r1} x2={320 + Math.cos(a) * 300} y2={320 + Math.sin(a) * 300} stroke={C.coast} strokeWidth="1.5" />;
      })}
      <path d="M320 40 334 320h-28z" fill={C.brass} fillOpacity=".22" />
    </svg>
  );
}
