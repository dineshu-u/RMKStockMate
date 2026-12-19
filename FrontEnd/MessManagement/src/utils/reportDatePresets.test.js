import { describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import { thisMonthVsLastMonth, last7DaysVsPrevious7Days, thisMonth, previousMonth } from './reportDatePresets';

const fmt = (d) => dayjs(d).format('YYYY-MM-DD');

describe('thisMonthVsLastMonth', () => {
  it('uses all of last month as Period 1 and this month up to today as Period 2', () => {
    const preset = thisMonthVsLastMonth(dayjs('2026-03-15'));
    expect(fmt(preset.fromDate1)).toBe('2026-02-01');
    expect(fmt(preset.toDate1)).toBe('2026-02-28');
    expect(fmt(preset.fromDate2)).toBe('2026-03-01');
    expect(fmt(preset.toDate2)).toBe('2026-03-15');
  });

  it('handles January (Period 1 is December of the previous year)', () => {
    const preset = thisMonthVsLastMonth(dayjs('2026-01-10'));
    expect(fmt(preset.fromDate1)).toBe('2025-12-01');
    expect(fmt(preset.toDate1)).toBe('2025-12-31');
    expect(fmt(preset.fromDate2)).toBe('2026-01-01');
    expect(fmt(preset.toDate2)).toBe('2026-01-10');
  });
});

describe('thisMonth / previousMonth (single-range presets)', () => {
  it('thisMonth spans the 1st of the month up to today', () => {
    const preset = thisMonth(dayjs('2026-03-15'));
    expect(fmt(preset.fromDate)).toBe('2026-03-01');
    expect(fmt(preset.toDate)).toBe('2026-03-15');
  });

  it('previousMonth spans the whole of last month', () => {
    const preset = previousMonth(dayjs('2026-03-15'));
    expect(fmt(preset.fromDate)).toBe('2026-02-01');
    expect(fmt(preset.toDate)).toBe('2026-02-28');
  });

  it('handles January (previous month is December of the previous year)', () => {
    expect(fmt(previousMonth(dayjs('2026-01-10')).fromDate)).toBe('2025-12-01');
    expect(fmt(previousMonth(dayjs('2026-01-10')).toDate)).toBe('2025-12-31');
    expect(fmt(thisMonth(dayjs('2026-01-10')).fromDate)).toBe('2026-01-01');
    expect(fmt(thisMonth(dayjs('2026-01-10')).toDate)).toBe('2026-01-10');
  });

  it('handles a leap-year February', () => {
    const preset = previousMonth(dayjs('2024-03-01'));
    expect(fmt(preset.fromDate)).toBe('2024-02-01');
    expect(fmt(preset.toDate)).toBe('2024-02-29');
  });

  it('matches the Period 2 / Period 1 ranges of thisMonthVsLastMonth', () => {
    const now = dayjs('2026-03-15');
    const comparison = thisMonthVsLastMonth(now);
    expect(fmt(thisMonth(now).fromDate)).toBe(fmt(comparison.fromDate2));
    expect(fmt(thisMonth(now).toDate)).toBe(fmt(comparison.toDate2));
    expect(fmt(previousMonth(now).fromDate)).toBe(fmt(comparison.fromDate1));
    expect(fmt(previousMonth(now).toDate)).toBe(fmt(comparison.toDate1));
  });
});

describe('last7DaysVsPrevious7Days', () => {
  it('uses the previous 7 days as Period 1 and the last 7 days (incl. today) as Period 2', () => {
    const preset = last7DaysVsPrevious7Days(dayjs('2026-03-15'));
    expect(fmt(preset.fromDate1)).toBe('2026-03-02');
    expect(fmt(preset.toDate1)).toBe('2026-03-08');
    expect(fmt(preset.fromDate2)).toBe('2026-03-09');
    expect(fmt(preset.toDate2)).toBe('2026-03-15');
  });

  it('each period spans exactly 7 days and Period 2 ends today', () => {
    const preset = last7DaysVsPrevious7Days(dayjs('2026-03-15'));
    expect(dayjs(preset.toDate1).diff(dayjs(preset.fromDate1), 'day')).toBe(6);
    expect(dayjs(preset.toDate2).diff(dayjs(preset.fromDate2), 'day')).toBe(6);
    expect(fmt(preset.toDate2)).toBe('2026-03-15');
  });
});
