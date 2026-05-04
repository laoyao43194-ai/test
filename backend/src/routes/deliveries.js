const express = require('express');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const db = require('../db');
const { calcEtaMinutes, formatEta } = require('../eta');

const router = express.Router();

/* ─────────────────────────────────────────────
   GET /api/users  — list all users (demo helper)
   ───────────────────────────────────────────── */
router.get('/users', (req, res) => {
  const users = db.prepare('SELECT * FROM users').all();
  res.json(users);
});

/* ─────────────────────────────────────────────
   GET /api/bids  — list accepted / in-delivery bids
   ───────────────────────────────────────────── */
router.get('/bids', (req, res) => {
  const bids = db
    .prepare(
      `SELECT b.*,
              f.name AS fisherman_name,
              bu.name AS buyer_name
         FROM bids b
         JOIN users f  ON f.id = b.fisherman_id
         JOIN users bu ON bu.id = b.buyer_id
        WHERE b.status IN ('accepted','in_delivery','completed')
        ORDER BY b.created_at DESC`
    )
    .all();
  res.json(bids);
});

/* ─────────────────────────────────────────────
   POST /api/deliveries  — create delivery after bid accepted
   Body: { bid_id, warehouse_lat, warehouse_lng, warehouse_name }
   ───────────────────────────────────────────── */
