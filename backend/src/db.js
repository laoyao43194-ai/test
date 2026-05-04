const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'fishing.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('fisherman','buyer')),
    phone TEXT,
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS bids (
    id TEXT PRIMARY KEY,
    fisherman_id TEXT NOT NULL REFERENCES users(id),
    buyer_id TEXT NOT NULL REFERENCES users(id),
    catch_type TEXT NOT NULL DEFAULT 'lobster',
    estimated_weight REAL NOT NULL,
    price_per_kg REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'accepted'
      CHECK(status IN ('accepted','in_delivery','completed','cancelled')),
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS deliveries (
    id TEXT PRIMARY KEY,
    bid_id TEXT NOT NULL REFERENCES bids(id),
    fisherman_id TEXT NOT NULL REFERENCES users(id),
    buyer_id TEXT NOT NULL REFERENCES users(id),
    warehouse_lat REAL,
    warehouse_lng REAL,
    warehouse_name TEXT,
    landing_status TEXT NOT NULL DEFAULT 'heading_to_port'
      CHECK(landing_status IN ('heading_to_port','docking','unloading')),
    current_lat REAL,
    current_lng REAL,
    eta_minutes INTEGER,
    eta_updated_at INTEGER,
    qr_code TEXT,
    final_weight REAL,
    water_temp REAL,
    completed_at INTEGER,
    status TEXT NOT NULL DEFAULT 'active'
      CHECK(status IN ('active','completed')),
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS location_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    delivery_id TEXT NOT NULL REFERENCES deliveries(id),
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    recorded_at INTEGER DEFAULT (unixepoch())
  );
`);

/* Seed demo users if empty */
const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get();
if (userCount.c === 0) {
  const insert = db.prepare(
    'INSERT INTO users (id, name, role, phone) VALUES (?, ?, ?, ?)'
  );
  insert.run('fisherman-001', '张渔夫 (Zhang)', 'fisherman', '13800000001');
  insert.run('fisherman-002', '李船长 (Li)', 'fisherman', '13800000002');
  insert.run('buyer-001', '王买家 (Wang Seafood Co.)', 'buyer', '13900000001');
  insert.run('buyer-002', '赵买家 (Zhao Aquatic)', 'buyer', '13900000002');

  /* Seed a demo accepted bid */
  const insertBid = db.prepare(
    `INSERT INTO bids (id, fisherman_id, buyer_id, catch_type, estimated_weight, price_per_kg, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertBid.run('bid-demo-001', 'fisherman-001', 'buyer-001', 'lobster', 120.5, 85.0, 'accepted');
  insertBid.run('bid-demo-002', 'fisherman-002', 'buyer-002', 'shrimp', 200.0, 42.0, 'accepted');
}

module.exports = db;
