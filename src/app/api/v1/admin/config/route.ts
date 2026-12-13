import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { requireAdminApi } from "@/server/admin-api";
import { getAdminSettings, saveAdminSettings } from "@/server/admin-settings";

export const runtime = "nodejs";
const schema = z.object({
  smtpHost: z.string().max(255),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: z.string().max(255),
  smtpPassword: z.string().max(500).optional(),
  smtpFrom: z.string().max(255),
  betterAuthUrl: z.string().url().max(500),
  webauthnRpId: z.string().min(1).max(255),
  trustedOrigins: z.string().max(2000),
  allowRegistration: z.boolean(),
  defaultTimezone: z.string().min(1).max(100),
});

export async function GET() {
  const admin = await requireAdminApi();
  if (!admin) return NextResponse.json({ error: "Admin-Berechtigung erforderlich." }, { status: 403 });
  return NextResponse.json(await getAdminSettings(), {
    headers: { "Cache-Control": "no-store, private" },
  });
}

export async function PATCH(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const admin = await requireAdminApi();
  if (!admin) return NextResponse.json({ error: "Admin-Berechtigung erforderlich." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Konfiguration.", details: parsed.error.flatten() }, { status: 400 });

  const value = parsed.data;
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: value.defaultTimezone });
    const authUrl = new URL(value.betterAuthUrl);
    if (!["http:", "https:"].includes(authUrl.protocol)) throw new Error("INVALID_URL");
    if (value.trustedOrigins.split(",").map((item) => item.trim()).filter(Boolean).some((item) => {
      const parsedOrigin = new URL(item);
      return parsedOrigin.origin !== item.replace(/\/$/, "");
    })) throw new Error("INVALID_ORIGIN");
  } catch {
    return NextResponse.json({ error: "Zeitzone, Auth-URL oder zusätzliche Origins sind ungültig." }, { status: 400 });
  }

  await saveAdminSettings({
    smtp_host: value.smtpHost,
    smtp_port: String(value.smtpPort),
    smtp_secure: String(value.smtpSecure),
    smtp_user: value.smtpUser,
    ...(value.smtpPassword ? { smtp_password: value.smtpPassword } : {}),
    smtp_from: value.smtpFrom,
    better_auth_url: value.betterAuthUrl,
    webauthn_rp_id: value.webauthnRpId,
    trusted_origins: value.trustedOrigins,
    registration_enabled: String(value.allowRegistration),
    app_timezone: value.defaultTimezone,
  }, admin.userId);

  return NextResponse.json({
    success: true,
    restartRequired: true,
    message: "Konfiguration gespeichert. SMTP, Auth-URL, Passkey-RP-ID und Origins werden nach einem App-Neustart aktiv.",
  }, { headers: { "Cache-Control": "no-store, private" } });
}
