// Event Menu sections in their one canonical display order, used by the
// Add Event form, the View/Print Event Menu and (mirrored in
// BackEnd/utils/eventMenuSections.js) the emailed PDF:
//
//   1. Sweets            (top, centered)
//   2. Non-Veg | Veg     (middle row, side by side)
//   3. Common Items      (centered)
//   4. Desserts          (bottom, centered)
//
// An item's section comes from its stored `type` inside the meal_details
// JSON (legacy rows may carry diet_type/category/item_type instead, which
// are read as fallbacks exactly as the old screens did). Unknown or
// missing types fall through to Common, so historical rows render
// unchanged. Sweets/Desserts are checked before Veg so a "Sweets" or
// "Desserts" type can never be swallowed by a Veg/Common rule.

export const EVENT_MENU_SECTIONS = [
  { key: 'sweets', type: 'Sweets', label: 'Sweets', color: '#b45309', bg: '#fffbeb', centered: true },
  { key: 'non_veg', type: 'Non-Veg', label: 'Non-Veg', color: '#b91c1c', bg: '#fef2f2', side: 'left' },
  { key: 'veg', type: 'Veg', label: 'Veg', color: '#15803d', bg: '#f0fdf4', side: 'right' },
  { key: 'common', type: 'Common', label: 'Common Items', color: '#0f4c6c', bg: '#f0f9ff', centered: true },
  { key: 'desserts', type: 'Desserts', label: 'Desserts', color: '#7c3aed', bg: '#f5f3ff', centered: true },
];

export const EVENT_MENU_SECTION_KEYS = EVENT_MENU_SECTIONS.map((s) => s.key);

// Standard meal types in their usual display order. Custom meal types
// (user-added, stored in the meal_types table) sort after these,
// preserving their stored relative order; unknown names are never
// dropped. Mirrors BackEnd/utils/eventMenuSections.js.
export const STANDARD_MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages'];

export const sortMealsByTypeOrder = (meals) => {
  const rank = (meal) => {
    const idx = STANDARD_MEAL_TYPES.findIndex(
      (t) => t.toLowerCase() === String(meal?.mealType || '').trim().toLowerCase()
    );
    return idx === -1 ? STANDARD_MEAL_TYPES.length : idx;
  };
  return [...(Array.isArray(meals) ? meals : [])].sort((a, b) => rank(a) - rank(b));
};

// Section key for one meal item (see header comment for the rules).
export const classifyEventItemSection = (item) => {
  const raw = String(item?.diet_type || item?.category || item?.type || item?.item_type || 'common')
    .trim()
    .toLowerCase();
  if (raw.includes('sweet')) return 'sweets';
  if (raw.includes('dessert') || raw.includes('ice cream') || raw.includes('icecream')) return 'desserts';
  if (
    raw.includes('non-veg') ||
    raw.includes('non_veg') ||
    raw.includes('non veg') ||
    raw.includes('nonveg')
  ) {
    return 'non_veg';
  }
  if (raw === 'veg' || (raw.includes('veg') && !raw.includes('non'))) return 'veg';
  return 'common';
};

// Canonical stored `type` value for a section key (e.g. for Add Event
// edit hydration and per-section "add item" presets).
export const eventSectionTypeForKey = (key) =>
  EVENT_MENU_SECTIONS.find((s) => s.key === key)?.type || 'Common';

// Groups one meal's items by section key, preserving the stored order
// inside each section. Every key is always present (possibly empty).
export const groupMealItemsBySection = (items) => {
  const groups = Object.fromEntries(EVENT_MENU_SECTION_KEYS.map((k) => [k, []]));
  (Array.isArray(items) ? items : []).forEach((item) => {
    groups[classifyEventItemSection(item)].push(item);
  });
  return groups;
};
