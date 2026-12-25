export type ClockAction = "clock_in" | "clock_out" | "break_start" | "break_end";
export type PendingClockAction = {
  idempotencyKey: string;
  action: ClockAction;
  occurredAt: string;
  /** Missing only on legacy entries created before user-scoped queues were introduced. */
  ownerUserId?: string;
  /** Order of creation; several actions can fall into the same minute. */
  sequence?: number;
  /** Set when the server refused the action for good. It is kept for the user but not sent again. */
  rejection?: string;
};

export type SyncResult = { synced: number; rejected: number; error?: string };

const DATABASE = "zeitlotse-offline";
const STORE = "pending-clock-actions";

export function partitionPendingClockActions(actions: PendingClockAction[], ownerUserId: string) {
  const owned: PendingClockAction[] = [];
  const unassigned: PendingClockAction[] = [];
  for (const action of actions) {
    if (!action.ownerUserId) unassigned.push(action);
    else if (action.ownerUserId === ownerUserId) owned.push(action);
  }
  return { owned, unassigned };
}

export function comparePendingClockActions(a: PendingClockAction, b: PendingClockAction): number {
  return a.occurredAt.localeCompare(b.occurredAt) || (a.sequence ?? 0) - (b.sequence ?? 0);
}

/** A 4xx answer will not change on a retry, except for missing sign-in, origin or rate limits. */
export function isFinalRejection(status: number): boolean {
  return status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status);
}

/**
 * What an answer means for a booking. Only the app itself may settle it: a captive portal, proxy or
 * login page in between answers too, but never with this JSON.
 */
export async function readClockAnswer(response: Response): Promise<{ outcome: "booked" | "rejected" | "waiting"; error?: string }> {
  const body = await response.json().catch(() => null) as { success?: unknown; error?: unknown } | null;
  if (response.ok && body?.success === true) return { outcome: "booked" };
  const error = typeof body?.error === "string" ? body.error : undefined;
  return { outcome: error && isFinalRejection(response.status) ? "rejected" : "waiting", error };
}

type ClockState = { working: boolean; onBreak: boolean };

/** The state after the waiting actions, so that the matching buttons are offered while offline. */
export function applyPendingClockActions(state: ClockState, actions: PendingClockAction[]): ClockState {
  return actions.filter((action) => !action.rejection).reduce((current, { action }) => {
    if (action === "clock_in") return { working: true, onBreak: false };
    if (action === "clock_out") return { working: false, onBreak: false };
    return { working: current.working, onBreak: action === "break_start" };
  }, state);
}

let lastSequence = 0;
function nextSequence(): number {
  lastSequence = Math.max(Date.now(), lastSequence + 1);
  return lastSequence;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "idempotencyKey" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Offline-Speicher konnte nicht geöffnet werden."));
  });
}

async function write(change: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      change(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve();
      transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error("Offline-Buchung konnte nicht gespeichert werden."));
    });
  } finally {
    db.close();
  }
}

export async function enqueueClockAction(action: Pick<PendingClockAction, "idempotencyKey" | "action" | "occurredAt">, ownerUserId: string): Promise<void> {
  if (!ownerUserId) throw new Error("Offline-Buchung kann keinem Benutzerkonto zugeordnet werden.");
  await write((store) => store.put({ ...action, ownerUserId, sequence: nextSequence() }));
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const syncRegistration = registration as (ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }) | undefined;
    await syncRegistration?.sync?.register("zeitlotse-clock-sync");
  } catch { /* The open page synchronises on its own as well. */ }
}

/** Removes everything this account has left here, e.g. after it was deleted. */
export async function clearClockActions(ownerUserId: string): Promise<void> {
  for (const action of await listPendingClockActions(ownerUserId)) if (action.ownerUserId === ownerUserId) await discardClockAction(action.idempotencyKey);
}

export const discardClockAction = (idempotencyKey: string) => write((store) => store.delete(idempotencyKey));

/** Waiting and refused actions of this account, plus entries from before queues were bound to one. */
export async function listPendingClockActions(ownerUserId: string): Promise<PendingClockAction[]> {
  const db = await openDatabase();
  try {
    const items = await new Promise<PendingClockAction[]>((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as PendingClockAction[]);
      request.onerror = () => reject(request.error || new Error("Offline-Buchungen konnten nicht gelesen werden."));
    });
    const { owned, unassigned } = partitionPendingClockActions(items.sort(comparePendingClockActions), ownerUserId);
    return [...unassigned.map((item) => ({ ...item, rejection: "Ohne Benutzerzuordnung gespeichert und deshalb nicht übertragen." })), ...owned];
  } finally {
    db.close();
  }
}

/** Page and service worker must not send the queue at the same time. */
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request("zeitlotse-clock-sync", work) as Promise<T> : work();
}

/** Keep the behaviour in line with syncClockQueue in public/sw.js. */
export function syncPendingClockActions(ownerUserId: string): Promise<SyncResult> {
  return exclusive(async () => {
    const result: SyncResult = { synced: 0, rejected: 0 };
    const pending = (await listPendingClockActions(ownerUserId)).filter((action) => !action.rejection);
    for (const action of pending) {
      let response: Response;
      try {
        response = await fetch("/api/v1/clock", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: action.action, idempotencyKey: action.idempotencyKey, occurredAt: action.occurredAt, accountId: ownerUserId }),
        });
      } catch {
        return { ...result, error: "Keine Verbindung. Buchungen bleiben lokal gespeichert." };
      }
      const { outcome, error } = await readClockAnswer(response);
      if (outcome === "booked") {
        await discardClockAction(action.idempotencyKey);
        result.synced += 1;
      } else if (outcome === "rejected") {
        await write((store) => store.put({ ...action, rejection: error }));
        result.rejected += 1;
      } else {
        return { ...result, error: response.status === 401 ? "Bitte erneut anmelden, um Offline-Buchungen zu synchronisieren." : response.status === 403 && error ? error : "Der Server ist gerade nicht erreichbar. Buchungen bleiben lokal gespeichert." };
      }
    }
    return result;
  });
}
