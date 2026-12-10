import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GitVista",
    short_name: "GitVista",
    description: "See inside any codebase: GitHub repos as maps, histories and README widgets.",
    start_url: "/",
    display: "standalone",
    background_color: "#09101a",
    theme_color: "#09101a",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/apple-icon", type: "image/png", sizes: "180x180" },
    ],
  };
}
