/**
 * server.js — Node.js / Express backend for Harsh Weather PWA (Module 3)
 *
 * Provides:
 *  POST /api/catches        – receive and persist catch records from PWA
 *  GET  /api/catches        – list all records (for buyer dashboard / audit)
 *  GET  /api/catches/:id    – single record
 *  GET  /api/stats          – aggregated stats (KEEP / RELEASE / ILLEGAL counts)
 *  GET  /api/health         – liveness probe
 *
 * Storage: in-memory Map during development; production should swap to
 * a proper database (PostgreSQL / SQLite via better-sqlite3).
 *
 * The service worker uses POST /api/catches as the background-sync endpoint,
 * so the path must match sw.js › API_ENDPOINT.
 */

import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app       = express();
const PORT      = process.env.PORT || 3000;

// ─── Storage ───────────────────────────────────────────────────────────────

const catchStore = new Map();   // id → record
let   nextId     = 1;

// ─── Middleware ────────────────────────────────────────────────────────────

app.use(express.json({ limit: '10mb' }));   // allow large base64 photos

// Serve static PWA files with Cache-Control: no-cache for sw.js
app.use((req, res, next) => {
  if (req.path === '/sw.js') {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  }
  next();
});

app.use(express.static(join(__dirname, 'public')));

// ─── API routes ────────────────────────────────────────────────────────────

// POST /api/catches — receive a single catch record
app.post('/api/catches', (req, res) => {
  const record = req.body;

  if (!record || typeof record !== 'object') {
    return res.status(400).json({ error: 'Invalid record body' });
  }

  // Assign server-side fields
  const id = nextId++;
  const entry = {
    ...record,
    serverId:   id,
    receivedAt: new Date().toISOString(),
  };

  catchStore.set(id, entry);

  console.log(
    `[Server] Catch received: id=${id}, result=${entry.result}, ` +
    `vessel=${entry.vesselId || 'unknown'}, lat=${entry.gps?.lat?.toFixed(4)}`
  );

  res.status(201).json({ ok: true, serverId: id });
});

// GET /api/catches — list all records (paginated, newest first)
app.get('/api/catches', (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page  || '1',  10));
  const limit = Math.min(100, parseInt(req.query.limit || '50', 10));
  const all   = [...catchStore.values()].reverse();
  const start = (page - 1) * limit;

  res.json({
    total:   all.length,
    page,
    limit,
    records: all.slice(start, start + limit),
  });
});

// GET /api/catches/:id
app.get('/api/catches/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const record = catchStore.get(id);
  if (!record) return res.status(404).json({ error: 'Not found' });
  res.json(record);
});

// GET /api/stats — aggregated counts for buyer dashboard
app.get('/api/stats', (req, res) => {
  const all = [...catchStore.values()];
  const by = (r) => all.filter(c => c.result === r).length;
  res.json({
    total:    all.length,
    keep:     by('KEEP'),
    release:  by('RELEASE'),
    illegal:  by('ILLEGAL'),
    syncedAt: new Date().toISOString(),
  });
});

// GET /api/health
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime(), records: catchStore.size });
});

// ─── SPA fallback ──────────────────────────────────────────────────────────

app.get('*', (_req, res) => {
  res.sendFile(join(__dirname, 'public', 'index.html'));
});

// ─── Start ─────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`[Server] Harsh Weather PWA running on http://localhost:${PORT}`);
  console.log(`         Press Ctrl+C to stop`);
});
