import React, { useState, useEffect } from 'react';
import Dashboard from './pages/Dashboard';
import DeliveryDetail from './pages/DeliveryDetail';
import { api } from './lib/api';

export default function App() {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState(null);
  const [loadingUsers, setLoadingUsers] = useState(true);

  useEffect(() => {
    api.getUsers()
      .then(u => { setUsers(u); if (u.length) setCurrentUser(u[0]); })
      .catch(() => {})
      .finally(() => setLoadingUsers(false));
  }, []);

  if (loadingUsers) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-ocean-400 text-xl animate-pulse">🎣 连接服务器中…</div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="card p-8 max-w-sm w-full text-center space-y-4">
          <div className="text-5xl">🎣</div>
          <h1 className="text-2xl font-bold text-white">渔获物流平台</h1>
          <p className="text-slate-400 text-sm">无法连接到后端服务器，请先启动后端。</p>
          <button onClick={() => window.location.reload()} className="btn-primary w-full">
            重试连接
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Top navigation bar */}
      <header className="bg-slate-900/80 backdrop-blur border-b border-slate-700/50 sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <span className="text-2xl">🎣</span>
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-bold text-white leading-none">渔获物流平台</h1>
            <div className="text-xs text-slate-400 mt-0.5 truncate">
              当前用户：{currentUser.name}
              <span className={`ml-1.5 badge text-xs px-1.5 py-0 ${
                currentUser.role === 'fisherman'
                  ? 'bg-blue-500/20 text-blue-300'
                  : 'bg-purple-500/20 text-purple-300'
              }`}>
                {currentUser.role === 'fisherman' ? '渔民' : '买家'}
              </span>
            </div>
          </div>

          {/* User switcher */}
          <select
            value={currentUser.id}
            onChange={e => {
              const u = users.find(x => x.id === e.target.value);
              if (u) { setCurrentUser(u); setSelectedDeliveryId(null); }
            }}
            className="bg-slate-800 border border-slate-600 rounded-xl px-2 py-1.5 text-xs text-slate-300
                       focus:outline-none focus:ring-1 focus:ring-ocean-500 max-w-[160px]"
          >
            {users.map(u => (
              <option key={u.id} value={u.id}>
                {u.name.length > 14 ? u.name.slice(0, 14) + '…' : u.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Main content */}
      <main className="px-4 py-6">
        {selectedDeliveryId ? (
          <DeliveryDetail
            deliveryId={selectedDeliveryId}
            currentUser={currentUser}
            onBack={() => setSelectedDeliveryId(null)}
          />
        ) : (
          <Dashboard
            currentUser={currentUser}
            onSelectDelivery={setSelectedDeliveryId}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="text-center text-slate-600 text-xs py-6 mt-10">
        渔获物流平台 · ETA · 实时追踪 · 数字交接
      </footer>
    </div>
  );
}
