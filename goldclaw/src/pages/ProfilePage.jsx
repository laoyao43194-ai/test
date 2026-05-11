import GoldClawLogo from '../components/GoldClawLogo';

const seasonStats = [
  { label: 'Total Scans', value: '1,284' },
  { label: 'Keep Rate', value: '79.3%' },
  { label: 'Violations', value: '0' },
  { label: 'Trades', value: '48' },
  { label: 'Season Revenue', value: '$8,420' },
  { label: 'Avg / Catch', value: '$12.80' },
];

export default function ProfilePage() {
  return (
    <div className="page-scroll">
      <div style={{ padding: '16px 20px 100px' }}>

        {/* Profile header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          marginBottom: 20,
        }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%',
            background: 'linear-gradient(145deg, #122347, #0a1628)',
            border: '2px solid rgba(201,168,76,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 32,
            flexShrink: 0,
          }}>
            👨‍✈️
          </div>
          <div>
            <div style={{
              fontFamily: 'Oswald, sans-serif',
              fontSize: 22, fontWeight: 700,
              color: '#f0e8d0', letterSpacing: 1,
            }}>
              Capt. Roy M.
            </div>
            <div style={{ color: '#8a9bb5', fontSize: 13 }}>License #ME-2847</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <div style={{
                background: 'rgba(201,168,76,0.15)',
                border: '1px solid rgba(201,168,76,0.5)',
                borderRadius: 20,
                padding: '2px 10px',
                fontFamily: 'Oswald, sans-serif',
                fontSize: 12, fontWeight: 700,
                color: '#c9a84c', letterSpacing: 1,
              }}>
                TRUSTED CAPTAIN
              </div>
              <span style={{ color: '#8bff3a', fontSize: 12 }}>★ 4.98</span>
            </div>
          </div>
        </div>

        {/* Verified compliance bar */}
        <div style={{
          background: 'rgba(139,255,58,0.08)',
          border: '1px solid rgba(139,255,58,0.3)',
          borderRadius: 14,
          padding: '12px 16px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div>
            <div style={{
              fontFamily: 'Oswald, sans-serif',
              fontSize: 14, fontWeight: 700,
              color: '#8bff3a', letterSpacing: 1,
            }}>
              ✓ COMPLIANCE: PERFECT
            </div>
            <div style={{ color: '#8a9bb5', fontSize: 12, marginTop: 2 }}>
              0 violations · 3 seasons
            </div>
          </div>
          <div style={{ fontSize: 28 }}>🛡️</div>
        </div>

        {/* Season stats */}
        <div className="section-title">2026 Season Stats</div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr 1fr',
          gap: 8,
          marginBottom: 24,
        }}>
          {seasonStats.map(s => (
            <div className="metric-badge" key={s.label}>
              <div className="value" style={{
                fontSize: s.value.length > 5 ? 16 : 22,
              }}>
                {s.value}
              </div>
              <div className="label">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Vessel info */}
        <div className="section-title">Vessel</div>
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 20, fontWeight: 700, color: '#f0e8d0',
              }}>
                F/V Golden Claw II
              </div>
              <div style={{ color: '#8a9bb5', fontSize: 13 }}>Reg. ME-44291 · Lobster</div>
            </div>
            <span style={{ fontSize: 36 }}>🚢</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[
              { label: 'Home Port', value: 'Halifax, NS' },
              { label: 'Trap Limit', value: '800 traps' },
              { label: 'Zone', value: 'LFA 33-C' },
              { label: 'Season', value: 'Nov–Jun' },
            ].map(v => (
              <div key={v.label}>
                <div style={{ color: '#8a9bb5', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>
                  {v.label}
                </div>
                <div style={{
                  fontFamily: 'Oswald, sans-serif',
                  fontSize: 15, fontWeight: 600, color: '#f0e8d0',
                }}>
                  {v.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Settings menu */}
        <div className="section-title">Settings</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {[
            { icon: '🔔', label: 'Notifications', sub: 'Bid alerts, price changes' },
            { icon: '📍', label: 'Zone & License', sub: 'LFA 33-C · ME-2847' },
            { icon: '🔒', label: 'Security & KYC', sub: 'Verified ✓' },
            { icon: '💳', label: 'Payment Method', sub: 'Bank account •••4821' },
            { icon: '📋', label: 'Catch Log Export', sub: 'PDF / CSV' },
            { icon: '❓', label: 'Help & Support', sub: '' },
          ].map((item, i, arr) => (
            <button key={item.label} style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '14px 16px',
              background: 'rgba(13,31,60,0.6)',
              border: 'none',
              borderBottom: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none',
              borderRadius: i === 0 ? '14px 14px 0 0' : i === arr.length - 1 ? '0 0 14px 14px' : 0,
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
            }}>
              <span style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{item.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{
                  fontFamily: 'Oswald, sans-serif',
                  fontSize: 16, fontWeight: 600,
                  color: '#f0e8d0', letterSpacing: 0.5,
                }}>
                  {item.label}
                </div>
                {item.sub && (
                  <div style={{ color: '#8a9bb5', fontSize: 12, marginTop: 1 }}>{item.sub}</div>
                )}
              </div>
              <span style={{ color: '#8a9bb5', fontSize: 16 }}>›</span>
            </button>
          ))}
        </div>

        {/* Footer brand */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          marginTop: 32,
          gap: 8,
          opacity: 0.4,
        }}>
          <GoldClawLogo size={48} />
          <div style={{
            fontFamily: 'Oswald, sans-serif',
            fontSize: 11, letterSpacing: 3,
            color: '#8a9bb5', textTransform: 'uppercase',
          }}>
            GoldClaw v1.0.0
          </div>
        </div>

      </div>
    </div>
  );
}
