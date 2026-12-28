const express = require('express');
const db = require('../db');
const { validateEventPayload } = require('../utils/eventValidation');
const { parseExpiryWindow, getExpiringVendors } = require('../utils/vendorExpiry');
const { generateEventMenuPDF, generateVendorListPDF } = require('../utils/pdfGenerators');
const { sendEmail } = require('../utils/email');
const { formatEventMenuText } = require('../utils/eventMenuSections');
const {
  DEFAULT_MEAL_TYPES,
  validateMealTypeInput,
} = require('../utils/mealTypes');
const router = express.Router();

router.post('/addevent', (req, res) => {
  // Backward-compatible validation: valid payloads behave exactly as before,
  // malformed ones are rejected with 400 instead of being stored.
  const validation = validateEventPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({ message: validation.message });
  }

  const { event_name, event_date, meal_details, no_of_people } = req.body || {};
  const institution = validation.institution;
  const day = validation.day;

  const insertEvent = () => {
    const sqlInsert = `
      INSERT INTO events(event_name, institution, event_date, meal_details,day,no_of_people)
      VALUES (?, ?, ?, ?,?,?)
    `;

    db.query(sqlInsert, [event_name, institution, event_date, JSON.stringify(meal_details), day, no_of_people], (err, result) => {
      if (err) {
        console.error("Error inserting event details:", err);
        res.status(500).send("Error inserting event details");
      } else {
        console.log("Event details inserted successfully:", result.insertId);
        res.status(200).send("Event details inserted successfully");
      }
    });
  };

  // Meal items may reference the event item catalogue (itemId inside the
  // meal_details JSON). Payloads without ids - including anything written before
  // the catalogue existed - skip this check entirely and behave exactly as
  // before. Ids that are sent must exist, so a stale selection can never be
  // stored as a dangling reference.
  const itemIds = [
    ...new Set(
      (Array.isArray(meal_details) ? meal_details : [])
        .flatMap((meal) => (Array.isArray(meal?.items) ? meal.items : []))
        .map((item) => Number(item?.itemId))
        .filter((id) => Number.isInteger(id) && id > 0)
    ),
  ];

  if (itemIds.length === 0) {
    return insertEvent();
  }

  db.query('SELECT id FROM event_items WHERE id IN (?)', [itemIds], (err, rows) => {
    if (err) {
      console.error("Error checking event items:", err);
      return res.status(500).send("Error inserting event details");
    }

    const known = new Set(rows.map((row) => row.id));
    const unknown = itemIds.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      return res.status(400).json({
        message: `Unknown event item id(s): ${unknown.join(', ')}. Reload the event item list and try again.`,
      });
    }

    return insertEvent();
  });
});

router.get('/events', (req, res) => {
  const sqlSelect = "SELECT id, event_name, institution, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, meal_details FROM events WHERE deleted_at IS NULL";
  
  db.query(sqlSelect, (err, result) => {
    if (err) {
      console.error("Error fetching event details:", err);
      res.status(500).send("Error fetching event details");
    } else {
      res.status(200).json(result);
    }
  });
});

