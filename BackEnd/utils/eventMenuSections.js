// Event Menu sections in their one canonical display order, shared by the
// Event Menu PDF (utils/pdfGenerators.js) and the Event Email body
// (Routes/event.js). Mirrors FrontEnd/MessManagement/src/utils/
// eventMenuSections.js — keep the classifier rules in sync:
//
//   1. Sweets            (top, centered)
//   2. Non-Veg | Veg     (middle row, side by side)
//   3. Common Items      (centered)
//   4. Desserts          (bottom, centered)
//
// An item's section comes from its stored `type` inside the meal_details
// JSON, with diet_type/category/item_type read as legacy fallbacks.
// Unknown or missing types fall through to Common, so historical rows
// render unchanged. Sweets/Desserts are checked before Veg.

const EVENT_MENU_SECTIONS = [
  { key: 'sweets', type: 'Sweets', label: 'Sweets', color: '#b45309', bg: '#fffbeb', centered: true },
  { key: 'non_veg', type: 'Non-Veg', label: 'Non-Veg', color: '#b91c1c', bg: '#fef2f2', side: 'left' },
  { key: 'veg', type: 'Veg', label: 'Veg', color: '#15803d', bg: '#f0fdf4', side: 'right' },
  { key: 'common', type: 'Common', label: 'Common Items', color: '#0f4c6c', bg: '#f0f9ff', centered: true },
  { key: 'desserts', type: 'Desserts', label: 'Desserts', color: '#7c3aed', bg: '#f5f3ff', centered: true },
];

const EVENT_MENU_SECTION_KEYS = EVENT_MENU_SECTIONS.map((s) => s.key);

// Standard meal types in their usual display order. Custom meal types
// (added from Add Event, stored in the meal_types table) sort after
// these, preserving their stored relative order.
const STANDARD_MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Beverages'];

// Stable sort: known types first in STANDARD_MEAL_TYPES order, then any
// custom/unknown meal types in their original relative order. Unknown
// names are never dropped.
const sortMealsByTypeOrder = (meals) => {
  const rank = (meal) => {
    const idx = STANDARD_MEAL_TYPES.findIndex(
      (t) => t.toLowerCase() === String(meal?.mealType || '').trim().toLowerCase()
    );
    return idx === -1 ? STANDARD_MEAL_TYPES.length : idx;
  };
  return [...(Array.isArray(meals) ? meals : [])].sort((a, b) => rank(a) - rank(b));
};

const classifyEventItemSection = (item) => {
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

const groupMealItemsBySection = (items) => {
  const groups = Object.fromEntries(EVENT_MENU_SECTION_KEYS.map((k) => [k, []]));
  (Array.isArray(items) ? items : []).forEach((item) => {
    groups[classifyEventItemSection(item)].push(item);
  });
  return groups;
};

// '13:30' / '13:30:00' -> '1:30 PM'; anything else is returned trimmed
// as-is (same rule the EventDetail screen and the PDF have always used).
const formatEventMealTime = (rawTime) => {
  const raw = String(rawTime || '').trim();
  if (!raw) return '';
  const m = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return raw;
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${suffix}`;
};

// Plain-text menu (Line sections in canonical order) for the Event Email
// body. Accepts meal_details as an array or a JSON string (MySQL JSON
// columns may come back either way); malformed input yields ''.
const formatEventMenuText = (mealDetails) => {
  let meals = [];
  try {
    meals = typeof mealDetails === 'string' ? JSON.parse(mealDetails) : mealDetails || [];
  } catch {
    meals = [];
  }
  const lines = [];
  sortMealsByTypeOrder(Array.isArray(meals) ? meals : [])
    .filter((m) => Array.isArray(m?.items) && m.items.length > 0)
    .forEach((meal) => {
      const time = formatEventMealTime(meal.meal_time);
      lines.push(time ? `${meal.mealType || 'Meal'} | ${time}` : String(meal.mealType || 'Meal'));
      const groups = groupMealItemsBySection(meal.items);
      EVENT_MENU_SECTIONS.forEach((section) => {
        const items = groups[section.key];
        if (!items.length) return;
        lines.push(`${section.label}:`);
        items.forEach((item) => {
          const qty = String(item?.quantity || '').trim();
          lines.push(`  - ${item?.name || '-'}${qty ? ` (${qty})` : ''}`);
        });
      });
      lines.push('');
    });
  return lines.join('\n').trim();
};

module.exports = {
  EVENT_MENU_SECTIONS,
  EVENT_MENU_SECTION_KEYS,
  STANDARD_MEAL_TYPES,
  classifyEventItemSection,
  groupMealItemsBySection,
  formatEventMealTime,
  formatEventMenuText,
  sortMealsByTypeOrder,
};
