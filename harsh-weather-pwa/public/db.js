/**
 * db.js — Offline-First IndexedDB Storage Layer
 *
 * Implements the spec's "先存后发" (store-first-then-send) mechanism:
 *
 *  All catch records (GPS, photos, measurements, decisions) are written to
 *  IndexedDB before any network request. A separate syncQueue store tracks
 *  records awaiting upload. When connectivity returns, the Service Worker
 *  flushes the queue silently.
 *
 * Object stores:
 *  catches   – every catch record; fields include gps, photoDataUrl, result
 *  syncQueue – pending record IDs waiting to be uploaded
 *
 * API:
 *   db.open()
 *   db.saveCatch(record)       → id
 *   db.getAllCatches()          → catch[]
 *   db.getCatch(id)             → catch
 *   db.markSynced(id)
 *   db.markSyncError(id, msg)
 *   db.getPendingCatches()      → catch[]
 *   db.enqueueSync(id)
 *   db.dequeueSync(id)
 *   db.getPendingQueue()        → {id}[]
 *   db.getStats()               → {total, pending, synced, error}
 *   db.deleteAll()
 */

const DB_NAME    = 'HarshWeatherPWA';
const DB_VERSION = 1;

let _db = null;

// ─── Open / schema ─────────────────────────────────────────────────────────

function open() {
  if (_db) return Promise.resolve(_db);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Main catch record store
      if (!db.objectStoreNames.contains('catches')) {
        const store = db.createObjectStore('catches', {
          keyPath:       'id',
          autoIncrement: true,
        });
        store.createIndex('syncStatus', 'syncStatus', { unique: false });
        store.createIndex('timestamp',  'timestamp',  { unique: false });
        store.createIndex('result',     'result',     { unique: false });
      }

      // Sync queue (only IDs; avoids duplicating large photo data)
      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', {
          keyPath:       'id',
          autoIncrement: true,
        });
      }
    };

    req.onsuccess = (e) => {
      _db = e.target.result;
      console.log('[DB] IndexedDB opened:', DB_NAME, 'v', DB_VERSION);
      resolve(_db);
    };

    req.onerror = (e) => reject(e.target.error);
  });
}

// ─── Generic helpers ───────────────────────────────────────────────────────

function _tx(storeName, mode = 'readonly') {
  if (!_db) throw new Error('[DB] Database not open – call db.open() first');
  return _db.transaction(storeName, mode).objectStore(storeName);
}

function _wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror   = (e) => reject(e.target.error);
  });
}

function _getAll(storeName) {
  return _wrap(_tx(storeName, 'readonly').getAll());
}

// ─── Catch record CRUD ─────────────────────────────────────────────────────

/**
 * @param {object} record
 *   {
 *     photoDataUrl: string,   // base64 JPEG from camera.js
 *     result:       string,   // 'KEEP' | 'RELEASE' | 'ILLEGAL'
 *     imuScore:     number,
 *     lux:          number,
 *     torchOn:      boolean,
 *     captureMode:  string,   // 'SINGLE_FRAME' | 'MULTI_FRAME_FUSION'
 *     gps:          { lat, lng, accuracy, altitude },
 *     vesselId:     string,
 *     notes:        string,
 *   }
 * @returns {Promise<number>} auto-increment id
 */
async function saveCatch(record) {
  const entry = {
    ...record,
    timestamp:  record.timestamp  || new Date().toISOString(),
    syncStatus: 'PENDING',
    syncError:  null,
  };

  const store = _tx('catches', 'readwrite');
  const id    = await _wrap(store.add(entry));

  // Also enqueue for background sync
  await enqueueSync(id);

  console.log(`[DB] Catch saved: id=${id}, result=${entry.result}, syncStatus=PENDING`);
  return id;
}

async function getCatch(id) {
  return _wrap(_tx('catches', 'readonly').get(id));
}

async function getAllCatches() {
  return _getAll('catches');
}

async function getPendingCatches() {
  const catches = await getAllCatches();
  return catches.filter(c => c.syncStatus === 'PENDING' || c.syncStatus === 'ERROR');
}

async function markSynced(id) {
  const store   = _tx('catches', 'readwrite');
  const record  = await _wrap(store.get(id));
  if (!record) return;
  record.syncStatus = 'SYNCED';
  record.syncedAt   = new Date().toISOString();
  await _wrap(store.put(record));
  await dequeueSync(id);
  console.log(`[DB] Catch ${id} marked SYNCED`);
}

async function markSyncError(id, errorMessage) {
  const store  = _tx('catches', 'readwrite');
  const record = await _wrap(store.get(id));
  if (!record) return;
  record.syncStatus = 'ERROR';
  record.syncError  = errorMessage;
  await _wrap(store.put(record));
}

// ─── Sync queue ────────────────────────────────────────────────────────────

async function enqueueSync(catchId) {
  const store    = _tx('syncQueue', 'readwrite');
  const existing = await _getAll('syncQueue');
  if (existing.some(e => e.catchId === catchId)) return;
  await _wrap(store.add({ catchId, enqueuedAt: new Date().toISOString() }));
}

async function dequeueSync(catchId) {
  const items = await _getAll('syncQueue');
  const item  = items.find(e => e.catchId === catchId);
  if (!item) return;
  await _wrap(_tx('syncQueue', 'readwrite').delete(item.id));
}

async function getPendingQueue() {
  return _getAll('syncQueue');
}

// ─── Stats ─────────────────────────────────────────────────────────────────

async function getStats() {
  const all = await getAllCatches();
  return {
    total:   all.length,
    pending: all.filter(c => c.syncStatus === 'PENDING').length,
    synced:  all.filter(c => c.syncStatus === 'SYNCED').length,
    error:   all.filter(c => c.syncStatus === 'ERROR').length,
  };
}

// ─── Wipe (dev/test) ───────────────────────────────────────────────────────

async function deleteAll() {
  await _wrap(_tx('catches',   'readwrite').clear());
  await _wrap(_tx('syncQueue', 'readwrite').clear());
  console.warn('[DB] All records deleted');
}

const db = {
  open, saveCatch, getCatch, getAllCatches, getPendingCatches,
  markSynced, markSyncError, enqueueSync, dequeueSync, getPendingQueue,
  getStats, deleteAll,
};

export default db;
