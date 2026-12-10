import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("Argon2id password hashing", () => {
  it("verifies the correct password without storing it in plaintext", async () => {
    const password = "Eine-sichere-Testpassphrase-2026!";
    const encoded = await hashPassword(password);
    expect(encoded).not.toBe(password);
    expect(encoded.startsWith("$argon2id$")).toBe(true);
    await expect(verifyPassword({ password, hash: encoded })).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const encoded = await hashPassword("Noch-eine-sichere-Passphrase!");
    await expect(verifyPassword({ password: "falsch", hash: encoded })).resolves.toBe(false);
  });
});
