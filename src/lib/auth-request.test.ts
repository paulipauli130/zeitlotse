import { describe, expect, it } from "vitest";
import { authRequest } from "./auth-request";

describe("authRequest", () => {
  it("translates known errors and passes on our own messages", async () => {
    const fail = (error: { code?: string; message?: string }) => authRequest(async () => ({ data: null, error }), "Fehlgeschlagen.");
    expect((await fail({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" })).error).toBe("E-Mail-Adresse oder Passwort ist falsch.");
    expect((await fail({ message: "Der Name ist zu lang." })).error).toBe("Der Name ist zu lang.");
    expect((await fail({})).error).toBe("Fehlgeschlagen.");
  });

  it("answers a lost connection with a message instead of throwing", async () => {
    expect((await authRequest(async () => { throw new TypeError("Failed to fetch"); }, "x")).error).toMatch(/^Keine Verbindung/);
  });
});
