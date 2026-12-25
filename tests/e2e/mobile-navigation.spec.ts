import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

const { viewport, userAgent, isMobile, hasTouch } = devices["iPhone SE"];
test.use({ viewport, userAgent, isMobile, hasTouch });

test("a phone offers the administration and signing out without the sidebar", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  // Skips both assistants, which otherwise replace the overview of a new installation.
  const startsOn = new Date().toISOString().slice(0, 10);
  for (const [path, data] of [["admin/setup", {}], ["onboarding", { idempotencyKey: crypto.randomUUID(), startsOn }]] as const) {
    const response = await page.request.post("/api/v1/" + path, { headers: { Origin: baseURL! }, data });
    expect(response.ok()).toBe(true);
  }
  await page.goto("/");
  // Every page keeps the navigation, not only the overview.
  await page.getByRole("link", { name: "Kalender", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Kalender", exact: true })).toBeVisible();
  const administration = page.getByRole("link", { name: "Administration" });
  await expect(administration).toBeHidden();
  await page.getByText("Mehr", { exact: true }).click();
  await expect(administration).toBeVisible();
  await page.mouse.click(20, 200);
  await expect(administration).toBeHidden();
  const signOut = page.getByRole("button", { name: "Abmelden" });
  await expect(signOut).toBeVisible();
  const box = (await signOut.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});
