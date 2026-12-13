const CACHE_NAME = "zeitlotse-shell-v2";
const OFFLINE_URL = "/offline.html";
const DB_NAME = "zeitlotse-offline";
const STORE_NAME = "pending-clock-actions";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([OFFLINE_URL, "/manifest.webmanifest", "/icon.svg"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })),
    );
  }
});

function openQueueDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "idempotencyKey" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Offline-Datenbank nicht verfügbar."));
  });
}

async function getPendingActions() {
  const db = await openQueueDatabase();
  const items = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)));
    request.onerror = () => reject(request.error);
  });
  db.close();
  return items;
}

async function deletePendingAction(idempotencyKey) {
  const db = await openQueueDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(idempotencyKey);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function getSignedInUserId() {
  try {
    const response = await fetch("/api/v1/profile", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) return null;
    const profile = await response.json();
    return typeof profile?.id === "string" ? profile.id : null;
  } catch {
    return null;
  }
}

async function syncClockQueue() {
  // Never replay a queue item unless it is explicitly bound to this session's user.
  const ownerUserId = await getSignedInUserId();
  if (!ownerUserId) return;

  const storedActions = await getPendingActions();
  const actions = storedActions.filter((action) => action.ownerUserId === ownerUserId);
  let synced = 0;
  for (const action of actions) {
    const response = await fetch("/api/v1/clock", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: action.action,
        idempotencyKey: action.idempotencyKey,
        occurredAt: action.occurredAt,
      }),
    });
    if (response.status === 401 || !response.ok) break;
    await deletePendingAction(action.idempotencyKey);
    synced += 1;
  }
  if (synced > 0) {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "ZEITLOTSE_SYNC_COMPLETE", synced });
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag === "zeitlotse-clock-sync") event.waitUntil(syncClockQueue());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ZEITLOTSE_SYNC_CLOCK_QUEUE") event.waitUntil(syncClockQueue());
});
