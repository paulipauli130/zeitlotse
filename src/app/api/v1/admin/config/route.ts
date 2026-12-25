import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { requireAdminApi } from "@/server/admin-api";
import { confirmPassword } from "@/server/reauth";
import { getAdminSettings, saveAdminSettings } from "@/server/admin-settings";

export const runtime = "nodejs";
const timezone = z.string().max(100).refine((value) => {
  try { new Intl.DateTimeFormat("de-DE", { timeZone: value }); return value.length > 0; } catch { return false; }
});
const schema = z.object({
  smtpHost: z.string().trim().max(255).regex(/^[A-Za-z0-9.:_-]*$/),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: z.string().trim().max(255),
  smtpPassword: z.string().max(500).optional(),
  smtpFrom: z.string().trim().max(255),
  allowRegistration: z.boolean(),
  defaultTimezone: timezone,
  currentPassword: z.string().min(1).max(128),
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
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Konfiguration.", details: parsed.error.flatten() }, { status: 400 });

  const { currentPassword, smtpPassword, ...value } = parsed.data;
  const confirmation = await confirmPassword(admin.userId, currentPassword);
  if (confirmation === "blocked") return NextResponse.json({ error: "Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut." }, { status: 429 });
  if (confirmation === "invalid") return NextResponse.json({ error: "Das aktuelle Passwort ist falsch." }, { status: 403 });

  const current = await getAdminSettings();
  const changed = (Object.keys(value) as Array<keyof typeof value>).filter((key) => value[key] !== current[key]);
  // The stored SMTP password must not be sent to a server chosen later without knowing it.
  const connectionChanged = changed.some((key) => ["smtpHost", "smtpPort", "smtpSecure", "smtpUser"].includes(key));
  if (connectionChanged && value.smtpHost && current.smtpPasswordConfigured && !smtpPassword) {
    return NextResponse.json({ error: "Gib bei geändertem SMTP-Server, Port, TLS-Modus oder Benutzer auch das SMTP-Passwort erneut ein." }, { status: 400 });
  }

  await saveAdminSettings({
    smtp_host: value.smtpHost,
    smtp_port: String(value.smtpPort),
    smtp_secure: String(value.smtpSecure),
    smtp_user: value.smtpUser,
    ...(smtpPassword ? { smtp_password: smtpPassword } : {}),
    smtp_from: value.smtpFrom,
    registration_enabled: String(value.allowRegistration),
    app_timezone: value.defaultTimezone,
  }, admin.userId, [...changed, ...(smtpPassword ? ["smtpPassword"] : [])]);

  return NextResponse.json({
    success: true,
    message: "Konfiguration gespeichert. Die Änderungen sind sofort aktiv.",
  }, { headers: { "Cache-Control": "no-store, private" } });
}
