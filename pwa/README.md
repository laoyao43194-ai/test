# Halifax Harbour ID Recorder – PWA

An **offline-first Progressive Web App** for recording vessel/catch identification data at small harbours (Halifax, Sambro, Herring Cove, etc.) where signal may be poor or absent.

## Key Features

| Feature | Detail |
|---|---|
| **Works offline** | Records are stored immediately in IndexedDB on the device. The app shell is cached by the service worker so it loads even with no connectivity. |
| **Auto-sync** | The moment the device reconnects, the service worker fires a Background Sync event (`sync-records`) and flushes all pending records to the server. |
| **Periodic Sync** | On browsers that support it (Chrome/Android), a Periodic Background Sync is registered to push data every 15 minutes even when the app is closed. |
| **Installable** | Full PWA manifest; users can "Add to Home Screen" on iOS/Android for a native-app-like experience. |
| **Live status** | Online/Offline badge, per-record sync status (Pending / Synced / Error), and count stats are always visible. |

---

## Architecture

```
┌─────────────────────────────────────┐
│            Browser / PWA            │
│                                     │
│  index.html  ◄──── app.js           │
│     │                │              │
│     │         ┌──────┴──────┐       │
│     │         │  db.js      │       │
│     │         │ (IndexedDB) │       │  ← All records written here first
│     │         └──────┬──────┘       │
│     │                │              │
│  sw.js  (Service Worker)            │
│     │   Cache-first (app shell)     │
│     │   Network-first (API reads)   │
│     │   Background Sync (API write) │
└─────┼───────────────────────────────┘
      │  HTTP (when online)
      ▼
┌─────────────────┐
│   server.js     │
│  (Express API)  │
│                 │
│ POST /api/records  ← receives synced records
│ GET  /api/records  ← returns all records
└─────────────────┘
```

### Offline Flow

1. User fills out form and taps **Save Record**.
2. `app.js` → `saveRecord()` writes to `records` store in IndexedDB (always first).
3. If **online**: immediate `POST /api/records`; on success → `markSynced()`.
4. If **offline** (or POST fails): `enqueueForSync()` writes to `syncQueue` store; `swRegistration.sync.register('sync-records')` is called.
5. When connectivity returns, the browser wakes the service worker, which runs `syncPendingRecords()`: reads `syncQueue`, POSTs each record, then calls `updateRecordInIDB()` + `deleteFromStore()`.
6. SW posts a `SYNC_COMPLETE` message to the app; the UI refreshes and shows a toast.

---

## Running Locally

```bash
cd pwa
npm install
npm start
# Open http://localhost:3000
```

> **Node ≥ 18** required (uses ES modules).

## Folder Structure

```
pwa/
├── public/
│   ├── index.html      # App shell & UI
│   ├── app.js          # Client logic, SW registration, sync orchestration
│   ├── db.js           # IndexedDB CRUD + sync queue helpers (ES module)
│   ├── sw.js           # Service worker: caching, Background Sync, Periodic Sync
│   ├── manifest.json   # PWA manifest (icons, theme, display mode)
│   └── icons/
│       ├── icon-192.png
│       └── icon-512.png
├── server.js           # Express server (serves PWA + /api/records)
├── package.json
└── README.md
```

## Replacing the In-Memory Store

`server.js` currently keeps records in a plain array (cleared on restart). To persist data, replace the `records` array with any database:

```js
// Example: write to SQLite via better-sqlite3
import Database from 'better-sqlite3';
const db = new Database('harbour.db');
db.exec('CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY, ...)');

app.post('/api/records', (req, res) => {
  const stmt = db.prepare('INSERT INTO records (...) VALUES (...)');
  const info = stmt.run(req.body);
  res.status(201).json({ id: info.lastInsertRowid });
});
```

## Browser Support

| Feature | Chrome/Edge | Firefox | Safari iOS |
|---|---|---|---|
| Service Worker | ✅ | ✅ | ✅ (≥11.1) |
| Background Sync | ✅ | ❌ (app-level fallback) | ❌ (app-level fallback) |
| Periodic Background Sync | ✅ | ❌ | ❌ |
| IndexedDB | ✅ | ✅ | ✅ |
| PWA Install | ✅ | partial | ✅ (Add to Home Screen) |

> On browsers without Background Sync, `app.js` falls back to syncing the moment the `online` event fires.
