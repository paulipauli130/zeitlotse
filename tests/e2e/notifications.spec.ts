import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

const { viewport, userAgent, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, isMobile, hasTouch });

test("notification settings can be changed on a phone and stay saved", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);

  await page.goto("/settings/notifications");
  const switches = page.getByRole("switch");
  await expect(switches).toHaveCount(4);
  for (const item of await switches.all()) await item.setChecked(false);

  await page.getByRole("switch", { name: "Gleitzeitkonto" }).check();
  await page.getByLabel(/^Über/).fill("5");
  await page.getByLabel(/^Unter/).fill("8");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Der untere Grenzwert muss kleiner sein als der obere.")).toBeVisible();
  await page.getByLabel(/^Unter/).fill("-7,5");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Benachrichtigungen gespeichert.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.reload();
  await expect(page.getByRole("switch", { name: "Gleitzeitkonto" })).toBeChecked();
  await expect(page.getByRole("switch", { name: "Tagesabschluss" })).not.toBeChecked();
  await expect(page.getByLabel(/^Unter/)).toHaveValue("−7:30");
});

test("an incomplete unsubscribe link is explained without a login", async ({ page }) => {
  await page.goto("/unsubscribe");
  await expect(page.getByText(/Abmeldelink ist unvollständig/)).toBeVisible();
});
