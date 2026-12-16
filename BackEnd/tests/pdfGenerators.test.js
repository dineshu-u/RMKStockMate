const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateItemComparisonPDF } = require('../utils/pdfGenerators');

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
