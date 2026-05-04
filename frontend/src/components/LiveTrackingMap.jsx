/**
 * Group 2 — 实时物流追踪地图
 *
 * - Leaflet map showing fisherman's current position + route history
 * - Distance remaining + ETA
 * - 5-minute alert banner (from socket event)
 * - Visible to the winning buyer only
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { api } from '../lib/api';
import { joinDelivery } from '../lib/socket';
import { useSocketEvent } from '../hooks/useSocket';

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export default function LiveTrackingMap({ delivery, currentUser }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const boatMarkerRef = useRef(null);
  const warehouseMarkerRef = useRef(null);
  const polylineRef = useRef(null);
  const containerRef = useRef(null);

  const [eta, setEta] = useState(delivery.eta_minutes);
  const [currentPos, setCurrentPos] = useState(
    delivery.current_lat
      ? { lat: delivery.current_lat, lng: delivery.current_lng }
      : null
  );
  const [fiveMinAlert, setFiveMinAlert] = useState(false);
  const [distanceKm, setDistanceKm] = useState(null);
  const [pathPoints, setPathPoints] = useState([]);
  const [mapReady, setMapReady] = useState(false);

  /* Load leaflet dynamically (it accesses window) */
  useEffect(() => {
    let L;
    let isMounted = true;

    async function initMap() {
      L = (await import('leaflet')).default;
      if (!isMounted || !containerRef.current) return;

      /* Fix default marker icon paths */
      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });

      const centerLat = delivery.warehouse_lat ?? 21.4858;
      const centerLng = delivery.warehouse_lng ?? 109.1953;

      const map = L.map(containerRef.current, { zoomControl: true, attributionControl: false });
      mapInstanceRef.current = map;

      L.tileLayer(TILE_URL, { maxZoom: 18 }).addTo(map);

      /* Warehouse marker */
      const warehouseIcon = L.divIcon({
        html: `<div style="font-size:28px;line-height:1;filter:drop-shadow(0 0 6px #14b8a6)">🏭</div>`,
        className: '',
        iconAnchor: [14, 28],
      });
      warehouseMarkerRef.current = L.marker([centerLat, centerLng], { icon: warehouseIcon })
        .addTo(map)
        .bindPopup(`<b>${delivery.warehouse_name}</b><br/>目标仓库`);

      /* Boat marker (if position known) */
      if (delivery.current_lat) {
        const boatIcon = L.divIcon({
          html: `<div style="font-size:28px;line-height:1;filter:drop-shadow(0 0 6px #f59e0b)">⛵</div>`,
          className: '',
          iconAnchor: [14, 14],
        });
        boatMarkerRef.current = L.marker(
          [delivery.current_lat, delivery.current_lng],
          { icon: boatIcon }
        ).addTo(map).bindPopup(`<b>${delivery.fisherman_name}</b>`);

        polylineRef.current = L.polyline(
          [[delivery.current_lat, delivery.current_lng], [centerLat, centerLng]],
          { color: '#14b8a6', weight: 3, dashArray: '8 5', opacity: 0.8 }
        ).addTo(map);

        map.fitBounds([
          [delivery.current_lat, delivery.current_lng],
          [centerLat, centerLng],
        ], { padding: [40, 40] });
      } else {
        map.setView([centerLat, centerLng], 9);
      }

      /* Load location history */
      try {
        const history = await api.getLocationHistory(delivery.id);
        if (history.length > 0) {
          const pts = history.map(p => [p.lat, p.lng]);
          setPathPoints(pts);
          L.polyline(pts, { color: '#60a5fa', weight: 2, opacity: 0.5 }).addTo(map);
        }
      } catch (_) { /* ignore */ }

      setMapReady(true);
      mapRef.current = { L, map };
    }

    initMap();
    return () => { isMounted = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Join delivery room */
  useEffect(() => {
    joinDelivery(delivery.id, currentUser.id, currentUser.role);
  }, [delivery.id, currentUser.id, currentUser.role]);

  /* Handle live location updates */
  useSocketEvent('location_update', useCallback((data) => {
    if (data.delivery_id !== delivery.id) return;
    const { lat, lng, eta_minutes } = data;

    setCurrentPos({ lat, lng });
    setEta(eta_minutes);

    const distKm = haversineKm(lat, lng, delivery.warehouse_lat, delivery.warehouse_lng);
    setDistanceKm(distKm.toFixed(1));

    if (!mapRef.current) return;
    const { L, map } = mapRef.current;

    setPathPoints(prev => {
      const newPts = [...prev, [lat, lng]];

      /* Update or create boat marker */
      if (boatMarkerRef.current) {
        boatMarkerRef.current.setLatLng([lat, lng]);
      } else {
        const boatIcon = L.divIcon({
          html: `<div style="font-size:28px;line-height:1;filter:drop-shadow(0 0 6px #f59e0b)">⛵</div>`,
          className: '',
          iconAnchor: [14, 14],
        });
        boatMarkerRef.current = L.marker([lat, lng], { icon: boatIcon })
          .addTo(map)
          .bindPopup(`<b>${delivery.fisherman_name}</b>`);
      }

      /* Update route line */
      if (polylineRef.current) {
        polylineRef.current.setLatLngs([
          [lat, lng],
          [delivery.warehouse_lat, delivery.warehouse_lng],
        ]);
      } else {
        polylineRef.current = L.polyline(
          [[lat, lng], [delivery.warehouse_lat, delivery.warehouse_lng]],
          { color: '#14b8a6', weight: 3, dashArray: '8 5', opacity: 0.8 }
        ).addTo(map);
      }

      /* Pan map */
      map.panTo([lat, lng]);
      return newPts;
    });
  }, [delivery.id, delivery.fisherman_name, delivery.warehouse_lat, delivery.warehouse_lng]));

  /* 5-minute alert */
  useSocketEvent('five_minute_alert', useCallback((data) => {
    if (data.delivery_id !== delivery.id) return;
    setFiveMinAlert(data.message);
    setTimeout(() => setFiveMinAlert(null), 30000);
  }, [delivery.id]));

  function formatEta(minutes) {
    if (minutes === 0 || minutes == null) return '已到达';
    if (minutes < 60) return `约 ${minutes} 分钟`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `约 ${h}h ${m}min` : `约 ${h} 小时`;
  }

  return (
    <div className="space-y-4">
      {/* 5-minute alert banner */}
      {fiveMinAlert && (
        <div className="bg-red-900/70 border border-red-500 rounded-xl p-4 flex items-start gap-3 animate-pulse">
          <span className="text-2xl">🚨</span>
          <div>
            <div className="font-semibold text-red-300">5分钟预警</div>
            <div className="text-sm text-red-200 mt-0.5">{fiveMinAlert}</div>
          </div>
        </div>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4 text-center">
          <div className="text-xs text-slate-400 mb-1">预计到达</div>
          <div className="text-2xl font-bold text-ocean-400">{formatEta(eta)}</div>
        </div>
        <div className="card p-4 text-center">
          <div className="text-xs text-slate-400 mb-1">剩余距离</div>
          <div className="text-2xl font-bold text-amber-400">
            {distanceKm != null ? `${distanceKm} km` : currentPos ? '计算中' : '—'}
          </div>
        </div>
      </div>

      {/* Map */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-700 flex items-center gap-2">
          <span className="text-ocean-400">🗺</span>
          <span className="font-semibold text-slate-200">实时位置追踪</span>
          {!currentPos && (
            <span className="text-xs text-slate-500 ml-auto">等待渔船位置信号…</span>
          )}
          {currentPos && (
            <span className="text-xs text-green-400 ml-auto flex items-center gap-1">
              <span className="inline-block w-2 h-2 bg-green-400 rounded-full animate-pulse" />
              实时
            </span>
          )}
        </div>
        <div ref={containerRef} style={{ height: 380 }} />
      </div>

      {/* Legend */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-4 text-sm text-slate-400">
          <span className="flex items-center gap-1.5">⛵ 渔船当前位置</span>
          <span className="flex items-center gap-1.5">🏭 目标仓库</span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-6 h-0.5 bg-ocean-400 rounded" style={{ borderTop: '2px dashed #14b8a6' }} />
            预估路线
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-6 h-0.5 bg-blue-400 rounded" />
            已行轨迹
          </span>
        </div>
      </div>
    </div>
  );
}
