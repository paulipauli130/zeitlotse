import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("the yearly overview shows its months and switches the year", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.goto("/reports");
  await page.getByRole("link", { name: "Jahresübersicht" }).click();
  await expect(page.getByRole("rowheader", { name: "Januar" })).toBeVisible();
  const year = Number((await page.getByRole("heading", { level: 1 }).textContent())!.slice(-4));
  await expect(page.getByRole("button", { name: year + 1 + " →" })).toBeDisabled();
  await page.getByRole("button", { name: "← " + (year - 1) }).click();
  await expect(page.getByRole("rowheader", { name: "Jahr " + (year - 1) })).toBeVisible();
  await expect(page.getByRole("rowheader")).toHaveCount(13);
});
