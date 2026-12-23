const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_MEAL_TYPES,
  validateMealTypeInput,
  normalizeMealTypeName,
} = require('../utils/mealTypes');
const { validateEventPayload } = require('../utils/eventValidation');
const { sortMealsByTypeOrder, formatEventMenuText } = require('../utils/eventMenuSections');

test('default meal types preserve current display order', () => {
  assert.deepEqual(DEFAULT_MEAL_TYPES, ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages']);
});

test('validateMealTypeInput trims, collapses whitespace and bounds length', () => {
  assert.deepEqual(validateMealTypeInput({ name: '  High   Tea ' }), {
    valid: true,
    name: 'High Tea',
  });
  assert.equal(validateMealTypeInput({ name: '' }).valid, false);
  assert.equal(validateMealTypeInput({}).valid, false);
  assert.equal(validateMealTypeInput(null).valid, false);
  assert.equal(validateMealTypeInput({ name: 'x'.repeat(101) }).valid, false);
  assert.equal(validateMealTypeInput({ name: 'x'.repeat(100) }).valid, true);
  assert.equal(normalizeMealTypeName('  A  B '), 'A B');
});

test('event payload validation accepts custom meal types (no hardcoded allow-list)', () => {
  const payloadWith = (mealType) => ({
    event_name: 'Annual Day',
    institution: 'RMK',
    event_date: '2026-12-20',
    no_of_people: '500',
    meal_details: [
      { mealType, items: [{ name: 'Soup', quantity: '5', type: 'Veg' }] },
    ],
  });
  assert.equal(validateEventPayload(payloadWith('High Tea')).valid, true);
  assert.equal(validateEventPayload(payloadWith('Evening Snacks')).valid, true);
  assert.equal(validateEventPayload(payloadWith('Breakfast')).valid, true);
  assert.equal(validateEventPayload(payloadWith('')).valid, false);
  assert.equal(validateEventPayload(payloadWith('   ')).valid, false);
  assert.equal(validateEventPayload(payloadWith('x'.repeat(101))).valid, false);
});

test('sortMealsByTypeOrder puts standards first in usual order, customs after (stable)', () => {
  const meals = [
    { mealType: 'High Tea', items: [{}] },
    { mealType: 'Dinner', items: [{}] },
    { mealType: 'Breakfast', items: [{}] },
    { mealType: 'Evening Snacks', items: [{}] },
    { mealType: 'Lunch', items: [{}] },
  ];
  assert.deepEqual(
    sortMealsByTypeOrder(meals).map((m) => m.mealType),
    ['Breakfast', 'Lunch', 'Dinner', 'High Tea', 'Evening Snacks']
  );
  // Unknown types are never dropped.
  assert.equal(sortMealsByTypeOrder(meals).length, meals.length);
});

test('email menu text lists custom meal types after the standards', () => {
  const text = formatEventMenuText([
    { mealType: 'High Tea', items: [{ name: 'Cookies', quantity: '2 kg', type: 'Sweets' }] },
    { mealType: 'Lunch', items: [{ name: 'Rice', quantity: '5 kg', type: 'Common' }] },
  ]);
  assert.ok(text.indexOf('Lunch') < text.indexOf('High Tea'), text);
  assert.match(text, /Cookies \(2 kg\)/);
});
