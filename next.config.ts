import { existsSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { version } from "./package.json";

/** The commit this build was made from, or an empty string outside a Git checkout. */
function currentCommit(): string {
  const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
  const head = read(".git/HEAD").trim();
  const ref = /^ref: (\S+)$/.exec(head)?.[1];
  const commit = ref ? read(".git/" + ref).trim() || new RegExp("^([0-9a-f]{40}) " + ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "m").exec(read(".git/packed-refs"))?.[1] : head;
  return commit && /^[0-9a-f]{40}$/.test(commit) ? commit : "";
}

// HSTS covers only this host. Subdomains and preload lists are the domain owner's decision.
const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Project guidance lives in CLAUDE.md; keep "next dev" from writing its own AGENTS.md.
  agentRules: false,
  env: { APP_VERSION: version, APP_COMMIT: currentCommit() },
  // pdfmake reads its fonts from its own package folder at run time.
  serverExternalPackages: ["pdfmake"],
  outputFileTracingIncludes: { "/api/v1/summary/pdf": ["./node_modules/pdfmake/fonts/**/*"] },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
