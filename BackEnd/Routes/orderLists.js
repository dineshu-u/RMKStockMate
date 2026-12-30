const express = require('express');
const db = require('../db');
const { DEFAULT_UNITS, PURCHASE_CATALOG_SEED, SOAP_CATALOG_SEED } = require('../utils/orderListSeed');
const {
  ORDER_LIST_COLUMNS,
  columnsForListType,
  parseOrderListType,
  isValidOrderDateString,
  sanitizeOrderUnit,
  sanitizeOrderText,
  normalizeQuantities,
  parseQuantitiesJson,
} = require('../utils/orderLists');
const { sendEmail, generateReportFilename } = require('../utils/email');
const {
  generateOrderSheetPDF,
  generateOtherOrderPDF,
} = require('../utils/pdfGenerators');

const router = express.Router();

// Standalone Purchase Order / Soap List sheets (migration 016). These
// tables are deliberately independent of purchase/dispatch/current
// stock: nothing here reads or writes stock. Tables and master seeds
// are auto-ensured on startup (same pattern as eventPhotos) so the
// feature works even before the migration file is run manually.

const CREATE_UNITS_SQL = `CREATE TABLE IF NOT EXISTS order_units (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) UNIQUE NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const CREATE_CATALOG_SQL = `CREATE TABLE IF NOT EXISTS order_catalog_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  list_type ENUM('purchase','soap') NOT NULL,
  category VARCHAR(100) NULL,
  item_name VARCHAR(200) NOT NULL,
  default_unit VARCHAR(50) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) DEFAULT 1,
  UNIQUE KEY uq_order_catalog_list_item (list_type, item_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const CREATE_SHEETS_SQL = `CREATE TABLE IF NOT EXISTS order_sheets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  list_type ENUM('purchase','soap') NOT NULL,
  order_date DATE NOT NULL,
  required_date DATE NULL,
  notes VARCHAR(255) NULL,
  created_by VARCHAR(100) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const CREATE_ENTRIES_SQL = `CREATE TABLE IF NOT EXISTS order_sheet_entries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sheet_id INT NOT NULL,
  catalog_item_id INT NOT NULL,
  unit VARCHAR(50) NULL,
  quantities_json LONGTEXT NOT NULL,
  row_total DECIMAL(12,2) NOT NULL DEFAULT 0,
  INDEX idx_sheet (sheet_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

async function seedUnitsIfEmpty() {
  const [[{ cnt }]] = await db
    .promise()
    .query('SELECT COUNT(*) AS cnt FROM order_units');
  if (cnt > 0) return;
  const placeholders = DEFAULT_UNITS.map(() => '(?)').join(', ');
  await db
    .promise()
    .query(`INSERT IGNORE INTO order_units (name) VALUES ${placeholders}`, [...DEFAULT_UNITS]);
}

async function seedCatalogIfEmpty(listType, items) {
  const [[{ cnt }]] = await db
    .promise()
    .query('SELECT COUNT(*) AS cnt FROM order_catalog_items WHERE list_type = ?', [listType]);
  if (cnt > 0) return;
  const CHUNK = 100;
  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '(?,?,?,?,?)').join(', ');
    const params = [];
    chunk.forEach((item) => {
      params.push(listType, item.category ?? null, item.item_name, item.default_unit ?? null, item.sort_order || 0);
    });
    await db
      .promise()
      .query(
        `INSERT IGNORE INTO order_catalog_items (list_type, category, item_name, default_unit, sort_order) VALUES ${placeholders}`,
        params
      );
  }
}

let orderListsTablePromise = null;
function ensureOrderListsTables() {
  if (!orderListsTablePromise) {
    orderListsTablePromise = (async () => {
      await db.promise().query(CREATE_UNITS_SQL);
      await db.promise().query(CREATE_CATALOG_SQL);
      await db.promise().query(CREATE_SHEETS_SQL);
      await db.promise().query(CREATE_ENTRIES_SQL);
      await seedUnitsIfEmpty();
      await seedCatalogIfEmpty('purchase', PURCHASE_CATALOG_SEED);
      await seedCatalogIfEmpty('soap', SOAP_CATALOG_SEED);
    })()
      .then(() => undefined)
      .catch((err) => {
        // Reset the memo so the next request retries instead of caching failure.
        orderListsTablePromise = null;
        throw err;
      });
  }
  return orderListsTablePromise;
}

