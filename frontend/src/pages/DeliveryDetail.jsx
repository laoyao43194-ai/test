import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import DeliveryTimer from '../components/DeliveryTimer';
import LiveTrackingMap from '../components/LiveTrackingMap';
import DigitalHandover from '../components/DigitalHandover';

const TABS = [
  { id: 'eta',      label: '⏱ ETA & 状态',   title: '预计送达时间' },
  { id: 'map',      label: '🗺 实时追踪',     title: '实时位置追踪' },
  { id: 'handover', label: '📋 数字交接',     title: '数字化交接单' },
];

const STATUS_LABELS = {
  active:      { color: 'bg-blue-500/20 text-blue-300 border border-blue-500/30', label: '配送中' },
  completed:   { color: 'bg-green-500/20 text-green-300 border border-green-500/30', label: '已完成' },
};

export default function DeliveryDetail({ deliveryId, currentUser, onBack }) {
  const [delivery, setDelivery] = useState(null);
  const [activeTab, setActiveTab] = useState('eta');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDelivery = useCallback(async () => {
    try {
      const d = await api.getDelivery(deliveryId);
      setDelivery(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [deliveryId]);

  useEffect(() => { loadDelivery(); }, [loadDelivery]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-ocean-400 animate-pulse text-lg">加载配送信息…</div>
      </div>
    );
  }

  if (error || !delivery) {
    return (
      <div className="card p-8 text-center">
        <div className="text-red-400 text-lg mb-4">⚠️ {error || '未找到配送记录'}</div>
        <button onClick={onBack} className="btn-secondary">返回列表</button>
      </div>
    );
  }

  const statusMeta = STATUS_LABELS[delivery.status] ?? STATUS_LABELS.active;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <button onClick={onBack} className="btn-secondary text-sm px-3 py-1.5">
          ← 返回
        </button>
        <span className={`badge ${statusMeta.color} text-sm px-3 py-1`}>
          {statusMeta.label}
        </span>
      </div>

      {/* Delivery info card */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-2 mb-4">
          <div>
            <h2 className="text-xl font-bold text-white">
              {delivery.catch_type === 'lobster' ? '🦞' : '🦐'} {delivery.catch_type === 'lobster' ? '龙虾' : delivery.catch_type}
            </h2>
            <div className="text-sm text-slate-400 mt-0.5">配送编号：{delivery.id.slice(0, 8)}…</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-y-2 text-sm">
          <span className="text-slate-400">渔民</span>
          <span className="text-white font-medium">{delivery.fisherman_name}</span>
          <span className="text-slate-400">买家</span>
          <span className="text-white font-medium">{delivery.buyer_name}</span>
          <span className="text-slate-400">估重</span>
          <span className="text-white font-medium">{delivery.estimated_weight} kg</span>
          <span className="text-slate-400">单价</span>
          <span className="text-ocean-400 font-medium">¥ {delivery.price_per_kg}/kg</span>
          <span className="text-slate-400">目标仓库</span>
          <span className="text-white font-medium">{delivery.warehouse_name}</span>
          {delivery.status === 'completed' && (
            <>
              <span className="text-slate-400">最终重量</span>
              <span className="text-green-400 font-medium">{delivery.final_weight} kg</span>
              <span className="text-slate-400">结算金额</span>
              <span className="text-ocean-400 font-bold">
                ¥ {(delivery.final_weight * delivery.price_per_kg).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Tab navigation */}
      <div className="flex gap-1 bg-slate-900 p-1 rounded-2xl border border-slate-700/50">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-2.5 px-2 rounded-xl text-sm font-medium transition-all duration-200
              ${activeTab === tab.id
                ? 'bg-ocean-700 text-white shadow-lg shadow-ocean-900/50'
                : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'eta' && (
        <DeliveryTimer
          delivery={delivery}
          currentUser={currentUser}
          onUpdate={loadDelivery}
        />
      )}
      {activeTab === 'map' && (
        <LiveTrackingMap
          delivery={delivery}
          currentUser={currentUser}
        />
      )}
      {activeTab === 'handover' && (
        <DigitalHandover
          delivery={delivery}
          currentUser={currentUser}
          onComplete={loadDelivery}
        />
      )}
    </div>
  );
}
