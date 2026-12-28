// Vendor licence-expiry helpers (backend mirror of the frontend
// utils/vendorLicense.js parsing rules).
//
// Existing vendor records store validity as free text, e.g.:
//   2021-12-10 to 2026-07-18      (ISO, year-first)
//   19-12-2025 to 25-12-2026      (day-first, dashes)
//   19.12.2025 to 26.12.2026      (day-first, dots)
//   2025/02/22 TO 2030/02/27      (year-first, slashes, uppercase TO)
// The END date is the licence expiry. Parsing never throws; an empty or
// unparseable value yields null and the vendor is skipped.

const DAY_MS = 86400000;

function parseDateToken(token) {
  const t = String(token ?? '').trim();
  if (!t) return null;

  const parts = t.split(/[-./]/).map((p) => p.trim());
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return null;

  let year;
  let month;
  let day;
  if (/^\d{4}/.test(t)) {
    // Year-first: YYYY-MM-DD / YYYY/MM/DD
    [year, month, day] = parts.map(Number);
  } else {
    // Day-first: DD-MM-YYYY / DD.MM.YYYY / DD/MM/YYYY
    [day, month, year] = parts.map(Number);
  }

  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // Reject impossible calendar dates (e.g. 2026-02-30 rolls into March).
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/** Expiry (end) date from a validity range string, as a UTC-midnight Date, or null. */
function parseValidityExpiryDate(validity) {
  if (validity == null) return null;
  const parts = String(validity).trim().split(/\s+to\s+/i);
  if (parts.length < 2) return null;
  return parseDateToken(parts[parts.length - 1]);
}

function formatISODate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Parse the ?days= window: returns the fallback when unset/empty, the
 * integer when valid (0..90), or null when supplied but invalid.
 */
function parseExpiryWindow(value, fallback = 3) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0 || days > 90) return null;
  return days;
}

/**
 * Vendors expired or expiring within `days` days of `today` (date-only).
 * Each result gains { expiryDate: 'YYYY-MM-DD', status, daysRemaining } where
 * status is 'expired' (daysRemaining < 0) or 'expiring_soon' (0..days).
 * Ordered: expired first (oldest/most overdue first), then expiring soon
 * (soonest first), name A-Z as tie-breaker. Unparseable rows are skipped.
 */
function getExpiringVendors(vendors, days = 3, today = new Date()) {
  const todayUTC = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const results = [];

  for (const vendor of vendors || []) {
    const expiry = parseValidityExpiryDate(vendor?.validity);
    if (!expiry) continue;
    const daysRemaining = Math.round((expiry.getTime() - todayUTC) / DAY_MS);
    if (daysRemaining > days) continue;
    results.push({
      ...vendor,
      expiryDate: formatISODate(expiry),
      status: daysRemaining < 0 ? 'expired' : 'expiring_soon',
      daysRemaining,
    });
  }

  const statusOrder = { expired: 0, expiring_soon: 1 };
  results.sort(
    (a, b) =>
      statusOrder[a.status] - statusOrder[b.status] ||
      a.daysRemaining - b.daysRemaining ||
      String(a.name || '').localeCompare(String(b.name || ''))
  );
  return results;
}

module.exports = {
  parseValidityExpiryDate,
  formatISODate,
  parseExpiryWindow,
  getExpiringVendors,
};
