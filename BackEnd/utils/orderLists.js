// Order Lists: shared pure helpers (column definitions, validation and
// quantity math) used by Routes/orderLists.js and utils/pdfGenerators.js.
// Keep this module dependency-free so it stays unit-testable without a
// database, like the other utils.

const PURCHASE_ORDER_COLUMNS = [
  { key: 'rmk', label: 'RMK' },
  { key: 'rmd', label: 'RMD' },
  { key: 'rmkcet', label: 'RMKCET' },
  { key: 'rmkrs', label: 'RMKRS' },
  { key: 'rmkmatsch', label: 'RMKMATSCH' },
  { key: 'patashala', label: 'PATASHALA' },
  { key: 'rmkschthvkd', label: 'RMKSCHTHVKD' },
  { key: 'sdpc', label: 'SDPC' },
];

const SOAP_LIST_COLUMNS = [
  { key: 'rmk', label: 'RMK' },
  { key: 'rmd', label: 'RMD' },
  { key: 'rmkcet', label: 'RMKCET' },
  { key: 'sdpc', label: 'SDPC' },
  { key: 'rmkms', label: 'RMKMS' },
  { key: 'rmkrs', label: 'RMKRS' },
  { key: 'rmkschool', label: 'RMK SCHOOL' },
  { key: 'patashalla', label: 'RMK PATASHAALA' },
  { key: 'directOther', label: 'DIRECT/OTHER' },
];

const ORDER_LIST_COLUMNS = {
  purchase: PURCHASE_ORDER_COLUMNS,
  soap: SOAP_LIST_COLUMNS,
};

const ORDER_LIST_TYPES = ['purchase', 'soap'];

function parseOrderListType(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  return ORDER_LIST_TYPES.includes(normalized) ? normalized : null;
}

function columnsForListType(listType) {
  const parsed = parseOrderListType(listType);
  return parsed ? ORDER_LIST_COLUMNS[parsed] : [];
}

// Strict YYYY-MM-DD with a real calendar date (compared in UTC so the
// result never depends on the server timezone).
function isValidOrderDateString(value) {
  if (typeof value !== 'string') return false;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

function sanitizeOrderUnit(value) {
  if (value === null || value === undefined) return null;
  const unit = String(value).trim().slice(0, 50);
  return unit || null;
}

function sanitizeOrderText(value, maxLength) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().slice(0, maxLength);
  return text || null;
}

function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

// Validate + normalize one entry's quantities against the list type's
// institution columns. Unknown keys are ignored; missing/empty values
// count as 0 and are dropped. Returns { quantities, total } or { error }.
function normalizeQuantities(input, columns) {
  const allowed = new Map((columns || []).map((c) => [c.key, c]));
  const source =
    input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const quantities = {};
  let total = 0;
  for (const [key, raw] of Object.entries(source)) {
    const column = allowed.get(key);
    if (!column) continue;
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) continue;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return { error: `Invalid quantity for ${column.label}` };
    }
    if (num === 0) continue;
    quantities[key] = num;
    total += num;
  }
  return { quantities, total: roundMoney(total) };
}

// Exact row total recomputed from the stored quantities (never trust a
// stale stored total when one is present to recompute from).
function computeRowTotal(quantities, columns) {
  const allowed = new Set((columns || []).map((c) => c.key));
  let total = 0;
  const source =
    quantities && typeof quantities === 'object' ? quantities : {};
  for (const [key, raw] of Object.entries(source)) {
    if (allowed.size && !allowed.has(key)) continue;
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) total += num;
  }
  return roundMoney(total);
}

function parseQuantitiesJson(text) {
  if (!text) return {};
  if (typeof text === 'object') return text;
  try {
    const parsed = JSON.parse(String(text));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function formatOrderNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return String(parseFloat(num.toFixed(3)));
}

module.exports = {
  PURCHASE_ORDER_COLUMNS,
  SOAP_LIST_COLUMNS,
  ORDER_LIST_COLUMNS,
  ORDER_LIST_TYPES,
  parseOrderListType,
  columnsForListType,
  isValidOrderDateString,
  sanitizeOrderUnit,
  sanitizeOrderText,
  normalizeQuantities,
  computeRowTotal,
  parseQuantitiesJson,
  formatOrderNumber,
  roundMoney,
};
