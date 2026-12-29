const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  PURCHASE_ORDER_COLUMNS,
  SOAP_LIST_COLUMNS,
  parseOrderListType,
  isValidOrderDateString,
  sanitizeOrderUnit,
  normalizeQuantities,
  computeRowTotal,
  parseQuantitiesJson,
  formatOrderNumber,
} = require('../utils/orderLists');
const { DEFAULT_UNITS, PURCHASE_CATALOG_SEED, SOAP_CATALOG_SEED } = require('../utils/orderListSeed');

test('order list columns match the Excel sheet headers', () => {
  assert.deepEqual(
    PURCHASE_ORDER_COLUMNS.map((c) => c.label),
    ['RMK', 'RMD', 'RMKCET', 'RMKRS', 'RMKMATSCH', 'PATASHALA', 'RMKSCHTHVKD', 'SDPC']
  );
  assert.deepEqual(
    SOAP_LIST_COLUMNS.map((c) => c.label),
    ['RMK', 'RMD', 'RMKCET', 'SDPC', 'RMKMS', 'RMKRS', 'RMK SCHOOL', 'RMK PATASHAALA', 'DIRECT/OTHER']
  );
});

test('seed catalogs mirror RMKGROUPS-MESS-ITEMS.xlsx', () => {
  assert.equal(PURCHASE_CATALOG_SEED.length, 199);
  assert.equal(SOAP_CATALOG_SEED.length, 27);
  const categories = [...new Set(PURCHASE_CATALOG_SEED.map((i) => i.category))];
  assert.deepEqual(categories, [
    'POOJA ITEMS',
    'DAL & SPICES',
    'NUTS & ESSENCE',
    'OIL/SALT/FLOUR/SAUCES',
    'BEVERAGES',
    'OTHERS',
  ]);
  // Row 51 OMAM: blank S.No in the sheet, item #45 in DAL & SPICES.
  const omam = PURCHASE_CATALOG_SEED[44];
  assert.equal(omam.item_name, 'OMAM');
  assert.equal(omam.category, 'DAL & SPICES');
  assert.equal(omam.sort_order, 45);
  // Default units parsed from quantity suffixes in the sheet.
  const byName = new Map(PURCHASE_CATALOG_SEED.map((i) => [i.item_name, i]));
  assert.equal(byName.get('TURMERIC POWDER').default_unit, 'kg'); // 50kg
  assert.equal(byName.get('KOLAMAVU').default_unit, 'bag'); // 3bag
  assert.equal(byName.get('COMPUTER SAMBARANI').default_unit, 'pkt'); // 72pkt
  assert.equal(byName.get('AGARBATHI').default_unit, 'doz'); // 24doz
  assert.equal(byName.get('ASAFOTIDIA(POWDER)').default_unit, 'tin'); // 300tin
  assert.equal(byName.get('SCEZWAN SAUCE').default_unit, 'box'); // 1box
  assert.equal(byName.get('TOMATO SAUCE').default_unit, 'bot'); // 72bot
  assert.equal(byName.get('MATCH BOX').default_unit, 'bundle'); // 1bundle
  assert.equal(byName.get('BASMATHI RICE').default_unit, 'kg'); // blank -> kg
  // Every seeded default unit is in the units master list.
  PURCHASE_CATALOG_SEED.forEach((item) => {
    assert.ok(DEFAULT_UNITS.includes(item.default_unit), `${item.item_name} unit ${item.default_unit}`);
  });
  for (const unit of ['kg', 'bag', 'pkt', 'doz', 'tin', 'box', 'nos', 'cases', 'ltr', 'gm']) {
    assert.ok(DEFAULT_UNITS.includes(unit), `missing seed unit ${unit}`);
  }
  // Soap rows: staff names, no categories/units, sheet order preserved.
  assert.equal(SOAP_CATALOG_SEED[0].item_name, 'KITCHEN COOK');
  assert.equal(SOAP_CATALOG_SEED[13].item_name, 'PETROL BUNK');
  assert.equal(SOAP_CATALOG_SEED[23].item_name, 'SUPERVISORS');
  assert.equal(SOAP_CATALOG_SEED[26].item_name, 'Canal Workers');
  assert.ok(SOAP_CATALOG_SEED.every((i) => i.category === null && i.default_unit === null));
  // No duplicate item names within a list (unique key in the schema).
  for (const seed of [PURCHASE_CATALOG_SEED, SOAP_CATALOG_SEED]) {
    assert.equal(new Set(seed.map((i) => i.item_name)).size, seed.length);
  }
});