router.get('/eventdetail', (req, res) => {
  const { eventId } = req.query;

  if (!eventId) {
    return res.status(400).json({ error: 'Event ID is required' });
  }

  const sqlSelect = "SELECT id, event_name, institution, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, meal_details, day, no_of_people FROM events WHERE id = ? AND deleted_at IS NULL";

  db.query(sqlSelect, [eventId], (err, result) => {
    if (err) {
      console.error("Error fetching event details:", err);
      return res.status(500).send("Error fetching event details");
    }

    if (result.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = result[0];

    // Parse meal_details if it came back as a string (MySQL JSON column).
    const mealDetails = Array.isArray(event.meal_details)
      ? event.meal_details
      : (() => { try { return JSON.parse(event.meal_details || '[]'); } catch { return []; } })();

    // Event items no longer carry a unit, so the stored meal_details are
    // returned as-is instead of being enriched from the event_items catalogue.
    res.status(200).json({ ...event, meal_details: mealDetails });
  });
});
// ---------------------------------------------------------------------------
// Meal types catalogue (custom meal types, migration 010)
//
//   GET  /event/meal-types -> { mealTypes: [{ id, name, sort_order, ... }] }
//   POST /event/meal-types -> { mealType: {...}, duplicate?: true }
//
// The table is created/seeded on startup (same pattern as saved_emails in
// Routes/Emails.js and migrations/010_meal_types.sql), so a fresh
// database works without manually running the migration.
// ---------------------------------------------------------------------------

const CREATE_MEAL_TYPES_SQL = `
  CREATE TABLE IF NOT EXISTS meal_types (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    sort_order INT DEFAULT 99,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )
`;

const MEAL_TYPE_SEEDS = DEFAULT_MEAL_TYPES.map((name, i) => [name, i + 1]);

let ensureMealTypesPromise = null;
function ensureMealTypesTable() {
  if (!ensureMealTypesPromise) {
    ensureMealTypesPromise = db
      .promise()
      .query(CREATE_MEAL_TYPES_SQL)
      .then(() => db.promise().query('INSERT IGNORE INTO meal_types (name, sort_order) VALUES ?', [
        MEAL_TYPE_SEEDS,
      ]))
      .then(() => undefined)
      .catch((error) => {
        ensureMealTypesPromise = null; // allow a later retry
        throw error;
      });
  }
  return ensureMealTypesPromise;
}

// Startup check: create/seed the table if missing (best-effort; handlers
// also await it).
ensureMealTypesTable().catch((error) => {
  console.error('Meal types: could not ensure meal_types table on startup:', error.message);
});

const MEAL_TYPE_COLUMNS = 'id, name, sort_order, created_at';

router.get('/meal-types', async (req, res) => {
  try {
    await ensureMealTypesTable();
    const [rows] = await db
      .promise()
      .query(`SELECT ${MEAL_TYPE_COLUMNS} FROM meal_types ORDER BY sort_order, name`);
    return res.status(200).json({ mealTypes: rows });
  } catch (error) {
    console.error('Error fetching meal types:', error);
    return res.status(500).json({ message: 'Failed to fetch meal types' });
  }
});

router.post('/meal-types', async (req, res) => {
  const validation = validateMealTypeInput(req.body);
  if (!validation.valid) {
    return res.status(400).json({ message: validation.message });
  }
  const { name } = validation;

  try {
    await ensureMealTypesTable();

    // Case-insensitive duplicate: return the existing row cleanly.
    const [existing] = await db
      .promise()
      .query(`SELECT ${MEAL_TYPE_COLUMNS} FROM meal_types WHERE LOWER(name) = LOWER(?) LIMIT 1`, [
        name,
      ]);
    if (existing.length) {
      return res.status(200).json({
        message: `"${existing[0].name}" is already in the meal type list.`,
        mealType: existing[0],
        duplicate: true,
      });
    }

    const [result] = await db
      .promise()
      .query('INSERT INTO meal_types (name, sort_order) VALUES (?, ?)', [name, 99]);

    return res.status(201).json({
      message: `"${name}" was added to the meal type list.`,
      mealType: { id: result.insertId, name, sort_order: 99 },
      duplicate: false,
    });
  } catch (error) {
    // Concurrent identical create lost the race; return the winning row.
    if (error && error.code === 'ER_DUP_ENTRY') {
      try {
        const [rows] = await db
          .promise()
          .query(`SELECT ${MEAL_TYPE_COLUMNS} FROM meal_types WHERE LOWER(name) = LOWER(?) LIMIT 1`, [
            name,
          ]);
        if (rows.length) {
          return res.status(200).json({
            message: `"${rows[0].name}" is already in the meal type list.`,
            mealType: rows[0],
            duplicate: true,
          });
        }
      } catch (lookupError) {
        console.error('Error resolving duplicate meal type:', lookupError);
      }
    }
    console.error('Error creating meal type:', error);
    return res.status(500).json({ message: 'Failed to save the meal type' });
  }
});

router.post('/vendors', (req, res) => {
  const { name, address, license_no, validity } = req.body;
  const query = 'INSERT INTO vendors (name, address, license_no, validity) VALUES (?, ?, ?, ?)';
  db.query(query, [name, address, license_no, validity], (err, result) => {
    if (err) {
      console.log(err);
      return res.status(500).json({ message: 'Error adding vendor', error: err });
    }
    res.status(201).json({ message: 'Vendor added successfully', id: result.insertId });
  });
});

// Get all vendors (soft-deleted vendors stay hidden -- they live in
// Recently Deleted for 30 days; see utils/trash.js)
router.get('/vendors', (req, res) => {
  db.query('SELECT * FROM vendors WHERE deleted_at IS NULL', (err, results) => {
    if (err) {
      return res.status(500).json({ message: 'Error fetching vendors', error: err });
    }
    res.status(200).json(results);
  });
});

// Vendors already expired or expiring within ?days= days (default 3).
// Expiry is the END date of the free-text `validity` range; results carry
// computed expiryDate/status ('expired'|'expiring_soon')/daysRemaining and
// are ordered expired-oldest-first, then soonest-first.
router.get('/vendors/expiring', async (req, res) => {
  const days = parseExpiryWindow(req.query.days, 3);
  if (days === null) {
    return res.status(400).json({ message: 'days must be a whole number between 0 and 90.' });
  }
  try {
    const [rows] = await db.promise().query('SELECT id, name, address, license_no, validity FROM vendors WHERE deleted_at IS NULL');
    const vendors = getExpiringVendors(rows, days);
    return res.status(200).json({
      days,
      expiredCount: vendors.filter((v) => v.status === 'expired').length,
      expiringSoonCount: vendors.filter((v) => v.status === 'expiring_soon').length,
      vendors,
    });
  } catch (err) {
    console.error('Error fetching expiring vendors:', err);
    return res.status(500).json({ message: 'Error fetching expiring vendors' });
  }
});

// Update vendor
router.put('/vendors/:id', (req, res) => {
  const { name, address, license_no, validity } = req.body;
  const query = 'UPDATE vendors SET name = ?, address = ?, license_no = ?, validity = ? WHERE id = ? AND deleted_at IS NULL';
  db.query(query, [name, address, license_no, validity, req.params.id], (err, result) => {
    if (err) {
      return res.status(500).json({ message: 'Error updating vendor', error: err });
    }
    res.status(200).json({ message: 'Vendor updated successfully' });
  });
});

// Delete vendor (SOFT delete: the vendor moves to Recently Deleted
// for 30 days and can be restored; permanent deletion/purge happens
// in utils/trash.js.)
router.delete('/vendors/:id', (req, res) => {
  db.query('UPDATE vendors SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL', [req.params.id], (err, result) => {
    if (err) {
      return res.status(500).json({ message: 'Error deleting vendor', error: err });
    }
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Vendor not found' });
    }
    res.status(200).json({ message: 'Vendor deleted successfully', id: Number(req.params.id) || req.params.id, type: 'vendors' });
  });
});
// Update event by ID
router.put('/:id', (req, res) => {
  const validation = validateEventPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({ message: validation.message });
  }
  const { event_name, event_date, meal_details, no_of_people } = req.body || {};
  const institution = validation.institution;
  const day = validation.day;
  const sqlUpdate = `
    UPDATE events
    SET event_name = ?, institution = ?, event_date = ?, meal_details = ?, day = ?, no_of_people = ?
    WHERE id = ? AND deleted_at IS NULL
  `;
  db.query(
    sqlUpdate,
    [event_name, institution, event_date, JSON.stringify(meal_details), day, no_of_people, req.params.id],
    (err, result) => {
      if (err) {
        console.error('Error updating event:', err);
        return res.status(500).json({ message: 'Error updating event details' });
      }
      if (result.affectedRows === 0) {
        return res.status(404).json({ message: 'Event not found' });
      }
      return res.status(200).json({ message: 'Event updated successfully' });
    }
  );
});

