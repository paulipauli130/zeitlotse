import { NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { applyAccountDefaults } from "@/server/account-defaults";
import { withUserTransaction } from "@/server/api";
import { states } from "@/server/profile";
import { findUntouchedDefault } from "@/server/schedules";
import { requireAdminApi } from "@/server/admin-api";
import { confirmPassword } from "@/server/reauth";
import { isKnownTimezone } from "@/server/timezone";
import { privacyFields, type PrivacyDetails } from "@/lib/privacy-details";
import { getAdminSettings, saveAdminSettings } from "@/server/admin-settings";

export const runtime = "nodejs";
const privacy = z.object(Object.fromEntries(privacyFields.map(({ key, max }) => [key, z.string().trim().max(max)])) as Record<keyof PrivacyDetails, z.ZodString>)
  .extend({ email: z.union([z.literal(""), z.string().trim().max(255).email()]) });
const schema = z.object({
  smtpHost: z.string().trim().max(255).regex(/^[A-Za-z0-9.:_-]*$/),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: z.string().trim().max(255),
  smtpPassword: z.string().max(500).optional(),
  smtpFrom: z.string().trim().max(255),
  allowRegistration: z.boolean(),
  defaultTimezone: z.string().max(100).refine(isKnownTimezone),
  defaultEmployer: z.string().trim().max(120).optional(),
  defaultFederalState: z.enum(["", ...states]).optional(),
  defaultWeekMinutes: z.number().int().min(60).max(7200).optional(),
  defaultTimeFormat: z.enum(["clock", "decimal"]).optional(),
  privacy: privacy.optional(),
  completeSetup: z.literal(true).optional(),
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
  const parsed = await schema.safeParseAsync(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Konfiguration.", details: parsed.error.flatten() }, { status: 400 });

  const { currentPassword, smtpPassword, completeSetup, ...value } = parsed.data;
  const confirmation = await confirmPassword(admin.userId, currentPassword);
  if (confirmation === "blocked") return NextResponse.json({ error: "Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut." }, { status: 429 });
  if (confirmation === "invalid") return NextResponse.json({ error: "Das aktuelle Passwort ist falsch." }, { status: 403 });

  const current = await getAdminSettings();
  if (value.allowRegistration && current.operationMode === "employer") return NextResponse.json({ error: "Im Arbeitgebermodus legen nur Administratoren Konten an. Die Registrierung bleibt geschlossen." }, { status: 409 });
  const changed = (Object.keys(value) as Array<keyof typeof value>).filter((key) => value[key] !== undefined && JSON.stringify(value[key]) !== JSON.stringify(current[key]));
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
    ...(value.defaultEmployer === undefined ? {} : { default_employer: value.defaultEmployer }),
    ...(value.defaultFederalState === undefined ? {} : { default_federal_state: value.defaultFederalState }),
    ...(value.defaultWeekMinutes === undefined ? {} : { default_week_minutes: String(value.defaultWeekMinutes) }),
    ...(value.defaultTimeFormat === undefined ? {} : { default_time_format: value.defaultTimeFormat }),
    ...(value.privacy === undefined ? {} : { privacy_details: JSON.stringify(value.privacy) }),
    ...(completeSetup ? { setup_completed: "true" } : {}),
  }, admin.userId, [...changed, ...(smtpPassword ? ["smtpPassword"] : [])]);

  if (completeSetup) {
    // The administrator's account is older than these settings. It takes them over as long as it is unused.
    await withUserTransaction(admin.userId, async (client) => {
      const unused = await client.query("SELECT 1 FROM app_users WHERE id = $1 AND onboarded_at IS NULL AND NOT EXISTS (SELECT 1 FROM workdays WHERE user_id = $1)", [admin.userId]);
      if (!unused.rowCount) return;
      const placeholder = await findUntouchedDefault(client, admin.userId);
      if (placeholder) await client.query("DELETE FROM work_schedules WHERE id = $1 AND user_id = $2", [placeholder, admin.userId]);
      await applyAccountDefaults(client, admin.userId, Boolean(placeholder));
    });
  }

  return NextResponse.json({
    success: true,
    message: "Konfiguration gespeichert. Die Änderungen sind sofort aktiv.",
  }, { headers: { "Cache-Control": "no-store, private" } });
}
