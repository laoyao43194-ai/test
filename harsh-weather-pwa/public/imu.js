/**
 * imu.js — IMU (Inertial Measurement Unit) Anti-Shake Module
 *
 * Reads DeviceMotion events and computes a real-time motion instability score.
 * When instability > THRESHOLD, the camera module switches to "multi-frame fusion"
 * mode to lock onto lobster features despite boat pitch and roll.
 *
 * API:
 *   IMU.init()            – request permission (iOS 13+) and start listening
 *   IMU.getInstability()  – returns current 0–100 instability score
 *   IMU.isShaking()       – returns boolean (score > THRESHOLD)
 *   IMU.onUpdate(cb)      – callback fired on every sample
 *   IMU.destroy()         – remove listeners
 */

const IMU = (() => {
  // Instability is computed as an exponential moving average of resultant
  // acceleration magnitude minus 1g (gravity-compensated).
  const GRAVITY          = 9.81;       // m/s²
  const THRESHOLD        = 18;         // score (0–100) above which shaking is flagged
  const EMA_ALPHA        = 0.25;       // smoothing factor (higher = more reactive)
  const WINDOW_MS        = 500;        // sliding window for peak detection (ms)
  const SAMPLE_HISTORY   = 20;         // samples retained for peak computation

  let _score       = 0;                // current instability score 0–100
  let _samples     = [];               // recent magnitude samples
  let _callbacks   = [];
  let _listening   = false;
  let _lastTs      = 0;

  // ─── Core computation ──────────────────────────────────────────────────────

  function _onMotion(event) {
    const acc = event.accelerationIncludingGravity;
    if (!acc) return;

    const { x = 0, y = 0, z = 0 } = acc;
    const magnitude = Math.sqrt(x * x + y * y + z * z);

    // Gravity-compensated linear acceleration (approximate)
    const linear = Math.abs(magnitude - GRAVITY);

    // Clamp to a reasonable max (~5g burst = 49 m/s²)
    const clamped = Math.min(linear, 49);

    // Sliding window
    const now = Date.now();
    _samples.push({ v: clamped, t: now });
    _samples = _samples.filter(s => now - s.t < WINDOW_MS).slice(-SAMPLE_HISTORY);

    // Peak value in window, normalised to 0–100
    const peak = _samples.reduce((m, s) => Math.max(m, s.v), 0);
    const normalised = Math.min((peak / 49) * 100, 100);

    // EMA smoothing
    _score = EMA_ALPHA * normalised + (1 - EMA_ALPHA) * _score;

    _lastTs = now;
    _callbacks.forEach(cb => cb(_score));
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  async function init() {
    if (_listening) return;

    // iOS 13+ requires explicit permission for DeviceMotion
    if (typeof DeviceMotionEvent !== 'undefined' &&
        typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const permission = await DeviceMotionEvent.requestPermission();
        if (permission !== 'granted') {
          console.warn('[IMU] DeviceMotion permission denied – shake detection disabled');
          return;
        }
      } catch (err) {
        console.warn('[IMU] requestPermission error:', err);
      }
    }

    if (!('DeviceMotionEvent' in window)) {
      console.warn('[IMU] DeviceMotion not supported on this device');
      return;
    }

    window.addEventListener('devicemotion', _onMotion, { passive: true });
    _listening = true;
    console.log('[IMU] Listening for device motion events');
  }

  function getInstability() {
    return _score;
  }

  function isShaking() {
    return _score > THRESHOLD;
  }

  function onUpdate(cb) {
    _callbacks.push(cb);
    return () => { _callbacks = _callbacks.filter(f => f !== cb); };
  }

  function destroy() {
    window.removeEventListener('devicemotion', _onMotion);
    _listening  = false;
    _callbacks  = [];
    _samples    = [];
    _score      = 0;
  }

  return { init, getInstability, isShaking, onUpdate, destroy, THRESHOLD };
})();

export default IMU;
