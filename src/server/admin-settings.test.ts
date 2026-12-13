import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  connect: vi.fn(),
}));

vi.mock("@/lib/db-pool", () => ({
  pool: {
    query: mocks.query,
    connect: mocks.connect,
  },
}));

import { getRuntimeSmtpConfig, saveAdminSettings } from "./admin-settings";

const originalSecret = process.env.AUTH_SECRET;

beforeEach(() => {
  process.env.AUTH_SECRET = "test-auth-secret-with-at-least-32-characters";
  mocks.query.mockReset().mockResolvedValue({ rows: [] });
  mocks.connect.mockReset();
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalSecret;
});

describe("runtime SMTP configuration", () => {
  it("returns null until host, username and password are configured", async () => {
    await expect(getRuntimeSmtpConfig()).resolves.toBeNull();
  });

  it("decrypts the password saved by the admin settings form", async () => {
    const stored = new Map<string, string>();
    const clientQuery = vi.fn(async (query: string, values?: unknown[]) => {
      if (query.includes("INSERT INTO app_settings")) {
        stored.set(String(values?.[0]), String(values?.[1]));
      }
      return { rows: [] };
    });
    const release = vi.fn();
    mocks.connect.mockResolvedValue({ query: clientQuery, release });

    await saveAdminSettings({
      smtp_host: "mail.example.test",
      smtp_port: "587",
      smtp_secure: "false",
      smtp_user: "zeitlotse@example.test",
      smtp_password: "secret-smtp-password",
      smtp_from: "Zeitlotse <zeitlotse@example.test>",
    }, "admin-user");

    mocks.query.mockResolvedValue({
      rows: [...stored.entries()].map(([key, value]) => ({ key, value })),
    });

    await expect(getRuntimeSmtpConfig()).resolves.toEqual({
      host: "mail.example.test",
      port: 587,
      secure: false,
      user: "zeitlotse@example.test",
      password: "secret-smtp-password",
      from: "Zeitlotse <zeitlotse@example.test>",
    });
    expect(release).toHaveBeenCalledOnce();
  });

  it("rejects a malformed encrypted SMTP password instead of silently falling back", async () => {
    mocks.query.mockResolvedValue({
      rows: [
        { key: "smtp_host", value: "mail.example.test" },
        { key: "smtp_user", value: "zeitlotse@example.test" },
        { key: "smtp_password", value: "not-an-encrypted-value" },
      ],
    });

    await expect(getRuntimeSmtpConfig()).rejects.toThrow(/Verschlüsselungsformat/);
  });
});
