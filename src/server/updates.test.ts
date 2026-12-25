import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/server/api", () => ({ ApiError: class extends Error {} }));
const commit = (sha: string, message: string) => ({ sha, commit: { message, committer: { date: "2027-01-02T10:00:00Z" } } });
const answer = [commit("c", "Merge pull request #1"), commit("b", "Neue Funktion\n\nDetails"), commit("a", "Alt")];

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

async function check(installed: string, response: () => Promise<Response>) {
  vi.stubEnv("APP_COMMIT", installed);
  vi.stubGlobal("fetch", vi.fn(response));
  return (await import("./updates")).checkForUpdate();
}

it("compares the installed commit with the main branch", async () => {
  const ok = async () => Response.json(answer);
  expect(await check("c", ok)).toEqual({ state: "current", changes: [] });
  vi.resetModules();
  expect(await check("a", ok)).toEqual({ state: "available", changes: [{ title: "Neue Funktion", date: "2027-01-02" }] });
  vi.resetModules();
  expect((await check("x", ok)).state).toBe("unknown");
});

it("reports an unreachable GitHub", async () => {
  await expect(check("a", async () => new Response("", { status: 403 }))).rejects.toThrow("GitHub");
});
