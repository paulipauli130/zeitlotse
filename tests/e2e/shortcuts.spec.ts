import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

const { viewport, userAgent, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, isMobile, hasTouch });

test("the manifest offers the shortcuts, and they lead to the sign-in", async ({ page }) => {
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.shortcuts.map(({ name, url }: { name: string; url: string }) => [name, url])).toEqual([["Kommen", "/?stempeln=kommen#stempeln"], ["Gehen", "/?stempeln=gehen#stempeln"]]);
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await page.goto(manifest.shortcuts[0].url);
  await expect(page).toHaveURL(/\/login\?stempeln=kommen/);
});

test("a shortcut survives signing in and books only after confirmation", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
  await page.request.post("/api/v1/onboarding", { headers: { Origin: baseURL! }, data: { idempotencyKey: crypto.randomUUID(), startsOn: "2026-01-01" } });
  await page.context().clearCookies();

  // The other tests stamp with the same account, so the clock itself is replaced here.
  let working = false;
  const booked: string[] = [];
  await page.route("**/api/v1/clock", async (route) => {
    if (route.request().method() === "POST") {
      const { action } = route.request().postDataJSON();
      booked.push(action);
      working = action === "clock_in";
      return route.fulfill({ json: { success: true } });
    }
    const response = await route.fetch();
    return route.fulfill({ response, json: { ...await response.json(), open_break: null, open_work: working ? { id: "test", starts_at: new Date().toISOString() } : null } });
  });

  await page.goto("/?stempeln=kommen");
  await page.getByLabel("E-Mail-Adresse").fill("e2e@example.test");
  await page.getByLabel("Passwort", { exact: true }).fill("E2E-Passwort-fuer-Tests-1");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  const question = page.getByRole("group", { name: "App-Shortcut" });
  await expect(question.getByText("Jetzt einstempeln?")).toBeInViewport();
  expect(booked).toEqual([]);

  await question.getByRole("button", { name: "Nicht buchen" }).click();
  await expect(question).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Kommen/ })).toBeEnabled();
  await expect(question).toBeHidden();
  expect(booked).toEqual([]);

  await page.goto("/?stempeln=kommen#stempeln");
  await question.getByRole("button", { name: "Ja, einstempeln" }).click();
  await expect(page.getByText("Du bist auf der Uhr.")).toBeVisible();
  expect(booked).toEqual(["clock_in"]);
  await expect(question).toBeHidden();

  await page.goto("/?stempeln=kommen");
  await expect(question.getByText("Du bist bereits eingestempelt.")).toBeVisible();
  await expect(question.getByRole("button")).toHaveCount(1);
});