ensureOrderListsTables().catch((err) =>
  console.error('[orderLists] Could not create order list tables on startup:', err.message)
);

function parsePositiveIntId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function requireListType(req, res) {
  const listType = parseOrderListType(req.params.listType);
  if (!listType) {
    res.status(400).json({ message: 'Valid list type (purchase | soap) is required.' });
    return null;
  }
  return listType;
}

const SHEET_SELECT = `
  SELECT id, list_type,
         DATE_FORMAT(order_date, '%Y-%m-%d') AS order_date,
         DATE_FORMAT(required_date, '%Y-%m-%d') AS required_date,
         notes, created_by, created_at, updated_at,
         (SELECT COUNT(*) FROM order_sheet_entries e WHERE e.sheet_id = order_sheets.id) AS entry_count,
         (SELECT COALESCE(SUM(e.row_total), 0) FROM order_sheet_entries e WHERE e.sheet_id = order_sheets.id) AS grand_total
  FROM order_sheets`;

async function fetchSheetDetail(sheetId) {
  const [sheetRows] = await db.promise().query(`${SHEET_SELECT} WHERE id = ?`, [sheetId]);
  if (!sheetRows.length) return null;
  const sheet = {
    ...sheetRows[0],
    entry_count: Number(sheetRows[0].entry_count || 0),
    grand_total: Number(sheetRows[0].grand_total || 0),
  };
  const [entryRows] = await db.promise().query(
    `SELECT e.id, e.sheet_id, e.catalog_item_id, e.unit, e.quantities_json, e.row_total,
            c.item_name, c.category, c.default_unit AS catalog_default_unit, c.sort_order
     FROM order_sheet_entries e
     JOIN order_catalog_items c ON c.id = e.catalog_item_id
     WHERE e.sheet_id = ?
     ORDER BY c.sort_order ASC, e.id ASC`,
    [sheetId]
  );
  const entries = entryRows.map((row) => ({
    id: row.id,
    sheet_id: row.sheet_id,
    catalog_item_id: row.catalog_item_id,
    item_name: row.item_name,
    category: row.category,
    catalog_default_unit: row.catalog_default_unit,
    sort_order: row.sort_order,
    unit: row.unit,
    quantities: parseQuantitiesJson(row.quantities_json),
    row_total: Number(row.row_total || 0),
  }));
  return { sheet, entries, columns: columnsForListType(sheet.list_type) };
}

// Shape validation only (no DB): list type, dates, notes, entry ids and
// per-entry quantities normalized against the list type's columns.
// Returns { fields, entries } or { error }.
function validateSheetPayload(body) {
  const listType = parseOrderListType(body?.list_type ?? body?.listType);
  if (!listType) return { error: 'Valid list type (purchase | soap) is required.' };

  const orderDateRaw = body?.order_date ?? body?.orderDate;
  if (!isValidOrderDateString(orderDateRaw)) {
    return { error: 'Valid order_date (YYYY-MM-DD) is required.' };
  }
  const requiredRaw = body?.required_date ?? body?.requiredDate;
  const hasRequired = requiredRaw !== null && requiredRaw !== undefined && String(requiredRaw).trim() !== '';
  if (hasRequired && !isValidOrderDateString(String(requiredRaw))) {
    return { error: 'Valid required_date (YYYY-MM-DD) is required.' };
  }

  const rawEntries = body?.entries;
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    return { error: 'At least one entry is required.' };
  }

  const columns = columnsForListType(listType);
  const seen = new Set();
  const entries = [];
  for (const raw of rawEntries) {
    const catalogItemId = parsePositiveIntId(raw?.catalog_item_id ?? raw?.catalogItemId ?? raw?.id);
    if (!catalogItemId) return { error: 'Each entry needs a valid catalog_item_id.' };
    if (seen.has(catalogItemId)) return { error: `Duplicate entry for catalog item ${catalogItemId}.` };
    seen.add(catalogItemId);
    const normalized = normalizeQuantities(raw?.quantities, columns);
    if (normalized.error) return { error: normalized.error };
    entries.push({
      catalogItemId,
      unit: sanitizeOrderUnit(raw?.unit),
      quantities: normalized.quantities,
      rowTotal: normalized.total,
    });
  }

  return {
    fields: {
      listType,
      orderDate: String(orderDateRaw).trim(),
      requiredDate: hasRequired ? String(requiredRaw).trim() : null,
      notes: sanitizeOrderText(body?.notes, 255),
    },
    entries,
  };
}

