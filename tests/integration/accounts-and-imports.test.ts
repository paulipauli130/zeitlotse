import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as update from "@/app/api/v1/admin/update/route";
import * as users from "@/app/api/v1/admin/users/route";
import * as calendar from "@/app/api/v1/calendar/route";
import { POST as importEvents } from "@/app/api/v1/calendar/import/route";
import * as links from "@/app/api/v1/calendar/links/route";
import { POST as fetchLink } from "@/app/api/v1/calendar/links/fetch/route";
import * as privacy from "@/app/api/v1/privacy/export/route";
import * as standby from "@/app/api/v1/standby-days/route";
import * as workdays from "@/app/api/v1/workdays/route";
import { POST as close } from "@/app/api/v1/workdays/close/route";
import { accountCode } from "@/lib/account-code";
import { loadDayDetails } from "@/server/report-details";
import { call, createUser, day, PASSWORD, pool, signIn, type TestUser } from "./helpers";

let user: TestUser;
beforeEach(async () => { user = await createUser(); });
const add = (body: object) => call(calendar.POST, user, "POST", { idempotencyKey: randomUUID(), ...body });
const list = async (from: string, to = from) => (await call(calendar.GET, user, "GET", undefined, `?from=${from}&to=${to}`)).body.entries as Array<Record<string, unknown>>;

describe("standby", () => {
  it("coincides with vacation and counts only the credited hours", async () => {
    await add({ kind: "vacation", startsOn: day(-2), endsOn: day(-1) });
    expect((await add({ kind: "standby", startsOn: day(-2), endsOn: day(-1), durationMinutes: 900, creditMinutes: 120 })).body.dates).toHaveLength(2);
    expect((await list(day(-2))).map((entry) => entry.kind).sort()).toEqual(["standby", "vacation"]);
    expect((await call(close, user, "POST", { localDate: day(-2) })).body.balanceMinutes).toBe(120);
    expect((await loadDayDetails(user.id, day(-2), day(-2))).get(day(-2))).toMatchObject({ kind: "vacation", standbyMinutes: 900 });
  });

  it("is only a note without credit and leaves closed days alone otherwise", async () => {
    await call(close, user, "POST", { localDate: day(-3) });
    const credited = await add({ kind: "standby", startsOn: day(-3), endsOn: day(-3), durationMinutes: 600, creditMinutes: 60 });
    expect(credited.status).toBe(409);
    expect((await add({ kind: "standby", startsOn: day(-3), endsOn: day(-3), durationMinutes: 600 })).status).toBe(201);
    const [entry] = await list(day(-3));
    const change = { id: entry.id, localDate: day(-3), description: "Winterdienst" };
    expect((await call(standby.PATCH, user, "PATCH", { ...change, durationMinutes: 700, creditMinutes: 0 })).status).toBe(200);
    expect((await call(standby.PATCH, user, "PATCH", { ...change, durationMinutes: 700, creditMinutes: 30 })).status).toBe(409);
    expect((await call(standby.PATCH, user, "PATCH", { ...change, durationMinutes: 700, creditMinutes: 701 })).status).toBe(400);
    expect((await call(standby.DELETE, user, "DELETE", { id: entry.id })).body.reopenedDates).toEqual([]);
    expect((await add({ kind: "standby", startsOn: day(5), endsOn: day(5) })).status).toBe(400);
  });

  it("reopens a closed day when credited hours are deleted and goes with the workday", async () => {
    await add({ kind: "standby", startsOn: day(-4), endsOn: day(-4), durationMinutes: 600, creditMinutes: 60 });
    await call(close, user, "POST", { localDate: day(-4) });
    const other = await createUser();
    const [entry] = await list(day(-4));
    expect((await call(standby.DELETE, other, "DELETE", { id: entry.id })).status).toBe(404);
    expect((await call(standby.DELETE, user, "DELETE", { id: entry.id })).body.reopenedDates).toEqual([day(-4)]);
    await add({ kind: "standby", startsOn: day(-4), endsOn: day(-4), durationMinutes: 600, creditMinutes: 60 });
    expect((await call(workdays.DELETE, user, "DELETE", { localDate: day(-4) })).status).toBe(200);
    expect(await list(day(-4))).toEqual([]);
  });
});

