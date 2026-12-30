const express = require('express');
const router = express.Router();
const db = require('../db');

const VALID_FORM_TYPES = ['purchase', 'dispatch', 'add_event', 'order_purchase', 'order_soap', 'order_other'];

function isValidFormType(formType) {
  return VALID_FORM_TYPES.includes(formType) || /^edit_event_\d+$/.test(String(formType || ''));
}

function resolveUser(req) {
  const fromQuery = req.query?.user;
  const fromBody = req.body?.user;
  const fromAuth = req.user?.uname || req.user?.id;
  return String(fromQuery || fromBody || fromAuth || '').trim();
}

// GET /drafts/:formType?user=<user_key>
router.get('/:formType', (req, res) => {
  const { formType } = req.params;
  if (!isValidFormType(formType)) {
    return res.status(400).json({ error: 'Invalid formType.' });
  }
  const userKey = resolveUser(req);
  if (!userKey) {
    return res.status(400).json({ error: 'user is required.' });
  }

  db.query(
    'SELECT payload, updated_at FROM form_drafts WHERE user_key = ? AND form_type = ? LIMIT 1',
    [userKey, formType],
    (err, rows) => {
      if (err) {
        console.error('Error fetching draft:', err);
        return res.status(500).json({ error: 'Database error fetching draft.' });
      }
      if (!rows || rows.length === 0) {
        return res.json({ exists: false, payload: null, updated_at: null });
      }
      let parsed = null;
      try {
        parsed = JSON.parse(rows[0].payload);
      } catch {
        parsed = null;
      }
      return res.json({
        exists: true,
        payload: parsed,
        updated_at: rows[0].updated_at,
      });
    }
  );
});

// PUT /drafts/:formType
router.put('/:formType', (req, res) => {
  const { formType } = req.params;
  if (!isValidFormType(formType)) {
    return res.status(400).json({ error: 'Invalid formType.' });
  }
  const userKey = resolveUser(req);
  if (!userKey) {
    return res.status(400).json({ error: 'user is required.' });
  }
  const payload = req.body?.payload;
  if (payload === undefined || payload === null) {
    return res.status(400).json({ error: 'payload is required.' });
  }

  const serialized = JSON.stringify(payload);
  db.query(
    `INSERT INTO form_drafts (user_key, form_type, payload)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = CURRENT_TIMESTAMP`,
    [userKey, formType, serialized],
    (err) => {
      if (err) {
        console.error('Error saving draft:', err);
        return res.status(500).json({ error: 'Database error saving draft.' });
      }
      return res.json({ saved: true, updated_at: new Date().toISOString() });
    }
  );
});

// DELETE /drafts/:formType?user=<user_key>
router.delete('/:formType', (req, res) => {
  const { formType } = req.params;
  if (!isValidFormType(formType)) {
    return res.status(400).json({ error: 'Invalid formType.' });
  }
  const userKey = resolveUser(req);
  if (!userKey) {
    return res.status(400).json({ error: 'user is required.' });
  }

  db.query(
    'DELETE FROM form_drafts WHERE user_key = ? AND form_type = ?',
    [userKey, formType],
    (err) => {
      if (err) {
        console.error('Error deleting draft:', err);
        return res.status(500).json({ error: 'Database error deleting draft.' });
      }
      return res.json({ deleted: true });
    }
  );
});

module.exports = router;
