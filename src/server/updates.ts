import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { readLimitedBody } from "@/server/request-body";
import { ApiError } from "@/server/api";

/**
 * The app has no access to Docker or the server. It can only leave an empty file in a shared folder.
 * A second empty file asks for the development version instead of main.
 * A service on the server (scripts/enable-web-update.sh) notices it and runs scripts/update.sh.
 * The status folder is mounted read-only.
 */
const REPOSITORY = "https://api.github.com/repos/paulipauli130/zeitlotse";
const bridge = () => process.env.UPDATE_BRIDGE_DIR || "";
const file = (name: string) => bridge() + "/" + name;
const exists = (name: string) => bridge() ? stat(/* turbopackIgnore: true */ file(name)).then((info) => info, () => null) : Promise.resolve(null);

export const installedVersion = () => ({ version: process.env.APP_VERSION || "unbekannt", commit: process.env.APP_COMMIT || null });

export type UpdateState = "idle" | "requested" | "running" | "success" | "current" | "failed" | "unresponsive";
export type UpdateStatus = { enabled: boolean; state: UpdateState; changedAt: string | null; log: string[] };

const RUN_LIMIT_MS = 60 * 60_000;
const PICKUP_LIMIT_MS = 60_000;

export async function getUpdateStatus(now = Date.now()): Promise<UpdateStatus> {
  if (!await exists("status/enabled")) return { enabled: false, state: "idle", changedAt: null, log: [] };
  const request = await exists("request/update");
  if (request) return { enabled: true, state: now - request.mtimeMs > PICKUP_LIMIT_MS ? "unresponsive" : "requested", changedAt: request.mtime.toISOString(), log: [] };
  const [text, log] = await Promise.all(["status/state", "status/update.log"].map((name) => readFile(/* turbopackIgnore: true */ file(name), "utf8").catch(() => "")));
  const [, name, changedAt] = /^(running|success|current|failed) (\S+)$/m.exec(text) ?? [];
  if (!name || Number.isNaN(Date.parse(changedAt))) return { enabled: true, state: "idle", changedAt: null, log: [] };
  const state = name === "running" && now - Date.parse(changedAt) > RUN_LIMIT_MS ? "failed" : name as UpdateState;
  // Only the script's own messages; build output stays on the server.
  const messages = [...log.matchAll(/^\[Zeitlotse-Update\] (.+)$/gm)].map((match) => match[1].slice(0, 300));
  return { enabled: true, state, changedAt, log: messages.slice(-12) };
}

export type BackupStatus = { automatic: boolean; lastAt: string | null; overdue: boolean };

/** scripts/backup.sh leaves the time of the last backup in the status folder, if it may write there. */
export async function getBackupStatus(now = Date.now()): Promise<BackupStatus> {
  const [automatic, last] = await Promise.all([exists("status/auto-backup"), exists("status/backup")]);
  return { automatic: Boolean(automatic), lastAt: last?.mtime.toISOString() ?? null, overdue: Boolean(automatic) && now - (last ?? automatic)!.mtimeMs > 36 * 60 * 60_000 };
}

/** "main" is the normal version, "dev" the unfinished one an administrator has to confirm. */
export type UpdateSource = "main" | "dev";

export async function requestUpdate(source: UpdateSource = "main"): Promise<void> {
  const status = await getUpdateStatus();
  if (!status.enabled) throw new ApiError("Das Update über die Weboberfläche ist auf diesem Server noch nicht eingerichtet.");
  if (status.state === "running" || status.state === "requested") throw new ApiError("Es läuft bereits ein Update.");
  // Must be settled first: the service starts as soon as "update" exists.
  if (source === "dev") await writeFile(/* turbopackIgnore: true */ file("request/dev"), "");
  else await rm(/* turbopackIgnore: true */ file("request/dev"), { force: true });
  await writeFile(/* turbopackIgnore: true */ file("request/update"), "");
}

/** "development": newer than main, so there is no normal update until main contains it. */
export type UpdateCheck = { source: UpdateSource; state: "current" | "available" | "development" | "unknown"; changes: Array<{ title: string; date: string }> };
type Commit = { sha: string; commit: { message: string; committer: { date: string } } };
const cached = new Map<UpdateSource, { at: number; commits: Commit[] }>();

async function latestCommits(source: UpdateSource, now: number): Promise<Commit[]> {
  const known = cached.get(source);
  if (known && now - known.at < 60_000) return known.commits;
  try {
    const response = await fetch(REPOSITORY + "/commits?sha=" + source + "&per_page=100", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Zeitlotse" }, signal: AbortSignal.timeout(12_000), cache: "no-store", redirect: "error",
    });
    const body = response.ok ? await readLimitedBody(response, 2 * 1024 * 1024) : null;
    if (!body) throw new Error("HTTP_" + response.status);
    const commits = JSON.parse(new TextDecoder().decode(body)) as Commit[];
    if (!Array.isArray(commits) || !commits.length) throw new Error("INVALID_ANSWER");
    cached.set(source, { at: now, commits });
    return commits;
  } catch {
    throw new ApiError("GitHub ist gerade nicht erreichbar. Versuche es später erneut.", 502);
  }
}

/** Compares the installed commit with a branch on GitHub. Nothing about this server is sent. */
export async function checkForUpdate(source: UpdateSource = "main", now = Date.now()): Promise<UpdateCheck> {
  const installed = (entry: Commit) => entry.sha === installedVersion().commit;
  const commits = await latestCommits(source, now);
  const position = commits.findIndex(installed);
  if (position < 0 && source === "main" && (await latestCommits("dev", now)).some(installed)) return { source, state: "development", changes: [] };
  const changes = commits.slice(0, Math.max(position, 0))
    .filter((entry) => !entry.commit.message.startsWith("Merge "))
    .map((entry) => ({ title: entry.commit.message.split("\n", 1)[0].slice(0, 200), date: entry.commit.committer.date.slice(0, 10) }));
  return { source, state: position === 0 ? "current" : position > 0 ? "available" : "unknown", changes };
}
