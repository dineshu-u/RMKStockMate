// Meal-type catalogue helpers (meal_types lookup table, migration 010).
//
// The app historically hard-coded ['Breakfast', 'Lunch', 'Dinner',
// 'Snacks', 'Beverages'] in both the Add Event form and server
// validation. Custom types are now stored in MySQL and loaded from
// GET /event/meal-types; these defaults are the seed set (in display
// order) and the fallback when the catalogue cannot be loaded.

const DEFAULT_MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages'];

const MAX_MEAL_TYPE_LENGTH = 100; // meal_types.name VARCHAR(100)

// Trim + collapse internal whitespace, matching the event-item rules.
const normalizeMealTypeName = (raw) => String(raw ?? '').replace(/\s+/g, ' ').trim();

// Returns { valid: true, name } or { valid: false, message }.
const validateMealTypeInput = (body) => {
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const name = normalizeMealTypeName(payload.name);
  if (!name) {
    return { valid: false, message: 'name is required.' };
  }
  if (name.length > MAX_MEAL_TYPE_LENGTH) {
    return {
      valid: false,
      message: `name must be ${MAX_MEAL_TYPE_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, name };
};

module.exports = {
  DEFAULT_MEAL_TYPES,
  MAX_MEAL_TYPE_LENGTH,
  normalizeMealTypeName,
  validateMealTypeInput,
};
