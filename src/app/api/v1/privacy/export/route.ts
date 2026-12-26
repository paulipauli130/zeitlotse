import { pool } from "@/lib/auth";
import { NO_STORE, readRoute } from "@/server/api";

export const runtime = "nodejs";

/** Everything stored about the own account, except secrets. A new table with user data belongs here as well. */
export const GET = readRoute("Der Datenexport konnte nicht erstellt werden.", async ({ userId }) => {
  const [profile, schedules, workdays, entries, absences, templates, schoolDays, ledger, audit, sessions, passkeys, standbyDays, calendarLinks, notificationSettings, notifications, pushDevices, vacationEntitlements, dayNotes] = await Promise.all([
    pool.query("SELECT id, name, email, image, timezone, federal_state, employer, personnel_number, time_card_number, time_format, role, email_verified, two_factor_enabled, onboarded_at, labour_hints, minor_until, entry_kinds, employer_from, employer_informed_at, employer_requested_at, password_reset_at, created_at, updated_at FROM app_users WHERE id = $1", [userId]),
    pool.query("SELECT * FROM work_schedules WHERE user_id = $1 ORDER BY valid_from", [userId]),
    pool.query("SELECT * FROM workdays WHERE user_id = $1 ORDER BY local_date", [userId]),
    pool.query("SELECT * FROM time_entries WHERE user_id = $1 ORDER BY starts_at", [userId]),
    pool.query("SELECT * FROM absences WHERE user_id = $1 ORDER BY starts_on", [userId]),
    pool.query("SELECT * FROM school_day_templates WHERE user_id = $1 ORDER BY valid_from", [userId]),
    pool.query("SELECT * FROM school_days WHERE user_id = $1 ORDER BY local_date", [userId]),
    pool.query("SELECT * FROM ledger_entries WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT action, entity_type, entity_id, reason, details, created_at, COALESCE(details->>'actorName', CASE WHEN actor_user_id = user_id THEN 'Du selbst' END) AS actor FROM audit_events WHERE user_id = $1 ORDER BY created_at", [userId]),
    // Metadata only: tokens and key material are secrets, not disclosure content.
    pool.query("SELECT created_at, updated_at, expires_at, ip_address, user_agent FROM session WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT name, device_type, backed_up, created_at FROM passkey WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT * FROM standby_days WHERE user_id = $1 ORDER BY local_date", [userId]),
    pool.query("SELECT name, created_at FROM calendar_links WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT * FROM notification_settings WHERE user_id = $1", [userId]),
    pool.query("SELECT event, local_date, status, attempts, created_at, finished_at FROM notification_outbox WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT created_at FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at", [userId]),
    pool.query("SELECT year, days, carried_days FROM vacation_entitlements WHERE user_id = $1 ORDER BY year", [userId]),
    pool.query("SELECT local_date, note, updated_at FROM day_notes WHERE user_id = $1 ORDER BY local_date", [userId]),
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
    vacationEntitlements: vacationEntitlements.rows,
    dayNotes: dayNotes.rows,
    ledgerEntries: ledger.rows,
    auditEvents: audit.rows,
    sessions: sessions.rows,
    passkeys: passkeys.rows,
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="zeitlotse-datenexport.json"',
      "X-Content-Type-Options": "nosniff",
    },
  });
});
