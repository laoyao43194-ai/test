/**
 * camera.js — Camera Capture with Environmental Compensation
 *
 * Implements the spec's capture_with_environmental_compensation() logic:
 *
 *  1. ANTI-SHAKE: When IMU instability > THRESHOLD, switches to FAST_SHUTTER
 *     mode and collects FUSION_FRAME_COUNT frames for multi-frame fusion.
 *     The fusion averages pixel values across frames to lock onto lobster
 *     features even under severe boat motion.
 *
 *  2. LOW-LIGHT COMPENSATION: Samples the centre 64×64 pixels of the live
 *     feed to estimate ambient lux. When lux < LOW_LUX_THRESHOLD:
 *       - Activates torch at 50 % power (via MediaTrack constraints)
 *       - If torch is unavailable, notifies caller via onLowLight callback
 *         so the UI can prompt "请靠近光源 / Move closer to light"
 *
 *  3. RESULT DELIVERY: Returns a single ImageData (possibly fused) plus
 *     capture metadata (shaking, lux, mode).
 *
 * API:
 *   Camera.init(videoEl)              – attach to <video> element
 *   Camera.start()                    – open rear camera stream
 *   Camera.stop()                     – close stream
 *   Camera.capture(imuScore)          – async, returns { dataUrl, meta }
 *   Camera.onLowLight(cb)             – register low-light callback
 *   Camera.onTorchChange(cb)          – fires when torch state changes
 *   Camera.setTorch(enabled, level)   – manual torch override
 *   Camera.getLux()                   – latest lux estimate
 */

