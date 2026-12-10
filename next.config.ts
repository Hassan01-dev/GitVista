import type { NextConfig } from "next";

// Any github.com URL works with the host swapped. Pages without a lens of their own land on the repo.
const OWNER = "/:owner((?!(?:api|_next)(?:/|$))[^/.]+)";
const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/:kind(orgs|users)/:owner/:rest*", destination: "/:owner", permanent: true },
      { source: `${OWNER}/:repo/:kind(blame|raw|edit)/:path+`, destination: "/:owner/:repo/blob/:path+", permanent: true },
      { source: `${OWNER}/:repo/:page((?!(?:tree|blob|commits|commit|imports|crew)(?:/|$))[^/]+)/:rest*`, destination: "/:owner/:repo", permanent: true },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
