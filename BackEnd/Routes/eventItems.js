const express = require('express');
const db = require('../db');
const { validateEventItemInput, normalizeDietType, DIET_TYPES } = require('../utils/eventItems');

const router = express.Router();

// ---------------------------------------------------------------------------
// Event item catalogue
//
//   GET  /eventItems        -> { items: [{ id, name, diet_type }] }
//   POST /eventItems        -> { item: { id, name, diet_type } }
//
// URL convention: this project mounts routers at bare prefixes (server.js:
// /addItems, /attendance, /event, ...) and the frontend targets
// VITE_RMK_MESS_URL directly, so there is no /api prefix anywhere in the app.
// The catalogue therefore lives at /eventItems rather than /api/event-items so
// it matches the routes the rest of the frontend already calls.
//
// This route only ever touches `event_items`. It never reads or writes the
// inventory tables (category/current/purchase/dispatch/closingstock), so
// creating an event item cannot create stock, alter a balance or deduct
// inventory.
// ---------------------------------------------------------------------------

const SELECT_COLUMNS = 'id, name, diet_type';

// Units are no longer part of an event item, so they are neither required on
// create nor returned to the client. `event_items.unit` still exists as a
// NOT NULL column (migration 003) that nothing reads any more, so creates store
// an empty string; that keeps inserts working on databases migrated before the
// unit was dropped from the form.
const LEGACY_UNIT_VALUE = '';

const toResponseItem = (row) => ({
  id: row.id,
  name: row.name,
  // Always present (older rows/databases may lack the value) so clients
  // can filter section dropdowns strictly by diet_type.
  diet_type: normalizeDietType(row.diet_type) || 'common',
});

// Case/accent-insensitive by virtue of the utf8mb4_0900_ai_ci collation on the
// column, so this finds ' tomato ' for a stored 'Tomato'.
const findExistingByName = async (name) => {
  const [rows] = await db
    .promise()
    .query(`SELECT ${SELECT_COLUMNS} FROM event_items WHERE name = ? LIMIT 1`, [name]);
  return rows.length ? toResponseItem(rows[0]) : null;
};

// List the catalogue (every item carries its diet_type), optionally
// filtered by a server-side name search and/or an exact diet_type.
router.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').replace(/\s+/g, ' ').trim();
  const dietTypeRaw = String(req.query.diet_type ?? '').trim();
  const dietType = dietTypeRaw ? normalizeDietType(dietTypeRaw) : null;
  if (dietTypeRaw && !dietType) {
    return res.status(400).json({
      message: `diet_type must be one of: ${DIET_TYPES.join(', ')}.`,
    });
  }

  try {
    const conditions = [];
    const params = [];
    if (q) {
      conditions.push('name LIKE ?');
      params.push(`%${q}%`);
    }
    if (dietType) {
      conditions.push('diet_type = ?');
      params.push(dietType);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await db
      .promise()
      .query(`SELECT ${SELECT_COLUMNS} FROM event_items${where} ORDER BY name`, params);

    // An empty catalogue is a normal state (not an error): the form's empty
    // state offers the inline "add item" flow.
    return res.status(200).json({ items: rows.map(toResponseItem) });
  } catch (error) {
    console.error('Error fetching event items:', error);
    return res.status(500).json({ message: 'Failed to fetch event items' });
  }
});

// Create an event item, or return the already-existing equivalent.
router.post('/', async (req, res) => {
  const validation = validateEventItemInput(req.body);
  if (!validation.valid) {
    return res.status(400).json({ message: validation.message });
  }

  const { name, diet_type } = validation;

  try {
    // Fast path: an equivalent name already exists -> return it untouched.
    const existing = await findExistingByName(name);
    if (existing) {
      return res.status(200).json({
        message: `"${existing.name}" is already in the event item list.`,
        item: existing,
        duplicate: true,
      });
    }

    const [result] = await db
      .promise()
      .query('INSERT INTO event_items (name, unit, diet_type) VALUES (?, ?, ?)', [
        name,
        LEGACY_UNIT_VALUE,
        diet_type,
      ]);

    return res.status(201).json({
      message: `"${name}" was added to the event item list.`,
      item: { id: result.insertId, name, diet_type },
      duplicate: false,
    });
  } catch (error) {
    // A concurrent identical create lost the race; the unique index is the
    // authority, so return the row that won rather than a 500 or a duplicate.
    if (error && error.code === 'ER_DUP_ENTRY') {
      try {
        const existing = await findExistingByName(name);
        if (existing) {
          return res.status(200).json({
            message: `"${existing.name}" is already in the event item list.`,
            item: existing,
            duplicate: true,
          });
        }
      } catch (lookupError) {
        console.error('Error resolving duplicate event item:', lookupError);
      }
    }

    console.error('Error creating event item:', error);
    // Deliberately generic: no SQL text, credentials or driver internals leak out.
    return res.status(500).json({ message: 'Failed to save the event item' });
  }
});

module.exports = router;
