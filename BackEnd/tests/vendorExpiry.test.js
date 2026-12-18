const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseValidityExpiryDate,
  parseExpiryWindow,
  getExpiringVendors,
} = require('../utils/vendorExpiry');

const fmt = (d) => (d ? d.toISOString().slice(0, 10) : null);

test('parseValidityExpiryDate reads the END date of every stored format', () => {
  assert.equal(fmt(parseValidityExpiryDate('2021-12-10 to 2026-07-18')), '2026-07-18');
  assert.equal(fmt(parseValidityExpiryDate('19-12-2025 to 25-12-2026')), '2026-12-25');
  assert.equal(fmt(parseValidityExpiryDate('19.12.2025 to 26.12.2026')), '2026-12-26');
  assert.equal(fmt(parseValidityExpiryDate('2025/02/22 TO 2030/02/27')), '2030-02-27');
});

test('parseValidityExpiryDate rejects empty/impossible values without throwing', () => {
  assert.equal(parseValidityExpiryDate(''), null);
  assert.equal(parseValidityExpiryDate(null), null);
  assert.equal(parseValidityExpiryDate('no dates here'), null);
  assert.equal(parseValidityExpiryDate('2026-01-01 to 2026-02-30'), null);
  assert.equal(parseValidityExpiryDate('2026-01-01 to 2026-13-01'), null);
});

test('parseExpiryWindow defaults to 3 and rejects out-of-range values', () => {
  assert.equal(parseExpiryWindow(undefined), 3);
  assert.equal(parseExpiryWindow(''), 3);
  assert.equal(parseExpiryWindow('7'), 7);
  assert.equal(parseExpiryWindow('0'), 0);
  assert.equal(parseExpiryWindow('-1'), null);
  assert.equal(parseExpiryWindow('91'), null);
  assert.equal(parseExpiryWindow('abc'), null);
  assert.equal(parseExpiryWindow('2.5'), null);
});

test('getExpiringVendors includes expired + within-window, ordered oldest first', () => {
  const today = new Date(2026, 11, 16); // 16 Dec 2026 (local)
  const vendors = [
    { id: 1, name: 'Soon Vendor', validity: '2026-01-01 to 2026-12-18' },
    { id: 2, name: 'Old Expired', validity: '2020-01-01 to 2026-12-10' },
    { id: 3, name: 'Valid Vendor', validity: '2026-01-01 to 2027-06-30' },
    { id: 4, name: 'Recent Expired', validity: '2026-01-01 to 2026-12-15' },
    { id: 5, name: 'Today Vendor', validity: '2026-01-01 to 2026-12-16' },
    { id: 6, name: 'Broken Vendor', validity: 'not-a-date' },
    { id: 7, name: 'Boundary Vendor', validity: '2026-01-01 to 2026-12-19' },
    { id: 8, name: 'Just Outside', validity: '2026-01-01 to 2026-12-20' },
  ];

  const result = getExpiringVendors(vendors, 3, today);
  assert.deepEqual(
    result.map((v) => [v.name, v.status, v.daysRemaining]),
    [
      ['Old Expired', 'expired', -6],
      ['Recent Expired', 'expired', -1],
      ['Today Vendor', 'expiring_soon', 0],
      ['Soon Vendor', 'expiring_soon', 2],
      ['Boundary Vendor', 'expiring_soon', 3],
    ]
  );
  assert.equal(result[0].expiryDate, '2026-12-10');
});

test('getExpiringVendors honours a custom window', () => {
  const today = new Date(2026, 11, 16);
  const vendors = [{ id: 1, name: 'Soon', validity: '2026-01-01 to 2026-12-26' }];
  assert.deepEqual(getExpiringVendors(vendors, 3, today), []);
  assert.equal(getExpiringVendors(vendors, 10, today)[0].daysRemaining, 10);
});
