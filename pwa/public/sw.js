/**
 * Service Worker – Halifax Harbour ID Recorder
 *
 * Strategy:
 *   - App shell (HTML/JS/CSS/icons): Cache-first, updated on install.
 *   - API POST /api/records: Network-first; on failure, queue via Background Sync.
 *   - API GET  /api/records:  Network-first with IndexedDB fallback (handled in app).
 *
 * Background Sync tag: 'sync-records'
 * Periodic Background Sync tag: 'periodic-sync-records' (registered from app.js)
 */

const CACHE_VERSION = 'v1';
const STATIC_CACHE = `harbourID-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `harbourID-runtime-${CACHE_VERSION}`;
const SYNC_TAG = 'sync-records';

const APP_SHELL = [
  '/',
  '/index.html',
  '/app.js',
  '/db.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

// ─── Install: pre-cache app shell ────────────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// ─── Activate: remove stale caches ───────────────────────────────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ─── Fetch: route requests ───────────────────────────────────────────────────

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // API writes: network-only; on failure stash in IDB via message to client
  if (url.pathname.startsWith('/api/') && request.method !== 'GET') {
    event.respondWith(handleApiWrite(request));
    return;
  }

  // API reads: network-first, fall through to cache
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request, RUNTIME_CACHE));
    return;
  }

  // App shell: cache-first
  event.respondWith(cacheFirst(request, STATIC_CACHE));
});

// ─── Cache strategies ─────────────────────────────────────────────────────────

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // Nothing to fall back to for static assets; browser will show its own error
    return new Response('Offline – resource not cached', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    return (
      cached ||
      new Response(JSON.stringify({ error: 'offline', cached: false }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  }
}

async function handleApiWrite(request) {
  try {
    const response = await fetch(request.clone());
    return response;
  } catch {
    // Network unavailable – tell the page so it can persist locally
    return new Response(
      JSON.stringify({ error: 'offline', queued: true }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}

// ─── Background Sync ──────────────────────────────────────────────────────────

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(syncPendingRecords());
  }
});

// ─── Periodic Background Sync ─────────────────────────────────────────────────

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'periodic-sync-records') {
    event.waitUntil(syncPendingRecords());
  }
});

// ─── Core sync logic (runs inside SW) ────────────────────────────────────────

async function syncPendingRecords() {
  let db;
  try {
    db = await openIDB();
  } catch (err) {
    console.error('[SW] Cannot open IDB:', err);
    return;
  }

  const queue = await getAllFromStore(db, 'syncQueue');
  if (queue.length === 0) return;

  const results = await Promise.allSettled(
    queue.map((record) => pushRecord(db, record))
  );

  // Notify open clients about the sync result
  const clients = await self.clients.matchAll({ type: 'window' });
  const succeeded = results.filter((r) => r.status === 'fulfilled').length;
  clients.forEach((client) =>
    client.postMessage({
      type: 'SYNC_COMPLETE',
      synced: succeeded,
      failed: results.length - succeeded,
    })
  );
}

async function pushRecord(db, record) {
  const response = await fetch('/api/records', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  });

  if (!response.ok) {
    throw new Error(`Server responded ${response.status}`);
  }

  const { id: serverId } = await response.json();

  // Update the main records store
  await updateRecordInIDB(db, record.localId, serverId);
  // Remove from queue
  await deleteFromStore(db, 'syncQueue', record.localId);
}

// ─── Minimal IDB helpers used inside the SW (no ES module imports in SW) ─────

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('harbourIDDb', 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('records')) {
        const s = db.createObjectStore('records', {
          keyPath: 'localId',
          autoIncrement: true,
        });
        s.createIndex('syncStatus', 'syncStatus', { unique: false });
        s.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', { keyPath: 'localId' });
      }
    };
  });
}

function getAllFromStore(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function updateRecordInIDB(db, localId, serverId) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    const store = tx.objectStore('records');
    const getReq = store.get(localId);
    getReq.onsuccess = () => {
      const record = getReq.result;
      if (!record) return resolve();
      record.syncStatus = 'synced';
      record.serverId = serverId;
      const putReq = store.put(record);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

function deleteFromStore(db, storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// ─── Push notification (optional) ────────────────────────────────────────────

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'HarbourID', {
      body: data.body || 'Sync complete.',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
    })
  );
});
