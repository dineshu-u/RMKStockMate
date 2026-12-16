const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  validateSelectQuery,
  normalizeRoute,
  isValidDateString,
} = require('../utils/agentValidation');
const { safeSerializeToolResult } = require('../Routes/Agent');

test('validateSelectQuery accepts a plain SELECT', () => {
  const res = validateSelectQuery('SELECT item, quantity FROM current ORDER BY item');
  assert.equal(res.ok, true);
  assert.equal(res.sql, 'SELECT item, quantity FROM current ORDER BY item');
});

test('validateSelectQuery accepts one trailing semicolon and SELECT ... WHERE with a string literal', () => {
  const res = validateSelectQuery("  select item from category where category = 'Veg';  ");
  assert.equal(res.ok, true);
  assert.equal(res.sql, "select item from category where category = 'Veg'");
});

test('validateSelectQuery rejects writes and DDL', () => {
  for (const sql of [
    'INSERT INTO current (item) VALUES (1)',
    'UPDATE current SET quantity = 0',
    'DELETE FROM current',
    'DROP TABLE current',
    'ALTER TABLE current ADD COLUMN x INT',
    'TRUNCATE TABLE current',
    'REPLACE INTO current VALUES (1)',
  ]) {
    const res = validateSelectQuery(sql);
    assert.equal(res.ok, false, sql);
  }
});

test('validateSelectQuery rejects multiple statements', () => {
  const res = validateSelectQuery('SELECT 1; SELECT 2');
  assert.equal(res.ok, false);
  assert.match(res.error, /single SELECT/i);
});

test('validateSelectQuery rejects forbidden keywords hidden inside a SELECT and comments', () => {
  assert.equal(validateSelectQuery('SELECT * FROM current INTO OUTFILE "/tmp/x"').ok, false);
  assert.equal(validateSelectQuery('SELECT 1 -- harmless').ok, false);
  assert.equal(validateSelectQuery('SELECT /*x*/ 1').ok, false);
  assert.equal(validateSelectQuery('').ok, false);
  assert.equal(validateSelectQuery(123).ok, false);
});

test('normalizeRoute maps known routes and stock aliases', () => {
  assert.equal(normalizeRoute('/dashboard/reports/item-wise'), '/dashboard/reports/item-wise');
  assert.equal(normalizeRoute('/dashboard/stocks'), '/dashboard/stocks');
  assert.equal(normalizeRoute('/dashboard/available'), '/dashboard/available');
  assert.equal(normalizeRoute('dashboard/attendance'), '/dashboard/attendance');
  assert.equal(normalizeRoute('/dashboard/attendance/'), '/dashboard/attendance');
});

test('normalizeRoute rejects unknown/external routes', () => {
  assert.equal(normalizeRoute('/dashboard/does-not-exist'), null);
  assert.equal(normalizeRoute('https://evil.example.com/phish'), null);
  assert.equal(normalizeRoute(''), null);
  assert.equal(normalizeRoute(null), null);
});

test('isValidDateString is strict about YYYY-MM-DD', () => {
  assert.equal(isValidDateString('2026-02-29'), false); // 2026 is not a leap year
  assert.equal(isValidDateString('2024-02-29'), true);
  assert.equal(isValidDateString('15-03-2026'), false);
  assert.equal(isValidDateString('2026-3-5'), false);
});

test('safeSerializeToolResult trims oversized arrays without breaking JSON', () => {
  const bigItems = Array.from({ length: 200 }, (_, i) => ({
    item: `ITEM_${i}`,
    quantity: i,
    category: 'VEGETABLES',
  }));
  const serialized = safeSerializeToolResult({ totalCount: 200, items: bigItems }, 800);
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.truncated, true);
  assert.equal(parsed.totalCount, 200);
  assert.ok(parsed.shownCount < 200);
  assert.ok(serialized.length <= 800);
});
