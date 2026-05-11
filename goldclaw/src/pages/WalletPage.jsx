const transactions = [
  { id: 'TX-8841', type: 'sale', desc: 'GC-2831 sold to Halifax Co.', amount: '+$13.50', date: 'Today 07:22', positive: true },
  { id: 'TX-8838', type: 'deposit', desc: 'Bid deposit · GC-2820', amount: '-$2.10', date: 'Today 06:58', positive: false },
  { id: 'TX-8829', type: 'refund', desc: 'Deposit refunded · GC-2810', amount: '+$1.84', date: 'Yesterday', positive: true },
  { id: 'TX-8820', type: 'sale', desc: 'GC-2805 sold to Lobster King', amount: '+$22.40', date: 'Yesterday', positive: true },
  { id: 'TX-8815', type: 'withdrawal', desc: 'Bank transfer', amount: '-$120.00', date: 'May 8', positive: false },
  { id: 'TX-8800', type: 'sale', desc: 'GC-2798 sold to Fresh Catch LLC', amount: '+$16.80', date: 'May 8', positive: true },
];

const badges = [
  { icon: '🏅', label: 'Legal Legend', desc: '500 scans, 0 violations' },
  { icon: '⚡', label: 'Speed Hauler', desc: '100 scans in one day' },
  { icon: '🌊', label: 'Deep Waters', desc: 'Zone 33-C specialist' },
  { icon: '🤝', label: 'Trusted Seller', desc: '50 completed trades' },
];

export default function WalletPage() {
  return (
    <div className="page-scroll">
      <div style={{ padding: '16px 20px 100px' }}>

        {/* Balance hero */}
        <div style={{
          background: 'linear-gradient(145deg, #122347 0%, #0a1628 100%)',
          border: '1px solid rgba(201,168,76,0.4)',
          borderRadius: 24,
          padding: '28px 24px',
          marginBottom: 20,
          position: 'relative',
          overflow: 'hidden',
        }}>
          {/* Background watermark */}
          <div style={{
            position: 'absolute',
            right: -20, top: -20,
            opacity: 0.04,
            fontSize: 120,
            lineHeight: 1,
            userSelect: 'none',
          }}>
            🦞
          </div>

          <div style={{ color: '#8a9bb5', fontSize: 12, textTransform: 'uppercase', letterSpacing: 2 }}>
            Available Balance
          </div>
          <div style={{
            fontFamily: 'Oswald, sans-serif',
            fontSize: 52, fontWeight: 700,
            color: '#f0c040',
            lineHeight: 1.1,
            marginTop: 4,
          }}>
            $480.00
          </div>
          <div style={{ color: '#8a9bb5', fontSize: 13, marginTop: 4 }}>
            This Season: <span style={{ color: '#8bff3a', fontWeight: 700 }}>+$1,248.60</span>
          </div>

          <div className="gold-divider" style={{ margin: '16px 0', opacity: 0.3 }} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            {[
              { label: 'Pending', value: '$42.20' },
              { label: 'Deposited', value: '$12.60' },
              { label: 'Total Sales', value: '48' },
            ].map(m => (
              <div key={m.label}>
                <div style={{ color: '#8a9bb5', fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}>
                  {m.label}
                </div>
                <div style={{
                  fontFamily: 'Oswald, sans-serif',
                  fontSize: 18, fontWeight: 700, color: '#f0e8d0',
                }}>
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick actions */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 24 }}>
          <button className="btn-gold" style={{ padding: '16px', fontSize: 15 }}>
            ↑ WITHDRAW
          </button>
          <button className="btn-outline" style={{ padding: '16px', fontSize: 15 }}>
            ↓ DEPOSIT
          </button>
        </div>

        {/* Honor Badges */}
        <div className="section-title">Honor Badges</div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 10,
          marginBottom: 24,
        }}>
          {badges.map(b => (
            <div className="card" key={b.label} style={{ padding: '14px 16px' }}>
              <div style={{ fontSize: 28, marginBottom: 6 }}>{b.icon}</div>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 14, fontWeight: 700,
                color: '#c9a84c', letterSpacing: 1,
              }}>
                {b.label}
              </div>
              <div style={{ color: '#8a9bb5', fontSize: 11, marginTop: 2 }}>{b.desc}</div>
            </div>
          ))}
        </div>

        {/* Transaction history */}
        <div className="section-title">Transaction History</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {transactions.map(tx => (
            <div key={tx.id} style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 16px',
              background: 'rgba(13,31,60,0.6)',
              borderRadius: 14,
              border: '1px solid rgba(255,255,255,0.05)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 38, height: 38, borderRadius: '50%',
                  background: tx.positive ? 'rgba(139,255,58,0.1)' : 'rgba(255,59,48,0.1)',
                  border: `1px solid ${tx.positive ? 'rgba(139,255,58,0.3)' : 'rgba(255,59,48,0.3)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 16,
                  flexShrink: 0,
                }}>
                  {tx.type === 'sale' ? '💰' : tx.type === 'deposit' ? '🔒' : tx.type === 'refund' ? '↩️' : '🏦'}
                </div>
                <div>
                  <div style={{
                    fontFamily: 'Oswald, sans-serif',
                    fontSize: 14, fontWeight: 600,
                    color: '#f0e8d0', letterSpacing: 0.5,
                  }}>
                    {tx.desc}
                  </div>
                  <div style={{ color: '#8a9bb5', fontSize: 11 }}>{tx.date}</div>
                </div>
              </div>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 16, fontWeight: 700,
                color: tx.positive ? '#8bff3a' : '#ff3b30',
                flexShrink: 0,
                marginLeft: 8,
              }}>
                {tx.amount}
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
