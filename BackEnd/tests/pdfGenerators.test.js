const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  generateItemComparisonPDF,
  generateMonthlyLedgerPDF,
  generateCategorySummaryPDF,
  generateCategoryComparisonPDF,
  generateMonthlyMatrixComparisonPDF,
  generateAttendancePDF,
  generateAllExpensesPDF,
  generateWeeklyExpensePDF,
  generateOrderSheetPDF,
  generateOtherOrderPDF,
} = require('../utils/pdfGenerators');

const period = (rmk, rmd, rmkcet, school, issued) => ({
  RMK_quantity: rmk,
  RMD_quantity: rmd,
  RMKCET_quantity: rmkcet,
  RMKSCHOOL_quantity: school,
  Issued_quantity: issued,
});

const baseItem = {
  item: 'CHICKEN',
  period1: period(10, 20, 30, 40, 100),
  period2: period(15, 25, 35, 55, 130),
  difference: {},
};

const monthlyItem = {
  ...baseItem,
  monthly: [
    {
      comparisonIndex: 1,
      period1: { monthName: 'November', year: 2026, ...period(1, 2, 3, 4, 10) },
      period2: { monthName: 'December', year: 2026, ...period(2, 3, 4, 6, 15) },
      difference: {
        RMK_quantity: 1, RMD_quantity: 1, RMKCET_quantity: 1,
        RMKSCHOOL_quantity: 2, Issued_quantity: 5,
      },
    },
  ],
};

const dailyItem = {
  ...baseItem,
  daily: {
    period1: [{ date: '2026-11-01', ...period(1, 1, 1, 2, 5) }],
    period2: [{ date: '2026-12-01', ...period(2, 2, 2, 3, 9) }],
  },
};

const DATES = ['2026-11-01', '2026-11-30', '2026-12-01', '2026-12-15'];

test('generateItemComparisonPDF produces a valid PDF for summary/monthly/daily', async () => {
  const summary = await generateItemComparisonPDF([baseItem], ...DATES, false, false, false);
  const monthly = await generateItemComparisonPDF([monthlyItem], ...DATES, true, false, false);
  const daily = await generateItemComparisonPDF([dailyItem], ...DATES, false, true, false);
  for (const buf of [summary, monthly, daily]) {
    assert.equal(buf.slice(0, 5).toString(), '%PDF-');
    assert.ok(buf.length > 1000);
  }
});

test('generateItemComparisonPDF produces valid residential (Schools-only) PDFs for all modes', async () => {
  const summary = await generateItemComparisonPDF([baseItem], ...DATES, false, false, true);
  const monthly = await generateItemComparisonPDF([monthlyItem], ...DATES, true, false, true);
  const daily = await generateItemComparisonPDF([dailyItem], ...DATES, false, true, true);
  for (const buf of [summary, monthly, daily]) {
    assert.equal(buf.slice(0, 5).toString(), '%PDF-');
    assert.ok(buf.length > 1000);
  }
  // Options-object form is also accepted.
  const viaOptions = await generateItemComparisonPDF([baseItem], ...DATES, { residentialOnly: true });
  assert.equal(viaOptions.slice(0, 5).toString(), '%PDF-');
});

