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
