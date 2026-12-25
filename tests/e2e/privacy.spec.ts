import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("the operator's details from the administration appear on the public privacy page", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.goto("/admin");
  await page.getByLabel("Name oder Firma").fill("Beispiel <b>GmbH</b>");
  await page.getByLabel(/^Anschrift/).fill("Musterweg 1\n12345 Musterstadt");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill("datenschutz@example.test");
  await page.getByLabel(/^Rechtsgrundlage/).fill("Testgrundlage");
  await page.getByLabel(/^Speicherdauer/).fill("Testfrist");
  await expect(page.getByText("Es fehlt noch: Eingesetzte Dienstleister")).toBeVisible();
  await page.getByLabel(/^Dein aktuelles Passwort zur Bestätigung/).last().fill("E2E-Passwort-fuer-Tests-1");
  await page.getByRole("button", { name: "Konfiguration speichern" }).click();
  await expect(page.getByText("Konfiguration gespeichert.")).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/privacy");
  await expect(page.getByText("Beispiel <b>GmbH</b>")).toBeVisible();
  await expect(page.getByText("nicht Ende-zu-Ende-verschlüsselt")).toBeVisible();
  await expect(page.getByText("12345 Musterstadt")).toBeVisible();
  await expect(page.getByRole("link", { name: "datenschutz@example.test" })).toBeVisible();
  await expect(page.getByText(/noch nicht vollständig.*Eingesetzte Dienstleister/)).toBeVisible();
});