test('residential variants of the other report generators produce valid PDFs', async () => {
  const ledger = await generateMonthlyLedgerPDF(
    [{ item: 'CHICKEN', RMK: 10, RMD: 5, RMKCET: 3, RMKSCHOOL: 7, unitPrice: 120, purchaseQuantity: 20, purchaseAmount: 2400, openingStock: 0, adjustedOpeningStock: 0 }],
    '2026-11-01',
    '2026-11-30',
    true
  );
  const categorySummary = await generateCategorySummaryPDF(
    [{ category: 'MEAT', purchase_amount: 1000, RMK_amount: 100, RMD_amount: 100, RMKCET_amount: 100, RMKSCHOOL_amount: 840, total_amount: 2140 }],
    '2026-11-01',
    '2026-11-30',
    true
  );
  const categoryComparison = await generateCategoryComparisonPDF(
    [{ category_name: 'MEAT', period1_quantity: 40, period1_amount: 4800, period2_quantity: 55, period2_amount: 6600 }],
    'Period 1 (2026-11-01 to 2026-11-30)',
    'Period 2 (2026-12-01 to 2026-12-15)',
    true
  );
  const matrixPeriods = await generateMonthlyMatrixComparisonPDF(
    [{ item_name: 'CHICKEN', item_category: 'MEAT', period1_quantity: 40, period1_amount: 4800, period2_quantity: 55, period2_amount: 6600 }],
    [],
    { type: 'periods', period1: 'Period 1 (2026-11-01 to 2026-11-30)', period2: 'Period 2 (2026-12-01 to 2026-12-15)' },
    true
  );
  const matrixMonths = await generateMonthlyMatrixComparisonPDF(
    [{ category_name: 'MEAT', November_quantity: 40, November_amount: 4800, December_quantity: 55, December_amount: 6600 }],
    ['November', 'December'],
    { type: 'months', from: '2026-11-01', to: '2026-12-31' },
    true
  );
  const attendance = await generateAttendancePDF(
    { date: '2026-12-16', institutions: [{ id: 4, name: 'RMK H/School', categories: [{ id: 1, name: 'Students', headcount: 500 }], total: 500, complete: true }], categoryTotals: [{ id: 1, name: 'Students', total: 500, missingCount: 0 }], grandTotal: 500, complete: true, recordedPairs: 1 },
    { reportType: 'daily', date: '2026-12-16', residentialOnly: true }
  );
  for (const buf of [ledger, categorySummary, categoryComparison, matrixPeriods, matrixMonths, attendance]) {
    assert.equal(buf.slice(0, 5).toString(), '%PDF-');
    assert.ok(buf.length > 1000);
  }
});

test('generateEventMenuPDF produces a valid PDF with 1-, 2-, 3-column and empty meals', async () => {
  const { generateEventMenuPDF } = require('../utils/pdfGenerators');
  const buf = await generateEventMenuPDF({
    event_name: 'ANNUAL DAY',
    institution: 'RMKEC',
    event_date: '2026-12-20',
    day: 'Sunday',
    no_of_people: '1200',
    meal_details: [
      { mealType: 'Breakfast', items: [{ name: 'Idli', quantity: '1200 nos', type: 'Veg' }] },
      { mealType: 'Lunch', items: [{ name: 'Chicken Biryani', quantity: '50 kg', type: 'Non-Veg' }, { name: 'Veg Pulao', quantity: '40 kg', type: 'Veg' }] },
      { mealType: 'Dinner', items: [{ name: 'Mutton Gravy', quantity: '20 kg', type: 'Non-Veg' }, { name: 'Water Bottle', quantity: '1200 nos', type: 'Common' }, { name: 'Paneer Curry', quantity: '25 kg', type: 'Veg' }] },
      { mealType: 'Snacks', items: [] },
    ],
  });
  assert.ok(Buffer.isBuffer(buf) && buf.length > 500);
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
});

const weeklyExpenseRows = (count) =>
  ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']
    .map((date, i) => ({ date, count: count ? 1000 * (i + 1) : 0 }));

const expenseCategories = [
  { name: 'RICE', value: 7000 },
  { name: 'VEGETABLES', value: 2000 },
  { name: 'MEAT', value: 900 },
  { name: 'OIL', value: 60 },
  { name: 'SPICE', value: 30 },
  { name: 'SALT', value: 10 },
];

function assertSinglePagePDF(buf) {
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
  assert.ok(buf.length > 1000);
  assert.match(buf.toString('latin1'), /\/Count 1\b/);
}

test('generateAllExpensesPDF produces a valid single-page PDF for normal data', async () => {
  const buf = await generateAllExpensesPDF({
    today: expenseCategories.slice(0, 2),
    monthly: expenseCategories,
    weekly: weeklyExpenseRows(true),
  });
  assertSinglePagePDF(buf);
});

test('generateAllExpensesPDF handles Rs. 0 / empty / NaN data cleanly', async () => {
  const empty = await generateAllExpensesPDF({
    today: [],
    monthly: [],
    weekly: weeklyExpenseRows(false),
  });
  const noData = await generateAllExpensesPDF({});
  const nanData = await generateAllExpensesPDF({
    today: [{ name: 'BROKEN', value: NaN }, { name: 'INFINITE', value: Infinity }],
    monthly: [{ name: null, value: 'not-a-number' }],
    weekly: [{ date: '2026-12-16', count: NaN }, { count: undefined }],
  });
  for (const buf of [empty, noData, nanData]) assertSinglePagePDF(buf);
});