describe("calendar import", () => {
  it("takes over several events once", async () => {
    await add({ kind: "public_holiday", startsOn: "2027-03-26", endsOn: "2027-03-26" });
    const body = {
      idempotencyKey: randomUUID(),
      items: [
        { kind: "vacation", startsOn: "2027-03-25", endsOn: "2027-03-27", description: "Ostern" },
        { kind: "standby", startsOn: "2027-03-27", endsOn: "2027-03-27", durationMinutes: 900 },
        { kind: "school", startsOn: "2027-03-30", endsOn: "2027-03-30", creditMinutes: 420 },
      ],
    };
    expect((await call(importEvents, user, "POST", body)).body).toEqual({ created: 4, skipped: 1 });
    expect((await call(importEvents, user, "POST", body)).body).toEqual({ created: 0, skipped: 0 });
    expect(await list("2027-03-25", "2027-03-30")).toHaveLength(5);
    expect((await call(importEvents, user, "POST", { ...body, items: [{ kind: "work", startsOn: "2027-03-25", endsOn: "2027-03-25" }] })).status).toBe(400);
    const long = Array.from({ length: 4 }, (_, index) => ({ kind: "vacation", startsOn: `${2030 + index}-01-01`, endsOn: `${2030 + index}-12-31` }));
    expect((await call(importEvents, user, "POST", { idempotencyKey: randomUUID(), items: long })).status).toBe(400);
  });

  it("stores links encrypted, shows only their host and refuses internal addresses", async () => {
    const secret = "geheimes-token-" + randomUUID();
    const created = await call(links.POST, user, "POST", { name: "Dienstplan", url: "webcal://calendar.example.com/" + secret + ".ics" });
    expect(created.status).toBe(201);
    const stored = await pool.query("SELECT encrypted_url FROM calendar_links WHERE user_id = $1", [user.id]);
    expect(stored.rows[0].encrypted_url).not.toContain(secret);
    const listed = await call(links.GET, user, "GET");
    expect(listed.body).toEqual([{ id: created.body.id, name: "Dienstplan", host: "calendar.example.com" }]);
    expect(JSON.stringify((await call(privacy.GET, user, "GET")).body)).not.toContain(secret);
    expect((await call(links.POST, user, "POST", { name: "Dienstplan", url: "https://example.com/b.ics" })).status).toBe(409);
    for (const url of ["http://example.com/a.ics", "https://127.0.0.1/a.ics", "https://db/a.ics", "https://10.0.0.1/a.ics"]) {
      expect((await call(links.POST, user, "POST", { name: url, url })).status, url).toBe(400);
    }
    const other = await createUser();
    expect((await call(fetchLink, other, "POST", { id: created.body.id })).status).toBe(404);
    expect((await call(links.DELETE, other, "DELETE", { id: created.body.id })).status).toBe(404);
    expect((await call(links.DELETE, user, "DELETE", { id: created.body.id })).status).toBe(200);
  });
});

