import GoldClawLogo from '../components/GoldClawLogo';

const recentCatches = [
  { id: 'GC-2847', weight: '1.8 lbs', status: 'keep', price: '$18.40', time: '08:42' },
  { id: 'GC-2846', weight: '1.2 lbs', status: 'keep', price: '$12.20', time: '08:35' },
  { id: 'GC-2845', weight: '0.9 lbs', status: 'release', reason: 'Berried', time: '08:21' },
  { id: 'GC-2844', weight: '1.6 lbs', status: 'keep', price: '$16.30', time: '08:14' },
];

const stats = [
  { value: '47', label: 'Today' },
  { value: '38', label: 'Keepers' },
  { value: '$892', label: 'Est. Value' },
  { value: '9', label: 'Released' },
];

export default function HomePage({ onNavigate }) {
  return (
    <div className="page-scroll">
      <div style={{ padding: '16px 20px 100px' }}>

        {/* Hero / Logo area */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '12px 0 20px',
          position: 'relative',
        }}>
          <GoldClawLogo size={110} animated />
          <div style={{ marginTop: 10, textAlign: 'center' }}>
            <div style={{
              fontFamily: 'Oswald, sans-serif',
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: 4,
              color: '#f0c040',
              textTransform: 'uppercase',
              lineHeight: 1,
            }}>
              GoldClaw
            </div>
            <div style={{
              fontFamily: 'Roboto Condensed, sans-serif',
              fontSize: 12,
              letterSpacing: 2.5,
              color: '#8a9bb5',
              textTransform: 'uppercase',
              marginTop: 4,
            }}>
              Maritime AI Platform
            </div>
          </div>

          {/* Live status chip */}
          <div style={{
            marginTop: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(139,255,58,0.1)',
            border: '1px solid rgba(139,255,58,0.4)',
            borderRadius: 20,
            padding: '5px 14px',
          }}>
            <div style={{
              width: 7, height: 7, borderRadius: '50%',
              background: '#8bff3a',
              boxShadow: '0 0 6px #8bff3a',
              animation: 'pulse-gold 1.5s ease-in-out infinite',
            }} />
            <span style={{
              fontFamily: 'Oswald, sans-serif',
              fontSize: 12, fontWeight: 600,
              letterSpacing: 2,
              color: '#8bff3a',
            }}>
              OFFSHORE · ACTIVE
            </span>
          </div>
        </div>

        {/* Stats row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 8,
          marginBottom: 20,
        }}>
          {stats.map(s => (
            <div className="metric-badge" key={s.label}>
              <div className="value">{s.value}</div>
              <div className="label">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Main action button */}
        <button
          className="btn-gold"
          onClick={() => onNavigate('scan')}
          style={{
            marginBottom: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            fontSize: 20,
            padding: '20px 28px',
          }}
        >
          <ScanIcon />
          出海扫码 · SCAN
        </button>

        <button
          className="btn-outline"
          onClick={() => onNavigate('market')}
          style={{ marginBottom: 24 }}
        >
          LIVE MARKET BIDS
        </button>

        <div className="gold-divider" style={{ margin: '0 0 20px' }} />

        {/* Recent catches */}
        <div className="section-title">Recent Catches</div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {recentCatches.map(c => (
            <div className="card" key={c.id} style={{ padding: '14px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{
                    fontFamily: 'Oswald, sans-serif',
                    fontSize: 16, fontWeight: 700,
                    color: '#f0e8d0', letterSpacing: 1,
                  }}>
                    {c.id}
                  </div>
                  <div style={{ color: '#8a9bb5', fontSize: 13, marginTop: 2 }}>
                    {c.weight} · {c.time}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className={c.status === 'keep' ? 'pill-keep' : 'pill-release'}>
                    {c.status === 'keep' ? 'KEEP' : 'RELEASE'}
                  </span>
                  {c.price && (
                    <div style={{
                      fontFamily: 'Oswald, sans-serif',
                      fontSize: 18, fontWeight: 700,
                      color: '#c9a84c', marginTop: 4,
                    }}>
                      {c.price}
                    </div>
                  )}
                  {c.reason && (
                    <div style={{ color: '#ff3b30', fontSize: 12, marginTop: 4 }}>
                      {c.reason}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Weather / conditions widget */}
        <div className="gold-divider" style={{ margin: '20px 0' }} />
        <div className="section-title">Sea Conditions</div>
        <div className="card">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {[
              { icon: '🌊', label: 'Wave Height', value: '2.4 ft' },
              { icon: '💨', label: 'Wind', value: '12 kts SW' },
              { icon: '🌡️', label: 'Water Temp', value: '48°F' },
              { icon: '📍', label: 'Zone', value: 'Area 33-C' },
            ].map(w => (
              <div key={w.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 22 }}>{w.icon}</span>
                <div>
                  <div style={{ color: '#8a9bb5', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>
                    {w.label}
                  </div>
                  <div style={{
                    fontFamily: 'Oswald, sans-serif',
                    fontSize: 16, fontWeight: 600,
                    color: '#f0e8d0',
                  }}>
                    {w.value}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}

function ScanIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
      <path d="M3 7V4a1 1 0 011-1h3" stroke="#0a1628" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M21 7V4a1 1 0 00-1-1h-3" stroke="#0a1628" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M3 17v3a1 1 0 001 1h3" stroke="#0a1628" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M21 17v3a1 1 0 01-1 1h-3" stroke="#0a1628" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="3" y1="12" x2="21" y2="12" stroke="#0a1628" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
