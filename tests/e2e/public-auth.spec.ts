import { expect, test } from "@playwright/test";

test("login page renders password and passkey authentication", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Willkommen zurück" })).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toBeVisible();
  await expect(page.getByLabel("Passwort", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mit Passkey anmelden" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Passwort vergessen?" })).toHaveAttribute("href", "/reset-password");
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
    body: JSON.stringify({ setupAvailable: true, smtpConfigured: false }),
  }));
  await page.goto("/setup");
  await expect(page.getByRole("heading", { name: "Dein Konto einrichten" })).toBeVisible();
  await expect(page.getByText(/SMTP richtest du anschließend in der Administration ein/)).toBeVisible();
  await expect(page.getByLabel("Einmaliger Installationscode")).toBeVisible();
  await expect(page.getByRole("button", { name: "Konto erstellen" })).toBeVisible();
});

test("first setup also works when SMTP is already configured", async ({ page }) => {
  await page.route("**/api/setup/status", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ setupAvailable: true, smtpConfigured: true }),
  }));
  await page.goto("/setup");
  await expect(page.getByLabel("Name")).toBeVisible();
  await expect(page.getByLabel("E-Mail-Adresse")).toBeVisible();
  await expect(page.getByLabel("Einmaliger Installationscode")).toBeVisible();
  await expect(page.getByRole("button", { name: "Konto erstellen" })).toBeVisible();
});
