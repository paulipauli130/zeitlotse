export type ClockAction = "clock_in" | "clock_out" | "break_start" | "break_end";
export type PendingClockAction = {
  idempotencyKey: string;
  action: ClockAction;
  occurredAt: string;
};

const DATABASE = "zeitlotse-offline";
const STORE = "pending-clock-actions";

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

export async function enqueueClockAction(action: PendingClockAction): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(action);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Offline-Buchung konnte nicht gespeichert werden."));
    transaction.onabort = () => reject(transaction.error || new Error("Offline-Buchung wurde abgebrochen."));
  });
  db.close();
  try {
    const registration = await navigator.serviceWorker?.ready;
    const syncRegistration = registration as (ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }) | undefined;
    await syncRegistration?.sync?.register("zeitlotse-clock-sync");
  } catch { /* Online-page synchronization remains the fallback. */ }
}

async function listPending(): Promise<PendingClockAction[]> {
  const db = await openDatabase();
  const items = await new Promise<PendingClockAction[]>((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as PendingClockAction[]).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)));
    request.onerror = () => reject(request.error || new Error("Offline-Buchungen konnten nicht gelesen werden."));
  });
  db.close();
  return items;
}

async function removePending(idempotencyKey: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).delete(idempotencyKey);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Offline-Buchung konnte nicht entfernt werden."));
  });
  db.close();
}

export async function syncPendingClockActions(): Promise<{ synced: number; remaining: number; error?: string }> {
  const pending = await listPending();
  let synced = 0;
  for (const action of pending) {
    let response: Response;
    try {
      response = await fetch("/api/v1/clock", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
    } catch {
      return { synced, remaining: pending.length - synced, error: "Keine Verbindung. Buchungen bleiben lokal gespeichert." };
    }
    if (response.status === 401) return { synced, remaining: pending.length - synced, error: "Bitte erneut anmelden, um Offline-Buchungen zu synchronisieren." };
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      return { synced, remaining: pending.length - synced, error: body.error || "Eine Offline-Buchung benötigt eine manuelle Prüfung." };
    }
    await removePending(action.idempotencyKey);
    synced += 1;
  }
  return { synced, remaining: 0 };
}
