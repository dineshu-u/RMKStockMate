import { describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import { thisMonthVsLastMonth, last7DaysVsPrevious7Days } from './reportDatePresets';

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
