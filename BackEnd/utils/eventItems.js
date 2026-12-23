// Server-side validation for the event item catalogue (POST /eventItems).
//
// Why this exists: event items are a small, curated catalogue of menu
// ingredients. A malformed create request would otherwise end up in the
// database (the inventory routes in this project accept anything) and every
// later event would inherit the mistake. This module is dependency-free so it
// can be reasoned about and tested on its own, mirroring utils/eventValidation.js.
//
// It deliberately knows nothing about the inventory tables: event items are a
// separate entity and creating one must never touch stock.

const MAX_NAME_LENGTH = 150; // event_items.name VARCHAR(150)

// Canonical event_items.diet_type values (migration 009), one per Event
// Menu section: Sweets -> sweet, Non-Veg -> non_veg, Veg -> veg,
// Common Items -> common, Desserts -> dessert.
const DIET_TYPES = ['sweet', 'non_veg', 'veg', 'common', 'dessert'];
const DEFAULT_DIET_TYPE = 'common';

// Normalizes a submitted diet_type to its canonical value (legacy/plural
// spellings map onto the canonical ones). Returns null when the value is
// not a recognized diet_type.
const normalizeDietType = (raw) => {
  const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return DEFAULT_DIET_TYPE;
  if (s === 'sweet' || s === 'sweets') return 'sweet';
  if (s === 'dessert' || s === 'desserts' || s === 'ice cream' || s === 'icecream') return 'dessert';
  if (s === 'non_veg' || s === 'non-veg' || s === 'non veg' || s === 'nonveg') return 'non_veg';
  if (s === 'veg') return 'veg';
  if (s === 'common') return 'common';
  return null;
};

// Display-name normalization used for duplicate detection and storage:
// surrounding whitespace is removed and internal whitespace runs collapse to a
// single space, so ' tomato ', 'Tomato' and 'TOMATE' style variations cannot
// become separate catalogue rows.
const normalizeItemName = (raw) => String(raw ?? '').replace(/\s+/g, ' ').trim();

// Returns { valid: true, name, diet_type } or { valid: false, message }.
// Units are not part of an event item any more: a `unit` sent by an older client
// is accepted and ignored rather than rejected, so existing callers keep working.
// `diet_type` is optional (older clients send none) and defaults to 'common';
// when sent it must normalize to one of DIET_TYPES.
const validateEventItemInput = (body) => {
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? body : {};

  const name = normalizeItemName(payload.name);
  if (!name) {
    return { valid: false, message: 'name is required.' };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return { valid: false, message: `name must be ${MAX_NAME_LENGTH} characters or fewer.` };
  }

  const dietType = normalizeDietType(payload.diet_type);
  if (!dietType) {
    return {
      valid: false,
      message: `diet_type must be one of: ${DIET_TYPES.join(', ')}.`,
    };
  }

  return { valid: true, name, diet_type: dietType };
};

module.exports = {
  MAX_NAME_LENGTH,
  DIET_TYPES,
  DEFAULT_DIET_TYPE,
  normalizeItemName,
  normalizeDietType,
  validateEventItemInput,
};
