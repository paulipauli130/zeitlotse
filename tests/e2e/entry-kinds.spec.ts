import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("the calendar offers only the chosen kinds and keeps existing entries", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  // The account is shared with tests running at the same time, so only kinds they do not use are switched off, and put back at the end.
  const headers = { Origin: baseURL! };
  const next = String(new Date().getFullYear() + 1);
  const created = await page.request.post("/api/v1/calendar", { headers, data: { kind: "leave_paid", startsOn: next + "-02-10", endsOn: next + "-02-10", idempotencyKey: crypto.randomUUID() } });
  expect(created.status()).toBe(201);

  await page.goto("/calendar");
  const tile = (name: string) => page.getByRole("group", { name: "Was möchtest du eintragen?" }).getByText(name, { exact: false }).first();
  await expect(tile("Bereitschaft")).toBeVisible();
  await page.getByRole("link", { name: "Auswahl der Vorlagen ändern" }).click();
  const section = page.locator("#entry-kinds");
  await expect(section.getByRole("heading")).toBeInViewport({ timeout: 20_000 });
  const all = await section.getByRole("checkbox").all();
  for (const box of all) await box.uncheck();
  await expect(section.getByRole("button", { name: "Speichern" })).toBeDisabled();
  for (const box of all) await box.check();
  for (const name of [/^Freistellung bezahlt/, /^Bereitschaft/, /^Berufsschule/]) await section.getByRole("checkbox", { name }).uncheck();
  try {
    await section.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Vorlagen im Kalender gespeichert.")).toBeVisible();
    await page.goto("/calendar");
    await expect(page.getByRole("group", { name: "Was möchtest du eintragen?" }).getByRole("radio")).toHaveCount(6);
    await expect(page.getByText("Vorlagen für wiederkehrende Berufsschultage")).toBeHidden();
    while (!(await page.getByRole("heading", { name: "Februar " + next, exact: true }).count())) await page.getByRole("button", { name: "Nächster Monat" }).click();
    const entry = page.getByRole("listitem").filter({ hasText: "10.02." + next });
    await expect(entry.getByText("Freistellung bezahlt")).toBeVisible();
    await entry.getByRole("button", { name: "Bearbeiten" }).click();
    await expect(page.getByRole("group", { name: "Was möchtest du eintragen?" }).getByRole("radio", { name: /^Freistellung bezahlt/ })).toBeChecked();
    await page.getByRole("button", { name: "Abbrechen" }).click();
    await page.getByRole("button", { name: "Heute" }).click();
    await expect(page.getByRole("button", { name: "Urlaub eintragen", exact: true })).toBeVisible();
  } finally {
    const kinds = ["vacation", "sickness", "public_holiday", "day_off", "flex_day", "leave_paid", "leave_unpaid", "school", "standby"];
    expect((await page.request.patch("/api/v1/profile", { headers, data: { entryKinds: kinds } })).status()).toBe(200);
  }
});
