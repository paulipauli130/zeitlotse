import { expect, type Page } from "@playwright/test";

/** Signs in as the administrator of the throwaway installation and creates that account if needed. */
export async function signIn(page: Page, baseURL: string) {
  const account = { email: "e2e@example.test", password: "E2E-Passwort-fuer-Tests-1" };
  // A retry finds the account already there, which is fine.
  const setup = await page.request.post("/api/setup", { headers: { Origin: baseURL }, data: { ...account, name: "Test Person", setupKey: process.env.E2E_SETUP_KEY } });
  expect([201, 409]).toContain(setup.status());
  const login = await page.request.post("/api/auth/sign-in/email", { headers: { Origin: baseURL }, data: account });
  expect(login.status()).toBe(200);
}
