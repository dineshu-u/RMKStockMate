const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  EVENT_MENU_SECTIONS,
  classifyEventItemSection,
  groupMealItemsBySection,
  formatEventMealTime,
  formatEventMenuText,
} = require('../utils/eventMenuSections');
const { validateEventPayload } = require('../utils/eventValidation');
const { validateEventItemInput, normalizeDietType, DIET_TYPES } = require('../utils/eventItems');

test('canonical section order is Sweets, Non-Veg, Veg, Common Items, Desserts', () => {
  assert.deepEqual(
    EVENT_MENU_SECTIONS.map((s) => s.label),
    ['Sweets', 'Non-Veg', 'Veg', 'Common Items', 'Desserts']
  );
});

test('classifyEventItemSection maps stored types (incl. legacy spellings) to sections', () => {
  assert.equal(classifyEventItemSection({ type: 'Sweets' }), 'sweets');
  assert.equal(classifyEventItemSection({ type: 'sweet' }), 'sweets');
  assert.equal(classifyEventItemSection({ type: 'Desserts' }), 'desserts');
  assert.equal(classifyEventItemSection({ type: 'Ice Cream' }), 'desserts');
  assert.equal(classifyEventItemSection({ type: 'Non-Veg' }), 'non_veg');
  assert.equal(classifyEventItemSection({ type: 'non_veg' }), 'non_veg');
  assert.equal(classifyEventItemSection({ type: 'Veg' }), 'veg');
  assert.equal(classifyEventItemSection({ type: 'Common' }), 'common');
  // Legacy fallbacks and unknown/missing values stay Common (back-compat).
  assert.equal(classifyEventItemSection({ diet_type: 'veg' }), 'veg');
  assert.equal(classifyEventItemSection({ diet_type: 'non_veg' }), 'non_veg');
  assert.equal(classifyEventItemSection({}), 'common');
  assert.equal(classifyEventItemSection({ type: 'Something Else' }), 'common');
  assert.equal(classifyEventItemSection(null), 'common');
});

test('groupMealItemsBySection groups in canonical order regardless of stored order', () => {
  const groups = groupMealItemsBySection([
    { name: 'Ice Cream', type: 'Desserts' },
    { name: 'Chicken Curry', type: 'Non-Veg' },
    { name: 'Gulab Jamun', type: 'Sweets' },
    { name: 'Rice', type: 'Common' },
    { name: 'Dal', type: 'Veg' },
    { name: 'More Rice', type: 'Common' },
  ]);
  assert.deepEqual(groups.sweets.map((i) => i.name), ['Gulab Jamun']);
  assert.deepEqual(groups.non_veg.map((i) => i.name), ['Chicken Curry']);
  assert.deepEqual(groups.veg.map((i) => i.name), ['Dal']);
  assert.deepEqual(groups.common.map((i) => i.name), ['Rice', 'More Rice']);
  assert.deepEqual(groups.desserts.map((i) => i.name), ['Ice Cream']);
});

test('formatEventMenuText lists sections in canonical order with meal time', () => {
  const text = formatEventMenuText([
    {
      mealType: 'Lunch',
      meal_time: '13:30',
      items: [
        { name: 'Ice Cream', quantity: '200 nos', type: 'Desserts' },
        { name: 'Gulab Jamun', quantity: '5 kg', type: 'Sweets' },
        { name: 'Chicken Curry', quantity: '10 kg', type: 'Non-Veg' },
        { name: 'Dal', quantity: '8 kg', type: 'Veg' },
        { name: 'Rice', quantity: '20 kg', type: 'Common' },
      ],
    },
  ]);
  assert.match(text, /Lunch \| 1:30 PM/);
  const order = ['Sweets:', 'Non-Veg:', 'Veg:', 'Common Items:', 'Desserts:'].map((h) => text.indexOf(h));
  assert.ok(order.every((idx) => idx >= 0), text);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(text, /Gulab Jamun \(5 kg\)/);
  // JSON-string input (MySQL) and malformed input are tolerated.
  assert.match(formatEventMenuText(JSON.stringify([{ mealType: 'Dinner', items: [{ name: 'Soup', type: 'Common' }] }])), /Soup/);
  assert.equal(formatEventMenuText('not json'), '');
  assert.equal(formatEventMealTime('09:05'), '9:05 AM');
  assert.equal(formatEventMealTime(''), '');
});

