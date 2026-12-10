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

// Display-name normalization used for duplicate detection and storage:
// surrounding whitespace is removed and internal whitespace runs collapse to a
// single space, so ' tomato ', 'Tomato' and 'TOMATE' style variations cannot
// become separate catalogue rows.
const normalizeItemName = (raw) => String(raw ?? '').replace(/\s+/g, ' ').trim();

// Returns { valid: true, name } or { valid: false, message }.
// Units are not part of an event item any more: a `unit` sent by an older client
// is accepted and ignored rather than rejected, so existing callers keep working.
const validateEventItemInput = (body) => {
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? body : {};

  const name = normalizeItemName(payload.name);
  if (!name) {
    return { valid: false, message: 'name is required.' };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return { valid: false, message: `name must be ${MAX_NAME_LENGTH} characters or fewer.` };
  }

  return { valid: true, name };
};

module.exports = {
  MAX_NAME_LENGTH,
  normalizeItemName,
  validateEventItemInput,
};
