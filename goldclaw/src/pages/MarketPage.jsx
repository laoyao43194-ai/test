import { useState } from 'react';

const listings = [
  {
    id: 'GC-2847', seller: 'Capt. Roy M.', weight: '1.8 lbs', grade: 'A',
    askPrice: 18.40, bids: 3, highBid: 19.00, timeLeft: '4m 22s', live: true,
  },
  {
    id: 'GC-2844', seller: 'Capt. Roy M.', weight: '1.6 lbs', grade: 'A',
    askPrice: 16.30, bids: 2, highBid: 16.80, timeLeft: '12m 05s', live: true,
  },
  {
    id: 'GC-2840', seller: 'Nate B.', weight: '2.3 lbs', grade: 'S',
    askPrice: 24.50, bids: 7, highBid: 26.20, timeLeft: '1m 44s', live: true,
  },
  {
    id: 'GC-2831', seller: 'Elena T.', weight: '1.4 lbs', grade: 'B',
    askPrice: 13.20, bids: 1, highBid: 13.50, timeLeft: '28m 10s', live: false,
  },
  {
    id: 'GC-2822', seller: 'Jake P.', weight: '2.0 lbs', grade: 'A',
    askPrice: 21.00, bids: 5, highBid: 22.40, timeLeft: '45m 00s', live: false,
  },
];