// Every entry's catalog item must exist and belong to this list type.
async function verifyCatalogEntries(listType, entries) {
  const ids = entries.map((e) => e.catalogItemId);
  const [rows] = await db
    .promise()
    .query('SELECT id, list_type FROM order_catalog_items WHERE id IN (?)', [ids]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const entry of entries) {
    const catalogItem = byId.get(entry.catalogItemId);
    if (!catalogItem) return `Catalog item ${entry.catalogItemId} not found.`;
    if (catalogItem.list_type !== listType) {
      return `Catalog item ${entry.catalogItemId} does not belong to the ${listType} list.`;
    }
  }
  return null;
}

// Insert (sheetId null) or replace (sheetId given) a sheet + its entries
// in one transaction. Row totals were computed server-side during
// validation, never taken from the client payload.
async function persistSheet({ sheetId, fields, entries, createdBy }) {
  await db.promise().query('START TRANSACTION');
  try {
    let id = sheetId;
    if (id) {
      const [result] = await db.promise().query(
        'UPDATE order_sheets SET list_type = ?, order_date = ?, required_date = ?, notes = ? WHERE id = ?',
        [fields.listType, fields.orderDate, fields.requiredDate, fields.notes, id]
      );
      if (!result.affectedRows) {
        const err = new Error('Order sheet not found.');
        err.statusCode = 404;
        throw err;
      }
      await db.promise().query('DELETE FROM order_sheet_entries WHERE sheet_id = ?', [id]);
    } else {
      const [result] = await db.promise().query(
        'INSERT INTO order_sheets (list_type, order_date, required_date, notes, created_by) VALUES (?, ?, ?, ?, ?)',
        [fields.listType, fields.orderDate, fields.requiredDate, fields.notes, createdBy]
      );
      id = result.insertId;
    }
    for (const entry of entries) {
      await db.promise().query(
        'INSERT INTO order_sheet_entries (sheet_id, catalog_item_id, unit, quantities_json, row_total) VALUES (?, ?, ?, ?, ?)',
        [id, entry.catalogItemId, entry.unit, JSON.stringify(entry.quantities), entry.rowTotal]
      );
    }
    await db.promise().query('COMMIT');
    return id;
  } catch (err) {
    await db.promise().query('ROLLBACK').catch(() => {});
    throw err;
  }
}

// GET /order-lists/units
router.get('/units', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const [rows] = await db.promise().query('SELECT id, name FROM order_units ORDER BY id ASC');
    return res.status(200).json(rows);
  } catch (err) {
    console.error('Error fetching order units:', err);
    return res.status(500).json({ message: 'Failed to fetch units.' });
  }
});

// POST /order-lists/units — add a custom unit; duplicates get a clean 400.
router.post('/units', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const name = sanitizeOrderUnit(req.body?.name ?? req.body?.unit);
    if (!name) return res.status(400).json({ message: 'Unit name is required.' });
    try {
      const [result] = await db.promise().query('INSERT INTO order_units (name) VALUES (?)', [name]);
      const [rows] = await db.promise().query('SELECT id, name FROM order_units WHERE id = ?', [result.insertId]);
      return res.status(201).json({ message: 'Unit added successfully.', unit: rows[0] || { id: result.insertId, name } });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ message: `Unit "${name}" already exists.` });
      }
      throw err;
    }
  } catch (err) {
    console.error('Error adding order unit:', err);
    return res.status(500).json({ message: 'Failed to add unit.' });
  }
});