test('event validation accepts Sweets/Desserts and still accepts legacy types', () => {
  const base = {
    event_name: 'Annual Day',
    institution: 'RMK',
    event_date: '2026-12-20',
    no_of_people: '500',
  };
  const withTypes = (types) => ({
    ...base,
    meal_details: [
      {
        mealType: 'Lunch',
        items: types.map((type, i) => ({ name: `Item ${i}`, quantity: '5', type })),
      },
    ],
  });
  assert.equal(validateEventPayload(withTypes(['Sweets', 'Non-Veg', 'Veg', 'Common', 'Desserts'])).valid, true);
  assert.equal(validateEventPayload(withTypes(['Veg', 'Non-Veg', 'Common'])).valid, true);
  assert.equal(validateEventPayload(withTypes(['Brunch'])).valid, false);
});

test('event item validation accepts all five diet_type values and defaults to common', () => {
  assert.deepEqual(DIET_TYPES, ['sweet', 'non_veg', 'veg', 'common', 'dessert']);
  for (const diet_type of DIET_TYPES) {
    const result = validateEventItemInput({ name: 'Sample', diet_type });
    assert.equal(result.valid, true, diet_type);
    assert.equal(result.diet_type, diet_type);
  }
  // Omitted -> common (older clients), legacy spellings normalize.
  assert.equal(validateEventItemInput({ name: 'Sample' }).diet_type, 'common');
  assert.equal(validateEventItemInput({ name: 'Sample', diet_type: 'Sweets' }).diet_type, 'sweet');
  assert.equal(validateEventItemInput({ name: 'Sample', diet_type: 'non-veg' }).diet_type, 'non_veg');
  assert.equal(normalizeDietType('desserts'), 'dessert');
  assert.equal(normalizeDietType('bogus'), null);
  assert.equal(validateEventItemInput({ name: 'Sample', diet_type: 'bogus' }).valid, false);
});

test('event payload validation checks diet_type only when provided', () => {
  const base = {
    event_name: 'Annual Day',
    institution: 'RMK',
    event_date: '2026-12-20',
    no_of_people: '500',
  };
  const withItem = (extra) => ({
    ...base,
    meal_details: [
      { mealType: 'Lunch', items: [{ name: 'Gulab Jamun', quantity: '5', type: 'Sweets', ...extra }] },
    ],
  });
  assert.equal(validateEventPayload(withItem({ diet_type: 'sweet' })).valid, true);
  assert.equal(validateEventPayload(withItem({})).valid, true);
  assert.equal(validateEventPayload(withItem({ diet_type: 'bogus' })).valid, false);
});

test('generateEventMenuPDF still produces a valid PDF with Sweets/Desserts sections', async () => {
  const { generateEventMenuPDF } = require('../utils/pdfGenerators');
  const buf = await generateEventMenuPDF({
    event_name: 'ANNUAL DAY',
    institution: 'RMK',
    event_date: '2026-12-20',
    day: 'Sunday',
    no_of_people: '1200',
    meal_details: [
      {
        mealType: 'Lunch',
        meal_time: '13:30',
        items: [
          { name: 'Gulab Jamun', quantity: '5 kg', type: 'Sweets' },
          { name: 'Chicken Biryani', quantity: '50 kg', type: 'Non-Veg' },
          { name: 'Veg Pulao', quantity: '40 kg', type: 'Veg' },
          { name: 'Water Bottle', quantity: '1200 nos', type: 'Common' },
          { name: 'Ice Cream', quantity: '1200 nos', type: 'Desserts' },
        ],
      },
    ],
  });
  assert.ok(Buffer.isBuffer(buf) && buf.length > 500);
  assert.equal(buf.slice(0, 5).toString('ascii'), '%PDF-');
});
