const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const cors = require('cors');
const db = require('./db');
const { calcEtaMinutes, formatEta } = require('./eta');
const deliveriesRouter = require('./routes/deliveries');

const app = express();
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST', 'PATCH'] },
});

app.use(cors());
app.use(express.json());

/* ── REST API ─────────────────────────────── */
app.use('/api', deliveriesRouter);

/* ── Socket.IO real-time layer ───────────────
   Rooms:
     delivery:<id>       — all parties watching a delivery
     fisherman:<user_id> — fisherman's own room
     buyer:<user_id>     — buyer's own room
*/
io.on('connection', (socket) => {
  socket.on('join_delivery', ({ delivery_id, user_id, role }) => {
    socket.join(`delivery:${delivery_id}`);
    if (role === 'fisherman') socket.join(`fisherman:${user_id}`);
    if (role === 'buyer')     socket.join(`buyer:${user_id}`);
  });

  /* Fisherman pushes live GPS location */
  socket.on('update_location', ({ delivery_id, lat, lng }) => {
    const delivery = db
      .prepare('SELECT * FROM deliveries WHERE id = ?')
      .get(delivery_id);
    if (!delivery || delivery.status === 'completed') return;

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
    ).run(lat, lng, etaMinutes, delivery_id);

    db.prepare(
      'INSERT INTO location_history (delivery_id, lat, lng) VALUES (?, ?, ?)'
    ).run(delivery_id, lat, lng);

    const payload = {
      delivery_id,
      lat,
      lng,
      eta_minutes: etaMinutes,
      eta_formatted: formatEta(etaMinutes),
      landing_status: delivery.landing_status,
      updated_at: Date.now(),
    };

    /* Broadcast to everyone in the delivery room */
    io.to(`delivery:${delivery_id}`).emit('location_update', payload);

    /* 5-minute alert to buyer */
    if (etaMinutes > 0 && etaMinutes <= 5) {
      io.to(`buyer:${delivery.buyer_id}`).emit('five_minute_alert', {
        delivery_id,
        message: '🚨 渔获即将到达！预计 5 分钟内抵达码头/仓库，请准备好暂养池和人手。',
        eta_minutes: etaMinutes,
      });
    }
  });

  /* Fisherman updates landing status */
  socket.on('update_landing_status', ({ delivery_id, landing_status }) => {
    const allowed = ['heading_to_port', 'docking', 'unloading'];
    if (!allowed.includes(landing_status)) return;

    const delivery = db
      .prepare('SELECT * FROM deliveries WHERE id = ?')
      .get(delivery_id);
    if (!delivery) return;

    let etaMinutes = delivery.eta_minutes;
    if (delivery.current_lat && delivery.current_lng) {
      etaMinutes = calcEtaMinutes(
        delivery.current_lat, delivery.current_lng,
        delivery.warehouse_lat, delivery.warehouse_lng,
        landing_status
      );
    }

    db.prepare(
      `UPDATE deliveries
          SET landing_status = ?, eta_minutes = ?, eta_updated_at = unixepoch()
        WHERE id = ?`
    ).run(landing_status, etaMinutes, delivery_id);

    const updated = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(delivery_id);

    io.to(`delivery:${delivery_id}`).emit('status_update', {
      delivery_id,
      landing_status,
      eta_minutes: etaMinutes,
      eta_formatted: formatEta(etaMinutes),
    });

    io.to(`buyer:${updated.buyer_id}`).emit('status_update', {
      delivery_id,
      landing_status,
      eta_minutes: etaMinutes,
      eta_formatted: formatEta(etaMinutes),
    });
  });

  /* Buyer completes handover */
  socket.on('complete_handover', ({ delivery_id, final_weight, water_temp, qr_payload }) => {
    let parsed;
    try { parsed = JSON.parse(qr_payload); } catch { return; }
    if (parsed.delivery_id !== delivery_id) return;

    const delivery = db
      .prepare('SELECT * FROM deliveries WHERE id = ?')
      .get(delivery_id);
    if (!delivery || delivery.status === 'completed') return;

    db.prepare(
      `UPDATE deliveries
          SET final_weight = ?, water_temp = ?, status = 'completed',
              completed_at = unixepoch()
        WHERE id = ?`
    ).run(final_weight, water_temp, delivery_id);

    db.prepare("UPDATE bids SET status = 'completed' WHERE id = ?").run(delivery.bid_id);

    io.to(`delivery:${delivery_id}`).emit('handover_completed', {
      delivery_id,
      final_weight,
      water_temp,
      completed_at: Date.now(),
      message: '✅ 交付完成！交易已归档。',
    });

    io.to(`fisherman:${delivery.fisherman_id}`).emit('handover_completed', {
      delivery_id,
      final_weight,
      water_temp,
      completed_at: Date.now(),
    });
  });

  socket.on('disconnect', () => {});
});

/* Serve compiled frontend from ../frontend/dist if it exists */
const frontendDist = path.join(__dirname, '..', '..', 'frontend', 'dist');
app.use(express.static(frontendDist));
app.get('*', (_req, res) => {
  const indexHtml = path.join(frontendDist, 'index.html');
  res.sendFile(indexHtml, (err) => {
    if (err) res.status(404).json({ error: 'Frontend not built. Run: cd frontend && npm run build' });
  });
});

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`🎣 Fishing logistics server running on port ${PORT}`);
  console.log(`   API:      http://localhost:${PORT}/api`);
  console.log(`   Frontend: http://localhost:${PORT}`);
});

module.exports = { app, io };