test('generateWeeklyExpensePDF produces a valid single-page PDF for normal data', async () => {
  const buf = await generateWeeklyExpensePDF({
    weekly: weeklyExpenseRows(true),
    weeklyCategories: expenseCategories,
  });
  assertSinglePagePDF(buf);
});

test('generateWeeklyExpensePDF handles Rs. 0 / empty / NaN data cleanly', async () => {
  const empty = await generateWeeklyExpensePDF({
    weekly: weeklyExpenseRows(false),
    weeklyCategories: [],
  });
  const noData = await generateWeeklyExpensePDF({});
  const nanData = await generateWeeklyExpensePDF({
    weekly: [{ date: null, count: Infinity }],
    weeklyCategories: [{ name: 'BROKEN', value: NaN }],
  });
  for (const buf of [empty, noData, nanData]) assertSinglePagePDF(buf);
});

test('generateOrderSheetPDF produces valid purchase PDFs and guards NaN/bad data', async () => {
  const purchase = await generateOrderSheetPDF({
    sheet: { list_type: 'purchase', order_date: '2026-12-27', required_date: '2027-01-02' },
    entries: [
      { item_name: 'TURMERIC POWDER', category: 'POOJA ITEMS', unit: 'kg', quantities: { rmk: 50, sdpc: 2.5 }, row_total: 9999 },
      { item_name: 'BROKEN ROW', category: 'POOJA ITEMS', quantities: { rmk: 'abc', rmd: NaN }, row_total: undefined },
      { item_name: 'TOOR DAL', category: 'DAL & SPICES', unit: 'kg', quantities: '{"rmk":1000}' },
    ],
  });
  const soap = await generateOrderSheetPDF({
    sheet: { list_type: 'soap', order_date: '2026-12-06' },
    entries: [{ item_name: 'KITCHEN COOK', quantities: { rmk: 55, directOther: 3 } }],
  });
  const empty = await generateOrderSheetPDF({});
  const nanOnly = await generateOrderSheetPDF({ entries: [{ item_name: null, quantities: { rmk: Infinity } }] });
  const many = await generateOrderSheetPDF({
    sheet: { list_type: 'purchase', order_date: '2026-12-27' },
    entries: Array.from({ length: 250 }, (_, i) => ({
      item_name: `ITEM ${i + 1}`,
      category: i % 50 === 0 ? `CAT ${i}` : undefined,
      unit: 'kg',
      quantities: { rmk: i + 1 },
    })),
  });
  for (const buf of [purchase, soap, empty, nanOnly, many]) {
    assert.ok(Buffer.isBuffer(buf) && buf.length > 500, `expected a real PDF, got ${buf && buf.length}`);
    assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
  }
});

test('generateOtherOrderPDF produces valid PDFs and guards NaN/bad data', async () => {
  const normal = await generateOtherOrderPDF({
    order_date: '2026-12-27',
    required_date: '2027-01-02',
    items: [
      { item_name: 'TURMERIC POWDER', quantity: 50, unit: 'kg' },
      { item_name: 'BROKEN ROW', quantity: NaN, unit: 'pcs' },
      { item_name: 'TOOR DAL', quantity: Infinity, unit: undefined },
      { item_name: 'MUSTARD', quantity: 0, unit: 'g' },
    ],
  });
  const empty = await generateOtherOrderPDF({});
  const noDate = await generateOtherOrderPDF({ items: [{ item_name: 'X', quantity: 5 }] });
  for (const buf of [normal, empty, noDate]) {
    assert.ok(Buffer.isBuffer(buf) && buf.length > 500, `expected a real PDF, got ${buf && buf.length}`);
    assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
  }
});

test('generateVendorListPDF produces valid PDFs for populated and empty lists', async () => {
  const { generateVendorListPDF } = require('../utils/pdfGenerators');
  const populated = await generateVendorListPDF([
    { name: 'Fresh Foods', address: 'Chennai', license_no: 'FSSAI-123', validity: '01-01-2026 to 31-12-2026' },
  ]);
  const empty = await generateVendorListPDF([]);
  for (const buf of [populated, empty]) {
    assert.ok(Buffer.isBuffer(buf) && buf.length > 500);
    assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
  }
});
