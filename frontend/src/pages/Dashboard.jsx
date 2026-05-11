import React, { useState, useEffect } from 'react';
import { api } from '../lib/api';

const STATUS_META = {
  accepted:    { color: 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30', label: '待出发', icon: '⏳' },
  in_delivery: { color: 'bg-blue-500/20 text-blue-300 border border-blue-500/30',       label: '配送中', icon: '⛵' },
  completed:   { color: 'bg-green-500/20 text-green-300 border border-green-500/30',    label: '已完成', icon: '✅' },
};

const LANDING_LABELS = {
  heading_to_port: '在途',
  docking:         '靠岸中',
  unloading:       '卸货中',
};

function formatEta(m) {
  if (m == null) return '—';
  if (m === 0) return '已到达';
  if (m < 60) return `${m}分钟`;
  const h = Math.floor(m / 60), rem = m % 60;
  return rem ? `${h}h ${rem}min` : `${h}h`;
}

export default function Dashboard({ currentUser, onSelectDelivery, onStartDelivery }) {
  const [deliveries, setDeliveries] = useState([]);
  const [bids, setBids] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const params = currentUser.role === 'buyer'
        ? { buyer_id: currentUser.id }
        : { fisherman_id: currentUser.id };
      const [d, b] = await Promise.all([
        api.getDeliveries(params),
        api.getBids(),
      ]);
      setDeliveries(d);
      /* Bids not yet in delivery, belonging to this user */
      const inDeliveryBidIds = new Set(d.map(x => x.bid_id));
      setBids(
        b.filter(bid =>
          bid.status === 'accepted' &&
          !inDeliveryBidIds.has(bid.id) &&
          (currentUser.role === 'fisherman'
            ? bid.fisherman_id === currentUser.id
            : bid.buyer_id === currentUser.id)
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [currentUser.id]);

  const handleStartDelivery = async (bid) => {
    try {
      const delivery = await api.createDelivery({
        bid_id: bid.id,
        warehouse_lat: 21.4858,
        warehouse_lng: 109.1953,
        warehouse_name: bid.buyer_name + ' 仓库',
      });
      await loadData();
      onSelectDelivery(delivery.id);
    } catch (e) {
      alert('创建配送失败：' + e.message);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-ocean-400 animate-pulse">加载中…</div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Accepted bids not yet in delivery (fisherman can start) */}
      {currentUser.role === 'fisherman' && bids.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">
            待启动配送的订单
          </h2>
          <div className="space-y-3">
            {bids.map(bid => (
              <div key={bid.id} className="card p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-white">
                    {bid.catch_type === 'lobster' ? '🦞' : '🦐'} {bid.catch_type}
                  </div>
                  <div className="text-sm text-slate-400 mt-0.5">
                    {bid.estimated_weight} kg · ¥{bid.price_per_kg}/kg
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">买家：{bid.buyer_name}</div>
                </div>
                <button
                  onClick={() => handleStartDelivery(bid)}
                  className="btn-primary text-sm whitespace-nowrap"
                >
                  🚀 开始配送
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active deliveries */}
      <section>
        <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">
          {currentUser.role === 'buyer' ? '我的订单' : '我的配送'}
        </h2>
        {deliveries.length === 0 ? (
          <div className="card p-10 text-center text-slate-500">
            暂无配送记录
          </div>
        ) : (
          <div className="space-y-3">
            {deliveries.map(d => {
              const meta = STATUS_META[d.status] ?? STATUS_META.in_delivery;
              return (
                <button
                  key={d.id}
                  onClick={() => onSelectDelivery(d.id)}
                  className="card p-4 w-full text-left hover:border-ocean-600/60 hover:bg-slate-800/60
                             transition-all duration-200 group"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="font-semibold text-white group-hover:text-ocean-400 transition-colors">
                      {d.catch_type === 'lobster' ? '🦞' : '🦐'} {d.catch_type}
                    </div>
                    <span className={`badge ${meta.color}`}>
                      {meta.icon} {meta.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <span className="text-slate-400">
                      {currentUser.role === 'buyer' ? '渔民' : '买家'}
                    </span>
                    <span className="text-slate-200">
                      {currentUser.role === 'buyer' ? d.fisherman_name : d.buyer_name}
                    </span>
                    <span className="text-slate-400">重量</span>
                    <span className="text-slate-200">{d.estimated_weight} kg</span>
                    {d.status === 'in_delivery' && (
                      <>
                        <span className="text-slate-400">状态</span>
                        <span className="text-blue-300">
                          {LANDING_LABELS[d.landing_status] ?? d.landing_status}
                        </span>
                        <span className="text-slate-400">预计到达</span>
                        <span className="text-ocean-400 font-medium">{formatEta(d.eta_minutes)}</span>
                      </>
                    )}
                    {d.status === 'completed' && (
                      <>
                        <span className="text-slate-400">实收重量</span>
                        <span className="text-green-400 font-medium">{d.final_weight} kg</span>
                        <span className="text-slate-400">结算金额</span>
                        <span className="text-ocean-400 font-bold">
                          ¥{(d.final_weight * d.price_per_kg).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-2 text-xs text-ocean-500 group-hover:text-ocean-400">
                    查看详情 →
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
