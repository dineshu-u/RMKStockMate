import { describe, it, expect } from 'vitest';
import {
  formatINR,
  formatINRShort,
  groupSmallSlices,
  sortWeeklyData,
  OTHER_THRESHOLD,
} from './dashboardFormat';

describe('formatINR', () => {
  it('uses Indian digit grouping with exactly 2 decimals', () => {
    expect(formatINR(0)).toBe('₹0.00');
    expect(formatINR(700)).toBe('₹700.00');
    expect(formatINR(24162265)).toBe('₹2,41,62,265.00');
    expect(formatINR(null)).toBe('₹0.00');
  });
});

describe('formatINRShort', () => {
  it('compacts lakh/crore values for axes and the donut centre', () => {
    expect(formatINRShort(0)).toBe('₹0');
    expect(formatINRShort(45000)).toBe('₹45,000');
    expect(formatINRShort(150000)).toBe('₹1.5 L');
    expect(formatINRShort(24162265)).toBe('₹2.42 Cr');
  });
});

describe('groupSmallSlices', () => {
  it('folds slices under 4% into a single trailing Other slice', () => {
    const grouped = groupSmallSlices([
      { name: 'Rice', value: 7000 },
      { name: 'Dal', value: 2000 },
      { name: 'Oil', value: 700 }, // 7%
      { name: 'Spice', value: 200 }, // 2%
      { name: 'Salt', value: 100 }, // 1%
    ]);
    expect(grouped.map((d) => d.name)).toEqual(['Rice', 'Dal', 'Oil', 'Other']);
    expect(grouped[grouped.length - 1]).toMatchObject({ name: 'Other', value: 300, isOther: true });
  });

  it('leaves slices at/above the threshold untouched', () => {
    const data = [
      { name: 'A', value: 600 },
      { name: 'B', value: 400 },
    ];
    expect(groupSmallSlices(data).map((d) => d.name)).toEqual(['A', 'B']);
    expect(OTHER_THRESHOLD).toBe(0.04);
  });

  it('drops zero/negative rows and survives empty input', () => {
    expect(groupSmallSlices([])).toEqual([]);
    expect(groupSmallSlices([{ name: 'X', value: 0 }, { name: 'Y', value: 10 }])).toEqual([
      { name: 'Y', value: 10 },
    ]);
  });

  it('does not group when every slice is small (degenerate)', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `C${i}`, value: 1 }));
    expect(groupSmallSlices(many)).toHaveLength(30);
  });
});

describe('sortWeeklyData', () => {
  const rows = (...days) => days.map((date) => ({ date, count: 0 }));

  it('flips a reversed DD-only week to oldest → newest', () => {
    expect(sortWeeklyData(rows('19', '18', '17', '16', '15', '14', '13')).map((d) => d.date))
      .toEqual(['13', '14', '15', '16', '17', '18', '19']);
  });

  it('keeps an already-chronological DD week as-is', () => {
    expect(sortWeeklyData(rows('13', '14', '15', '16', '17', '18', '19')).map((d) => d.date))
      .toEqual(['13', '14', '15', '16', '17', '18', '19']);
  });

  it('handles the month-boundary wrap in both directions', () => {
    expect(sortWeeklyData(rows('28', '29', '30', '31', '01', '02', '03')).map((d) => d.date))
      .toEqual(['28', '29', '30', '31', '01', '02', '03']);
    expect(sortWeeklyData(rows('03', '02', '01', '31', '30', '29', '28')).map((d) => d.date))
      .toEqual(['28', '29', '30', '31', '01', '02', '03']);
  });

  it('sorts full YYYY-MM-DD dates chronologically', () => {
    expect(sortWeeklyData(rows('2026-12-19', '2026-12-13')).map((d) => d.date))
      .toEqual(['2026-12-13', '2026-12-19']);
  });
});