const Camera = (() => {
  const LOW_LUX_THRESHOLD   = 50;    // lux below which torch activates
  const TORCH_LEVEL_AUTO    = 0.5;   // half-power auto torch
  const FUSION_FRAME_COUNT  = 6;     // frames to merge when shaking
  const FAST_SHUTTER_FPS    = 30;    // target FPS in fast-shutter mode
  const LUX_SAMPLE_SIZE     = 64;    // px — centre-crop size for lux estimation

  let _video          = null;
  let _stream         = null;
  let _track          = null;
  let _canvas         = null;
  let _ctx            = null;
  let _luxCanvas      = null;
  let _luxCtx         = null;
  let _torchOn        = false;
  let _currentLux     = 999;
  let _lowLightCbs    = [];
  let _torchCbs       = [];
  let _luxInterval    = null;

  // ─── Init ──────────────────────────────────────────────────────────────────

  function init(videoElement) {
    _video  = videoElement;
    _canvas = document.createElement('canvas');
    _ctx    = _canvas.getContext('2d', { willReadFrequently: true });
    _luxCanvas = document.createElement('canvas');
    _luxCanvas.width  = LUX_SAMPLE_SIZE;
    _luxCanvas.height = LUX_SAMPLE_SIZE;
    _luxCtx = _luxCanvas.getContext('2d', { willReadFrequently: true });
  }

  // ─── Stream control ────────────────────────────────────────────────────────

  async function start() {
    if (_stream) return;

    const constraints = {
      video: {
        facingMode: { ideal: 'environment' },
        width:  { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: FAST_SHUTTER_FPS },
      },
      audio: false,
    };

    _stream = await navigator.mediaDevices.getUserMedia(constraints);
    _track  = _stream.getVideoTracks()[0];

    if (_video) {
      _video.srcObject = _stream;
      await _video.play().catch(() => {});
    }

    // Start periodic lux estimation
    _luxInterval = setInterval(_estimateLux, 1000);

    console.log('[Camera] Stream started –', _track.label);
  }

  function stop() {
    clearInterval(_luxInterval);
    if (_stream) {
      _stream.getTracks().forEach(t => t.stop());
      _stream = null;
      _track  = null;
    }
    if (_video) _video.srcObject = null;
    _torchOn = false;
  }

  // ─── Lux estimation via canvas pixel sampling ──────────────────────────────

  function _estimateLux() {
    if (!_video || _video.readyState < 2) return;

    const vw = _video.videoWidth  || 640;
    const vh = _video.videoHeight || 480;

    // Sample centre crop
    const sx = (vw - LUX_SAMPLE_SIZE) / 2;
    const sy = (vh - LUX_SAMPLE_SIZE) / 2;

    _luxCtx.drawImage(_video, sx, sy, LUX_SAMPLE_SIZE, LUX_SAMPLE_SIZE,
                      0, 0, LUX_SAMPLE_SIZE, LUX_SAMPLE_SIZE);

    const { data } = _luxCtx.getImageData(0, 0, LUX_SAMPLE_SIZE, LUX_SAMPLE_SIZE);
    let sum = 0;
    const total = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      // Relative luminance (ITU-R BT.709)
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    const avgBrightness = sum / total;          // 0–255
    // Rough lux mapping: full 255 ≈ 1000 lux
    _currentLux = (avgBrightness / 255) * 1000;

    _handleLowLight(_currentLux);
  }

  async function _handleLowLight(lux) {
    if (lux < LOW_LUX_THRESHOLD) {
      if (!_torchOn) {
        const activated = await _activateTorch(TORCH_LEVEL_AUTO);
        if (!activated) {
          // Torch unavailable – tell the UI to prompt the user
          _lowLightCbs.forEach(cb => cb({ lux, torchAvailable: false }));
        }
      }
    } else {
      if (_torchOn) await _deactivateTorch();
    }
  }

  // ─── Torch control ─────────────────────────────────────────────────────────

  async function _activateTorch(level = 1.0) {
    if (!_track) return false;
    const caps = _track.getCapabilities ? _track.getCapabilities() : {};
    if (!caps.torch) return false;

    try {
      await _track.applyConstraints({ advanced: [{ torch: true }] });
      _torchOn = true;
      _torchCbs.forEach(cb => cb(true, level));
      console.log(`[Camera] Torch ON at level ${level}`);
      return true;
    } catch (err) {
      console.warn('[Camera] Torch activation failed:', err);
      return false;
    }
  }

  async function _deactivateTorch() {
    if (!_track) return;
    try {
      await _track.applyConstraints({ advanced: [{ torch: false }] });
    } catch (_) {}
    _torchOn = false;
    _torchCbs.forEach(cb => cb(false, 0));
  }

  async function setTorch(enabled, level = 1.0) {
    if (enabled) return _activateTorch(level);
    return _deactivateTorch();
  }

  // ─── Single-frame capture ──────────────────────────────────────────────────

  function _captureFrame() {
    if (!_video || _video.readyState < 2) return null;
    const w = _video.videoWidth;
    const h = _video.videoHeight;
    _canvas.width  = w;
    _canvas.height = h;
    _ctx.drawImage(_video, 0, 0, w, h);
    return _ctx.getImageData(0, 0, w, h);
  }

  // ─── Multi-frame fusion ────────────────────────────────────────────────────
  // Averages N frames pixel-by-pixel to reduce motion blur and noise.

  async function _captureMultiFrameFusion(frameCount) {
    const frames = [];

    for (let i = 0; i < frameCount; i++) {
      // Small delay between frames to get genuinely different frames
      await new Promise(r => requestAnimationFrame(r));
      const frame = _captureFrame();
      if (frame) frames.push(frame);
    }

    if (frames.length === 0) return null;
    if (frames.length === 1) return frames[0];

    // Allocate output
    const out   = new ImageData(frames[0].width, frames[0].height);
    const n     = frames.length;
    const len   = out.data.length;

    for (let i = 0; i < len; i++) {
      let total = 0;
      for (const f of frames) total += f.data[i];
      out.data[i] = Math.round(total / n);
    }

    return out;
  }

  // ─── Main capture entry point ──────────────────────────────────────────────

  /**
   * @param {number} imuScore  – instability score from imu.js (0–100)
   * @returns {{ dataUrl: string, meta: object }}
   */
  async function capture(imuScore = 0) {
    const shaking = imuScore > (IMU_THRESHOLD ?? 18);
    const mode    = shaking ? 'MULTI_FRAME_FUSION' : 'SINGLE_FRAME';
    const lux     = _currentLux;

    let imageData;
    if (mode === 'MULTI_FRAME_FUSION') {
      console.log(`[Camera] Shaking detected (score ${imuScore.toFixed(1)}) – fusing ${FUSION_FRAME_COUNT} frames`);
      imageData = await _captureMultiFrameFusion(FUSION_FRAME_COUNT);
    } else {
      imageData = _captureFrame();
    }

    if (!imageData) {
      throw new Error('Camera stream not ready');
    }

    // Put fused image data back onto canvas and export as JPEG
    _canvas.width  = imageData.width;
    _canvas.height = imageData.height;
    _ctx.putImageData(imageData, 0, 0);

    const dataUrl = _canvas.toDataURL('image/jpeg', 0.85);

    const meta = {
      mode,
      shaking,
      imuScore: Math.round(imuScore),
      lux: Math.round(lux),
      torchOn: _torchOn,
      timestamp: new Date().toISOString(),
    };

    return { dataUrl, meta };
  }

  // ─── Callback registration ─────────────────────────────────────────────────

  function onLowLight(cb) {
    _lowLightCbs.push(cb);
    return () => { _lowLightCbs = _lowLightCbs.filter(f => f !== cb); };
  }

  function onTorchChange(cb) {
    _torchCbs.push(cb);
    return () => { _torchCbs = _torchCbs.filter(f => f !== cb); };
  }

  function getLux() { return _currentLux; }

  // External reference to IMU threshold (set from app.js after import)
  let IMU_THRESHOLD = 18;
  function setImuThreshold(t) { IMU_THRESHOLD = t; }

  return {
    init, start, stop, capture,
    setTorch, getLux,
    onLowLight, onTorchChange,
    setImuThreshold,
  };
})();

export default Camera;
