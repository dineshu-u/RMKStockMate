const express = require('express');
const db = require('../db');
const {
  normalizeEmail,
  isValidEmail,
  parseCategory,
  sanitizeLabel,
  escapeLikePattern,
} = require('../utils/emailValidation');

const router = express.Router();

const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS saved_emails (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    label VARCHAR(100) DEFAULT '',
    category ENUM('general', 'residential', 'all') DEFAULT 'all',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )
`;

// Run the CREATE TABLE IF NOT EXISTS once (memoized), so the feature works
// on a fresh database without manually running the migration. The same
// statement also lives in migrations/004_saved_emails.sql.
let ensureTablePromise = null;
function ensureSavedEmailsTable() {
  if (!ensureTablePromise) {
    ensureTablePromise = db
      .promise()
      .query(CREATE_TABLE_SQL)
      .then(() => undefined)
      .catch((error) => {
        ensureTablePromise = null; // allow a later retry
        throw error;
      });
  }
  return ensureTablePromise;
}

// Startup check: create the table if missing (best-effort; handlers also await it).
ensureSavedEmailsTable().catch((error) => {
  console.error('Saved emails: could not ensure saved_emails table on startup:', error.message);
});

// GET /emails?search=&category=
// - search: matches label or email (case-insensitive LIKE search)
// - category=residential: residential + all rows, residential first
// - category=general: general + all rows, general first
// - no category (or all): every row, ordered by label/email
router.get('/', async (req, res) => {
  try {
    await ensureSavedEmailsTable();

    // Missing category -> 'all' (every row); a supplied invalid one -> 400.
    const category =
      req.query.category === undefined || req.query.category === ''
        ? 'all'
        : parseCategory(req.query.category);
    if (!category) {
      return res.status(400).json({ message: 'Category must be general, residential, or all.' });
    }
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    const params = [];
    if (category === 'residential') {
      conditions.push("category IN ('residential', 'all')");
    } else if (category === 'general') {
      conditions.push("category IN ('general', 'all')");
    }
    if (search) {
      const pattern = `%${escapeLikePattern(search)}%`;
      conditions.push('(email LIKE ? OR label LIKE ?)');
      params.push(pattern, pattern);
    }

    const orderBy =
      category === 'residential'
        ? "CASE category WHEN 'residential' THEN 0 WHEN 'all' THEN 1 ELSE 2 END, label ASC, email ASC"
        : category === 'general'
          ? "CASE category WHEN 'general' THEN 0 WHEN 'all' THEN 1 ELSE 2 END, label ASC, email ASC"
          : 'label ASC, email ASC';

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await db.promise().query(
      `SELECT id, email, label, category, created_at FROM saved_emails ${where} ORDER BY ${orderBy}`,
      params
    );
    return res.status(200).json(rows);
  } catch (error) {
    console.error('Error fetching saved emails:', error);
    return res.status(500).json({ message: 'Sorry, saved emails could not be loaded. Please try again.' });
  }
});

// POST /emails { email, label, category }
router.post('/', async (req, res) => {
  try {
    await ensureSavedEmailsTable();

    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address, like name@example.com.' });
    }

    const category = parseCategory(req.body?.category, 'all');
    if (category === null) {
      return res.status(400).json({ message: 'Category must be general, residential, or all.' });
    }
    const label = sanitizeLabel(req.body?.label);

    const [result] = await db.promise().query(
      'INSERT INTO saved_emails (email, label, category) VALUES (?, ?, ?)',
      [email, label, category]
    );

    const [rows] = await db.promise().query(
      'SELECT id, email, label, category, created_at FROM saved_emails WHERE id = ?',
      [result.insertId]
    );
    const saved = rows[0] || { id: result.insertId, email, label, category };
    return res.status(201).json({ message: 'Saved email added.', ...saved });
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'This email is already saved.' });
    }
    console.error('Error saving email:', error);
    return res.status(500).json({ message: 'Sorry, this email could not be saved. Please try again.' });
  }
});

// DELETE /emails/:id
router.delete('/:id', async (req, res) => {
  try {
    await ensureSavedEmailsTable();

    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'A valid saved email id is required.' });
    }

    const [result] = await db.promise().query('DELETE FROM saved_emails WHERE id = ?', [id]);
    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Saved email not found.' });
    }
    return res.status(200).json({ message: 'Saved email removed.' });
  } catch (error) {
    console.error('Error deleting saved email:', error);
    return res.status(500).json({ message: 'Sorry, this saved email could not be removed. Please try again.' });
  }
});

module.exports = router;
module.exports.ensureSavedEmailsTable = ensureSavedEmailsTable;
