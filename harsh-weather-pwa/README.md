# 模块 3 — 特殊环境下的收款与数据闭环
## Module 3 — Harsh Weather Catch Recorder PWA

A mobile-first Progressive Web App built for lobster fishermen operating in extreme conditions — rough seas, low light, rain, engine noise, and no cellular signal.

---

## Architecture

```
harsh-weather-pwa/
├── public/
│   ├── index.html      # Full-screen PWA UI (3-zone wet-hands layout)
│   ├── app.js          # Main orchestration logic
│   ├── imu.js          # Anti-shake: DeviceMotion → instability score
│   ├── camera.js       # Capture + multi-frame fusion + torch control
│   ├── voice.js        # Offline voice commands + dual-mic noise gate
│   ├── haptic.js       # Vibration feedback engine
│   ├── db.js           # IndexedDB offline-first storage layer
│   ├── sw.js           # Service Worker: app-shell cache + Background Sync
│   ├── manifest.json   # PWA manifest
│   └── icons/          # App icons
└── server.js           # Express API (POST /api/catches, GET /api/stats …)
```

---

## Feature Specification

### 3.1 恶劣天气下的数据采集 / Harsh Weather Data Collection

| Feature | Implementation |
|---------|----------------|
| **抗抖动 Anti-shake** | `imu.js` listens to `DeviceMotionEvent`. Computes an EMA-smoothed instability score (0–100) from gravity-compensated acceleration magnitude. When `score > THRESHOLD (18)`, `camera.js` switches from **single-frame** to **multi-frame fusion** (6 frames averaged pixel-by-pixel), locking onto lobster features despite boat pitch and roll. |
| **弱光补偿 Low-light** | `camera.js` samples the centre 64×64 px crop every second, computing relative luminance (BT.709). When estimated lux < 50, the torch is activated at 50 % power via `MediaTrack.applyConstraints({ torch: true })`. If torch is unavailable, a voice + toast prompt fires: _"请靠近光源 / Move closer to light source"_. |

### 3.2 极端环境下的收款确认 / Payment Confirmation in Extreme Environments

| Feature | Implementation |
|---------|----------------|
| **湿手/手套 Wet-hands zones** | `index.html` — the decision screen is split into **3 full-screen tappable zones** (KEEP / RELEASE / ILLEGAL). Each zone is ≥ 1/3 of the viewport, with no small buttons. Touch targets are designed for gloved or rain-covered hands. |
| **音量键快捷键 Volume-key shortcut** | `app.js` intercepts `keydown` for `ArrowUp`/`VolumeUp` (KEEP) and `ArrowDown`/`VolumeDown` (RELEASE), enabling single-handed physical-button confirmation without touching the screen. |
| **语音控制 Voice control** | `voice.js` uses `SpeechRecognition` (continuous mode, zh-CN). Recognised bilingual keywords: `"收" / "Keep"` → KEEP, `"放" / "Release"` → RELEASE, `"违规" / "Illegal"` → ILLEGAL. Works offline on Android Chrome (cached grammar). |
| **噪声过滤 Noise filtering** | `voice.js` opens the microphone via `AudioContext` with `noiseSuppression: true` and dual-mic channel request. An RMS-based noise gate (`threshold = 0.015`) discards results from far-away noise sources (wind, engine), only accepting commands from within ~30 cm of the phone. |

### 3.3 离线与断网保护 / Offline & Off-shore Data Safety

| Feature | Implementation |
|---------|----------------|
| **先存后发 Store-first** | `db.js` writes every catch record (photo, GPS, IMU data, decision) to **IndexedDB** before any network attempt. The server is never a prerequisite for saving. |
| **GPS 坐标 GPS coordinates** | `app.js` calls `navigator.geolocation` with `enableHighAccuracy: true` on each capture, embedding lat/lng/accuracy/altitude in every record. |
| **静默上传 Silent sync** | `sw.js` registers a `'sync-catches'` Background Sync tag. When the device reconnects (returning to harbour), the Service Worker wakes, reads all `PENDING` records from IndexedDB, and POSTs them to `/api/catches` without user interaction. A `SYNC_COMPLETE` message is posted back to the client. |
| **周期同步 Periodic sync** | Periodic Background Sync (15-minute cadence) is registered as a fallback for devices that support it (Chrome 80+). |

### Haptic Feedback (spec pseudocode implemented)

```python
# From spec:
if result == "KEEP":
    haptic_engine.play_pattern("HEAVY_TRIPLE_VIBRATE")  # [220ms, 90ms, 220ms, 90ms, 220ms]
elif result == "ILLEGAL":
    haptic_engine.play_pattern("LONG_WARNING_VIBRATE")  # [700ms]
```

Implemented in `haptic.js` using `navigator.vibrate()`.

---

## Running

```bash
cd harsh-weather-pwa
npm install
npm start          # http://localhost:3000
```

Open on a mobile phone via LAN IP (HTTPS required for camera / DeviceMotion / ServiceWorker in production — use a local cert or `ngrok`).

## API

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/catches` | Receive a catch record (background sync target) |
| `GET`  | `/api/catches` | List all records (paginated) |
| `GET`  | `/api/catches/:id` | Single record |
| `GET`  | `/api/stats` | KEEP / RELEASE / ILLEGAL counts |
| `GET`  | `/api/health` | Liveness probe |
