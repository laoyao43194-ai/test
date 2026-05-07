/**
 * app.js — Module 3: Harsh Weather PWA — Main Application Logic
 *
 * Orchestrates all sub-modules:
 *   IMU        → real-time shake detection
 *   Camera     → capture with anti-shake + low-light compensation
 *   Voice      → offline voice command recognition (dual-mic noise gate)
 *   Haptic     → tactile feedback on KEEP / ILLEGAL
 *   DB         → IndexedDB offline-first storage
 *   Sync       → registers Background Sync when offline; silent upload on reconnect
 *
 * UI behaviours:
 *   – Full-screen divided into 3 giant tap zones: KEEP / RELEASE / ILLEGAL
 *   – Physical volume-up key = KEEP shortcut, volume-down = RELEASE shortcut
 *   – Toast notifications for voice commands, light warnings, sync events
 *   – IMU instability indicator (top-right)
 *   – Lux / torch status indicator (top-left)
 *   – Connectivity badge (top-centre)
 */

import IMU    from '/imu.js';
import Camera from '/camera.js';
import Voice  from '/voice.js';
import Haptic from '/haptic.js';
import db     from '/db.js';

// ─── GPS helper ────────────────────────────────────────────────────────────

async function getGPS() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ lat: null, lng: null, accuracy: null, altitude: null });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => resolve({
        lat:      pos.coords.latitude,
        lng:      pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        altitude: pos.coords.altitude,
      }),
      ()  => resolve({ lat: null, lng: null, accuracy: null, altitude: null }),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 10000 }
    );
  });
}

// ─── Sync management ───────────────────────────────────────────────────────

let _swReg = null;

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    _swReg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    console.log('[App] SW registered');

    navigator.serviceWorker.addEventListener('message', (event) => {
      const { type, synced, failed } = event.data || {};
      if (type === 'SYNC_COMPLETE') {
        refreshStats();
        const msg = failed > 0
          ? `同步: ${synced} 成功, ${failed} 失败 | Sync: ${synced} ok, ${failed} failed`
          : `${synced} 条记录已同步 ✓ | ${synced} record(s) synced ✓`;
        showToast(msg, 'success');
      }
    });

    // Periodic background sync (best-effort)
    if ('periodicSync' in _swReg) {
      try {
        const perm = await navigator.permissions.query({ name: 'periodic-background-sync' });
        if (perm.state === 'granted') {
          await _swReg.periodicSync.register('periodic-sync-catches', {
            minInterval: 15 * 60 * 1000,
          });
          console.log('[App] Periodic Background Sync registered (15 min)');
        }
      } catch (_) {}
    }
  } catch (err) {
    console.warn('[App] SW registration failed:', err);
  }
}

async function triggerBackgroundSync() {
  if (_swReg && 'sync' in _swReg) {
    try {
      await _swReg.sync.register('sync-catches');
      console.log('[App] Background Sync tag registered');
    } catch (err) {
      console.warn('[App] Background Sync not available, attempting direct sync');
      directSync();
    }
  } else {
    directSync();
  }
}

async function directSync() {
  const pending = await db.getPendingCatches();
  if (pending.length === 0) return;
  console.log(`[App] Direct sync: uploading ${pending.length} records`);
  let synced = 0;
  let failed = 0;
  for (const record of pending) {
    try {
      const resp = await fetch('/api/catches', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(record),
      });
      if (resp.ok) { await db.markSynced(record.id); synced++; }
      else         { await db.markSyncError(record.id, `HTTP ${resp.status}`); failed++; }
    } catch (e) {
      await db.markSyncError(record.id, e.message);
      failed++;
    }
  }
  refreshStats();
  if (synced > 0) showToast(`${synced} 条已静默上传 ✓ | ${synced} silently uploaded ✓`, 'success');
}

// ─── Connectivity detection ────────────────────────────────────────────────

function updateConnectivity() {
  const online  = navigator.onLine;
  const badge   = document.getElementById('connectivity-badge');
  if (!badge) return;
  badge.textContent = online ? '● 在线 Online' : '● 离线 Offline';
  badge.className   = 'connectivity-badge ' + (online ? 'online' : 'offline');

  if (online) {
    showToast('网络已恢复 – 正在静默上传… | Back online – syncing…', 'info');
    triggerBackgroundSync();
  }
}

window.addEventListener('online',  updateConnectivity);
window.addEventListener('offline', updateConnectivity);

// ─── Stats refresher ───────────────────────────────────────────────────────

async function refreshStats() {
  const stats = await db.getStats();
  const el    = document.getElementById('stats-bar');
  if (!el) return;
  el.innerHTML =
    `<span>总计 Total: <b>${stats.total}</b></span>` +
    `<span>待传 Pending: <b class="pending">${stats.pending}</b></span>` +
    `<span>已传 Synced: <b class="synced">${stats.synced}</b></span>` +
    `<span>失败 Error: <b class="error">${stats.error}</b></span>`;
}

// ─── Toast notifications ───────────────────────────────────────────────────

let _toastTimer = null;

function showToast(msg, type = 'info') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.className   = `toast show ${type}`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { toast.className = 'toast'; }, 4000);
}

