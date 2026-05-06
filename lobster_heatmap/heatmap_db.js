/**
 * heatmap_db.js
 * Lightweight heatmap data store backed by localStorage.
 *
 * Schema for each log entry:
 * {
 *   id:        string  (UUID-like, generated here)
 *   timestamp: number  (Unix ms – Date.now())
 *   coords: {
 *     lat:      number
 *     lng:      number
 *     accuracy: number  (metres)
 *   }
 *   quality:   string  (lobster grade, e.g. "A", "B", "C")
 *   size:      number  (mm length)
 * }
 *
 * Public API:
 *   saveToHeatmap(logEntry)     → stored entry (with id injected)
 *   getAllEntries()             → LogEntry[]
 *   getTodayEntries()           → LogEntry[] (current calendar day, local TZ)
 *   clearAll()                  → void  (for dev / reset)
 *   exportJSON()                → JSON string (for server sync)
 */

const STORAGE_KEY = 'lobster_heatmap_v1';

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistStore(entries) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function generateId() {
  // Compact unique ID: timestamp hex + 4 random hex chars
  return Date.now().toString(16) + Math.random().toString(16).slice(2, 6);
}

/**
 * Persist a capture event to the heatmap store.
 * @param {{timestamp: number, coords: {lat:number,lng:number,accuracy:number}, quality: string, size: number}} logEntry
 * @returns {object} The stored entry (original object + generated id)
 */
export function saveToHeatmap(logEntry) {
  const entries = loadStore();

  const entry = {
    id: generateId(),
    timestamp: logEntry.timestamp ?? Date.now(),
    coords: {
      lat:      logEntry.coords.lat,
      lng:      logEntry.coords.lng,
      accuracy: logEntry.coords.accuracy ?? null,
    },
    quality: logEntry.quality,
    size:    logEntry.size,
  };

  entries.push(entry);
  persistStore(entries);

  // Fire a custom DOM event so any live heatmap view can update in real-time
  window.dispatchEvent(new CustomEvent('heatmap:new-entry', { detail: entry }));

  return entry;
}

/**
 * @returns {object[]} All stored heatmap entries, oldest first.
 */
export function getAllEntries() {
  return loadStore();
}

/**
 * @returns {object[]} Entries captured today (local calendar day).
 */
export function getTodayEntries() {
  const now      = new Date();
  const todayStr = now.toDateString();

  return loadStore().filter(
    (e) => new Date(e.timestamp).toDateString() === todayStr,
  );
}

/**
 * Remove all stored entries (useful for testing / seasonal reset).
 */
export function clearAll() {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * @returns {string} Full JSON export for server sync.
 */
export function exportJSON() {
  return JSON.stringify(loadStore(), null, 2);
}
