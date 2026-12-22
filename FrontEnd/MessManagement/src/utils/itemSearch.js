import Fuse from 'fuse.js';

// Hierarchical item search ranking shared by the Purchase, Dispatch and
// Item-wise report item dropdowns (MUI Autocomplete `filterOptions`).
//
// Ranking (case-insensitive, trimmed query), best first:
//   1. Item name exact match        name === q
//   2. Item name starts with query  name.startsWith(q)
//   3. Item name contains query     name.includes(q)
//   4. Category starts with query   category.startsWith(q)
//   5. Category contains query      category.includes(q)
//   6. Any other searchable field   (unit, description, id, ...)
//   7. Fuzzy match via Fuse.js      (typos, e.g. chiken -> CHICKEN)
// Within the same tier, results are sorted alphabetically by item name
// (fuzzy tier: by Fuse score, then name). An empty query returns every
// option sorted alphabetically by name. Accurate item-name matches (tiers
// 1-3) therefore always rank above category-only and fuzzy matches, and
// results are de-duplicated across tiers.

export const normalizeSearchQuery = (value) =>
  String(value ?? '').trim().toLowerCase();

// Display-name field, across every shape used in the app:
// plain strings, { item }, { item_name }, { itemName }, { name }, { label }.
const rawNameOf = (option) =>
  typeof option === 'string'
    ? option
    : (option?.item ?? option?.item_name ?? option?.itemName ?? option?.name ?? option?.label ?? '');

const nameOf = (option) => String(rawNameOf(option)).trim().toLowerCase();

// Category field across shapes; SearchableSelect options carry it as `meta`.
const rawCategoryOf = (option) =>
  typeof option === 'string'
    ? ''
    : (option?.category ?? option?.category_name ?? option?.categoryName ?? option?.meta ?? '');

const categoryOf = (option) => String(rawCategoryOf(option)).trim().toLowerCase();

// Tier-6 fields: unit/description for item lists; date, quantity, amount
// and campus figures for RecentHistoryCard rows (which also pass a
// composed `searchText` with formatted dates / campus labels). Item
// dropdown options simply don't carry the extra fields.
const OTHER_FIELDS = [
  'unit',
  'description',
  'desc',
  'id',
  'code',
  'date',
  'quantity',
  'amount',
  'amountkg',
  'vendor',
  'institution',
  'RMK',
  'RMD',
  'RMKCET',
  'RMKSCHOOL',
  'searchText',
];

/**
 * Rank one option against a query (already-normalized or raw).
 * Returns 0..5 (lower is better), or -1 when it does not match at all.
 * An empty query matches everything at tier 0 (alphabetical order applies).
 */
export function getItemSearchRank(option, query) {
  const q = normalizeSearchQuery(query);
  if (!q) return 0;

  const name = nameOf(option);
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.includes(q)) return 2;

  const category = categoryOf(option);
  if (category.startsWith(q)) return 3;
  if (category.includes(q)) return 4;

  const hasOtherFieldMatch = OTHER_FIELDS.some((field) => {
    const value = option?.[field];
    return value !== undefined && value !== null && String(value).toLowerCase().includes(q);
  });
  if (hasOtherFieldMatch) return 5;

  return -1;
}

// Alias matching the short helper name often used for ranking.
export const rankItem = getItemSearchRank;

const compareByName = (a, b) => {
  const byName = nameOf(a).localeCompare(nameOf(b));
  if (byName !== 0) return byName;
  return categoryOf(a).localeCompare(categoryOf(b));
};

// ---------------------------------------------------------------------
// Fuse.js fuzzy fallback (tier 7 in human terms, rank 6 internally).
// One Fuse instance is cached per options-array identity (WeakMap), so
// re-filtering on every keystroke does not rebuild the index; a new
// array (refetched items) builds a fresh instance.
// ---------------------------------------------------------------------

const fuseCache = new WeakMap();

