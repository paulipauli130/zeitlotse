import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

const { viewport, userAgent, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, isMobile, hasTouch });

test("notification settings can be changed on a phone and stay saved", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);

  await page.goto("/settings/notifications");
  const switches = page.getByRole("switch");
  await expect(switches).toHaveCount(5);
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

test("push messages are turned on per device and shown by the service worker", async ({ page, baseURL, context }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await context.grantPermissions(["notifications"], { origin: baseURL! });
  // The browser vendor's push service is out of reach here, so the subscription itself is made up.
  await page.addInitScript(() => {
    const read = () => localStorage.getItem("test-push");
    const subscription = () => read() ? { endpoint: read(), toJSON: () => ({ endpoint: read(), keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } }), unsubscribe: async () => { localStorage.removeItem("test-push"); return true; } } : null;
    Object.assign(PushManager.prototype, {
      getSubscription: async () => subscription(),
      subscribe: async () => { localStorage.setItem("test-push", "https://push.example.com/e2e"); return subscription(); },
    });
  });
  await signIn(page, baseURL!);
  await page.goto("/settings/notifications");
  await page.getByRole("button", { name: "Auf diesem Gerät einschalten" }).click();
  await expect(page.getByText("Push-Nachrichten sind auf diesem Gerät eingeschaltet.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Testnachricht senden" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const devtools = await context.newCDPSession(page);
  const registrationId = new Promise<string>((resolve) => devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => { if (registrations[0]) resolve(registrations[0].registrationId); }));
  await devtools.send("ServiceWorker.enable");
  await devtools.send("ServiceWorker.deliverPushMessage", { origin: baseURL!, registrationId: await registrationId, data: JSON.stringify({ title: "Deine Arbeitszeit läuft noch", body: "Text", tag: "1" }) });
  await expect.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((item) => item.title))).toEqual(["Deine Arbeitszeit läuft noch"]);

  await page.getByRole("button", { name: "Ausschalten", exact: true }).click();
  await expect(page.getByRole("button", { name: "Auf diesem Gerät einschalten" })).toBeVisible();
});
