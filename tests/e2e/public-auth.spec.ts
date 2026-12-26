import { expect, test } from "@playwright/test";

test("login page renders password and passkey authentication", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Willkommen zurück" })).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toBeVisible();
  await expect(page.getByLabel("Passwort", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mit Passkey anmelden" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Passwort vergessen?" })).toHaveAttribute("href", "/reset-password");
  // With a database the registration of the new installation is closed, so the page does not offer it.
  await expect(page.getByRole("link", { name: "Registrieren" })).toHaveCount(process.env.TEST_DATABASE_URL ? 0 : 1);
});

test("the link in the confirmation mail ends on a plain message", async ({ page }) => {
  await page.goto("/email-confirmed");
  await expect(page.getByRole("heading", { name: "E-Mail-Adresse bestätigt" })).toBeVisible();
  await expect(page.getByText("Du kannst dich jetzt bei Zeitlotse anmelden und diese Seite schließen.")).toBeVisible();
  await page.goto("/email-confirmed?error=TOKEN_EXPIRED");
  await expect(page.getByRole("heading", { name: "Link nicht mehr gültig" })).toBeVisible();
});

test("password reset page asks for an email address without disclosing account existence", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "Passwort zurücksetzen" })).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset-Link anfordern" })).toBeVisible();
});

test("first setup allows the initial admin to be created before SMTP is configured", async ({ page }) => {
  await page.route("**/api/setup/status", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ setupAvailable: true }),
  }));
  await page.goto("/setup");
  await expect(page.getByRole("heading", { name: "Dein Konto einrichten" })).toBeVisible();
  await expect(page.getByText(/SMTP richtest du anschließend in der Administration ein/)).toBeVisible();
  await expect(page.getByLabel("Einmaliger Installationscode")).toBeVisible();
  await expect(page.getByRole("button", { name: "Konto erstellen" })).toBeVisible();
});

for (const [method, expected] of [["otp", 1], ["totp", 0]] as const) {
  test(`after the password an e-mail code is sent ${expected} times for ${method}`, async ({ page }) => {
    let sent = 0;
    await page.route("**/api/auth/sign-in/email", (route) => route.fulfill({ json: { twoFactorRedirect: true, twoFactorMethods: [method] } }));
    await page.route("**/api/auth/two-factor/send-otp", (route) => { sent++; return route.fulfill({ json: { status: true } }); });
    await page.goto("/login");
    await page.getByLabel("E-Mail-Adresse").fill("e2e@example.test");
    await page.getByLabel("Passwort", { exact: true }).fill("E2E-Passwort-fuer-Tests-1");
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Zweiter Faktor" })).toBeVisible();
    await expect(page.getByText(expected ? "Wir haben dir einen Code per E-Mail geschickt." : "Bestätige deine Anmeldung mit einem Einmalcode.")).toBeVisible();
    expect(sent).toBe(expected);
    if (!expected) return;
    await page.getByRole("button", { name: "E-Mail-Code erneut senden" }).click();
    await expect.poll(() => sent).toBe(2);
  });
}
