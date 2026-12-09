import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache binding needed: every page is a thin shell and repo data
// is fetched by the browser straight from GitHub.
export default defineCloudflareConfig();
