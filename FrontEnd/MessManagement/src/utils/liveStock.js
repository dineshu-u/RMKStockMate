import { API_BASE_URL } from './apiBase';
import axios from 'axios';

// Live available-stock sync shared by Purchase, Dispatch and
// RecentHistoryCard. Stock numbers are NEVER stored in form drafts:
// components keep a fresh stock map in state (derived from
// GET /stocks/availablestock on mount) and display/validate against it.
// After any successful stock-changing POST/PUT/DELETE the mutating
// component dispatches STOCK_UPDATED_EVENT so every mounted form
// re-fetches the map without touching typed draft rows.

export const STOCK_UPDATED_EVENT = 'stockmate:stock-updated';

export function notifyStockUpdated() {
  window.dispatchEvent(new CustomEvent(STOCK_UPDATED_EVENT));
}

export function normalizeStockKey(item) {
  return String(item ?? '').trim().toUpperCase();
}

// Builds item -> available quantity from the availablestock payload
// ({ success, data: [{ itemName, quantity, category }] }); also tolerates
// a bare array or { item } entry shapes.
export function buildStockMap(payload) {
  const list = Array.isArray(payload) ? payload : payload?.data;
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const key = normalizeStockKey(entry.itemName ?? entry.item ?? entry.item_name);
    const quantity = Number(entry.quantity ?? entry.availableQty ?? entry.stock);
    if (key && Number.isFinite(quantity)) map.set(key, quantity);
  });
  return map;
}

export async function fetchLiveStockMap() {
  const response = await axios.get(
    `${API_BASE_URL}/stocks/availablestock`
  );
  return buildStockMap(response.data);
}

// Live available quantity for a row's item from the map; null when the
// item is blank or not (yet) in the map so callers can fall back to any
// locally fetched total.
export function getLiveAvailable(stockMap, item) {
  const key = normalizeStockKey(item);
  if (!key || !stockMap) return null;
  if (typeof stockMap.get === 'function') {
    return stockMap.has(key) ? stockMap.get(key) : null;
  }
  const keyWithLower = String(item ?? '').trim();
  return Object.prototype.hasOwnProperty.call(stockMap, keyWithLower)
    ? Number(stockMap[keyWithLower])
    : null;
}
