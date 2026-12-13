export function isTrustedRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  if (origin === "null") return false;

  const configured = [
    process.env.BETTER_AUTH_URL || "http://localhost:3180",
    ...(process.env.TRUSTED_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean),
  ];
  const allowed = new Set<string>();
  for (const value of configured) {
    try { allowed.add(new URL(value).origin); } catch { /* Invalid origins are ignored. */ }
  }
  try { return allowed.has(new URL(origin).origin); } catch { return false; }
}
