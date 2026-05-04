/**
 * ETA calculation utilities.
 *
 * Uses the Haversine formula to compute straight-line distance,
 * then applies an average boat/truck speed to estimate travel time.
 */

const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Haversine distance between two lat/lng points in kilometres.
 */
function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/**
 * Speed assumptions by landing status (km/h).
 */
const SPEED_BY_STATUS = {
  heading_to_port: 18,  // boat at sea
  docking: 5,           // slow manoeuvring in port
  unloading: 0,         // stationary
};

/**
 * Returns ETA in whole minutes given current position, destination, and status.
 * Returns null if unloading (already arrived).
 */
function calcEtaMinutes(currentLat, currentLng, destLat, destLng, status) {
  if (status === 'unloading') return 0;
  const speedKmh = SPEED_BY_STATUS[status] ?? 18;
  if (speedKmh === 0) return 0;
  const distKm = haversineKm(currentLat, currentLng, destLat, destLng);
  return Math.ceil((distKm / speedKmh) * 60);
}

/**
 * Format ETA minutes into a human-readable Chinese string.
 */
function formatEta(minutes) {
  if (minutes === 0) return '已到达';
  if (minutes < 60) return `约 ${minutes} 分钟`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `约 ${h} 小时 ${m} 分钟` : `约 ${h} 小时`;
}

module.exports = { haversineKm, calcEtaMinutes, formatEta };