// GET /order-lists/catalog/:listType
router.get('/catalog/:listType', async (req, res) => {
  const listType = requireListType(req, res);
  if (!listType) return;
  try {
    await ensureOrderListsTables();
    const [rows] = await db.promise().query(
      `SELECT id, list_type, category, item_name, default_unit, sort_order, is_active
       FROM order_catalog_items
       WHERE list_type = ? AND is_active = 1
       ORDER BY sort_order ASC, id ASC`,
      [listType]
    );
    return res.status(200).json(rows);
  } catch (err) {
    console.error('Error fetching order catalog:', err);
    return res.status(500).json({ message: 'Failed to fetch catalog items.' });
  }
});

// POST /order-lists/catalog/:listType — optionally add a master-list row.
router.post('/catalog/:listType', async (req, res) => {
  const listType = requireListType(req, res);
  if (!listType) return;
  try {
    await ensureOrderListsTables();
    const itemName = sanitizeOrderText(req.body?.item_name ?? req.body?.itemName ?? req.body?.name, 200);
    if (!itemName) return res.status(400).json({ message: 'Item name is required.' });
    const category = sanitizeOrderText(req.body?.category, 100);
    const unit = sanitizeOrderUnit(req.body?.default_unit ?? req.body?.unit);

    if (unit) {
      const [unitRows] = await db.promise().query('SELECT id FROM order_units WHERE name = ?', [unit]);
      if (!unitRows.length) return res.status(400).json({ message: `Unknown unit "${unit}". Add it via POST /order-lists/units first.` });
    }

    const sortOrderRaw = Number(req.body?.sort_order ?? req.body?.sortOrder);
    let sortOrder;
    if (Number.isInteger(sortOrderRaw) && sortOrderRaw >= 0) {
      sortOrder = sortOrderRaw;
    } else {
      const [[{ maxOrder }]] = await db
        .promise()
        .query('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM order_catalog_items WHERE list_type = ?', [listType]);
      sortOrder = Number(maxOrder || 0) + 1;
    }

    try {
      const [result] = await db.promise().query(
        'INSERT INTO order_catalog_items (list_type, category, item_name, default_unit, sort_order) VALUES (?, ?, ?, ?, ?)',
        [listType, category, itemName, unit, sortOrder]
      );
      const [rows] = await db.promise().query(
        'SELECT id, list_type, category, item_name, default_unit, sort_order, is_active FROM order_catalog_items WHERE id = ?',
        [result.insertId]
      );
      return res.status(201).json({ message: 'Catalog item added successfully.', item: rows[0] || null });
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ message: `Item "${itemName}" already exists in the ${listType} list.` });
      }
      throw err;
    }
  } catch (err) {
    console.error('Error adding catalog item:', err);
    return res.status(500).json({ message: 'Failed to add catalog item.' });
  }
});

