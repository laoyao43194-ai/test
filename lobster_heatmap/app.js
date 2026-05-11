/**
 * app.js
 * Core capture logic: onKeepCapture, updateDailyTotal.
 *
 * Implements the埋点 (tracking) specification:
 *
 *   const onKeepCapture = (lobsterData) => {
 *     const logEntry = {
 *       timestamp: Date.now(),
 *       coords:    getCurrentGPS(),
 *       quality:   lobsterData.grade,
 *       size:      lobsterData.mm_length,
 *     };
 *     saveToHeatmap(logEntry);
 *     updateDailyTotal(lobsterData.estimatedPrice);
 *   }
 */

import { getCurrentGPS  } from './gps.js';
import { saveToHeatmap, getTodayEntries } from './heatmap_db.js';

// ─── Constants ──────────────────────────────────────────────────────────────

const DAILY_TOTAL_KEY = 'lobster_daily_total';

// ─── Helpers ────────────────────────────────────────────────────────────────

function getTodayKey() {
  return new Date().toDateString();
}

function loadDailyStore() {
  try {
    const raw = localStorage.getItem(DAILY_TOTAL_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDailyStore(store) {
  localStorage.setItem(DAILY_TOTAL_KEY, JSON.stringify(store));
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Triggered when the fisherman taps "KEEP".
 * Silently records GPS + lobster metadata to the heatmap store,
 * then refreshes the daily earnings display.
 *
 * @param {{grade: string, mm_length: number, estimatedPrice: number}} lobsterData
 */
export async function onKeepCapture(lobsterData) {
  let coords;
  try {
    coords = await getCurrentGPS();
  } catch (err) {
    // GPS unavailable – store a null sentinel so the catch event is still logged
    console.warn('[heatmap] GPS unavailable:', err.message);
    coords = { lat: null, lng: null, accuracy: null };
  }

  const logEntry = {
    timestamp: Date.now(),
    coords,
    quality: lobsterData.grade,
    size:    lobsterData.mm_length,
  };

  saveToHeatmap(logEntry);

  updateDailyTotal(lobsterData.estimatedPrice);
}

/**
 * Add price to today's running total and refresh every element
 * that carries the [data-daily-total] attribute.
 *
 * @param {number} price  Estimated value of the captured lobster (AUD $)
 */
export function updateDailyTotal(price) {
  const store   = loadDailyStore();
  const todayKey = getTodayKey();

  store[todayKey] = (store[todayKey] ?? 0) + Number(price);
  saveDailyStore(store);

  renderDailyTotal(store[todayKey]);
}

/**
 * Push the current daily total to all DOM elements that have the
 * [data-daily-total] attribute (called on page load and after each capture).
 */
export function renderDailyTotal(total) {
  const todayKey = getTodayKey();
  const store    = loadDailyStore();
  const value    = total ?? store[todayKey] ?? 0;

  document.querySelectorAll('[data-daily-total]').forEach((el) => {
    el.textContent = `$${value.toFixed(2)}`;
  });

  // Also refresh the catch count badge if present
  const todayEntries = getTodayEntries();
  document.querySelectorAll('[data-daily-count]').forEach((el) => {
    el.textContent = todayEntries.length;
  });
}

// ─── Boot ────────────────────────────────────────────────────────────────────

// Restore totals when the page loads without requiring a capture event
document.addEventListener('DOMContentLoaded', () => renderDailyTotal());
