/**
 * Group 3 — 数字化交付确认 (Digital Handover)
 *
 * Fisherman view:
 *   - Shows QR Code for buyer to scan
 *
 * Buyer view:
 *   - Input field to paste/enter QR payload (simulating QR scan)
 *   - Input Final Verified Weight + Water Temperature
 *   - Submit → transaction marked 'Completed', archived
 */

import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api';
import { emitHandover, joinDelivery } from '../lib/socket';
import { useSocketEvent } from '../hooks/useSocket';

export default function DigitalHandover({ delivery, currentUser, onComplete }) {
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [qrPayload, setQrPayload] = useState('');
  const [finalWeight, setFinalWeight] = useState(delivery.estimated_weight ?? '');
  const [waterTemp, setWaterTemp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(delivery.status === 'completed');
  const [completedData, setCompletedData] = useState(
    delivery.status === 'completed'
      ? { final_weight: delivery.final_weight, water_temp: delivery.water_temp }
      : null
  );

  const isFisherman = currentUser.role === 'fisherman' && currentUser.id === delivery.fisherman_id;
  const isBuyer     = currentUser.role === 'buyer'     && currentUser.id === delivery.buyer_id;

  useEffect(() => {
    joinDelivery(delivery.id, currentUser.id, currentUser.role);
  }, [delivery.id, currentUser.id, currentUser.role]);

  /* Fisherman: load QR code */
  useEffect(() => {
    if (!isFisherman) return;
    api.getQR(delivery.id)
      .then(data => {
        setQrDataUrl(data.qr_data_url);
        setQrPayload(data.payload);
      })
      .catch(() => {});
  }, [isFisherman, delivery.id]);

  /* Buyer: pre-fill QR payload when they have the QR */
  useEffect(() => {
    if (!isBuyer) return;
    api.getQR(delivery.id)
      .then(data => { /* auto-fill for demo convenience */ setQrPayload(data.payload); })
      .catch(() => {});
  }, [isBuyer, delivery.id]);

  /* Listen for handover_completed event */
  useSocketEvent('handover_completed', useCallback((data) => {
    if (data.delivery_id !== delivery.id) return;
    setCompleted(true);
    setCompletedData({ final_weight: data.final_weight, water_temp: data.water_temp });
    onComplete?.();
  }, [delivery.id, onComplete]));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!qrPayload.trim()) { setError('请输入或扫描交付二维码'); return; }
    if (!finalWeight || isNaN(finalWeight) || Number(finalWeight) <= 0) {
      setError('请输入有效的最终重量');
      return;
    }
    if (!waterTemp || isNaN(waterTemp)) {
      setError('请输入到货时水温');
      return;
    }

    setSubmitting(true);
    try {
      emitHandover(delivery.id, Number(finalWeight), Number(waterTemp), qrPayload.trim());
      await api.handover(delivery.id, {
        final_weight: Number(finalWeight),
        water_temp: Number(waterTemp),
        qr_payload: qrPayload.trim(),
      });
      setCompleted(true);
      setCompletedData({ final_weight: Number(finalWeight), water_temp: Number(waterTemp) });
      onComplete?.();
    } catch (err) {
      setError(err.message || '交付确认失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (completed) {
    return (
      <div className="card p-8 text-center space-y-4">
        <div className="text-6xl">✅</div>
        <h2 className="text-2xl font-bold text-green-400">交付完成！</h2>
        <p className="text-slate-400">交易已成功归档</p>
        {completedData && (
          <div className="bg-slate-800 rounded-xl p-4 inline-flex flex-col gap-2 text-left min-w-48">
            <div className="flex justify-between gap-6">
              <span className="text-slate-400 text-sm">最终确认重量</span>
              <span className="font-semibold text-white">{completedData.final_weight} kg</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className="text-slate-400 text-sm">到货水温</span>
              <span className="font-semibold text-white">{completedData.water_temp} °C</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className="text-slate-400 text-sm">结算金额</span>
              <span className="font-semibold text-ocean-400">
                ¥ {(completedData.final_weight * delivery.price_per_kg).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        )}
        <p className="text-xs text-slate-500">
          记录已归档，可用于财务对账与质量追溯。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="card p-5">
        <h3 className="font-bold text-lg text-slate-100 mb-1 flex items-center gap-2">
          <span>📋</span> 数字化交接单
        </h3>
        <p className="text-sm text-slate-400">
          渔获到达后，买家扫描渔民手机上的二维码，输入实测重量与水温，双方确认后完成交易。
        </p>
      </div>

      {/* ── Fisherman: show QR code ── */}
      {isFisherman && (
        <div className="card p-6 text-center space-y-4">
          <h3 className="font-semibold text-slate-200">交付二维码</h3>
          <p className="text-sm text-slate-400">请让买家扫描此码以完成交接确认</p>
          {qrDataUrl ? (
            <div className="flex justify-center">
              <img
                src={qrDataUrl}
                alt="Delivery QR Code"
                className="rounded-2xl border-4 border-ocean-600/50 shadow-lg shadow-ocean-900/50"
                style={{ width: 220, height: 220 }}
              />
            </div>
          ) : (
            <div className="flex justify-center items-center h-48 text-slate-500">
              生成中…
            </div>
          )}
          <div className="text-xs text-slate-500 font-mono break-all bg-slate-800 rounded-lg p-2">
            {qrPayload}
          </div>
        </div>
      )}

      {/* ── Buyer: handover form ── */}
      {isBuyer && (
        <form onSubmit={handleSubmit} className="card p-6 space-y-5">
          <h3 className="font-semibold text-slate-200 flex items-center gap-2">
            <span>🔍</span> 买家交接确认
          </h3>

          {/* QR scan simulation */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              扫描交付二维码 / 输入码内容
            </label>
            <textarea
              rows={3}
              value={qrPayload}
              onChange={e => setQrPayload(e.target.value)}
              placeholder='{"delivery_id":"...","bid_id":"..."}'
              className="input-field text-xs font-mono resize-none"
            />
            <p className="text-xs text-slate-500 mt-1">
              演示模式：已自动填入渔民的二维码数据
            </p>
          </div>

          {/* Weight & Temp */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">
                最终实测重量 (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={finalWeight}
                onChange={e => setFinalWeight(e.target.value)}
                placeholder="e.g. 118.5"
                className="input-field"
                required
              />
              <p className="text-xs text-slate-500 mt-1">
                估重 {delivery.estimated_weight} kg
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1.5">
                到货时水温 (°C)
              </label>
              <input
                type="number"
                step="0.1"
                value={waterTemp}
                onChange={e => setWaterTemp(e.target.value)}
                placeholder="e.g. 14.5"
                className="input-field"
                required
              />
              <p className="text-xs text-slate-500 mt-1">
                建议冷链：≤ 15°C
              </p>
            </div>
          </div>

          {/* Preview settlement */}
          {finalWeight && !isNaN(finalWeight) && Number(finalWeight) > 0 && (
            <div className="bg-ocean-900/30 border border-ocean-700/40 rounded-xl p-4">
              <div className="text-sm text-slate-400 mb-1">预计结算金额</div>
              <div className="text-2xl font-bold text-ocean-400">
                ¥ {(Number(finalWeight) * delivery.price_per_kg).toLocaleString('zh-CN', {
                  minimumFractionDigits: 2,
                })}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {finalWeight} kg × ¥{delivery.price_per_kg}/kg
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-900/40 border border-red-700 rounded-lg p-3 text-sm text-red-300">
              ⚠️ {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !qrPayload || !finalWeight || !waterTemp}
            className="btn-primary w-full text-base py-3"
          >
            {submitting ? '确认中…' : '✅ 双方确认 · 完成交付'}
          </button>
        </form>
      )}

      {/* Non-party view */}
      {!isFisherman && !isBuyer && (
        <div className="card p-6 text-center text-slate-400">
          仅限本次交易的渔民和买家操作
        </div>
      )}
    </div>
  );
}
