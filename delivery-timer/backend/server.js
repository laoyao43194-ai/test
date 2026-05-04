/**
 * Delivery Timer Backend
 * Manages accepted bids with real-time ETA tracking and landing status updates.
 * Broadcasts updates to connected buyers and fishermen via WebSocket.
 */
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// ─────────────────────────── Constants ───────────────────────────────────────

const BOAT_SPEED_KNOTS = 12;        // average trawler cruising speed
const KNOTS_TO_KMH = 1.852;         // 1 knot = 1.852 km/h
const EARTH_RADIUS_KM = 6371;

// Landing status labels (English + Chinese)
const LANDING_STATUS = {
  heading_to_port: { en: 'Heading to Port', zh: '在途' },
  docking: { en: 'Docking', zh: '靠岸中' },
  unloading: { en: 'Unloading', zh: '卸货中' },
};

// ─────────────────────────── In-Memory Store ─────────────────────────────────

// Active deliveries keyed by deliveryId
const deliveries = {};

// Seed with demo data
function seedDemoData() {
  const now = new Date();

  const demo = {
    deliveryId: 'demo-001',
    bidId: 'bid-001',
    fishermanId: 'fisher-001',
    fishermanName: 'Captain Zhang Wei',
    buyerId: 'buyer-001',
    buyerName: 'Blue Ocean Seafood Co.',
    fish: [
      { species: 'Yellow Croaker', quantity: 400, unit: 'kg' },
      { species: 'Hairtail', quantity: 200, unit: 'kg' },
    ],
    bidPrice: 28500,
    currency: 'CNY',
    acceptedAt: now.toISOString(),
    landingStatus: 'heading_to_port',
    boatGps: { lat: 22.4167, lng: 114.0833 },   // South China Sea
    warehouseLocation: { lat: 22.3193, lng: 114.1694, name: 'Blue Ocean Warehouse, Kwun Tong' },
    eta: null,
    distanceKm: null,
    etaUpdatedAt: null,
  };

  demo.distanceKm = haversineKm(demo.boatGps, demo.warehouseLocation);
  demo.eta = calcEta(demo.distanceKm);
  demo.etaUpdatedAt = now.toISOString();

  deliveries['demo-001'] = demo;

  const demo2 = {
    deliveryId: 'demo-002',
    bidId: 'bid-002',
    fishermanId: 'fisher-002',
    fishermanName: 'Captain Liu Hai',
    buyerId: 'buyer-002',
    buyerName: 'Sunrise Fresh Fish Market',
    fish: [
      { species: 'Grouper', quantity: 150, unit: 'kg' },
      { species: 'Shrimp', quantity: 80, unit: 'kg' },
    ],
    bidPrice: 19200,
    currency: 'CNY',
    acceptedAt: new Date(now.getTime() - 45 * 60 * 1000).toISOString(),
    landingStatus: 'docking',
    boatGps: { lat: 22.3580, lng: 114.1290 },
    warehouseLocation: { lat: 22.3864, lng: 114.1914, name: 'Sunrise Warehouse, Sai Kung' },
    eta: null,
    distanceKm: null,
    etaUpdatedAt: null,
  };

  demo2.distanceKm = haversineKm(demo2.boatGps, demo2.warehouseLocation);
  demo2.eta = calcEta(demo2.distanceKm);
  demo2.etaUpdatedAt = now.toISOString();

  deliveries['demo-002'] = demo2;
}

// ─────────────────────────── Utilities ───────────────────────────────────────

function haversineKm(from, to) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcEta(distanceKm) {
  const speedKmh = BOAT_SPEED_KNOTS * KNOTS_TO_KMH;
  const hours = distanceKm / speedKmh;
  const eta = new Date(Date.now() + hours * 3600 * 1000);
  return eta.toISOString();
}

function broadcast(deliveryId) {
  const delivery = deliveries[deliveryId];
  if (!delivery) return;
  const payload = JSON.stringify({ type: 'delivery_update', delivery });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

// ─────────────────────────── REST API ────────────────────────────────────────

// List all deliveries
app.get('/api/deliveries', (req, res) => {
  res.json(Object.values(deliveries));
});

// Get single delivery
app.get('/api/deliveries/:id', (req, res) => {
  const d = deliveries[req.params.id];
  if (!d) return res.status(404).json({ error: 'Delivery not found' });
  res.json(d);
});

// Accept a bid and create a delivery
app.post('/api/deliveries', (req, res) => {
  const {
    bidId, fishermanId, fishermanName,
    buyerId, buyerName, fish, bidPrice, currency,
    boatGps, warehouseLocation,
  } = req.body;

  if (!boatGps || !warehouseLocation) {
    return res.status(400).json({ error: 'boatGps and warehouseLocation are required' });
  }

  const deliveryId = uuidv4();
  const distanceKm = haversineKm(boatGps, warehouseLocation);
  const eta = calcEta(distanceKm);
  const now = new Date().toISOString();

  const delivery = {
    deliveryId,
    bidId: bidId || uuidv4(),
    fishermanId,
    fishermanName,
    buyerId,
    buyerName,
    fish: fish || [],
    bidPrice,
    currency: currency || 'CNY',
    acceptedAt: now,
    landingStatus: 'heading_to_port',
    boatGps,
    warehouseLocation,
    eta,
    distanceKm,
    etaUpdatedAt: now,
  };

  deliveries[deliveryId] = delivery;
  broadcast(deliveryId);
  res.status(201).json(delivery);
});

// Update GPS position → recalculate ETA
app.patch('/api/deliveries/:id/gps', (req, res) => {
  const d = deliveries[req.params.id];
  if (!d) return res.status(404).json({ error: 'Delivery not found' });

  const { lat, lng } = req.body;
  if (lat == null || lng == null) return res.status(400).json({ error: 'lat and lng required' });

  d.boatGps = { lat, lng };
  d.distanceKm = haversineKm(d.boatGps, d.warehouseLocation);
  d.eta = calcEta(d.distanceKm);
  d.etaUpdatedAt = new Date().toISOString();

  broadcast(d.deliveryId);
  res.json(d);
});

// Update landing status
app.patch('/api/deliveries/:id/status', (req, res) => {
  const d = deliveries[req.params.id];
  if (!d) return res.status(404).json({ error: 'Delivery not found' });

  const { status } = req.body;
  if (!LANDING_STATUS[status]) {
    return res.status(400).json({
      error: 'Invalid status. Must be one of: ' + Object.keys(LANDING_STATUS).join(', '),
    });
  }

  d.landingStatus = status;
  d.etaUpdatedAt = new Date().toISOString();

  broadcast(d.deliveryId);
  res.json(d);
});

// Get landing status options
app.get('/api/landing-status-options', (_req, res) => {
  res.json(LANDING_STATUS);
});

// ─────────────────────────── WebSocket ───────────────────────────────────────

wss.on('connection', (ws) => {
  // Send full snapshot on connect
  ws.send(JSON.stringify({ type: 'snapshot', deliveries: Object.values(deliveries) }));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      // Clients can subscribe to a specific delivery
      if (msg.type === 'subscribe' && msg.deliveryId) {
        const d = deliveries[msg.deliveryId];
        if (d) ws.send(JSON.stringify({ type: 'delivery_update', delivery: d }));
      }
    } catch {
      // ignore malformed messages
    }
  });
});

// ─────────────────────────── Boot ────────────────────────────────────────────

seedDemoData();

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Delivery Timer API listening on http://localhost:${PORT}`);
  console.log(`WebSocket server ready on ws://localhost:${PORT}`);
  console.log(`Demo deliveries seeded: ${Object.keys(deliveries).join(', ')}`);
});
