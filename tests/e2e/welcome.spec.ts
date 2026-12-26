import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("the setup asks about vocational school only for apprentices", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.goto("/welcome");
  const next = page.getByRole("button", { name: "Weiter", exact: true });
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await next.click();
  await page.getByText("Nicht eintragen", { exact: true }).click();
  await next.click();

  await expect(page.getByText("Bist du Azubi?")).toBeVisible();
  const question = page.getByText("Gehst du an festen Wochentagen zur Berufsschule?");
  await expect(question).toBeHidden();
  await page.getByRole("radio", { name: /^Ja Ich mache/ }).check({ force: true });
  await expect(question).toBeVisible();
  await page.getByRole("radio", { name: /^Ja, jede Woche/ }).check({ force: true });
  await expect(page.getByText("Schultage", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: /^Nein Weiter/ }).check({ force: true });
  await expect(question).toBeHidden();

  // Answers given before are ignored, so school is not suggested either.
  await next.click();
  await expect(page.getByRole("checkbox", { name: /^Urlaub/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /^Berufsschule/ })).not.toBeChecked();
  // What is suggested depends on whether the shared account has been set up already.
  const all = await page.getByRole("checkbox").all();
  expect(all).toHaveLength(9);
  for (const box of all) await box.uncheck();
  await next.click();
  await expect(page.getByText("Bitte wähle mindestens eine Art.")).toBeVisible();
  for (const name of [/^Krankheit/, /^Urlaub/, /^Feiertag/]) await page.getByRole("checkbox", { name }).check();
  await next.click();
  await expect(page.getByLabel("Arbeitgeber (optional)")).toBeVisible();
  await expect(page.getByLabel("Personalnummer (optional)")).toBeVisible();
  await next.click();
  await expect(page.getByText("Ausbildung", { exact: true })).toBeVisible();
  await expect(page.getByText("Urlaub, Krankheit, Feiertag", { exact: true })).toBeVisible();
});