describe("account administration", () => {
  const act = (actor: TestUser, target: TestUser, action: string, currentPassword = PASSWORD) => call(users.POST, actor, "POST", { userId: target.id, action, currentPassword });

  it("lists accounts without personal data and only for administrators", async () => {
    const admin = await createUser({ role: "admin" });
    expect((await call(users.GET, user, "GET")).status).toBe(403);
    expect((await call(users.GET, null, "GET")).status).toBe(403);
    const body = (await call(users.GET, admin, "GET")).body as Array<Record<string, unknown>>;
    const entry = body.find((item) => item.id === user.id)!;
    expect(Object.keys(entry).sort()).toEqual(["code", "createdMonth", "id", "locked", "role", "secured", "self", "verified"]);
    expect(entry).toMatchObject({ code: accountCode(user.id), role: "user", locked: false, self: false });
    expect(JSON.stringify(body)).not.toContain("@");
    expect(JSON.stringify(body)).not.toContain("Test Person");
  });

  it("locks an account completely until it is unlocked", async () => {
    const admin = await createUser({ role: "admin" });
    expect((await act(user, admin, "lock")).status).toBe(403);
    expect((await act(admin, user, "lock", "falsch-falsch-1")).status).toBe(403);
    expect((await act(admin, user, "lock")).status).toBe(200);
    expect((await call(calendar.GET, user, "GET")).status).toBe(401);
    const refused = await signIn(user.email);
    expect(refused.status).toBe(403);
    expect(refused.body.message).toContain("gesperrt");
    expect((await signIn(user.email, "falsches-Passwort-1")).body.message).not.toContain("gesperrt");
    await act(admin, user, "unlock");
    expect((await signIn(user.email)).status).toBe(200);
  });

  it("changes roles, deletes accounts and always keeps the acting administrator", async () => {
    const admin = await createUser({ role: "admin" });
    expect((await act(admin, admin, "delete")).status).toBe(409);
    await add({ kind: "vacation", startsOn: day(-2), endsOn: day(-2) });
    await call(close, user, "POST", { localDate: day(-2) });
    await act(admin, user, "make_admin");
    const results = await Promise.all([act(admin, user, "make_user"), act(user, admin, "make_user")]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 403]);
    const winner = results[0].status === 200 ? [admin, user] : [user, admin];
    expect((await act(winner[0], winner[1], "delete")).status).toBe(200);
    expect((await pool.query("SELECT 1 FROM ledger_entries WHERE user_id = $1", [winner[1].id])).rowCount).toBe(0);
    expect((await act(winner[0], winner[1], "delete")).status).toBe(404);
    const log = await pool.query("SELECT action FROM audit_events WHERE user_id = $1 AND action = 'admin.user_delete'", [winner[0].id]);
    expect(log.rowCount).toBe(1);
  });
});

describe("web update", () => {
  it("only leaves a request and reports the state written by the server", async () => {
    const admin = await createUser({ role: "admin" });
    const directory = await mkdtemp(join(tmpdir(), "zeitlotse-bridge-"));
    await mkdir(join(directory, "request"));
    await mkdir(join(directory, "status"));
    vi.stubEnv("UPDATE_BRIDGE_DIR", directory);
    try {
      const start = (currentPassword = PASSWORD) => call(update.POST, admin, "POST", { currentPassword });
      const state = async () => (await call(update.GET, admin, "GET")).body.update;
      expect((await call(update.GET, user, "GET")).status).toBe(403);
      expect((await call(update.POST, user, "POST", { currentPassword: PASSWORD })).status).toBe(403);
      expect(await state()).toMatchObject({ enabled: false, state: "idle" });
      expect((await start()).status).toBe(409);
      await writeFile(join(directory, "status/enabled"), "");
      expect((await start("falsch-falsch-1")).status).toBe(403);
      expect(await readdir(join(directory, "request"))).toEqual([]);
      expect((await start()).body.update.state).toBe("requested");
      expect(await readdir(join(directory, "request"))).toEqual(["update"]);
      expect((await start()).status).toBe(409);
      await rm(join(directory, "request/update"));
      await writeFile(join(directory, "status/state"), "running " + new Date().toISOString() + "\n");
      await writeFile(join(directory, "status/update.log"), "GEHEIM=1\n[Zeitlotse-Update] Prüfe die Verbindung.\n");
      expect(await state()).toMatchObject({ state: "running", log: ["Prüfe die Verbindung."] });
      expect((await start()).status).toBe(409);
      await writeFile(join(directory, "status/state"), "failed " + new Date().toISOString() + "\n");
      expect((await state()).state).toBe("failed");
      const development = (confirmDevelopment?: boolean) => call(update.POST, admin, "POST", { currentPassword: PASSWORD, source: "dev", confirmDevelopment });
      expect((await development()).status).toBe(400);
      expect(await readdir(join(directory, "request"))).toEqual([]);
      expect((await development(true)).status).toBe(200);
      expect((await readdir(join(directory, "request"))).sort()).toEqual(["dev", "update"]);
      // A later normal update must not install the development version again.
      await rm(join(directory, "request/update"));
      expect((await start()).status).toBe(200);
      expect(await readdir(join(directory, "request"))).toEqual(["update"]);
    } finally {
      vi.unstubAllEnvs();
      await rm(directory, { recursive: true });
    }
  });
});
