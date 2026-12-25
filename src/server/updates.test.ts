import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/server/api", () => ({ ApiError: class extends Error {} }));
const commit = (sha: string, message: string) => ({ sha, commit: { message, committer: { date: "2027-01-02T10:00:00Z" } } });
const answer = [commit("c", "Merge pull request #1"), commit("b", "Neue Funktion\n\nDetails"), commit("a", "Alt")];

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

async function check(installed: string, response: (url: string) => Promise<Response>, source: "main" | "dev" = "main") {
  vi.stubEnv("APP_COMMIT", installed);
  vi.stubGlobal("fetch", vi.fn(response));
  return (await import("./updates")).checkForUpdate(source);
}

it("compares the installed commit with the main branch", async () => {
  const ok = async () => Response.json(answer);
  expect(await check("c", ok)).toEqual({ source: "main", state: "current", changes: [] });
  vi.resetModules();
  expect(await check("a", ok)).toEqual({ source: "main", state: "available", changes: [{ title: "Neue Funktion", date: "2027-01-02" }] });
  vi.resetModules();
  expect((await check("x", ok)).state).toBe("unknown");
});

it("offers the development version only when asked for it", async () => {
  const ok = async (url: string) => Response.json(url.includes("sha=dev") ? [commit("d", "In Arbeit"), ...answer] : answer);
  expect(await check("c", ok)).toMatchObject({ source: "main", state: "current" });
  vi.resetModules();
  expect(await check("c", ok, "dev")).toMatchObject({ source: "dev", state: "available", changes: [{ title: "In Arbeit" }] });
  vi.resetModules();
  expect(await check("d", ok)).toEqual({ source: "main", state: "development", changes: [] });
});

it("reports an unreachable GitHub", async () => {
  await expect(check("a", async () => new Response("", { status: 403 }))).rejects.toThrow("GitHub");
});