test('parseOrderListType accepts purchase/soap case-insensitively only', () => {
  assert.equal(parseOrderListType('purchase'), 'purchase');
  assert.equal(parseOrderListType(' SOAP '), 'soap');
  assert.equal(parseOrderListType('bogus'), null);
  assert.equal(parseOrderListType(''), null);
  assert.equal(parseOrderListType(undefined), null);
});

test('isValidOrderDateString accepts real YYYY-MM-DD dates only', () => {
  assert.equal(isValidOrderDateString('2026-12-27'), true);
  assert.equal(isValidOrderDateString('2024-02-29'), true);
  assert.equal(isValidOrderDateString('2026-02-29'), false);
  assert.equal(isValidOrderDateString('27-12-2026'), false);
  assert.equal(isValidOrderDateString('2026-13-01'), false);
  assert.equal(isValidOrderDateString('2026-12-27T00:00:00'), false);
  assert.equal(isValidOrderDateString(20261227), false);
  assert.equal(isValidOrderDateString(null), false);
});

test('sanitizeOrderUnit trims, caps at 50 and maps empty to null', () => {
  assert.equal(sanitizeOrderUnit(' kg '), 'kg');
  assert.equal(sanitizeOrderUnit(''), null);
  assert.equal(sanitizeOrderUnit(null), null);
  assert.equal(sanitizeOrderUnit('x'.repeat(80)).length, 50);
});

test('normalizeQuantities filters, drops zeros/unknown keys and totals exactly', () => {
  const result = normalizeQuantities(
    { rmk: 50, sdpc: '2.5', rmd: 0, bogus: 99, rmkschthvkd: '' },
    PURCHASE_ORDER_COLUMNS
  );
  assert.deepEqual(result, { quantities: { rmk: 50, sdpc: 2.5 }, total: 52.5 });
  assert.deepEqual(normalizeQuantities(null, PURCHASE_ORDER_COLUMNS), { quantities: {}, total: 0 });
  assert.deepEqual(normalizeQuantities({}, SOAP_LIST_COLUMNS), { quantities: {}, total: 0 });
});

test('normalizeQuantities rejects negative and non-numeric quantities per column', () => {
  assert.equal(normalizeQuantities({ rmk: -1 }, PURCHASE_ORDER_COLUMNS).error, 'Invalid quantity for RMK');
  assert.equal(normalizeQuantities({ patashalla: 'abc' }, SOAP_LIST_COLUMNS).error, 'Invalid quantity for RMK PATASHAALA');
  assert.equal(normalizeQuantities({ directOther: NaN }, SOAP_LIST_COLUMNS).error, 'Invalid quantity for DIRECT/OTHER');
});

test('normalizeQuantities handles soap columns incl. DIRECT/OTHER', () => {
  const result = normalizeQuantities({ rmk: 55, directOther: 3, patashalla: 10 }, SOAP_LIST_COLUMNS);
  assert.deepEqual(result.quantities, { rmk: 55, patashalla: 10, directOther: 3 });
  assert.equal(result.total, 68);
});

test('computeRowTotal recomputes from quantities and ignores unknown keys', () => {
  assert.equal(computeRowTotal({ rmk: 10, rmd: 2.5, bogus: 100 }, PURCHASE_ORDER_COLUMNS), 12.5);
  assert.equal(computeRowTotal({ rmk: 'x', rmd: undefined }, PURCHASE_ORDER_COLUMNS), 0);
  assert.equal(computeRowTotal(null, PURCHASE_ORDER_COLUMNS), 0);
});

test('parseQuantitiesJson is safe against corrupt stored JSON', () => {
  assert.deepEqual(parseQuantitiesJson('{"rmk":5}'), { rmk: 5 });
  assert.deepEqual(parseQuantitiesJson('not json'), {});
  assert.deepEqual(parseQuantitiesJson('[1,2]'), {});
  assert.deepEqual(parseQuantitiesJson(null), {});
  assert.deepEqual(parseQuantitiesJson({ rmk: 1 }), { rmk: 1 });
});

test('formatOrderNumber trims trailing zeros and guards NaN', () => {
  assert.equal(formatOrderNumber(50), '50');
  assert.equal(formatOrderNumber(2.5), '2.5');
  assert.equal(formatOrderNumber(0), '0');
  assert.equal(formatOrderNumber('abc'), '');
  assert.equal(formatOrderNumber(undefined), '');
});
