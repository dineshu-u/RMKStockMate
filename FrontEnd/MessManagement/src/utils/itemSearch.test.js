import { describe, it, expect } from 'vitest';
import {
  getItemSearchRank,
  filterAndSortItems,
  itemFilterOptions,
  getFuseForItems,
  searchItems,
  createFuzzyFilter,
} from './itemSearch';

const items = [
  { item: 'CHICKEN', category: 'MEAT' },
  { item: 'MEAT BALLS', category: 'SNACK' },
  { item: 'RICE', category: 'MEAT' },
  { item: 'EGG', category: 'DAIRY', unit: 'MEAT-UNIT' },
];

const names = (list) => list.map((i) => i.item);

describe('itemSearch ranking', () => {
  it('ranks exact item name first, then prefix, then contains', () => {
    expect(names(filterAndSortItems(items, 'chicken'))).toEqual(['CHICKEN']);
    expect(getItemSearchRank({ item: 'RICE' }, 'rice')).toBe(0);
    expect(getItemSearchRank({ item: 'RICE FLAKES' }, 'rice')).toBe(1);
    expect(getItemSearchRank({ item: 'BASMATI RICE' }, 'rice')).toBe(2);
  });

  it('puts item-name matches above category-only matches', () => {
    // 'meat': MEAT BALLS (name prefix) beats CHICKEN/RICE (category prefix),
    // and category matches sort alphabetically within their tier.
    expect(names(filterAndSortItems(items, 'meat'))).toEqual([
      'MEAT BALLS',
      'CHICKEN',
      'RICE',
      'EGG', // unit contains 'meat' -> last tier
    ]);
  });

  it('ranks category startsWith above category contains', () => {
    const options = [
      { item: 'AAA', category: 'XMEATY' },
      { item: 'ZZZ', category: 'MEAT' },
    ];
    expect(names(filterAndSortItems(options, 'meat'))).toEqual(['ZZZ', 'AAA']);
  });

  it('is case-insensitive, trims the query, and excludes non-matches', () => {
    expect(names(filterAndSortItems(items, '  CHi '))).toEqual(['CHICKEN']);
    expect(filterAndSortItems(items, 'no-such-thing')).toEqual([]);
    expect(getItemSearchRank({ item: 'RICE', category: 'GRAINS' }, 'zzz')).toBe(-1);
  });

  it('sorts alphabetically by item name within a tier (and for an empty query)', () => {
    const options = [
      { item: 'RICE B' },
      { item: 'RICE A' },
      { item: 'CHICKEN' },
    ];
    expect(names(filterAndSortItems(options, 'rice'))).toEqual(['RICE A', 'RICE B']);
    expect(names(filterAndSortItems(options, ''))).toEqual([
      'CHICKEN',
      'RICE A',
      'RICE B',
    ]);
  });

  it('matches other searchable fields (unit/description/id) last', () => {
    expect(getItemSearchRank({ item: 'EGG', unit: 'TRAY' }, 'tray')).toBe(5);
    expect(getItemSearchRank({ item: 'EGG', id: 42 }, '42')).toBe(5);
  });

  it('works as an MUI Autocomplete filterOptions function', () => {
    const result = itemFilterOptions(items, { inputValue: 'meat' });
    expect(names(result)).toEqual(['MEAT BALLS', 'CHICKEN', 'RICE', 'EGG']);
  });
});

describe('itemSearch fuzzy fallback (Fuse.js)', () => {
  it('finds CHICKEN from the typo "chiken"', () => {
    expect(names(filterAndSortItems(items, 'chiken'))).toContain('CHICKEN');
  });

  it('finds multi-word partial typos like "aluminm" -> ALUMINIUM FOIL', () => {
    const options = [
      { item: 'ALUMINIUM FOIL COVER 24/24', category: 'PACKING' },
      { item: 'CHICKEN', category: 'MEAT' },
    ];
    expect(names(filterAndSortItems(options, 'aluminm'))).toEqual([
      'ALUMINIUM FOIL COVER 24/24',
    ]);
    expect(names(filterAndSortItems(options, 'aluminm foil'))).toEqual([
      'ALUMINIUM FOIL COVER 24/24',
    ]);
  });

  it('never duplicates an item matched by exact tiers, and exact matches stay first', () => {
    const result = filterAndSortItems(items, 'chicken');
    expect(names(result)).toEqual(['CHICKEN']);
    // Exact name match (tier 0) beats a fuzzy-only near neighbour.
    const options = [
      { item: 'CHICKEN BREAST', category: 'MEAT' },
      { item: 'CHICKEN', category: 'MEAT' },
    ];
    expect(names(filterAndSortItems(options, 'chicken'))).toEqual([
      'CHICKEN',
      'CHICKEN BREAST',
    ]);
  });

  it('caches one Fuse instance per options array identity', () => {
    const list = [{ item: 'CHICKEN', category: 'MEAT' }];
    expect(getFuseForItems(list)).toBe(getFuseForItems(list));
    expect(getFuseForItems([...list])).not.toBe(getFuseForItems(list));
  });

  it('handles alternate item shapes and plain strings via searchItems', () => {
    const shaped = [
      { item_name: 'CHICKEN', category_name: 'MEAT' },
      { itemName: 'RICE', category: 'GRAINS' },
      { name: 'EGG', category: 'DAIRY' },
    ];
    expect(searchItems(shaped, 'chicken')[0].item_name).toBe('CHICKEN');
    expect(searchItems(shaped, 'rice')[0].itemName).toBe('RICE');
    expect(searchItems(['Rice', 'Chicken'], 'chi')).toEqual(['Chicken']);
    expect(searchItems(['Rice', 'Chicken'], '')).toEqual(['Chicken', 'Rice']);
  });

  it('createFuzzyFilter powers generic (non-item) searches', () => {
    const vendors = [
      { name: 'Acme Foods', address: 'Chennai', license_no: 'TN-123' },
      { name: 'Beta Traders', address: 'Madurai', license_no: 'TN-999' },
    ];
    const filterVendors = createFuzzyFilter(vendors, [
      { name: 'name', weight: 0.6 },
      { name: 'address', weight: 0.2 },
      { name: 'license_no', weight: 0.2 },
    ]);
    expect(filterVendors('acmee').map((v) => v.name)).toContain('Acme Foods');
    expect(filterVendors('')).toHaveLength(2);
    expect(filterVendors('chennai').map((v) => v.name)).toContain('Acme Foods');
  });
});
