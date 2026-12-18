// Pure validation helpers for saved email recipients (Routes/Emails.js).
// Kept dependency-free so they can be unit-tested without a database.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_CATEGORIES = ['general', 'residential', 'all'];

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isValidEmail(value) {
  return EMAIL_RE.test(normalizeEmail(value));
}

/**
 * Parse a category value: returns the lower-cased category when valid,
 * the fallback when missing/empty, or null when a value was supplied
 * but is not a known category.
 */
function parseCategory(value, fallback = 'all') {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  return VALID_CATEGORIES.includes(normalized) ? normalized : null;
}

function sanitizeLabel(value) {
  if (typeof value !== 'string') return '';
  return Array.from(value.trim()).slice(0, 100).join('');
}

// Escape a user search term for use inside a SQL LIKE pattern.
function escapeLikePattern(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_');
}

module.exports = {
  EMAIL_RE,
  VALID_CATEGORIES,
  normalizeEmail,
  isValidEmail,
  parseCategory,
  sanitizeLabel,
  escapeLikePattern,
};
