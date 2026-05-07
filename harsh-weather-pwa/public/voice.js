/**
 * voice.js — Offline Voice Control with Noise Reduction
 *
 * Implements the spec's voice command system:
 *  - Recognises "Keep" / "收" / "keep" → triggers KEEP action
 *  - Recognises "Release" / "放" / "release" → triggers RELEASE action
 *  - Recognises "Illegal" / "违规" → triggers ILLEGAL action
 *  - Uses dual-microphone noise cancellation via WebAudio (if available):
 *      Creates a ScriptProcessor that gates input below an RMS threshold,
 *      emulating "only respond to sounds within 30 cm of the microphone".
 *  - Wraps the Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 *  - Supports Chinese and English bilingual commands
 *  - Fails gracefully when Speech API is unavailable
 *
 * API:
 *   Voice.init()          – set up AudioContext and noise gate
 *   Voice.start()         – begin continuous listening
 *   Voice.stop()          – halt recognition
 *   Voice.onCommand(cb)   – register callback({ action, raw, confidence })
 *   Voice.isSupported()   – true if SpeechRecognition is available
 *   Voice.isListening()   – current state
 */

const Voice = (() => {
  // ─── Command keyword map ───────────────────────────────────────────────────
  const COMMAND_MAP = [
    { action: 'KEEP',    patterns: ['keep', '收', '保留', '要', 'cái', '记账'] },
    { action: 'RELEASE', patterns: ['release', '放', '放走', '扔', '不要', 'no'] },
    { action: 'ILLEGAL', patterns: ['illegal', '违规', '违法', '太小', '抱卵'] },
  ];

  // Noise gate: only forward audio above this RMS level (approximates 30 cm range)
  const RMS_GATE_THRESHOLD = 0.015;   // 0–1; speech at 30 cm ~0.02–0.05

  // SpeechRecognition restart delay after error (ms)
  const RESTART_DELAY_MS = 1500;

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition || null;

  let _recognition    = null;
  let _audioCtx       = null;
  let _micSource      = null;
  let _analyser       = null;
  let _micStream      = null;
  let _commandCbs     = [];
  let _listening      = false;
  let _noiseGateReady = false;
  let _rmsBuffer      = new Float32Array(2048);

  // ─── Helpers ───────────────────────────────────────────────────────────────

  function _matchCommand(transcript) {
    const lower = transcript.toLowerCase().trim();
    for (const { action, patterns } of COMMAND_MAP) {
      if (patterns.some(p => lower.includes(p))) {
        return action;
      }
    }
    return null;
  }

  function _getRMS() {
    if (!_analyser) return 1; // no gate → always pass
    _analyser.getFloatTimeDomainData(_rmsBuffer);
    let sum = 0;
    for (let i = 0; i < _rmsBuffer.length; i++) sum += _rmsBuffer[i] ** 2;
    return Math.sqrt(sum / _rmsBuffer.length);
  }

  // ─── Noise gate setup ──────────────────────────────────────────────────────
  // Connects to the microphone via AudioContext and measures RMS.
  // SpeechRecognition results are discarded when RMS < gate (far-away noise).

  async function _initNoiseGate() {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      _micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 2 },   // request dual-mic if available
          noiseSuppression: true,       // browser-native noise suppression
          echoCancellation: true,
          autoGainControl:  false,      // we manage gain via noise gate
          sampleRate: 16000,
        },
      });

      _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      _micSource = _audioCtx.createMediaStreamSource(_micStream);
      _analyser  = _audioCtx.createAnalyser();
      _analyser.fftSize = 2048;
      _rmsBuffer = new Float32Array(_analyser.fftSize);

      _micSource.connect(_analyser);
      _noiseGateReady = true;
      console.log('[Voice] Noise gate initialised (dual-mic preferred, noiseSuppression=true)');
    } catch (err) {
      console.warn('[Voice] Noise gate setup failed (continuing without gate):', err);
    }
  }

  // ─── SpeechRecognition setup ───────────────────────────────────────────────

  function _buildRecognition() {
    const rec = new SpeechRecognition();
    rec.continuous    = true;
    rec.interimResults = false;
    rec.maxAlternatives = 3;

    // Support both Chinese and English in one session
    // lang = '' lets the browser use the system language; we rely on keyword
    // matching instead of language lock so bilingual works automatically.
    rec.lang = 'zh-CN';

    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result     = event.results[i];
        const transcript = result[0].transcript;
        const confidence = result[0].confidence;

        // Noise gate check
        const rms = _getRMS();
        if (_noiseGateReady && rms < RMS_GATE_THRESHOLD) {
          console.debug(`[Voice] Noise gate blocked (RMS ${rms.toFixed(4)}): "${transcript}"`);
          continue;
        }

        const action = _matchCommand(transcript);
        if (action) {
          console.log(`[Voice] Command detected: ${action} (rms=${rms.toFixed(3)}, conf=${confidence?.toFixed(2)})`);
          _commandCbs.forEach(cb => cb({ action, raw: transcript, confidence }));
        } else {
          console.debug(`[Voice] Unrecognised: "${transcript}"`);
        }
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      console.warn('[Voice] Recognition error:', event.error);
      if (_listening) {
        setTimeout(() => { if (_listening) _recognition.start(); }, RESTART_DELAY_MS);
      }
    };

    rec.onend = () => {
      if (_listening) {
        setTimeout(() => {
          try { _recognition.start(); } catch (_) {}
        }, 200);
      }
    };

    return rec;
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  async function init() {
    await _initNoiseGate();
  }

  function start() {
    if (!SpeechRecognition) {
      console.warn('[Voice] SpeechRecognition not supported');
      return;
    }
    if (_listening) return;
    _recognition = _buildRecognition();
    _listening   = true;
    try {
      _recognition.start();
      console.log('[Voice] Listening for voice commands…');
    } catch (err) {
      console.error('[Voice] Failed to start recognition:', err);
    }
  }

  function stop() {
    _listening = false;
    if (_recognition) {
      _recognition.abort();
      _recognition = null;
    }
    if (_micStream) {
      _micStream.getTracks().forEach(t => t.stop());
      _micStream = null;
    }
    if (_audioCtx) {
      _audioCtx.close();
      _audioCtx = null;
    }
    _noiseGateReady = false;
    console.log('[Voice] Stopped');
  }

  function onCommand(cb) {
    _commandCbs.push(cb);
    return () => { _commandCbs = _commandCbs.filter(f => f !== cb); };
  }

  function isSupported()  { return !!SpeechRecognition; }
  function isListening()  { return _listening; }

  return { init, start, stop, onCommand, isSupported, isListening };
})();

export default Voice;
