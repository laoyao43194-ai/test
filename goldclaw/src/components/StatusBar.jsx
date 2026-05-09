import { useState, useEffect } from 'react';

export default function StatusBar() {
  const [time, setTime] = useState('');

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const h = now.getHours().toString().padStart(2, '0');
      const m = now.getMinutes().toString().padStart(2, '0');
      setTime(`${h}:${m}`);
    };
    update();
    const t = setInterval(update, 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="status-bar">
      <span className="time">{time}</span>
      <div className="icons">
        <span>
          <svg width="16" height="12" viewBox="0 0 16 12" fill="none">
            <rect x="0" y="4" width="3" height="8" rx="1" fill="#f0e8d0" />
            <rect x="4.5" y="2.5" width="3" height="9.5" rx="1" fill="#f0e8d0" />
            <rect x="9" y="0.5" width="3" height="11.5" rx="1" fill="#f0e8d0" />
            <rect x="13.5" y="0" width="2.5" height="12" rx="1" fill="#f0e8d0" opacity="0.3" />
          </svg>
        </span>
        <span>
          <svg width="16" height="12" viewBox="0 0 16 12" fill="none">
            <path d="M 1 9 Q 8 2 15 9" stroke="#f0e8d0" strokeWidth="1.5" fill="none" />
            <path d="M 3 10.5 Q 8 5 13 10.5" stroke="#f0e8d0" strokeWidth="1.5" fill="none" />
            <circle cx="8" cy="11" r="1.5" fill="#f0e8d0" />
          </svg>
        </span>
        <span>
          <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
            <rect x="0" y="1" width="21" height="10" rx="2.5" stroke="#f0e8d0" strokeWidth="1.2" />
            <rect x="22" y="4" width="3" height="4" rx="1" fill="#f0e8d0" opacity="0.5" />
            <rect x="1.5" y="2.5" width="16" height="7" rx="1.5" fill="#c9a84c" />
          </svg>
        </span>
      </div>
    </div>
  );
}