// ─── IMU status display ────────────────────────────────────────────────────

function updateImuDisplay(score) {
  const el  = document.getElementById('imu-indicator');
  const bar = document.getElementById('imu-bar');
  if (!el || !bar) return;

  const pct    = Math.min(score, 100);
  bar.style.width = pct + '%';

  if (IMU.isShaking()) {
    el.classList.add('shaking');
    bar.className = 'imu-fill high';
  } else {
    el.classList.remove('shaking');
    bar.className = pct > 40 ? 'imu-fill med' : 'imu-fill low';
  }
}

// ─── Lux / torch display ───────────────────────────────────────────────────

Camera.onTorchChange((on) => {
  const el = document.getElementById('torch-indicator');
  if (!el) return;
  el.textContent = on ? '🔦 补光 Torch ON' : '💡 光线 Light';
  el.className   = 'torch-indicator ' + (on ? 'active' : '');
});

Camera.onLowLight(() => {
  showToast('光线不足 – 请靠近光源 | Low light – move closer to light source', 'warn');
});

// ─── Capture & decision flow ───────────────────────────────────────────────

let _capturing = false;

async function triggerCapture() {
  if (_capturing) return;
  _capturing = true;

  // Show camera overlay (scanning animation)
  document.getElementById('scan-overlay')?.classList.add('scanning');

  try {
    const imuScore = IMU.getInstability();
    const { dataUrl, meta } = await Camera.capture(imuScore);

    // Immediately hide scan overlay and show decision screen
    document.getElementById('scan-overlay')?.classList.remove('scanning');
    showDecisionScreen(dataUrl, meta);
  } catch (err) {
    console.error('[App] Capture failed:', err);
    showToast('拍摄失败 | Capture failed: ' + err.message, 'error');
    document.getElementById('scan-overlay')?.classList.remove('scanning');
  } finally {
    _capturing = false;
  }
}

function showDecisionScreen(dataUrl, meta) {
  const screen = document.getElementById('decision-screen');
  if (!screen) return;

  // Show captured image in thumbnail
  const thumb = document.getElementById('capture-thumb');
  if (thumb) thumb.src = dataUrl;

  // Show capture meta
  const metaEl = document.getElementById('capture-meta');
  if (metaEl) {
    metaEl.innerHTML =
      `<span>${meta.mode === 'MULTI_FRAME_FUSION' ? '🌊 防抖融合' : '📸 单帧'}</span>` +
      `<span>IMU: ${meta.imuScore}</span>` +
      `<span>Lux: ${meta.lux}</span>` +
      (meta.torchOn ? '<span>🔦 补光</span>' : '');
  }

  screen.classList.add('visible');

  // Store pending capture data for decision handlers
  screen.dataset.dataUrl = dataUrl;
  screen.dataset.meta    = JSON.stringify(meta);
}

async function handleDecision(result) {
  const screen  = document.getElementById('decision-screen');
  const dataUrl = screen?.dataset.dataUrl;
  const meta    = JSON.parse(screen?.dataset.meta || '{}');

  if (!dataUrl) return;

  // 1. Haptic feedback (spec: HEAVY_TRIPLE = KEEP, LONG_WARNING = ILLEGAL)
  if (result === 'KEEP') {
    Haptic.play('HEAVY_TRIPLE_VIBRATE');
  } else if (result === 'ILLEGAL') {
    Haptic.play('LONG_WARNING_VIBRATE');
  } else {
    Haptic.play('DOUBLE_TICK');
  }

  // 2. GPS
  const gps = await getGPS();

  // 3. Build record
  const record = {
    photoDataUrl: dataUrl,
    result,
    imuScore:    meta.imuScore,
    lux:         meta.lux,
    torchOn:     meta.torchOn,
    captureMode: meta.mode,
    gps,
    vesselId:    document.getElementById('vessel-id')?.value || '',
    notes:       '',
    timestamp:   meta.timestamp,
  };

  // 4. Save locally FIRST (spec: "先存后发")
  try {
    const id = await db.saveCatch(record);
    console.log(`[App] Record saved locally: id=${id}`);

    // 5. Show result banner
    const banner = result === 'KEEP'    ? '✅ 收款 KEEP'
                 : result === 'RELEASE' ? '🔵 放走 RELEASE'
                 :                        '🚨 违规 ILLEGAL';

    showToast(`${banner} | 已本地记录 Saved locally`, result === 'KEEP' ? 'success' : result === 'ILLEGAL' ? 'error' : 'info');

    // 6. If online, attempt background sync immediately
    if (navigator.onLine) triggerBackgroundSync();

  } catch (err) {
    console.error('[App] Save failed:', err);
    showToast('本地保存失败 | Local save failed: ' + err.message, 'error');
  }

  // 7. Refresh stats & dismiss decision screen
  await refreshStats();
  screen?.classList.remove('visible');
}

// ─── Volume-key shortcut (wet-hands mode) ─────────────────────────────────
// Physical volume buttons fire keydown with ArrowUp / ArrowDown on many
// Android browsers when mapped via system accessors.