export default function MarketPage({ onNavigate }) {
  const [selectedId, setSelectedId] = useState(null);
  const [bidAmount, setBidAmount] = useState('');
  const [bidPlaced, setBidPlaced] = useState(null);

  const selectedListing = listings.find(l => l.id === selectedId);

  const handleBid = () => {
    if (!bidAmount) return;
    setBidPlaced({ id: selectedId, amount: parseFloat(bidAmount).toFixed(2) });
    setTimeout(() => {
      setBidPlaced(null);
      setSelectedId(null);
      setBidAmount('');
    }, 2500);
  };

  if (selectedId && !bidPlaced) {
    return <BidDetail listing={selectedListing} bidAmount={bidAmount}
      setBidAmount={setBidAmount} onBid={handleBid} onBack={() => setSelectedId(null)} />;
  }

  if (bidPlaced) {
    return <BidConfirmed bid={bidPlaced} onDone={() => { setBidPlaced(null); setSelectedId(null); }} />;
  }

  return (
    <div className="page-scroll">
      <div style={{ padding: '16px 20px 100px' }}>

        {/* Market header */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 24, fontWeight: 700,
                letterSpacing: 2, color: '#f0c040',
              }}>
                LIVE MARKET
              </div>
              <div style={{ color: '#8a9bb5', fontSize: 13, marginTop: 2 }}>
                Halifax Wharf Exchange · Zone 33-C
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 22, fontWeight: 700, color: '#c9a84c',
              }}>
                $10.20<span style={{ fontSize: 13, color: '#8a9bb5' }}>/lb</span>
              </div>
              <div style={{ color: '#8bff3a', fontSize: 11, letterSpacing: 1 }}>▲ 2.1% TODAY</div>
            </div>
          </div>
        </div>

        {/* Price ticker */}
        <div style={{
          display: 'flex',
          gap: 8,
          marginBottom: 20,
          overflowX: 'auto',
          paddingBottom: 4,
          scrollbarWidth: 'none',
        }}>
          {[
            { label: 'Spot', value: '$10.20', change: '+0.22', up: true },
            { label: '24h High', value: '$10.55', change: '', up: true },
            { label: '24h Low', value: '$9.88', change: '', up: false },
            { label: 'Volume', value: '482 lbs', change: '', up: true },
          ].map(t => (
            <div key={t.label} style={{
              background: 'rgba(13,31,60,0.8)',
              border: '1px solid rgba(201,168,76,0.25)',
              borderRadius: 12,
              padding: '8px 14px',
              flexShrink: 0,
              minWidth: 90,
            }}>
              <div style={{ color: '#8a9bb5', fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}>
                {t.label}
              </div>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 15, fontWeight: 700,
                color: '#f0e8d0',
              }}>
                {t.value}
              </div>
              {t.change && (
                <div style={{ fontSize: 11, color: t.up ? '#8bff3a' : '#ff3b30' }}>
                  {t.change}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Live auction listings */}
        <div className="section-title" style={{ marginBottom: 10 }}>Active Auctions ({listings.length})</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {listings.map(l => (
            <button key={l.id}
              onClick={() => setSelectedId(l.id)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
            >
              <div className="card" style={{
                padding: '14px 18px',
                border: l.live
                  ? '1px solid rgba(201,168,76,0.4)'
                  : '1px solid rgba(255,255,255,0.06)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{
                        fontFamily: 'Oswald, sans-serif',
                        fontSize: 16, fontWeight: 700, color: '#f0e8d0', letterSpacing: 1,
                      }}>
                        {l.id}
                      </span>
                      <GradeChip grade={l.grade} />
                      {l.live && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <div style={{
                            width: 6, height: 6, borderRadius: '50%',
                            background: '#8bff3a',
                            boxShadow: '0 0 5px #8bff3a',
                          }} />
                          <span style={{ color: '#8bff3a', fontSize: 10, fontWeight: 700, letterSpacing: 1 }}>
                            LIVE
                          </span>
                        </div>
                      )}
                    </div>
                    <div style={{ color: '#8a9bb5', fontSize: 13 }}>
                      {l.weight} · {l.seller}
                    </div>
                    <div style={{ color: '#8a9bb5', fontSize: 12, marginTop: 4 }}>
                      {l.bids} bid{l.bids !== 1 ? 's' : ''} · {l.timeLeft} left
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ color: '#8a9bb5', fontSize: 11, marginBottom: 2 }}>High Bid</div>
                    <div style={{
                      fontFamily: 'Oswald, sans-serif',
                      fontSize: 22, fontWeight: 700,
                      color: '#c9a84c',
                    }}>
                      ${l.highBid.toFixed(2)}
                    </div>
                    <div style={{ color: '#8a9bb5', fontSize: 11 }}>
                      Ask ${l.askPrice.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Post your catch CTA */}
        <div className="gold-divider" style={{ margin: '20px 0' }} />
        <button className="btn-outline" onClick={() => onNavigate('scan')}>
          + POST YOUR CATCH
        </button>
      </div>
    </div>
  );
}

function GradeChip({ grade }) {
  const colors = {
    S: { bg: 'rgba(240,192,64,0.2)', border: '#f0c040', text: '#f0c040' },
    A: { bg: 'rgba(139,255,58,0.12)', border: '#8bff3a', text: '#8bff3a' },
    B: { bg: 'rgba(255,255,255,0.06)', border: '#8a9bb5', text: '#8a9bb5' },
  };
  const c = colors[grade] || colors.B;
  return (
    <span style={{
      background: c.bg,
      border: `1px solid ${c.border}`,
      color: c.text,
      padding: '1px 8px',
      borderRadius: 6,
      fontFamily: 'Oswald, sans-serif',
      fontSize: 12, fontWeight: 700,
      letterSpacing: 1,
    }}>
      {grade}
    </span>
  );
}

function BidDetail({ listing, bidAmount, setBidAmount, onBid, onBack }) {
  const suggested = [
    listing.highBid + 0.50,
    listing.highBid + 1.00,
    listing.highBid + 2.00,
  ];

  return (
    <div className="page-scroll">
      <div style={{ padding: '16px 20px 100px' }}>
        {/* Listing info */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <div style={{
                fontFamily: 'Oswald, sans-serif',
                fontSize: 20, fontWeight: 700,
                color: '#f0e8d0', letterSpacing: 1,
              }}>
                {listing.id}
              </div>
              <div style={{ color: '#8a9bb5', fontSize: 13 }}>{listing.seller}</div>
            </div>
            <GradeChip grade={listing.grade} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <div className="metric-badge">
              <div className="value">{listing.weight}</div>
              <div className="label">Weight</div>
            </div>
            <div className="metric-badge">
              <div className="value" style={{ color: '#c9a84c' }}>${listing.highBid.toFixed(2)}</div>
              <div className="label">High Bid</div>
            </div>
            <div className="metric-badge">
              <div className="value" style={{ fontSize: 18, color: '#ff3b30' }}>{listing.timeLeft}</div>
              <div className="label">Remaining</div>
            </div>
          </div>
        </div>

        {/* Quick bid chips */}
        <div className="section-title">Quick Bid</div>
        <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
          {suggested.map(amt => (
            <button key={amt}
              onClick={() => setBidAmount(amt.toFixed(2))}
              style={{
                flex: 1,
                background: bidAmount === amt.toFixed(2) ? 'rgba(201,168,76,0.2)' : 'rgba(13,31,60,0.8)',
                border: `1px solid ${bidAmount === amt.toFixed(2) ? '#c9a84c' : 'rgba(201,168,76,0.25)'}`,
                borderRadius: 12,
                padding: '12px 8px',
                cursor: 'pointer',
                fontFamily: 'Oswald, sans-serif',
                fontSize: 16, fontWeight: 700,
                color: bidAmount === amt.toFixed(2) ? '#f0c040' : '#f0e8d0',
              }}
            >
              ${amt.toFixed(2)}
            </button>
          ))}
        </div>

        {/* Custom bid input */}
        <div className="section-title">Custom Amount</div>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          background: 'rgba(13,31,60,0.9)',
          border: '2px solid rgba(201,168,76,0.4)',
          borderRadius: 16,
          padding: '4px 16px',
          marginBottom: 20,
        }}>
          <span style={{ fontFamily: 'Oswald, sans-serif', fontSize: 26, color: '#c9a84c', marginRight: 4 }}>$</span>
          <input
            type="number"
            value={bidAmount}
            onChange={e => setBidAmount(e.target.value)}
            placeholder="0.00"
            style={{
              flex: 1,
              background: 'none',
              border: 'none',
              outline: 'none',
              fontFamily: 'Oswald, sans-serif',
              fontSize: 28, fontWeight: 700,
              color: '#f0e8d0',
              padding: '14px 0',
            }}
          />
        </div>

        {/* Deposit info */}
        <div style={{
          background: 'rgba(201,168,76,0.06)',
          border: '1px solid rgba(201,168,76,0.2)',
          borderRadius: 12,
          padding: '12px 16px',
          marginBottom: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <div>
            <div style={{ color: '#8a9bb5', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 }}>
              Deposit Required (10%)
            </div>
            <div style={{ fontFamily: 'Oswald, sans-serif', fontSize: 20, fontWeight: 700, color: '#c9a84c' }}>
              ${bidAmount ? (parseFloat(bidAmount) * 0.1).toFixed(2) : '0.00'}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ color: '#8a9bb5', fontSize: 11, letterSpacing: 1 }}>Wallet Balance</div>
            <div style={{ fontFamily: 'Oswald, sans-serif', fontSize: 16, fontWeight: 600, color: '#f0e8d0' }}>
              $480.00
            </div>
          </div>
        </div>

        {/* CTA */}
        <button
          className="btn-gold"
          onClick={onBid}
          disabled={!bidAmount || parseFloat(bidAmount) <= listing.highBid}
          style={{
            marginBottom: 12,
            opacity: (!bidAmount || parseFloat(bidAmount) <= listing.highBid) ? 0.5 : 1,
          }}
        >
          🔒 LOCK DEPOSIT · BID NOW
        </button>
        <button className="btn-outline" onClick={onBack}>
          CANCEL
        </button>
      </div>
    </div>
  );
}

function BidConfirmed({ bid, onDone }) {
  return (
    <div style={{
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 40,
      animation: 'fade-up 0.4s ease-out',
    }}>
      <div style={{ fontSize: 72, marginBottom: 20 }}>🏆</div>
      <div style={{
        fontFamily: 'Oswald, sans-serif',
        fontSize: 28, fontWeight: 700,
        color: '#f0c040', letterSpacing: 3,
        marginBottom: 8, textAlign: 'center',
      }}>
        BID LOCKED!
      </div>
      <div style={{ color: '#8a9bb5', fontSize: 16, textAlign: 'center', marginBottom: 24 }}>
        {bid.id} · ${bid.amount}<br />
        Deposit secured · Awaiting results
      </div>
      <button className="btn-gold" onClick={onDone} style={{ width: '100%' }}>
        BACK TO MARKET
      </button>
    </div>
  );
}