// GET /order-lists/sheets/:listType/aggregate?from=YYYY-MM-DD&to=YYYY-MM-DD
// Sums all saved sheets in [from, to] per item (and unit for purchase), hiding zero-total rows.
router.get('/sheets/:listType/aggregate', async (req, res) => {
  const listType = requireListType(req, res);
  if (!listType) return;
  try {
    await ensureOrderListsTables();
    const fromParam = String(req.query?.from || '').trim().slice(0, 10);
    const toParam = String(req.query?.to || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromParam) || !/^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
      return res.status(400).json({ message: 'Valid from and to dates (YYYY-MM-DD) are required.' });
    }
    if (fromParam > toParam) {
      return res.status(400).json({ message: 'From Date cannot be after To Date.' });
    }
    const [sheetRows] = await db.promise().query(
      'SELECT COUNT(*) AS sheetCount FROM order_sheets WHERE list_type = ? AND order_date BETWEEN ? AND ?',
      [listType, fromParam, toParam]
    );
    const sheetCount = Number(sheetRows[0]?.sheetCount || 0);
    if (sheetCount === 0) {
      return res.status(200).json({ listType, from: fromParam, to: toParam, sheetCount: 0, entries: [] });
    }
    const [rawEntries] = await db.promise().query(
      `SELECT e.catalog_item_id, e.unit, e.quantities_json, e.row_total,
              c.item_name, c.category, c.default_unit AS catalog_default_unit, c.sort_order
       FROM order_sheet_entries e
       INNER JOIN order_sheets s ON s.id = e.sheet_id
       INNER JOIN order_catalog_items c ON c.id = e.catalog_item_id
       WHERE s.list_type = ? AND s.order_date BETWEEN ? AND ?
       ORDER BY c.sort_order ASC, c.id ASC`,
      [listType, fromParam, toParam]
    );
    const cols = columnsForListType(listType);
    const grouped = new Map();
    rawEntries.forEach((row) => {
      const unitVal = listType === 'purchase'
        ? String(row.unit || row.catalog_default_unit || '').trim()
        : '';
      const groupKey = listType === 'purchase'
        ? `${row.catalog_item_id}::${unitVal.toLowerCase()}`
        : `${row.catalog_item_id}`;
      if (!grouped.has(groupKey)) {
        const initQty = {};
        cols.forEach((c) => { initQty[c.key] = 0; });
        grouped.set(groupKey, {
          key: groupKey,
          catalog_item_id: row.catalog_item_id,
          item_name: row.item_name,
          category: row.category || null,
          unit: unitVal,
          sort_order: Number(row.sort_order || 0),
          quantities: initQty,
          row_total: 0,
        });
      }
      const acc = grouped.get(groupKey);
      const qObj = parseQuantitiesJson(row.quantities_json);
      cols.forEach((c) => {
        const n = Number(qObj[c.key]);
        if (Number.isFinite(n) && n > 0) {
          acc.quantities[c.key] += n;
        }
      });
    });
    const entries = [];
    grouped.forEach((acc) => {
      let total = 0;
      cols.forEach((c) => {
        const v = Number(acc.quantities[c.key] || 0);
        acc.quantities[c.key] = Number(v.toFixed(3));
        total += acc.quantities[c.key];
      });
      acc.row_total = Number(total.toFixed(3));
      if (acc.row_total > 0) {
        entries.push(acc);
      }
    });
    entries.sort((a, b) => a.sort_order - b.sort_order || a.catalog_item_id - b.catalog_item_id || String(a.unit).localeCompare(String(b.unit)));
    return res.status(200).json({ listType, from: fromParam, to: toParam, sheetCount, entries });
  } catch (err) {
    console.error('Error aggregating order sheets:', err);
    return res.status(500).json({ message: 'Failed to aggregate order sheets.' });
  }
});

// POST /order-lists/aggregate/send-email — emails the summed date-range PDF.
router.post('/aggregate/send-email', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Valid recipient email address is required.' });
    }
    const listType = parseOrderListType(req.body?.listType || req.body?.list_type) || 'purchase';
    const fromDate = String(req.body?.from || '').trim().slice(0, 10);
    const toDate = String(req.body?.to || '').trim().slice(0, 10);
    const sheetCount = Number(req.body?.sheetCount || 0);
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    const label = listType === 'soap' ? 'Soap List Summary' : 'Purchase Order Summary';
    const subject = String(req.body?.subject || `RMKStockMate - ${label} (${fromDate} to ${toDate})`).trim();
    const message = String(req.body?.message || `Please find attached the ${label} for ${fromDate} to ${toDate} (${sheetCount} sheets combined).`).trim();

    const pdfBuffer = await generateOrderSheetPDF(
      {
        sheet: {
          list_type: listType,
          order_date: `${fromDate} to ${toDate}`,
          required_date: `Sheets Combined: ${sheetCount}`,
          notes: '',
        },
        entries,
      },
      {
        listType,
        title: label.toUpperCase(),
      }
    );

    const filename = `${label.replace(/\s+/g, '_')}_${fromDate}_to_${toDate}.pdf`;
    await sendEmail({
      to: email,
      subject,
      text: message,
      attachments: [
        {
          filename,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });
    return res.status(200).json({ message: `${label} sent successfully to ${email}.` });
  } catch (err) {
    console.error('Error sending aggregated order list email:', err);
    return res.status(500).json({ message: err?.message || 'Failed to send aggregated order list email.' });
  }
});