router.post('/deliveries', (req, res) => {
  const { bid_id, warehouse_lat, warehouse_lng, warehouse_name } = req.body;
  if (!bid_id) return res.status(400).json({ error: 'bid_id required' });

  const bid = db.prepare('SELECT * FROM bids WHERE id = ?').get(bid_id);
  if (!bid) return res.status(404).json({ error: 'bid not found' });
  if (!['accepted'].includes(bid.status))
    return res.status(400).json({ error: 'bid not in accepted state' });

  const id = uuidv4();
  const qrPayload = JSON.stringify({ delivery_id: id, bid_id });
  const qrCode = null; // generated lazily on demand

  db.prepare(
    `INSERT INTO deliveries
       (id, bid_id, fisherman_id, buyer_id, warehouse_lat, warehouse_lng, warehouse_name, qr_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    bid_id,
    bid.fisherman_id,
    bid.buyer_id,
    warehouse_lat ?? 21.4858,
    warehouse_lng ?? 109.1953,
    warehouse_name ?? '买家仓库',
    qrPayload
  );

  db.prepare("UPDATE bids SET status = 'in_delivery' WHERE id = ?").run(bid_id);

  const delivery = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(id);
  res.status(201).json(delivery);
});

/* ─────────────────────────────────────────────
   GET /api/deliveries/:id  — get delivery details
   ───────────────────────────────────────────── */
router.get('/deliveries/:id', (req, res) => {
  const delivery = db
    .prepare(
      `SELECT d.*,
              f.name AS fisherman_name,
              bu.name AS buyer_name,
              bi.catch_type, bi.estimated_weight, bi.price_per_kg
         FROM deliveries d
         JOIN users f  ON f.id = d.fisherman_id
         JOIN users bu ON bu.id = d.buyer_id
         JOIN bids  bi ON bi.id = d.bid_id
        WHERE d.id = ?`
    )
    .get(req.params.id);
  if (!delivery) return res.status(404).json({ error: 'not found' });
  res.json(delivery);
});

/* ─────────────────────────────────────────────
   GET /api/deliveries  — list deliveries, optional ?buyer_id=
   ───────────────────────────────────────────── */
router.get('/deliveries', (req, res) => {
  const { buyer_id, fisherman_id } = req.query;
  let sql = `SELECT d.*,
              f.name AS fisherman_name,
              bu.name AS buyer_name,
              bi.catch_type, bi.estimated_weight, bi.price_per_kg
         FROM deliveries d
         JOIN users f  ON f.id = d.fisherman_id
         JOIN users bu ON bu.id = d.buyer_id
         JOIN bids  bi ON bi.id = d.bid_id`;
  const params = [];
  const where = [];
  if (buyer_id) { where.push('d.buyer_id = ?'); params.push(buyer_id); }
  if (fisherman_id) { where.push('d.fisherman_id = ?'); params.push(fisherman_id); }
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY d.created_at DESC';
  const rows = db.prepare(sql).all(...params);
  res.json(rows);
});

/* ─────────────────────────────────────────────
   PATCH /api/deliveries/:id/status  — update landing status
   Body: { landing_status: 'heading_to_port'|'docking'|'unloading' }
   ───────────────────────────────────────────── */
router.patch('/deliveries/:id/status', (req, res) => {
  const { landing_status } = req.body;
  const allowed = ['heading_to_port', 'docking', 'unloading'];
  if (!allowed.includes(landing_status))
    return res.status(400).json({ error: 'invalid landing_status' });

  const delivery = db
    .prepare('SELECT * FROM deliveries WHERE id = ?')
    .get(req.params.id);
  if (!delivery) return res.status(404).json({ error: 'not found' });

  let etaMinutes = delivery.eta_minutes;
  if (delivery.current_lat && delivery.current_lng) {
    etaMinutes = calcEtaMinutes(
      delivery.current_lat,
      delivery.current_lng,
      delivery.warehouse_lat,
      delivery.warehouse_lng,
      landing_status
    );
  }

  db.prepare(
    `UPDATE deliveries
        SET landing_status = ?, eta_minutes = ?, eta_updated_at = unixepoch()
      WHERE id = ?`
  ).run(landing_status, etaMinutes, req.params.id);

  const updated = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id);
  res.json(updated);
});

/* ─────────────────────────────────────────────
   PATCH /api/deliveries/:id/location  — fisherman pushes GPS update
   Body: { lat, lng }
   ───────────────────────────────────────────── */
router.patch('/deliveries/:id/location', (req, res) => {
  const { lat, lng } = req.body;
  if (lat == null || lng == null)
    return res.status(400).json({ error: 'lat and lng required' });

  const delivery = db
    .prepare('SELECT * FROM deliveries WHERE id = ?')
    .get(req.params.id);
  if (!delivery) return res.status(404).json({ error: 'not found' });
  if (delivery.status === 'completed')
    return res.status(400).json({ error: 'delivery already completed' });

  const etaMinutes = calcEtaMinutes(
    lat, lng,
    delivery.warehouse_lat,
    delivery.warehouse_lng,
    delivery.landing_status
  );

  db.prepare(
    `UPDATE deliveries
        SET current_lat = ?, current_lng = ?,
            eta_minutes = ?, eta_updated_at = unixepoch()
      WHERE id = ?`
  ).run(lat, lng, etaMinutes, req.params.id);

  db.prepare(
    'INSERT INTO location_history (delivery_id, lat, lng) VALUES (?, ?, ?)'
  ).run(req.params.id, lat, lng);

  const updated = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id);
  res.json({ ...updated, eta_formatted: formatEta(etaMinutes) });
});

/* ─────────────────────────────────────────────
   GET /api/deliveries/:id/qr  — generate QR code image (PNG data URL)
   ───────────────────────────────────────────── */
router.get('/deliveries/:id/qr', async (req, res) => {
  const delivery = db
    .prepare('SELECT * FROM deliveries WHERE id = ?')
    .get(req.params.id);
  if (!delivery) return res.status(404).json({ error: 'not found' });

  const qrDataUrl = await QRCode.toDataURL(delivery.qr_code, {
    errorCorrectionLevel: 'M',
    width: 256,
    margin: 2,
    color: { dark: '#1a3a2a', light: '#f0fdf4' },
  });
  res.json({ qr_data_url: qrDataUrl, payload: delivery.qr_code });
});

/* ─────────────────────────────────────────────
   GET /api/deliveries/:id/location-history  — path for map trace
   ───────────────────────────────────────────── */
router.get('/deliveries/:id/location-history', (req, res) => {
  const rows = db
    .prepare(
      `SELECT lat, lng, recorded_at FROM location_history
        WHERE delivery_id = ? ORDER BY recorded_at ASC`
    )
    .all(req.params.id);
  res.json(rows);
});

/* ─────────────────────────────────────────────
   POST /api/deliveries/:id/handover  — Digital Handover (Group 3)
   Body: { final_weight, water_temp, qr_payload }
   ───────────────────────────────────────────── */
router.post('/deliveries/:id/handover', (req, res) => {
  const { final_weight, water_temp, qr_payload } = req.body;
  if (final_weight == null || water_temp == null || !qr_payload)
    return res.status(400).json({ error: 'final_weight, water_temp, and qr_payload required' });

  const delivery = db
    .prepare('SELECT * FROM deliveries WHERE id = ?')
    .get(req.params.id);
  if (!delivery) return res.status(404).json({ error: 'not found' });
  if (delivery.status === 'completed')
    return res.status(400).json({ error: 'already completed' });

  /* Verify QR payload matches */
  let parsed;
  try { parsed = JSON.parse(qr_payload); } catch {
    return res.status(400).json({ error: 'invalid qr_payload JSON' });
  }
  if (parsed.delivery_id !== req.params.id)
    return res.status(400).json({ error: 'QR code does not match this delivery' });

  db.prepare(
    `UPDATE deliveries
        SET final_weight = ?, water_temp = ?, status = 'completed',
            completed_at = unixepoch()
      WHERE id = ?`
  ).run(final_weight, water_temp, req.params.id);

  db.prepare("UPDATE bids SET status = 'completed' WHERE id = ?").run(delivery.bid_id);

  const updated = db
    .prepare(
      `SELECT d.*,
              f.name AS fisherman_name,
              bu.name AS buyer_name,
              bi.catch_type, bi.estimated_weight, bi.price_per_kg
         FROM deliveries d
         JOIN users f  ON f.id = d.fisherman_id
         JOIN users bu ON bu.id = d.buyer_id
         JOIN bids  bi ON bi.id = d.bid_id
        WHERE d.id = ?`
    )
    .get(req.params.id);
  res.json(updated);
});

module.exports = router;
