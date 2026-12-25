import type { NextConfig } from "next";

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
  // pdfmake reads its fonts from its own package folder at run time.
  serverExternalPackages: ["pdfmake"],
  outputFileTracingIncludes: { "/api/v1/summary/pdf": ["./node_modules/pdfmake/fonts/**/*"] },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
