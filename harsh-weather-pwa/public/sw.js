/**
 * sw.js — Service Worker: Offline Cache + Background Sync
 *
 * Implements the spec's "先存后发" (store-first-then-send) offline strategy:
 *
 *  INSTALL  – caches the entire app shell so the app works with zero signal.
 *  FETCH    – serves app shell from cache (cache-first); passes API calls through.
 *  SYNC     – on 'sync-catches' tag, flushes all PENDING records from IndexedDB
 *             to POST /api/catches. Marks each record SYNCED on success.
 *             Fires a client message 'SYNC_COMPLETE' when done.
 *
 * The SW is registered (and updated) by app.js.
 */

const CACHE_NAME   = 'harsh-weather-pwa-v1';
const SYNC_TAG     = 'sync-catches';
const API_ENDPOINT = '/api/catches';

const APP_SHELL = [
  '/',
  '/index.html',
  '/app.js',
  '/camera.js',
  '/imu.js',
  '/haptic.js',
  '/voice.js',
  '/db.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

// ─── Install ───────────────────────────────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Caching app shell');
      return cache.addAll(APP_SHELL);
    }).then(() => self.skipWaiting())
  );
});

// ─── Activate ─────────────────────────────────────────────────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME)
          .map(k => { console.log('[SW] Deleting old cache:', k); return caches.delete(k); })
      )
    ).then(() => self.clients.claim())
  );
});

// ─── Fetch (cache-first for app shell; network-first for API) ─────────────

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Pass API calls directly to network (no caching)
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(event.request));
    return;
  }

  // App shell: cache-first
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
        }
        return response;
      }).catch(() => caches.match('/index.html'));
    })
  );
});

// ─── Background Sync ──────────────────────────────────────────────────────

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(syncPendingCatches());
  }
});

// Periodic background sync (Chrome 80+ – best effort)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'periodic-sync-catches') {
    event.waitUntil(syncPendingCatches());
  }
});

// ─── Sync logic ────────────────────────────────────────────────────────────
// Opens the IndexedDB directly from the SW context.

async function syncPendingCatches() {
  const db = await openDB();
  const pending = await getAllPending(db);

  if (pending.length === 0) return;

  console.log(`[SW] Syncing ${pending.length} pending catch(es)…`);

  let synced = 0;
  let failed = 0;

  for (const record of pending) {
    try {
      const response = await fetch(API_ENDPOINT, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(record),
      });

      if (response.ok) {
        await markSynced(db, record.id);
        synced++;
      } else {
        await markError(db, record.id, `HTTP ${response.status}`);
        failed++;
      }
    } catch (err) {
      await markError(db, record.id, err.message);
      failed++;
    }
  }

  console.log(`[SW] Sync complete – ${synced} synced, ${failed} failed`);

  // Notify all open clients
  const clients = await self.clients.matchAll({ type: 'window' });
  clients.forEach(client => client.postMessage({
    type: 'SYNC_COMPLETE',
    synced,
    failed,
  }));
}

// ─── IndexedDB helpers (SW context — no ES module imports) ─────────────────

const DB_NAME    = 'HarshWeatherPWA';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = e => resolve(e.target.result);
    req.onerror   = e => reject(e.target.error);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('catches')) {
        const s = db.createObjectStore('catches', { keyPath: 'id', autoIncrement: true });
        s.createIndex('syncStatus', 'syncStatus', { unique: false });
      }
      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', { keyPath: 'id', autoIncrement: true });
      }
    };
  });
}

function wrap(req) {
  return new Promise((res, rej) => {
    req.onsuccess = e => res(e.target.result);
    req.onerror   = e => rej(e.target.error);
  });
}

async function getAllPending(db) {
  const tx    = db.transaction('catches', 'readonly');
  const idx   = tx.objectStore('catches').index('syncStatus');
  const pending = await wrap(idx.getAll('PENDING'));
  const errors  = await wrap(idx.getAll('ERROR'));
  return [...pending, ...errors];
}

async function markSynced(db, id) {
  const tx    = db.transaction('catches', 'readwrite');
  const store = tx.objectStore('catches');
  const rec   = await wrap(store.get(id));
  if (!rec) return;
  rec.syncStatus = 'SYNCED';
  rec.syncedAt   = new Date().toISOString();
  await wrap(store.put(rec));
}

async function markError(db, id, msg) {
  const tx    = db.transaction('catches', 'readwrite');
  const store = tx.objectStore('catches');
  const rec   = await wrap(store.get(id));
  if (!rec) return;
  rec.syncStatus = 'ERROR';
  rec.syncError  = msg;
  await wrap(store.put(rec));
}