document.addEventListener('keydown', (event) => {
  switch (event.key) {
    case 'ArrowUp':
    case 'VolumeUp':
      event.preventDefault();
      // Volume Up = KEEP (快捷收款)
      handleDecisionFromShortcut('KEEP');
      break;
    case 'ArrowDown':
    case 'VolumeDown':
      event.preventDefault();
      // Volume Down = RELEASE
      handleDecisionFromShortcut('RELEASE');
      break;
  }
});

function handleDecisionFromShortcut(result) {
  const screen = document.getElementById('decision-screen');
  if (screen?.classList.contains('visible')) {
    handleDecision(result);
    showToast(
      result === 'KEEP'
        ? '🔊 音量键 → 收款 KEEP | Volume key → KEEP'
        : '🔊 音量键 → 放走 RELEASE | Volume key → RELEASE',
      'info'
    );
  } else {
    // Trigger capture if no pending decision
    triggerCapture();
  }
}

// ─── Voice command handler ─────────────────────────────────────────────────

Voice.onCommand(({ action, raw }) => {
  showToast(`🎙 听到 Heard: "${raw}" → ${action}`, 'info');
  const screen = document.getElementById('decision-screen');
  if (screen?.classList.contains('visible')) {
    handleDecision(action);
  } else if (action === 'KEEP') {
    triggerCapture();
  }
});

// ─── Capture button ────────────────────────────────────────────────────────

document.getElementById('capture-btn')?.addEventListener('click', triggerCapture);

// ─── Decision zone buttons ────────────────────────────────────────────────

['KEEP', 'RELEASE', 'ILLEGAL'].forEach(result => {
  document.getElementById(`btn-${result.toLowerCase()}`)?.addEventListener(
    'click', () => handleDecision(result)
  );
});

// ─── Cancel decision ──────────────────────────────────────────────────────

document.getElementById('btn-cancel-decision')?.addEventListener('click', () => {
  document.getElementById('decision-screen')?.classList.remove('visible');
  Haptic.play('SHORT_TICK');
});

// ─── Manual sync button ───────────────────────────────────────────────────

document.getElementById('sync-btn')?.addEventListener('click', async () => {
  if (!navigator.onLine) {
    showToast('当前离线 – 数据已安全存储 | Offline – data stored safely', 'warn');
    return;
  }
  showToast('正在同步… | Syncing…', 'info');
  await directSync();
});

// ─── View records ─────────────────────────────────────────────────────────

document.getElementById('view-records-btn')?.addEventListener('click', async () => {
  const catches = await db.getAllCatches();
  const panel   = document.getElementById('records-panel');
  if (!panel) return;

  if (catches.length === 0) {
    panel.innerHTML = '<p class="empty">暂无记录 No records yet</p>';
  } else {
    panel.innerHTML = catches
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 50)
      .map(c => {
        const icon = c.result === 'KEEP' ? '✅' : c.result === 'ILLEGAL' ? '🚨' : '🔵';
        const sync = c.syncStatus === 'SYNCED' ? '☁' : c.syncStatus === 'ERROR' ? '⚠' : '⏳';
        const ts   = new Date(c.timestamp).toLocaleString('zh-CN');
        return `
          <div class="record-row ${c.result.toLowerCase()}">
            <span class="record-icon">${icon}</span>
            <span class="record-result">${c.result}</span>
            <span class="record-mode">${c.captureMode === 'MULTI_FRAME_FUSION' ? '🌊' : '📸'}</span>
            <span class="record-gps">${c.gps?.lat ? `${c.gps.lat.toFixed(4)},${c.gps.lng.toFixed(4)}` : 'No GPS'}</span>
            <span class="record-ts">${ts}</span>
            <span class="record-sync">${sync}</span>
          </div>`;
      }).join('');
  }

  panel.classList.toggle('visible');
});

// ─── Boot ──────────────────────────────────────────────────────────────────

async function boot() {
  console.log('[App] Booting Harsh Weather PWA – Module 3');

  await db.open();
  await registerServiceWorker();

  // Start IMU
  await IMU.init();
  Camera.setImuThreshold(IMU.THRESHOLD);
  IMU.onUpdate(updateImuDisplay);

  // Start camera
  const video = document.getElementById('camera-video');
  if (video) {
    Camera.init(video);
    try {
      await Camera.start();
    } catch (err) {
      showToast('摄像头权限被拒绝 | Camera permission denied', 'error');
      console.error('[App] Camera start failed:', err);
    }
  }

  // Start voice (with noise gate)
  await Voice.init();
  if (Voice.isSupported()) {
    Voice.start();
    console.log('[App] Voice control active');
  } else {
    const voiceIcon = document.getElementById('voice-indicator');
    if (voiceIcon) {
      voiceIcon.textContent = '🎙 不支持语音 | Voice N/A';
      voiceIcon.style.opacity = '0.4';
    }
  }

  // Initial connectivity & stats
  updateConnectivity();
  await refreshStats();

  // Restore any pending data if already online
  if (navigator.onLine) triggerBackgroundSync();

  console.log('[App] Ready');
}

boot();
