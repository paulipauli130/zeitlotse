import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { signIn } from "./sign-in";

const PASSWORD = "E2E-Passwort-fuer-Tests-1";

// The mode concerns the whole installation, so these steps run in one test and end with it switched off.
test("an administrator manages an employee, who sees every access", async ({ page, baseURL, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  test.setTimeout(120_000);
  await signIn(page, baseURL!);
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = "/zeitlotse_e2e";
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  const mode = (value: string) => db.query("INSERT INTO app_settings (key, value) VALUES ('operation_mode', $1), ('privacy_details', $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [value, JSON.stringify({ name: "Beispiel GmbH", email: "personal@example.test" })]);
  const id = randomUUID();
  const email = id + "@example.test";
  try {
    // Mail and passkey need a real server and device; everything after the invitation is what counts here.
    await db.query("INSERT INTO app_users (id, name, email, email_verified, onboarded_at, employer_from) VALUES ($1, 'Kim Beispiel', $2, true, now(), current_date - 5)", [id, email]);
    await db.query("INSERT INTO account (id, account_id, provider_id, user_id, password) SELECT $1, $1, 'credential', $2, password FROM account a JOIN app_users u ON u.id = a.user_id WHERE u.email = 'e2e@example.test'", [id, id]);
    await db.query("INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes) VALUES ($1, 'Standard', '2020-01-01', 480, 480, 480, 480, 480, 480, 480)", [id]);
    await db.query("INSERT INTO passkey (id, name, public_key, user_id, credential_id, device_type) SELECT $1, 'Test', 'x', id, $1, 'singleDevice' FROM app_users WHERE email = 'e2e@example.test'", [id]);
    await mode("employer");

    const context = await browser.newContext({ baseURL });
    const person: Page = await context.newPage();
    const login = await person.request.post("/api/auth/sign-in/email", { headers: { Origin: baseURL!, "X-Forwarded-For": "10.9.8.7" }, data: { email, password: PASSWORD } });
    expect(login.status()).toBe(200);
    await person.goto("/calendar");
    await expect(person.getByRole("heading", { name: "Dein Arbeitgeber verwaltet deine Arbeitszeiten" })).toBeVisible();
    await person.getByRole("button", { name: "Verstanden" }).click();
    await expect(person.getByText("Beispiel GmbH verwaltet dieses Konto.")).toBeVisible();
    await expect(person.getByRole("button", { name: "Arbeitstag abschließen" })).toHaveCount(0);
    await person.goto("/calendar");
    await expect(person.getByText("Eintragen und ändern kann sie nur dein Arbeitgeber.")).toBeVisible();
    await expect(person.getByText("Was möchtest du eintragen?")).toHaveCount(0);

    await page.goto("/employer");
    await page.getByRole("button", { name: "Zeiten anzeigen" }).click();
    await expect(page.getByText(/Ist 0:00 h/)).toBeVisible();
    await page.getByRole("link", { name: "Kim Beispiel" }).click();
    await page.getByRole("button", { name: "Buchungen" }).click();
    await page.getByLabel("Begründung (mindestens fünf Zeichen)").fill("Stempeln vergessen");
    const date = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel(/^Beginn/).fill(date + "T08:00");
    await page.getByLabel(/^Ende/).fill(date + "T12:00");
    await page.getByRole("button", { name: "Manuelle Buchung speichern" }).click();
    await expect(page.getByText("Bitte gib oben zuerst dein Passwort ein.")).toBeVisible();
    await page.getByLabel("Dein Passwort für Änderungen").fill(PASSWORD);
    await page.getByRole("button", { name: "Manuelle Buchung speichern" }).click();
    await expect(page.getByText("Eingetragen von Test Person")).toBeVisible();
    for (const [tab, text] of [["Auswertung", "Tagesjournal"], ["Jahr", "Jahresübersicht"], ["Kalender", "Was möchtest du eintragen?"], ["Person und Arbeitszeit", "Angaben zur Person"]]) {
      await page.getByRole("button", { name: tab, exact: true }).click();
      await expect(page.getByText(text).first()).toBeVisible();
      await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
    }

    await person.goto("/settings");
    const log = person.locator("#access-log");
    await expect(log.getByText("Zeitbuchung nachgetragen")).toBeVisible();
    await expect(log.getByText("Grund: Stempeln vergessen")).toBeVisible();
    await expect(log.getByText("Angesehen: Auswertung")).toBeVisible();
    await expect(person.getByRole("button", { name: "Manuelle Buchung speichern" })).toHaveCount(0);
    await context.close();
  } finally {
    await mode("single");
    await db.query("DELETE FROM app_users WHERE id = $1", [id]);
    await db.query("DELETE FROM passkey WHERE id = $1", [id]);
    await db.query("DELETE FROM app_settings WHERE key = 'privacy_details'");
    await db.end();
  }
});
