// GitHub requests made by our server (never the browser), with the optional GITHUB_TOKEN.
// gzip only: GitHub stalls on big payloads when brotli/zstd is allowed.
export function ghServer(pathAndQuery: string): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "Accept-Encoding": "gzip",
    "User-Agent": "RepoScope",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return fetch(`https://api.github.com/${pathAndQuery}`, { headers });
}

/** Owner and repo names as GitHub allows them; anything else never reaches GitHub. */
export const NAME = /^[\w.-]+$/;

/** GitHub GraphQL (needs GITHUB_TOKEN: GraphQL has no anonymous access). */
export async function ghGraphql<T>(query: string, variables: Record<string, unknown>): Promise<{ data?: T; status: number; errors?: { type?: string; message: string }[] }> {
  if (!process.env.GITHUB_TOKEN) return { status: 401 };
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "User-Agent": "RepoScope", "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) return { status: res.status };
  const body = await res.json();
  return { status: res.status, data: body.data, errors: body.errors };
}

/** Images inside a README SVG can't load other URLs, so avatars are embedded as data: URIs. */
export async function inlineImage(url: string, size: number): Promise<string | null> {
  try {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}s=${size}`);
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/png";
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}
