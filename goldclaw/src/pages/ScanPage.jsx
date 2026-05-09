import { useState, useEffect, useRef } from 'react';

const SCAN_STEPS = ['initializing', 'scanning', 'measuring', 'result'];

const mockResults = [
  {
    id: 'GC-2848',
    status: 'keep',
    carapaceLength: '3.8 in',
    weight: '1.75 lbs',
    estPrice: '$17.80',
    confidence: 98,
    notes: 'Legal size · Healthy · No eggs detected',
    grade: 'A',
  },
  {
    id: 'GC-2849',
    status: 'release',
    carapaceLength: '3.1 in',
    weight: '0.85 lbs',
    estPrice: null,
    confidence: 96,
    notes: 'Undersized · V-notch detected · Protected',
    grade: null,
  },
  {
    id: 'GC-2850',
    status: 'keep',
    carapaceLength: '4.2 in',
    weight: '2.1 lbs',
    estPrice: '$21.40',
    confidence: 99,
    notes: 'Legal size · Premium grade · Excellent condition',
    grade: 'S',
  },
];
let resultIdx = 0;

export default function ScanPage({ onNavigate }) {
  const [step, setStep] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [scanLineY, setScanLineY] = useState(0);
  const timerRef = useRef(null);

  const startScan = () => {
    setStep('initializing');
    setProgress(0);
    setResult(null);

    let p = 0;
    timerRef.current = setInterval(() => {
      p += 2;
      setProgress(p);
      if (p >= 15 && step !== 'scanning') setStep('scanning');
      if (p >= 60) setStep('measuring');
      if (p >= 100) {
        clearInterval(timerRef.current);
        const r = mockResults[resultIdx % mockResults.length];
        resultIdx++;
        setResult(r);
        setStep('result');
      }
    }, 50);
  };

  useEffect(() => {
    if (step === 'scanning') {
      let y = 0;
      let dir = 1;
      const t = setInterval(() => {
        y += dir * 2;
        if (y >= 100 || y <= 0) dir *= -1;
        setScanLineY(y);
      }, 20);
      return () => clearInterval(t);
    }
  }, [step]);

  useEffect(() => () => clearInterval(timerRef.current), []);

  const reset = () => {
    setStep('idle');
    setProgress(0);
    setResult(null);
  };

  return (
    <div className="page-scroll">
      <div style={{ padding: '16px 20px 100px' }}>

        {step !== 'result' ? (
          <>
            {/* Camera / scan viewport */}
            <div style={{
              position: 'relative',
              width: '100%',
              paddingBottom: '75%',
              background: 'linear-gradient(180deg, #061020 0%, #020a16 100%)',
              borderRadius: 20,
              overflow: 'hidden',
              border: `2px solid ${step !== 'idle' ? 'rgba(139,255,58,0.5)' : 'rgba(201,168,76,0.3)'}`,
              marginBottom: 20,
              boxShadow: step !== 'idle' ? '0 0 30px rgba(139,255,58,0.15)' : 'none',
              transition: 'border-color 0.3s, box-shadow 0.3s',
            }}>
              {/* Simulated video feed background */}
              <div style={{
                position: 'absolute',
                inset: 0,
                background: step === 'idle'
                  ? 'radial-gradient(ellipse at center, #0d1f3c 0%, #020a16 100%)'
                  : 'radial-gradient(ellipse at 40% 60%, #1a3520 0%, #061020 60%, #020a16 100%)',
                transition: 'background 0.5s',
              }} />

              {/* Corner guides */}
              {[
                { top: 12, left: 12, rotate: '0deg' },
                { top: 12, right: 12, rotate: '90deg' },
                { bottom: 12, right: 12, rotate: '180deg' },
                { bottom: 12, left: 12, rotate: '270deg' },
              ].map((pos, i) => (
                <div key={i} style={{
                  position: 'absolute',
                  ...pos,
                  width: 28, height: 28,
                  borderTop: '3px solid #c9a84c',
                  borderLeft: '3px solid #c9a84c',
                  borderRadius: '4px 0 0 0',
                  transform: `rotate(${pos.rotate})`,
                  opacity: 0.9,
                }} />
              ))}

              {/* Scan line */}
              {(step === 'scanning' || step === 'measuring') && (
                <div style={{
                  position: 'absolute',
                  left: 16, right: 16,
                  top: `${10 + scanLineY * 0.8}%`,
                  height: 2,
                  background: 'linear-gradient(90deg, transparent, #8bff3a, transparent)',
                  boxShadow: '0 0 12px rgba(139,255,58,0.8)',
                  transition: 'top 0.02s linear',
                }} />
              )}

              {/* Center content */}
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
              }}>
                {step === 'idle' && (
                  <>
                    <svg width="60" height="60" viewBox="0 0 60 60" fill="none" opacity="0.4">
                      <circle cx="30" cy="30" r="28" stroke="#c9a84c" strokeWidth="1.5" strokeDasharray="6 4" />
                      <path d="M20 30 L30 20 L40 30 L30 40 Z" stroke="#c9a84c" strokeWidth="1.5" fill="none" />
                    </svg>
                    <span style={{
                      fontFamily: 'Oswald, sans-serif',
                      fontSize: 14, letterSpacing: 2,
                      color: '#c9a84c', opacity: 0.6,
                    }}>
                      POINT CAMERA AT LOBSTER
                    </span>
                  </>
                )}
                {step === 'initializing' && (
                  <div style={{ textAlign: 'center' }}>
                    <div style={{
                      width: 48, height: 48, borderRadius: '50%',
                      border: '3px solid transparent',
                      borderTopColor: '#c9a84c',
                      margin: '0 auto 12px',
                      animation: 'spin 0.8s linear infinite',
                    }} />
                    <span style={{ fontFamily: 'Oswald, sans-serif', fontSize: 14, letterSpacing: 2, color: '#c9a84c' }}>
                      AI INITIALIZING…
                    </span>
                  </div>
                )}
                {(step === 'scanning' || step === 'measuring') && (
                  <div style={{ textAlign: 'center' }}>
                    <div style={{
                      fontFamily: 'Oswald, sans-serif',
                      fontSize: 13, letterSpacing: 2,
                      color: '#8bff3a',
                      textShadow: '0 0 8px rgba(139,255,58,0.6)',
                    }}>
                      {step === 'scanning' ? 'SCANNING SPECIMEN…' : 'MEASURING CARAPACE…'}
                    </div>
                    {/* Simulated data readouts */}
                    <div style={{ marginTop: 8, display: 'flex', gap: 12 }}>
                      {['CLAW', 'BODY', 'EGGS'].map((l, i) => (
                        <div key={l} style={{
                          fontFamily: 'Oswald, sans-serif',
                          fontSize: 10,
                          color: '#8a9bb5',
                          letterSpacing: 1,
                          opacity: progress > (i + 1) * 20 ? 1 : 0.3,
                          transition: 'opacity 0.3s',
                        }}>
                          <div style={{ color: progress > (i + 1) * 20 ? '#8bff3a' : '#8a9bb5' }}>✓</div>
                          {l}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Progress bar */}
            {step !== 'idle' && (
              <div style={{
                height: 4,
                background: 'rgba(255,255,255,0.08)',
                borderRadius: 2,
                marginBottom: 20,
                overflow: 'hidden',
              }}>
                <div style={{
                  height: '100%',
                  width: `${progress}%`,
                  background: 'linear-gradient(90deg, #c9a84c, #8bff3a)',
                  borderRadius: 2,
                  transition: 'width 0.05s linear',
                  boxShadow: '0 0 8px rgba(139,255,58,0.4)',
                }} />
              </div>
            )}

            {/* Scan info */}
            <div className="card" style={{ marginBottom: 20 }}>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 13, letterSpacing: 2,
                color: '#8a9bb5', textTransform: 'uppercase',
                marginBottom: 10,
              }}>
                AI Model: LobsterVision v3.2
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {[
                  { label: 'Accuracy', value: '98.4%' },
                  { label: 'Model', value: 'CV-3.2' },
                  { label: 'Min Legal', value: '3.25 in' },
                  { label: 'Zone', value: '33-C' },
                ].map(i => (
                  <div key={i.label}>
                    <div style={{ color: '#8a9bb5', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>
                      {i.label}
                    </div>
                    <div style={{
                      fontFamily: 'Oswald, sans-serif',
                      fontSize: 16, fontWeight: 600,
                      color: '#f0e8d0',
                    }}>
                      {i.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {step === 'idle' ? (
              <button className="btn-gold" onClick={startScan} style={{ fontSize: 20, padding: '22px' }}>
                ⚡ ACTIVATE SCAN
              </button>
            ) : (
              <button className="btn-outline" onClick={reset}>
                CANCEL
              </button>
            )}
          </>
        ) : (
          /* ─── RESULT SCREEN ─── */
          <ScanResult result={result} onReset={reset} onNavigate={onNavigate} />
        )}
      </div>
    </div>
  );
}

function ScanResult({ result, onReset, onNavigate }) {
  const isKeep = result.status === 'keep';

  return (
    <div style={{ animation: 'fade-up 0.4s ease-out' }}>

      {/* Result hero */}
      <div style={{
        background: isKeep
          ? 'linear-gradient(135deg, rgba(139,255,58,0.1) 0%, rgba(13,31,60,0) 60%)'
          : 'linear-gradient(135deg, rgba(255,59,48,0.12) 0%, rgba(13,31,60,0) 60%)',
        border: `2px solid ${isKeep ? 'rgba(139,255,58,0.5)' : 'rgba(255,59,48,0.5)'}`,
        borderRadius: 20,
        padding: '24px 20px',
        marginBottom: 16,
        textAlign: 'center',
      }}>
        <div style={{ marginBottom: 8 }}>
          {isKeep ? (
            <span style={{ fontSize: 52 }}>🦞</span>
          ) : (
            <span style={{ fontSize: 52 }}>🚫</span>
          )}
        </div>

        <div style={{
          fontFamily: 'Oswald, sans-serif',
          fontSize: 36, fontWeight: 700,
          color: isKeep ? '#8bff3a' : '#ff3b30',
          letterSpacing: 3,
          textShadow: isKeep ? '0 0 20px rgba(139,255,58,0.5)' : '0 0 20px rgba(255,59,48,0.5)',
          marginBottom: 4,
        }}>
          {isKeep ? 'KEEP ✓' : 'RELEASE ✗'}
        </div>

        <div style={{ color: '#8a9bb5', fontSize: 14, letterSpacing: 1 }}>
          {result.notes}
        </div>

        {isKeep && result.grade && (
          <div style={{
            marginTop: 12,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 44, height: 44,
            borderRadius: '50%',
            background: 'linear-gradient(145deg, #f5d060, #c9a84c)',
            fontFamily: 'Oswald, sans-serif',
            fontSize: 22, fontWeight: 700,
            color: '#0a1628',
          }}>
            {result.grade}
          </div>
        )}
      </div>

      {/* Measurements */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="section-title" style={{ marginBottom: 14 }}>Scan Measurements</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="metric-badge">
            <div className="value">{result.carapaceLength}</div>
            <div className="label">Carapace</div>
          </div>
          <div className="metric-badge">
            <div className="value">{result.weight}</div>
            <div className="label">Weight</div>
          </div>
          <div className="metric-badge">
            <div className="value">{result.confidence}%</div>
            <div className="label">Confidence</div>
          </div>
          <div className="metric-badge">
            <div className="value" style={{ fontSize: 16 }}>{result.id}</div>
            <div className="label">Catch ID</div>
          </div>
        </div>
      </div>

      {/* Price estimate */}
      {isKeep && result.estPrice && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(201,168,76,0.12) 0%, rgba(13,31,60,0) 80%)',
          border: '1px solid rgba(201,168,76,0.4)',
          borderRadius: 20,
          padding: '18px 20px',
          marginBottom: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <div>
            <div style={{ color: '#8a9bb5', fontSize: 12, textTransform: 'uppercase', letterSpacing: 1.5 }}>
              Estimated Market Value
            </div>
            <div style={{
              fontFamily: 'Oswald, sans-serif',
              fontSize: 36, fontWeight: 700,
              color: '#f0c040',
              marginTop: 2,
            }}>
              {result.estPrice}
            </div>
            <div style={{ color: '#8a9bb5', fontSize: 12 }}>@ $10.20 / lb live market</div>
          </div>
          <span style={{ fontSize: 40 }}>💰</span>
        </div>
      )}

      {/* Action buttons */}
      {isKeep ? (
        <>
          <button
            className="btn-gold"
            onClick={() => onNavigate('market')}
            style={{ marginBottom: 12 }}
          >
            POST TO MARKET
          </button>
          <button className="btn-outline" onClick={onReset}>
            SCAN NEXT
          </button>
        </>
      ) : (
        <>
          <button className="btn-alert" style={{ marginBottom: 12 }} onClick={onReset}>
            CONFIRM RELEASE
          </button>
          <button className="btn-outline" onClick={onReset}>
            SCAN NEXT
          </button>
        </>
      )}
    </div>
  );
}
