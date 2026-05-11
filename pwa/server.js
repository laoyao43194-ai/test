/**
 * Minimal Express server – Halifax Harbour ID Recorder
 *
 * Endpoints:
 *   POST /api/records  – receive a synced identification record
 *   GET  /api/records  – retrieve all records (newest first)
 *   GET  /health       – liveness probe
 *
 * Serves the PWA static files from ./public/.
 *
 * In production you would replace the in-memory store with a real database
 * (PostgreSQL, MongoDB, etc.). This server is intentionally simple so the
 * focus stays on the offline/PWA behaviour.
 */

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Serve PWA static files
app.use(
  express.static(path.join(__dirname, 'public'), {
    setHeaders(res, filePath) {
      // Service worker must NOT be cached by the browser itself
      if (filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Service-Worker-Allowed', '/');
      }
    },
  })
);

// ── In-memory store (swap for a real DB in production) ────────────────────────
const records = [];
let nextId = 1;

// POST /api/records  – receive a record from the client
app.post('/api/records', (req, res) => {
  const body = req.body;

  if (!body || !body.vesselName) {
    return res.status(400).json({ error: 'vesselName is required' });
  }

  const record = {
    id: nextId++,
    vesselName: body.vesselName,
    vesselId:   body.vesselId   || null,
    location:   body.location   || null,
    species:    body.species    || null,
    quantity:   body.quantity   != null ? Number(body.quantity) : null,
    inspector:  body.inspector  || null,
    notes:      body.notes      || null,
    localId:    body.localId    ?? null,
    timestamp:  body.timestamp  || new Date().toISOString(),
    receivedAt: new Date().toISOString(),
  };

  records.unshift(record);
  console.log(`[Server] Record saved: id=${record.id} vessel="${record.vesselName}"`);

  return res.status(201).json({ id: record.id });
});

// GET /api/records  – list records (newest first)
app.get('/api/records', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  res.json(records.slice(0, limit));
});

// Health probe
app.get('/health', (_req, res) => res.json({ status: 'ok', records: records.length }));

// SPA fallback – serve index.html for any non-API, non-asset route
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api/')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

app.listen(PORT, () => {
  console.log(`[Server] Halifax Harbour ID Recorder running on http://localhost:${PORT}`);
});
