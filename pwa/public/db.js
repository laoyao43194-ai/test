/**
 * IndexedDB wrapper for offline-first identification record storage.
 *
 * Two object stores:
 *   "records"  – all identification records (synced or pending)
 *   "syncQueue" – records not yet pushed to the server
 */

const DB_NAME = 'harbourIDDb';
const DB_VERSION = 1;
const STORE_RECORDS = 'records';
const STORE_QUEUE = 'syncQueue';

let _db = null;

function openDB() {
  if (_db) return Promise.resolve(_db);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        const recordStore = db.createObjectStore(STORE_RECORDS, {
          keyPath: 'localId',
          autoIncrement: true,
        });
        recordStore.createIndex('syncStatus', 'syncStatus', { unique: false });
        recordStore.createIndex('timestamp', 'timestamp', { unique: false });
        recordStore.createIndex('serverId', 'serverId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, {
          keyPath: 'localId',
        });
      }
    };

    req.onsuccess = (event) => {
      _db = event.target.result;
      resolve(_db);
    };

    req.onerror = (event) => {
      reject(event.target.error);
    };
  });
}

function tx(storeName, mode = 'readonly') {
  return openDB().then((db) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    return { transaction, store };
  });
}

function promisifyRequest(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ─── Records store ───────────────────────────────────────────────────────────

/**
 * Save a new identification record locally.
 * Returns the generated localId.
 */
export async function saveRecord(data) {
  const { store } = await tx(STORE_RECORDS, 'readwrite');
  const record = {
    ...data,
    timestamp: data.timestamp || new Date().toISOString(),
    syncStatus: 'pending', // 'pending' | 'synced' | 'error'
    serverId: null,
  };
  const localId = await promisifyRequest(store.add(record));
  return { ...record, localId };
}

/**
 * Retrieve all records, newest first.
 */
export async function getAllRecords() {
  const { store } = await tx(STORE_RECORDS, 'readonly');
  const records = await promisifyRequest(store.getAll());
  return records.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
}

/**
 * Retrieve all records with syncStatus === 'pending'.
 */
export async function getPendingRecords() {
  const { store } = await tx(STORE_RECORDS, 'readonly');
  const index = store.index('syncStatus');
  return promisifyRequest(index.getAll('pending'));
}

/**
 * Mark a record as synced and store the server-assigned id.
 */
export async function markSynced(localId, serverId) {
  const { store } = await tx(STORE_RECORDS, 'readwrite');
  const record = await promisifyRequest(store.get(localId));
  if (!record) return;
  record.syncStatus = 'synced';
  record.serverId = serverId;
  return promisifyRequest(store.put(record));
}

/**
 * Mark a record as having a sync error.
 */
export async function markSyncError(localId, errorMessage) {
  const { store } = await tx(STORE_RECORDS, 'readwrite');
  const record = await promisifyRequest(store.get(localId));
  if (!record) return;
  record.syncStatus = 'error';
  record.syncError = errorMessage;
  return promisifyRequest(store.put(record));
}

/**
 * Delete a record by localId.
 */
export async function deleteRecord(localId) {
  const { store } = await tx(STORE_RECORDS, 'readwrite');
  return promisifyRequest(store.delete(localId));
}

// ─── Sync queue store ─────────────────────────────────────────────────────────

/**
 * Enqueue a record for background sync (mirrors the record by localId).
 */
export async function enqueueForSync(record) {
  const { store } = await tx(STORE_QUEUE, 'readwrite');
  return promisifyRequest(store.put(record));
}

/**
 * Get all items in the sync queue.
 */
export async function getSyncQueue() {
  const { store } = await tx(STORE_QUEUE, 'readonly');
  return promisifyRequest(store.getAll());
}

/**
 * Remove an item from the sync queue after it has been successfully synced.
 */
export async function dequeueSync(localId) {
  const { store } = await tx(STORE_QUEUE, 'readwrite');
  return promisifyRequest(store.delete(localId));
}

/**
 * Returns counts: { total, pending, synced, error }
 */
export async function getStats() {
  const records = await getAllRecords();
  return records.reduce(
    (acc, r) => {
      acc.total++;
      acc[r.syncStatus] = (acc[r.syncStatus] || 0) + 1;
      return acc;
    },
    { total: 0, pending: 0, synced: 0, error: 0 }
  );
}
