import type { NextRequest } from "next/server";
import { CACHE_LONG, CACHE_SHORT, messageCard, PROFILE_CARDS, svgResponse, type ProfileCard, type Theme } from "@/lib/cards";
import { inlineImage } from "@/lib/gh-server";
import { OWNER } from "@/lib/parse";
import { getProfile, ProfileError } from "@/lib/profile";

// People cards: /api/profile-card/{login}/{overview|ring|compass|heatmap|tides|...}.svg?theme=light
export const maxDuration = 30;

const PROBLEMS: Record<string, string> = {
  "not-found": "No GitHub user with that name.",
  organization: "That's an organization. These cards are for people.",
  "no-token": "This RepoScope server has no GITHUB_TOKEN set.",
  "rate-limited": "GitHub's hourly limit is used up. Back soon.",
};

export async function GET(req: NextRequest, ctx: RouteContext<"/api/profile-card/[login]/[kind]">) {
  const { login, kind: file } = await ctx.params;
  const kind = file.replace(/\.svg$/, "") as ProfileCard;
  const theme: Theme = req.nextUrl.searchParams.get("theme") === "light" ? "light" : "dark";
  if (!OWNER.test(login) || !Object.hasOwn(PROFILE_CARDS, kind))
    return svgResponse(messageCard("RepoScope", `Unknown card. Use ${Object.keys(PROFILE_CARDS).join(", ")}.`, theme), CACHE_SHORT, 404);
  try {
    const p = await getProfile(login);
    const avatar = kind === "overview" ? await inlineImage(p.avatarUrl, 112) : null;
    return svgResponse(PROFILE_CARDS[kind](p, theme, avatar), CACHE_LONG);
  } catch (e) {
    const msg = (e instanceof ProfileError && PROBLEMS[e.kind]) || "Couldn't reach GitHub. Try again shortly.";
    return svgResponse(messageCard(login, msg, theme), CACHE_SHORT);
  }
}
