import { useState } from 'react';
import StatusBar from './components/StatusBar';
import BottomNav from './components/BottomNav';
import HomePage from './pages/HomePage';
import ScanPage from './pages/ScanPage';
import MarketPage from './pages/MarketPage';
import WalletPage from './pages/WalletPage';
import ProfilePage from './pages/ProfilePage';
import './index.css';

const PAGE_TITLES = {
  home: null,
  scan: 'AI SCAN',
  market: 'MARKET',
  wallet: 'WALLET',
  profile: 'PROFILE',
};

export default function App() {
  const [activePage, setActivePage] = useState('home');

  const renderPage = () => {
    switch (activePage) {
      case 'home':    return <HomePage onNavigate={setActivePage} />;
      case 'scan':    return <ScanPage onNavigate={setActivePage} />;
      case 'market':  return <MarketPage onNavigate={setActivePage} />;
      case 'wallet':  return <WalletPage />;
      case 'profile': return <ProfilePage />;
      default:        return <HomePage onNavigate={setActivePage} />;
    }
  };

  return (
    <div className="app-shell">
      <StatusBar />
      <TopBar page={activePage} onNavigate={setActivePage} />
      <div className="gold-divider" />

      {/* Page content */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {renderPage()}
      </div>

      <BottomNav active={activePage} onNavigate={setActivePage} />
    </div>
  );
}

function TopBar({ page, onNavigate }) {
  if (page === 'home') {
    return (
      <div className="top-bar">
        <div className="brand">
          <div className="brand-name">GoldClaw</div>
        </div>
        <button className="notif-btn top-bar" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6 }}>
          <div style={{ position: 'relative' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" stroke="#8a9bb5" strokeWidth="1.8" />
              <path d="M13.73 21a2 2 0 01-3.46 0" stroke="#8a9bb5" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <div style={{
              position: 'absolute', top: -2, right: -2,
              width: 8, height: 8, background: '#ff3b30',
              borderRadius: '50%', border: '1.5px solid #0a1628',
            }} />
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="top-bar">
      <button className="back-btn" onClick={() => onNavigate('home')}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M19 12H5M12 19l-7-7 7-7" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back
      </button>
      <div style={{
        fontFamily: 'Oswald, sans-serif',
        fontSize: 18, fontWeight: 700,
        letterSpacing: 3, color: '#f0e8d0',
      }}>
        {PAGE_TITLES[page]}
      </div>
      <div style={{ width: 60 }} />
    </div>
  );
}