// GET /order-lists/sheets/:listType/by-date?date=YYYY-MM-DD — most recent sheet for that exact date.
router.get('/sheets/:listType/by-date', async (req, res) => {
  const listType = requireListType(req, res);
  if (!listType) return;
  try {
    await ensureOrderListsTables();
    const dateParam = String(req.query?.date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      return res.status(400).json({ message: 'Valid date (YYYY-MM-DD) is required.' });
    }
    const [rows] = await db.promise().query(
      'SELECT id FROM order_sheets WHERE list_type = ? AND order_date = ? ORDER BY updated_at DESC, id DESC LIMIT 1',
      [listType, dateParam]
    );
    if (!rows.length) {
      return res.status(404).json({ message: `No saved sheet found for ${dateParam}.` });
    }
    const detail = await fetchSheetDetail(rows[0].id);
    return res.status(200).json(detail);
  } catch (err) {
    console.error('Error fetching order sheet by date:', err);
    return res.status(500).json({ message: 'Failed to fetch order sheet for date.' });
  }
});

// GET /order-lists/sheets/:listType — history, newest first. Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD.
router.get('/sheets/:listType', async (req, res) => {
  const listType = requireListType(req, res);
  if (!listType) return;
  try {
    await ensureOrderListsTables();
    const fromParam = String(req.query?.from || '').trim().slice(0, 10);
    const toParam = String(req.query?.to || '').trim().slice(0, 10);
    let whereSql = 'WHERE list_type = ?';
    const params = [listType];
    if (fromParam && toParam) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromParam) || !/^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
        return res.status(400).json({ message: 'Valid from and to dates (YYYY-MM-DD) are required.' });
      }
      whereSql += ' AND order_date BETWEEN ? AND ?';
      params.push(fromParam, toParam);
    } else if (fromParam) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromParam)) {
        return res.status(400).json({ message: 'Valid from date (YYYY-MM-DD) is required.' });
      }
      whereSql += ' AND order_date >= ?';
      params.push(fromParam);
    } else if (toParam) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
        return res.status(400).json({ message: 'Valid to date (YYYY-MM-DD) is required.' });
      }
      whereSql += ' AND order_date <= ?';
      params.push(toParam);
    }
    const [rows] = await db.promise().query(
      `${SHEET_SELECT} ${whereSql} ORDER BY order_date DESC, id DESC`,
      params
    );
    return res.status(200).json(
      rows.map((row) => ({
        ...row,
        entry_count: Number(row.entry_count || 0),
        grand_total: Number(row.grand_total || 0),
      }))
    );
  } catch (err) {
    console.error('Error fetching order sheets:', err);
    return res.status(500).json({ message: 'Failed to fetch order sheets.' });
  }
});

// GET /order-lists/sheets/detail/:sheetId
router.get('/sheets/detail/:sheetId', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const sheetId = parsePositiveIntId(req.params.sheetId);
    if (!sheetId) return res.status(400).json({ message: 'Valid sheet id is required.' });
    const detail = await fetchSheetDetail(sheetId);
    if (!detail) return res.status(404).json({ message: 'Order sheet not found.' });
    return res.status(200).json(detail);
  } catch (err) {
    console.error('Error fetching order sheet detail:', err);
    return res.status(500).json({ message: 'Failed to fetch order sheet.' });
  }
});

// POST /order-lists/sheets
router.post('/sheets', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const parsed = validateSheetPayload(req.body || {});
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const catalogError = await verifyCatalogEntries(parsed.fields.listType, parsed.entries);
    if (catalogError) return res.status(400).json({ message: catalogError });
    const createdBy = sanitizeOrderText(req.user?.uname ?? req.user?.id, 100);
    const sheetId = await persistSheet({ sheetId: null, fields: parsed.fields, entries: parsed.entries, createdBy });
    const detail = await fetchSheetDetail(sheetId);
    return res.status(201).json({ message: 'Order sheet saved successfully.', sheet: detail?.sheet || null, entries: detail?.entries || [] });
  } catch (err) {
    console.error('Error saving order sheet:', err);
    return res.status(err.statusCode || 500).json({ message: err.statusCode ? err.message : 'Failed to save order sheet.' });
  }
});