export function getFuseForItems(options) {
  if (!Array.isArray(options)) return null;
  let fuse = fuseCache.get(options);
  if (fuse) return fuse;

  const docs = options.map((option, index) => ({
    name: rawNameOf(option),
    category: rawCategoryOf(option),
    __index: index,
    __option: option,
  }));
  fuse = new Fuse(docs, {
    keys: [
      { name: 'name', weight: 0.7 },
      { name: 'category', weight: 0.3 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    includeScore: true,
  });
  fuseCache.set(options, fuse);
  return fuse;
}

const FUZZY_RANK = 6;

/**
 * Filter options to matches for `query` and sort them by
 * (rank tier, item name alphabetically). `query` may be omitted/empty.
 * Items not matched by the exact tiers fall back to a Fuse.js fuzzy
 * search (still after every exact/category/other-field match), and no
 * item ever appears twice.
 */
export function filterAndSortItems(options, query) {
  const list = Array.isArray(options) ? options : [];
  const q = normalizeSearchQuery(query);

  if (!q) {
    return list
      .map((option, index) => ({ option, index }))
      .sort((a, b) => compareByName(a.option, b.option) || a.index - b.index)
      .map((entry) => entry.option);
  }

  const exactEntries = list
    .map((option, index) => ({ option, index, rank: getItemSearchRank(option, q), score: 0 }))
    .filter((entry) => entry.rank >= 0);
  const matchedIndexes = new Set(exactEntries.map((entry) => entry.index));

  const fuzzyEntries = [];
  if (matchedIndexes.size < list.length) {
    const fuse = getFuseForItems(list);
    if (fuse) {
      for (const result of fuse.search(q)) {
        const index = result.item.__index;
        if (matchedIndexes.has(index)) continue; // already matched exactly — never duplicate
        matchedIndexes.add(index);
        fuzzyEntries.push({
          option: result.item.__option,
          index,
          rank: FUZZY_RANK,
          score: result.score ?? 1,
        });
      }
    }
  }

  return [...exactEntries, ...fuzzyEntries]
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.rank === FUZZY_RANK ? a.score - b.score : 0) ||
        compareByName(a.option, b.option) ||
        a.index - b.index
    )
    .map((entry) => entry.option);
}

// Alias: sorting a pre-filtered list by the same ranking.
export const sortItemsBySearch = filterAndSortItems;

/**
 * MUI Autocomplete `filterOptions` adapter:
 *   <Autocomplete filterOptions={itemFilterOptions} ... />
 * MUI calls it with `{ options, inputValue }`.
 */
export function itemFilterOptions(options, state) {
  const inputValue = state?.inputValue ?? '';
  return filterAndSortItems(options, inputValue);
}

/**
 * Canonical name for item-list searching everywhere in the app:
 *   searchItems(items, query) -> ranked, de-duplicated matches
 * Handles every item object shape (see rawNameOf/rawCategoryOf) and plain
 * strings. Empty query returns the full list sorted alphabetically by name.
 */
export const searchItems = filterAndSortItems;

// ---------------------------------------------------------------------
// Generic fuzzy filter for non-item lists (saved emails, vendors,
// categories, events, ...). Create once per list, then call it per query:
//   const filterVendors = createFuzzyFilter(vendors, [
//     { name: 'name', weight: 0.6 }, { name: 'address', weight: 0.4 }]);
//   const results = filterVendors(searchTerm);
// Fuse instances are cached per list + key configuration (WeakMap), so
// creating the filter on every render is still cheap after the first call.
// ---------------------------------------------------------------------

const genericFuseCache = new WeakMap();

function normalizeFuzzyKeys(keys) {
  if (!Array.isArray(keys) || !keys.length) return undefined;
  return keys.map((key) =>
    typeof key === 'string' ? { name: key, weight: 1 } : key
  );
}

function getGenericFuse(list, normalizedKeys, fuseOptions) {
  let byConfig = genericFuseCache.get(list);
  if (!byConfig) {
    byConfig = new Map();
    genericFuseCache.set(list, byConfig);
  }
  const signature = JSON.stringify({ keys: normalizedKeys, ...fuseOptions });
  if (!byConfig.has(signature)) {
    byConfig.set(
      signature,
      new Fuse(list, {
        keys: normalizedKeys,
        threshold: 0.35,
        ignoreLocation: true,
        includeScore: true,
        ...fuseOptions,
      })
    );
  }
  return byConfig.get(signature);
}

export function createFuzzyFilter(list, keys, fuseOptions = {}) {
  const items = Array.isArray(list) ? list : [];
  if (!items.length) return () => [];
  const fuse = getGenericFuse(items, normalizeFuzzyKeys(keys), fuseOptions);
  return (query) => {
    const q = String(query ?? '').trim();
    if (!q) return [...items];
    return fuse.search(q).map((result) => result.item);
  };
}

/** MUI Autocomplete `filterOptions` adapter over createFuzzyFilter. */
export function makeFuzzyFilterOptions(keys, fuseOptions = {}) {
  return (options, state) =>
    createFuzzyFilter(options, keys, fuseOptions)(state?.inputValue ?? '');
}

export default filterAndSortItems;
