export default function BottomNav({ active, onNavigate }) {
  const items = [
    {
      id: 'home',
      label: 'Home',
      icon: (
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H5a1 1 0 01-1-1V9.5z"
            stroke={active === 'home' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" fill="none" />
          <path d="M9 21V12h6v9" stroke={active === 'home' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
        </svg>
      ),
    },
    {
      id: 'scan',
      label: 'Scan',
      icon: (
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="7" height="7" rx="1.5"
            stroke={active === 'scan' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
          <rect x="14" y="3" width="7" height="7" rx="1.5"
            stroke={active === 'scan' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
          <rect x="3" y="14" width="7" height="7" rx="1.5"
            stroke={active === 'scan' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
          <path d="M14 14h2v2h-2zM18 14h3v2h-3zM14 18h3v3h-3zM19 19h2v2h-2z"
            fill={active === 'scan' ? '#c9a84c' : '#8a9bb5'} />
        </svg>
      ),
    },
    {
      id: 'market',
      label: 'Market',
      icon: (
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M2 3h2l2.5 11h11L20 7H6" stroke={active === 'market' ? '#c9a84c' : '#8a9bb5'}
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9" cy="20" r="1.5" fill={active === 'market' ? '#c9a84c' : '#8a9bb5'} />
          <circle cx="17" cy="20" r="1.5" fill={active === 'market' ? '#c9a84c' : '#8a9bb5'} />
        </svg>
      ),
    },
    {
      id: 'wallet',
      label: 'Wallet',
      icon: (
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="2" y="6" width="20" height="14" rx="2.5"
            stroke={active === 'wallet' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
          <path d="M2 10h20" stroke={active === 'wallet' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
          <circle cx="16.5" cy="16" r="1.5" fill={active === 'wallet' ? '#c9a84c' : '#8a9bb5'} />
          <path d="M6 4v2M10 4v2M14 4v2" stroke={active === 'wallet' ? '#c9a84c' : '#8a9bb5'}
            strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: (
        <svg viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="8" r="4"
            stroke={active === 'profile' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8" />
          <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7"
            stroke={active === 'profile' ? '#c9a84c' : '#8a9bb5'} strokeWidth="1.8"
            strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  return (
    <nav className="bottom-nav">
      {items.map(item => (
        <button
          key={item.id}
          className={`nav-item${active === item.id ? ' active' : ''}`}
          onClick={() => onNavigate(item.id)}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
