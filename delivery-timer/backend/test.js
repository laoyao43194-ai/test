/**
 * Integration tests for Delivery Timer API
 * Run: node test.js (backend must be running on port 3001)
 */
const BASE = 'http://localhost:3001/api';

let passed = 0;
let failed = 0;

async function request(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

function assert(description, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${description}`);
    passed++;
  } else {
    console.log(`  ❌ ${description}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

async function run() {
  console.log('\n🐟 Delivery Timer API — Integration Tests\n');

  // ── GET /deliveries ──────────────────────────────────────────────────
  console.log('1. GET /deliveries');
  const { status: s1, body: b1 } = await request('GET', '/deliveries');
  assert('Returns 200', s1 === 200);
  assert('Returns an array', Array.isArray(b1));
  assert('Has at least 2 seeded deliveries', b1.length >= 2);
  assert('Delivery has required fields', b1[0]?.deliveryId && b1[0]?.eta && b1[0]?.distanceKm > 0);

  // ── GET /deliveries/:id ──────────────────────────────────────────────
  console.log('\n2. GET /deliveries/demo-001');
  const { status: s2, body: b2 } = await request('GET', '/deliveries/demo-001');
  assert('Returns 200', s2 === 200);
  assert('Has correct deliveryId', b2.deliveryId === 'demo-001');
  assert('Has fisherman name', !!b2.fishermanName);
  assert('Has warehouse location', !!b2.warehouseLocation?.name);

  const { status: s2b } = await request('GET', '/deliveries/nonexistent');
  assert('Returns 404 for unknown id', s2b === 404);

  // ── POST /deliveries ─────────────────────────────────────────────────
  console.log('\n3. POST /deliveries — Create new delivery');
  const payload = {
    fishermanName: 'Test Captain',
    buyerName: 'Test Buyer Co.',
    bidPrice: 15000,
    boatGps: { lat: 22.5, lng: 113.9 },
    warehouseLocation: { lat: 22.3, lng: 114.2, name: 'Test Warehouse' },
    fish: [{ species: 'Tuna', quantity: 200, unit: 'kg' }],
  };
  const { status: s3, body: b3 } = await request('POST', '/deliveries', payload);
  assert('Returns 201', s3 === 201);
  assert('Has deliveryId', !!b3.deliveryId);
  assert('Calculates distanceKm', b3.distanceKm > 0);
  assert('Sets ETA in the future', new Date(b3.eta) > new Date());
  assert('Defaults to heading_to_port', b3.landingStatus === 'heading_to_port');

  const newId = b3.deliveryId;

  const { status: s3b } = await request('POST', '/deliveries', { fishermanName: 'X' });
  assert('Rejects missing GPS with 400', s3b === 400);

  // ── PATCH /deliveries/:id/gps ────────────────────────────────────────
  console.log('\n4. PATCH /deliveries/:id/gps — Update GPS');
  const { status: s4, body: b4 } = await request('PATCH', `/deliveries/${newId}/gps`, { lat: 22.35, lng: 114.15 });
  assert('Returns 200', s4 === 200);
  assert('Updates boatGps.lat', b4.boatGps.lat === 22.35);
  assert('Recalculates distanceKm', b4.distanceKm !== b3.distanceKm);
  assert('Recalculates ETA', b4.eta !== b3.eta);

  const { status: s4b } = await request('PATCH', `/deliveries/${newId}/gps`, { lat: 22.35 });
  assert('Rejects missing lng with 400', s4b === 400);

  // ── PATCH /deliveries/:id/status ─────────────────────────────────────
  console.log('\n5. PATCH /deliveries/:id/status — Update landing status');
  const { status: s5, body: b5 } = await request('PATCH', `/deliveries/${newId}/status`, { status: 'docking' });
  assert('Returns 200', s5 === 200);
  assert('Updates landingStatus', b5.landingStatus === 'docking');

  const { status: s5b } = await request('PATCH', `/deliveries/${newId}/status`, { status: 'invalid_status' });
  assert('Rejects invalid status with 400', s5b === 400);

  const statusCycle = ['docking', 'unloading', 'heading_to_port'];
  let allOk = true;
  for (const st of statusCycle) {
    const { status } = await request('PATCH', `/deliveries/${newId}/status`, { status: st });
    if (status !== 200) allOk = false;
  }
  assert('All three status values accepted', allOk);

  // ── GET /landing-status-options ──────────────────────────────────────
  console.log('\n6. GET /landing-status-options');
  const { status: s6, body: b6 } = await request('GET', '/landing-status-options');
  assert('Returns 200', s6 === 200);
  assert('Has heading_to_port', !!b6.heading_to_port?.en && !!b6.heading_to_port?.zh);
  assert('Has docking', !!b6.docking?.en && !!b6.docking?.zh);
  assert('Has unloading', !!b6.unloading?.en && !!b6.unloading?.zh);
  assert('Chinese labels correct', b6.heading_to_port.zh === '在途' && b6.docking.zh === '靠岸中' && b6.unloading.zh === '卸货中');

  // ── Haversine sanity check ───────────────────────────────────────────
  console.log('\n7. ETA / Haversine sanity checks');
  // Create a clean delivery with known coordinates for distance verification
  // South China Sea → Kwun Tong warehouse ≈ 14 km
  const { body: hv } = await request('POST', '/deliveries', {
    fishermanName: 'Haversine Test',
    buyerName: 'Distance Checker',
    bidPrice: 1,
    boatGps: { lat: 22.4167, lng: 114.0833 },
    warehouseLocation: { lat: 22.3193, lng: 114.1694, name: 'Reference Warehouse' },
  });
  assert('Known route distance is ~14 km', Math.abs(hv.distanceKm - 14) < 2, `got ${hv.distanceKm}`);
  const etaMinutes = (new Date(hv.eta) - Date.now()) / 60000;
  assert('ETA is a reasonable future timestamp', etaMinutes > -5, `${etaMinutes.toFixed(1)} min`);

  // ── Summary ──────────────────────────────────────────────────────────
  console.log(`\n${'─'.repeat(45)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log('🎉 All tests passed!\n');
    process.exit(0);
  } else {
    console.log('💥 Some tests failed.\n');
    process.exit(1);
  }
}

run().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
