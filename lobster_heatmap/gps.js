/**
 * gps.js
 * GPS coordinate capture utilities.
 *
 * getCurrentGPS() returns a Promise that resolves to
 * { lat, lng, accuracy } using the browser Geolocation API.
 * If the user denies permission or hardware is unavailable the
 * Promise rejects with a descriptive Error so callers can surface
 * an appropriate fallback.
 */

const GPS_TIMEOUT_MS = 10_000;
const GPS_MAX_AGE_MS  = 30_000;

/**
 * @returns {Promise<{lat: number, lng: number, accuracy: number}>}
 */
export function getCurrentGPS() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Geolocation API not supported by this browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat:      position.coords.latitude,
          lng:      position.coords.longitude,
          accuracy: position.coords.accuracy, // metres
        });
      },
      (err) => {
        const messages = {
          1: 'Location permission denied by user.',
          2: 'Location unavailable (hardware or network error).',
          3: `Location request timed out after ${GPS_TIMEOUT_MS / 1000}s.`,
        };
        reject(new Error(messages[err.code] ?? `Geolocation error (code ${err.code}).`));
      },
      {
        enableHighAccuracy: true,
        timeout:            GPS_TIMEOUT_MS,
        maximumAge:         GPS_MAX_AGE_MS,
      },
    );
  });
}