// PUT /order-lists/sheets/:sheetId
router.put('/sheets/:sheetId', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const sheetId = parsePositiveIntId(req.params.sheetId);
    if (!sheetId) return res.status(400).json({ message: 'Valid sheet id is required.' });
    const parsed = validateSheetPayload(req.body || {});
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const [existing] = await db.promise().query('SELECT id, list_type FROM order_sheets WHERE id = ?', [sheetId]);
    if (!existing.length) return res.status(404).json({ message: 'Order sheet not found.' });
    if (existing[0].list_type !== parsed.fields.listType) {
      return res.status(400).json({ message: 'An order sheet cannot change its list type.' });
    }
    const catalogError = await verifyCatalogEntries(parsed.fields.listType, parsed.entries);
    if (catalogError) return res.status(400).json({ message: catalogError });
    await persistSheet({ sheetId, fields: parsed.fields, entries: parsed.entries, createdBy: null });
    const detail = await fetchSheetDetail(sheetId);
    return res.status(200).json({ message: 'Order sheet updated successfully.', sheet: detail?.sheet || null, entries: detail?.entries || [] });
  } catch (err) {
    console.error('Error updating order sheet:', err);
    return res.status(err.statusCode || 500).json({ message: err.statusCode ? err.message : 'Failed to update order sheet.' });
  }
});

// DELETE /order-lists/sheets/:sheetId
router.delete('/sheets/:sheetId', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const sheetId = parsePositiveIntId(req.params.sheetId);
    if (!sheetId) return res.status(400).json({ message: 'Valid sheet id is required.' });
    await db.promise().query('START TRANSACTION');
    try {
      const [existing] = await db.promise().query('SELECT id FROM order_sheets WHERE id = ?', [sheetId]);
      if (!existing.length) {
        await db.promise().query('ROLLBACK');
        return res.status(404).json({ message: 'Order sheet not found.' });
      }
      await db.promise().query('DELETE FROM order_sheet_entries WHERE sheet_id = ?', [sheetId]);
      await db.promise().query('DELETE FROM order_sheets WHERE id = ?', [sheetId]);
      await db.promise().query('COMMIT');
    } catch (err) {
      await db.promise().query('ROLLBACK').catch(() => {});
      throw err;
    }
    return res.status(200).json({ message: 'Order sheet deleted successfully.' });
  } catch (err) {
    console.error('Error deleting order sheet:', err);
    return res.status(500).json({ message: 'Failed to delete order sheet.' });
  }
});

// GET /order-lists/sheets/:sheetId/print — the saved sheet as a PDF
// (same generator the email attachment uses).
router.get('/sheets/:sheetId/print', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const sheetId = parsePositiveIntId(req.params.sheetId);
    if (!sheetId) return res.status(400).json({ message: 'Valid sheet id is required.' });
    const detail = await fetchSheetDetail(sheetId);
    if (!detail) return res.status(404).json({ message: 'Order sheet not found.' });
    const title = detail.sheet.list_type === 'soap' ? 'Soap List' : 'Purchase Order';
    const pdfBuffer = await generateOrderSheetPDF(detail);
    const filename = generateReportFilename(title, detail.sheet.order_date || undefined);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    console.error('Error generating order sheet PDF:', err);
    return res.status(500).json({ message: 'Failed to generate order sheet PDF.' });
  }
});

