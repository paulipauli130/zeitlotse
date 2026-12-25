import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth, pool } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });

  const userId = session.user.id;
  const [profile, schedules, workdays, entries, absences, templates, schoolDays, ledger, audit, sessions, passkeys, standbyDays, calendarLinks, notificationSettings, notifications, pushDevices] = await Promise.all([
    pool.query("SELECT id, name, email, timezone, federal_state, employer, personnel_number, time_card_number, time_format, role, email_verified, two_factor_enabled, onboarded_at, created_at, updated_at FROM app_users WHERE id = $1", [userId]),
    pool.query("SELECT * FROM work_schedules WHERE user_id = $1 ORDER BY valid_from", [userId]),
    pool.query("SELECT * FROM workdays WHERE user_id = $1 ORDER BY local_date", [userId]),
    pool.query("SELECT * FROM time_entries WHERE user_id = $1 ORDER BY starts_at", [userId]),
    pool.query("SELECT * FROM absences WHERE user_id = $1 ORDER BY starts_on", [userId]),
    pool.query("SELECT * FROM school_day_templates WHERE user_id = $1 ORDER BY valid_from", [userId]),
    pool.query("SELECT * FROM school_days WHERE user_id = $1 ORDER BY local_date", [userId]),
    pool.query("SELECT * FROM ledger_entries WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT action, entity_type, entity_id, reason, details, created_at FROM audit_events WHERE user_id = $1 ORDER BY created_at", [userId]),
    // Metadata only: tokens and key material are secrets, not disclosure content.
    pool.query("SELECT created_at, updated_at, expires_at, ip_address, user_agent FROM session WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT name, device_type, backed_up, created_at FROM passkey WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT * FROM standby_days WHERE user_id = $1 ORDER BY local_date", [userId]),
    pool.query("SELECT name, created_at FROM calendar_links WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT * FROM notification_settings WHERE user_id = $1", [userId]),
    pool.query("SELECT event, local_date, status, attempts, created_at, finished_at FROM notification_outbox WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT created_at FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at", [userId]),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    format: "zeitlotse-user-data-v1",
    profile: profile.rows[0] ?? null,
    workSchedules: schedules.rows,
    workdays: workdays.rows,
    timeEntries: entries.rows,
    absences: absences.rows,
    schoolDayTemplates: templates.rows,
    schoolDays: schoolDays.rows,
    standbyDays: standbyDays.rows,
    calendarLinks: calendarLinks.rows,
    notificationSettings: notificationSettings.rows[0] ?? null,
    notifications: notifications.rows,
    pushDevices: pushDevices.rows,
    ledgerEntries: ledger.rows,
    auditEvents: audit.rows,
    sessions: sessions.rows,
    passkeys: passkeys.rows,
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="zeitlotse-datenexport.json"',
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
