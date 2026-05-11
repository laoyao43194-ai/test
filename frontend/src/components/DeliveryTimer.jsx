/**
 * Group 1 — 预计送达时间 (ETA) & 在途状态
 *
 * Fisherman view:
 *   - Landing Status toggle (heading_to_port / docking / unloading)
 *   - Manual GPS simulation (lat/lng inputs) for demo
 *   - Shows computed ETA
 *
 * Buyer view:
 *   - Shows ETA countdown + landing status badge
 *   - Auto-updates via socket events
 */

import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import { emitLandingStatus, emitLocationUpdate, joinDelivery } from '../lib/socket';
import { useSocketEvent } from '../hooks/useSocket';

const STATUS_META = {
  heading_to_port: { label: '在途 · Heading to Port', color: 'bg-blue-500/20 text-blue-300 border border-blue-500/40', icon: '⛵' },
  docking:         { label: '靠岸中 · Docking',       color: 'bg-amber-500/20 text-amber-300 border border-amber-500/40', icon: '⚓' },
  unloading:       { label: '卸货中 · Unloading',      color: 'bg-green-500/20 text-green-300 border border-green-500/40', icon: '📦' },
};

function formatEta(minutes) {
  if (minutes === 0 || minutes == null) return '已到达';
  if (minutes < 60) return `约 ${minutes} 分钟`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `约 ${h}h ${m}min` : `约 ${h} 小时`;
}

export default function DeliveryTimer({ delivery, currentUser, onUpdate }) {
  const [status, setStatus] = useState(delivery.landing_status);
  const [eta, setEta] = useState(delivery.eta_minutes);
  const [simLat, setSimLat] = useState(delivery.current_lat ?? 21.6);
  const [simLng, setSimLng] = useState(delivery.current_lng ?? 109.5);
  const [updating, setUpdating] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const isFisherman = currentUser.role === 'fisherman' && currentUser.id === delivery.fisherman_id;

  /* Join delivery room on mount */
  useEffect(() => {
    joinDelivery(delivery.id, currentUser.id, currentUser.role);
  }, [delivery.id, currentUser.id, currentUser.role]);

  /* Real-time status updates from socket */
  useSocketEvent('status_update', useCallback((data) => {
    if (data.delivery_id !== delivery.id) return;
    setStatus(data.landing_status);
    setEta(data.eta_minutes);
    setLastUpdated(new Date());
    onUpdate?.();
  }, [delivery.id, onUpdate]));

  useSocketEvent('location_update', useCallback((data) => {
    if (data.delivery_id !== delivery.id) return;
    setEta(data.eta_minutes);
    setLastUpdated(new Date());
  }, [delivery.id]));

  const handleStatusChange = async (newStatus) => {
    setUpdating(true);
    try {
      if (isFisherman) {
        emitLandingStatus(delivery.id, newStatus);
      }
      const updated = await api.updateLandingStatus(delivery.id, newStatus);
      setStatus(updated.landing_status);
      setEta(updated.eta_minutes);
      setLastUpdated(new Date());
      onUpdate?.();
    } finally {
      setUpdating(false);
    }
  };

  const handleLocationSim = async () => {
    setUpdating(true);
    try {
      emitLocationUpdate(delivery.id, parseFloat(simLat), parseFloat(simLng));
      const updated = await api.updateLocation(delivery.id, parseFloat(simLat), parseFloat(simLng));
      setEta(updated.eta_minutes);
      setLastUpdated(new Date());
    } finally {
      setUpdating(false);
    }
  };

  const meta = STATUS_META[status] ?? STATUS_META.heading_to_port;

  return (
    <div className="space-y-4">
      {/* ETA display */}
      <div className="card p-6 text-center">
        <div className="text-sm text-slate-400 mb-1">预计送达时间 (ETA)</div>
        <div className="text-4xl font-bold text-ocean-400 mb-2">{formatEta(eta)}</div>
        <span className={`badge text-sm px-3 py-1 ${meta.color}`}>
          {meta.icon} {meta.label}
        </span>
        {lastUpdated && (
          <div className="text-xs text-slate-500 mt-2">
            更新于 {lastUpdated.toLocaleTimeString('zh-CN')}
          </div>
        )}
        <div className="mt-3 text-sm text-slate-400">
          目标仓库：{delivery.warehouse_name}
        </div>
      </div>

      {/* Fisherman controls */}
      {isFisherman && (
        <div className="card p-5 space-y-4">
          <h3 className="font-semibold text-slate-200 flex items-center gap-2">
            <span>🚢</span> 在途状态切换
          </h3>

          <div className="grid grid-cols-3 gap-2">
            {Object.entries(STATUS_META).map(([key, meta]) => (
              <button
                key={key}
                disabled={updating || delivery.status === 'completed'}
                onClick={() => handleStatusChange(key)}
                className={`p-3 rounded-xl border text-sm font-medium transition-all duration-200
                  ${status === key
                    ? 'bg-ocean-700/50 border-ocean-500 text-ocean-300'
                    : 'bg-slate-800 border-slate-600 text-slate-400 hover:border-slate-400'
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <div className="text-xl mb-1">{meta.icon}</div>
                <div className="text-xs leading-tight">{meta.label.split(' · ')[0]}</div>
              </button>
            ))}
          </div>

          {/* GPS simulation panel */}
          <div className="border-t border-slate-700 pt-4">
            <div className="text-sm text-slate-400 mb-3 flex items-center gap-1">
              <span>📍</span> 模拟GPS位置更新
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div>
                <label className="text-xs text-slate-500 mb-1 block">纬度 (Lat)</label>
                <input
                  type="number"
                  step="0.001"
                  value={simLat}
                  onChange={e => setSimLat(e.target.value)}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-1 block">经度 (Lng)</label>
                <input
                  type="number"
                  step="0.001"
                  value={simLng}
                  onChange={e => setSimLng(e.target.value)}
                  className="input-field text-sm"
                />
              </div>
            </div>
            <button
              onClick={handleLocationSim}
              disabled={updating || delivery.status === 'completed'}
              className="btn-primary w-full text-sm"
            >
              {updating ? '更新中…' : '📡 发送位置更新'}
            </button>
          </div>
        </div>
      )}

      {/* Buyer info panel */}
      {currentUser.role === 'buyer' && (
        <div className="card p-5">
          <h3 className="font-semibold text-slate-200 mb-3 flex items-center gap-2">
            <span>🏭</span> 买家仓库准备提示
          </h3>
          <div className="space-y-2 text-sm text-slate-300">
            {status === 'heading_to_port' && (
              <p className="flex items-start gap-2">
                <span className="text-blue-400">ℹ️</span>
                渔船正在前往港口，请预留时间准备暂养池与操作人员。
              </p>
            )}
            {status === 'docking' && (
              <p className="flex items-start gap-2">
                <span className="text-amber-400">⚠️</span>
                渔船已靠岸，请立即到位，装卸即将开始！
              </p>
            )}
            {status === 'unloading' && (
              <p className="flex items-start gap-2">
                <span className="text-green-400">✅</span>
                正在卸货！请确认暂养池已准备就绪并安排人员接货。
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
