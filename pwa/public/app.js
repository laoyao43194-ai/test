/**
 * Main application logic – Halifax Harbour ID Recorder
 *
 * Responsibilities:
 *  1. Register the service worker.
 *  2. Mirror online/offline state in the UI.
 *  3. Save new records to IndexedDB first (always).
 *  4. When online, attempt immediate HTTP POST to the server.
 *  5. When offline (or on POST failure), enqueue in syncQueue + register
 *     a Background Sync tag so the SW retries when connectivity returns.
 *  6. Listen for SW SYNC_COMPLETE messages to refresh the UI.
 *  7. Register Periodic Background Sync if supported (~15-min cadence).
 */

import {
  saveRecord,
  getAllRecords,
  getPendingRecords,
  markSynced,
  markSyncError,
  enqueueForSync,
  dequeueSync,
  getStats,
} from '/db.js';

// ─── Service Worker registration ─────────────────────────────────────────────

let swRegistration = null;

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
    });
    console.log('[App] SW registered, scope:', swRegistration.scope);

    // Listen for messages from SW (e.g. SYNC_COMPLETE)
    navigator.serviceWorker.addEventListener('message', onSwMessage);

    // Register periodic background sync (best-effort; not all browsers support it)
    await registerPeriodicSync(swRegistration);
  } catch (err) {
    console.warn('[App] SW registration failed:', err);
  }
}

async function registerPeriodicSync(reg) {
  if (!('periodicSync' in reg)) return;
  try {
    const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (status.state === 'granted') {
      await reg.periodicSync.register('periodic-sync-records', {
        minInterval: 15 * 60 * 1000, // 15 minutes
      });
      console.log('[App] Periodic Background Sync registered (15 min)');
    }
  } catch (err) {
    console.warn('[App] Periodic Background Sync not available:', err);
  }
}

function onSwMessage(event) {
  const { type, synced, failed } = event.data || {};
  if (type === 'SYNC_COMPLETE') {
    refreshUI();
    const msg =
      failed > 0
        ? `Sync: ${synced} uploaded, ${failed} failed`
        : `${synced} record(s) synced to cloud ✓`;
    showToast(msg);
  }
}

// ─── Connectivity detection ───────────────────────────────────────────────────

function updateConnectivity() {
  const online = navigator.onLine;
  document.body.classList.toggle('offline', !online);

  const badge = document.getElementById('connectivity-badge');
  badge.textContent = online ? 'Online' : 'Offline';
  badge.className = online ? 'online' : 'offline';

  document.getElementById('sync-btn').disabled = !online;

  if (online) {
    // Came back online – try to push pending records
    syncNow();
  }
}

window.addEventListener('online',  updateConnectivity);
window.addEventListener('offline', updateConnectivity);

// ─── Form submission ──────────────────────────────────────────────────────────

document.getElementById('record-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form).entries());

  // Always persist locally first
  const record = await saveRecord(data);
  form.reset();

  if (navigator.onLine) {
    await pushToServer(record);
  } else {
    // Queue for later sync
    await enqueueForSync(record);
    await requestBackgroundSync();
    showToast('Saved offline – will sync when connected.');
  }

  await refreshUI();
});

// ─── Sync button ──────────────────────────────────────────────────────────────

document.getElementById('sync-btn').addEventListener('click', async () => {
  const btn = document.getElementById('sync-btn');
  btn.disabled = true;
  btn.textContent = '↑ Syncing…';
  try {
    await syncNow();
  } finally {
    btn.disabled = false;
    btn.textContent = '↑ Sync';
  }
});

// ─── Push a single record to the server ──────────────────────────────────────

async function pushToServer(record) {
  try {
    const res = await fetch('/api/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });

    if (res.ok) {
      const { id: serverId } = await res.json();
      await markSynced(record.localId, serverId);
      showToast('Record saved and synced ✓');
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn('[App] Push failed, queuing:', err.message);
    await markSyncError(record.localId, err.message);
    await enqueueForSync(record);
    await requestBackgroundSync();
    showToast('Save failed – queued for auto-sync.');
  }
}

// ─── Sync all pending records ─────────────────────────────────────────────────

async function syncNow() {
  if (!navigator.onLine) {
    showToast('Still offline – sync postponed.');
    return;
  }

  const pending = await getPendingRecords();
  if (pending.length === 0) {
    showToast('Nothing to sync.');
    return;
  }

  let synced = 0;
  let failed = 0;

  await Promise.allSettled(
    pending.map(async (record) => {
      try {
        const res = await fetch('/api/records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { id: serverId } = await res.json();
        await markSynced(record.localId, serverId);
        await dequeueSync(record.localId);
        synced++;
      } catch (err) {
        await markSyncError(record.localId, err.message);
        failed++;
      }
    })
  );

  await refreshUI();
  if (failed > 0) {
    showToast(`Sync: ${synced} uploaded, ${failed} failed`);
  } else {
    showToast(`${synced} record(s) synced ✓`);
  }
}

// ─── Request Background Sync from the SW ─────────────────────────────────────

async function requestBackgroundSync() {
  if (!swRegistration || !('sync' in swRegistration)) return;
  try {
    await swRegistration.sync.register('sync-records');
    console.log('[App] Background Sync registered');
  } catch (err) {
    console.warn('[App] Background Sync registration failed:', err);
  }
}

// ─── UI helpers ──────────────────────────────────────────────────────────────

async function refreshUI() {
  const [records, stats] = await Promise.all([getAllRecords(), getStats()]);

  document.getElementById('stat-total').textContent   = stats.total;
  document.getElementById('stat-pending').textContent = stats.pending;
  document.getElementById('stat-synced').textContent  = stats.synced;
  document.getElementById('stat-error').textContent   = stats.error;

  const list = document.getElementById('records-list');
  if (records.length === 0) {
    list.innerHTML = '<p class="empty-state">No records yet. Add one above.</p>';
    return;
  }

  list.innerHTML = records
    .map((r) => {
      const ts = new Date(r.timestamp).toLocaleString();
      const loc = r.location ? ` · ${r.location}` : '';
      const qty = r.quantity ? ` · ${r.quantity} kg` : '';
      const sp  = r.species  ? ` · ${r.species}` : '';
      const notesHtml = r.notes
        ? `<div class="record-notes">${escHtml(r.notes)}</div>`
        : '';
      const errHtml = r.syncError
        ? `<div class="record-notes" style="color:var(--danger)">Error: ${escHtml(r.syncError)}</div>`
        : '';
      return `
        <div class="record-item">
          <div>
            <div class="record-title">${escHtml(r.vesselName || '—')}</div>
            <div class="record-meta">${ts}${loc}${sp}${qty}</div>
            ${notesHtml}${errHtml}
          </div>
          <div class="sync-badge ${r.syncStatus}">${capitalize(r.syncStatus)}</div>
        </div>`;
    })
    .join('');
}

let _toastTimer = null;
function showToast(msg, duration = 3000) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

// ─── Boot ─────────────────────────────────────────────────────────────────────

(async () => {
  await registerSW();
  updateConnectivity();
  await refreshUI();
})();