// POST /order-lists/sheets/:sheetId/send-email
router.post('/sheets/:sheetId/send-email', async (req, res) => {
  try {
    await ensureOrderListsTables();
    const sheetId = parsePositiveIntId(req.params.sheetId);
    if (!sheetId) return res.status(400).json({ message: 'Valid sheet id is required.' });
    const to = String(req.body?.recipientEmail ?? req.body?.to ?? req.body?.email ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({ message: 'Valid recipient email is required.' });
    }
    const detail = await fetchSheetDetail(sheetId);
    if (!detail) return res.status(404).json({ message: 'Order sheet not found.' });

    const isSoap = detail.sheet.list_type === 'soap';
    const title = isSoap ? 'Soap List' : 'Purchase Order';
    const subject =
      sanitizeOrderText(req.body?.subject, 200) ||
      `RMKStockMate - ${title} - ${detail.sheet.order_date || ''}`.trim();
    const text =
      sanitizeOrderText(req.body?.message, 1000) ||
      `Please find attached the ${title} for ${detail.sheet.order_date || 'the selected date'}.`;

    const pdfBuffer = await generateOrderSheetPDF(detail);
    const filename = generateReportFilename(title, detail.sheet.order_date || undefined);
    await sendEmail({
      to,
      subject,
      text,
      attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
    });
    return res.status(200).json({ message: `Order list sent successfully to ${to}`, filename });
  } catch (err) {
    console.error('Error sending order list email:', err);
    const smtpCodes = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNCLOSED'];
    if (err && smtpCodes.includes(err.code)) {
      return res.status(502).json({ message: 'Email delivery failed. Check SMTP configuration and try again.' });
    }
    return res.status(500).json({ message: 'Failed to send order list email.' });
  }
});

// POST /order-lists/other/send-email — stateless "Other Orders" email.
// Zero DB writes: builds a PDF directly from the payload and mails it.
router.post('/other/send-email', async (req, res) => {
  try {
    const to = String(req.body?.recipientEmail ?? req.body?.to ?? req.body?.email ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({ message: 'Valid recipient email is required.' });
    }
    const orderDate = String(req.body?.order_date ?? req.body?.orderDate ?? '').trim();
    if (!isValidOrderDateString(orderDate)) {
      return res.status(400).json({ message: 'Valid order_date (YYYY-MM-DD) is required.' });
    }
    const requiredRaw = req.body?.required_date ?? req.body?.requiredDate;
    const hasRequired = requiredRaw !== null && requiredRaw !== undefined && String(requiredRaw).trim() !== '';
    if (hasRequired && !isValidOrderDateString(String(requiredRaw))) {
      return res.status(400).json({ message: 'Valid required_date (YYYY-MM-DD) is required.' });
    }
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      return res.status(400).json({ message: 'At least one item is required.' });
    }
    const items = [];
    for (const raw of rawItems) {
      const itemName = sanitizeOrderText(raw?.item_name ?? raw?.itemName ?? raw?.item, 200);
      if (!itemName) return res.status(400).json({ message: 'Each item needs a non-empty item_name.' });
      const quantity = Number(raw?.quantity ?? raw?.qty);
      if (!Number.isFinite(quantity) || quantity < 0) {
        return res.status(400).json({ message: `Invalid quantity for "${itemName}".` });
      }
      const unit = sanitizeOrderUnit(raw?.unit ?? raw?.units);
      items.push({ item_name: itemName, quantity, unit });
    }

    const subject =
      sanitizeOrderText(req.body?.subject, 200) ||
      `RMKStockMate - Other Orders - ${orderDate}`.trim();
    const text =
      sanitizeOrderText(req.body?.message, 1000) ||
      `Please find attached the Other Orders sheet for ${orderDate}.`;

    const pdfBuffer = await generateOtherOrderPDF({
      order_date: orderDate,
      required_date: hasRequired ? requiredRaw : undefined,
      items,
    });
    const filename = generateReportFilename('Other_Orders', orderDate || undefined);
    await sendEmail({
      to,
      subject,
      text,
      attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
    });
    return res.status(200).json({ message: `Other Orders sheet sent successfully to ${to}`, filename });
  } catch (err) {
    console.error('Error sending Other Orders email:', err);
    const smtpCodes = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNCLOSED'];
    if (err && smtpCodes.includes(err.code)) {
      return res.status(502).json({ message: 'Email delivery failed. Check SMTP configuration and try again.' });
    }
    return res.status(500).json({ message: 'Failed to send Other Orders email.' });
  }
});

module.exports = router;
module.exports.ensureOrderListsTables = ensureOrderListsTables;
module.exports.fetchSheetDetail = fetchSheetDetail;
module.exports.validateSheetPayload = validateSheetPayload;
module.exports.ORDER_LIST_COLUMNS = ORDER_LIST_COLUMNS;
