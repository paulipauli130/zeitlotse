import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

const { viewport, userAgent, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, isMobile, hasTouch });
test.beforeEach(async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
  await page.request.post("/api/v1/onboarding", { headers: { Origin: baseURL! }, data: { idempotencyKey: crypto.randomUUID(), startsOn: "2026-01-01" } });
});

test("vacation account counts half a day entered in the calendar", async ({ page }) => {
  await page.goto("/calendar");
  const account = page.locator("#vacation");
  await account.getByRole("button", { name: /Urlaubsanspruch eintragen|Anspruch ändern/ }).click();
  await account.getByLabel(/^Urlaubstage/).fill("30");
  await account.getByLabel(/^Übertrag/).fill("2,5");
  await account.getByRole("button", { name: "Speichern" }).click();
  await expect(account.getByText("32,5 Tage übrig")).toBeVisible();

  // The first Wednesday of the shown year's December keeps clear of today and of holidays.
  const year = (await account.getByRole("heading").textContent())!.slice(-4);
  const day = [1, 2, 3, 4, 5, 6, 7].map((date) => year + "-12-0" + date).find((date) => new Date(date).getUTCDay() === 3)!;
  await page.getByLabel("Von", { exact: true }).first().fill(day);
  await page.getByLabel("Bis", { exact: true }).first().fill(day);
  await page.getByLabel(/^Nur ein halber Tag/).check();
  await expect(page.getByText("0,5 Arbeitstage")).toBeVisible();
  await page.getByRole("button", { name: "Urlaub eintragen" }).click();
  await expect(account.getByText("32 Tage übrig")).toBeVisible();
  await expect(page.getByRole("button", { name: /halber Tag/ })).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("listitem").filter({ hasText: "halber Tag" }).getByRole("button", { name: "Löschen" }).click();
  await expect(account.getByText("32,5 Tage übrig")).toBeVisible();
});

test("the stamp link leads to the buttons, and the day takes a note", async ({ page }) => {
  await page.goto("/#stempeln");
  const stamp = page.getByRole("button", { name: /^Kommen/ });
  await expect(stamp).toBeInViewport();
  await stamp.click();
  await expect(page.getByText("Du bist auf der Uhr.")).toBeVisible();
  await page.getByLabel("Notiz zum Tag").fill("Homeoffice");
  await page.locator("#stempeln").getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Notiz gespeichert.")).toBeVisible();
  await page.goto("/reports");
  await expect(page.getByRole("cell", { name: /Homeoffice/ })).toBeVisible();
});

test("settings offer the QR code, the hints and deleting the account", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "QR-Code anzeigen" }).click();
  await expect(page.getByRole("img", { name: "QR-Code zum Stempeln" })).toBeVisible();
  const hints = page.locator("#labour-hints");
  await hints.getByLabel("Hinweise anzeigen").uncheck();
  await hints.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Hinweise zum Arbeitszeitgesetz gespeichert.")).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  const removal = page.locator("#delete-account");
  await removal.getByLabel(/^Dein aktuelles Passwort/).fill("E2E-Passwort-fuer-Tests-1");
  await removal.getByLabel(/^Ich möchte mein Konto/).check();
  await removal.getByRole("button", { name: "Konto endgültig löschen" }).click();
  await expect(page.getByText(/^Du bist der einzige Administrator/)).toBeVisible();
});