// Delete event by ID (SOFT delete: the event moves to Recently
// Deleted for 30 days and can be restored; its photos/files stay put
// until permanent deletion/purge in utils/trash.js.)
router.delete('/:id', (req, res) => {
  db.query('UPDATE events SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL', [req.params.id], (err, result) => {
    if (err) {
      console.error('Error deleting event:', err);
      return res.status(500).json({ message: 'Error deleting event' });
    }
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Event not found' });
    }
    return res.status(200).json({ message: 'Event deleted successfully', id: Number(req.params.id) || req.params.id, type: 'events' });
  });
});

// Send vendor list PDF by email
router.post('/vendors/send-report', async (req, res) => {
  try {
    const { recipientEmail, subject, message, vendors: filteredVendors, subtitle } = req.body || {};
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(recipientEmail).trim())) {
      return res.status(400).json({ message: 'Valid recipientEmail is required.' });
    }

    let list = Array.isArray(filteredVendors) ? filteredVendors : null;
    if (!list) {
      list = await new Promise((resolve, reject) => {
        db.query('SELECT id, name, address, license_no, validity FROM vendors WHERE deleted_at IS NULL ORDER BY name ASC', (err, rows) =>
          err ? reject(err) : resolve(rows)
        );
      });
    }

    const pdfBuffer = await generateVendorListPDF(list, subtitle || 'All Vendors');
    const today = new Date().toISOString().slice(0, 10);
    await sendEmail({
      to: String(recipientEmail).trim(),
      subject: subject || `RMKStockMate - Vendor Details Report (${today})`,
      text: message || `Please find attached the Vendor Details Report (${list.length} vendors).`,
      attachments: [
        {
          filename: `RMKStockMate_vendor_list_${today}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return res.status(200).json({ message: `Vendor report sent to ${String(recipientEmail).trim()}` });
  } catch (err) {
    console.error('Error sending vendor report:', err);
    return res.status(500).json({ message: 'Failed to send vendor report.' });
  }
});

// Send event menu PDF by email
router.post('/send-report', async (req, res) => {
  try {
    const { eventId, recipientEmail, subject, message } = req.body || {};
    if (!eventId || !recipientEmail) {
      return res.status(400).json({ message: 'eventId and recipientEmail are required.' });
    }

    const rows = await new Promise((resolve, reject) => {
      db.query(
        "SELECT id, event_name, institution, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, meal_details, day, no_of_people FROM events WHERE id = ? AND deleted_at IS NULL",
        [eventId],
        (err, result) => (err ? reject(err) : resolve(result))
      );
    });

    if (!rows.length) {
      return res.status(404).json({ message: 'Event not found.' });
    }

    const ev = rows[0];
    const pdfBuffer = await generateEventMenuPDF(ev);

    // Default body lists the menu in the canonical section order
    // (Sweets -> Non-Veg | Veg -> Common Items -> Desserts), matching
    // the attached PDF; a caller-supplied message is used verbatim.
    const menuText = formatEventMenuText(ev.meal_details);
    const defaultMessage =
      `Please find attached the event menu for ${ev.event_name} on ${ev.event_date}.` +
      (menuText ? `\n\n${menuText}` : '');

    await sendEmail({
      to: recipientEmail.trim(),
      subject: subject || `RMKStockMate - Event Menu: ${ev.event_name} (${ev.event_date})`,
      text: message || defaultMessage,
      attachments: [
        {
          filename: `RMKStockMate_event_${ev.event_name.replace(/[^a-z0-9]+/gi, '_')}_${ev.event_date}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return res.status(200).json({ message: `Event menu sent to ${recipientEmail.trim()}` });
  } catch (err) {
    console.error('Error sending event report:', err);
    return res.status(500).json({ message: 'Failed to send event report.' });
  }
});

module.exports = router;
