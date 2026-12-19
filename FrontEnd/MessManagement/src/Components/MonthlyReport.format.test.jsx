import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MonthlyReport, formatQty, formatAmt } from './MonthlyReport';

vi.mock('axios');

describe('formatQty / formatAmt helpers', () => {
  it('removes floating-point artifacts, keeping at most 2 decimal places for quantities', () => {
    expect(formatQty(12.949999999999996)).toBe(12.95);
    expect(formatQty(16.949999999999996)).toBe(16.95);
    expect(formatQty(14.449999999999996)).toBe(14.45);
    expect(formatQty(9)).toBe(9);
    expect(formatQty(0.5)).toBe(0.5);
    expect(formatQty(0)).toBe(0);
    expect(formatQty(null)).toBe(0);
    expect(formatQty(undefined)).toBe(0);
    expect(formatQty('12.949999999999996')).toBe(12.95);
  });

  it('formats amounts to exactly 2 decimal places', () => {
    expect(formatAmt(700)).toBe('700.00');
    expect(formatAmt(6460.2)).toBe('6460.20');
    expect(formatAmt(0.5)).toBe('0.50');
    expect(formatAmt(12.949999999999996)).toBe('12.95');
    expect(formatAmt(null)).toBe('0.00');
    expect(formatAmt(undefined)).toBe('0.00');
  });
});

describe('MonthlyReport ledger formatting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({
      data: [
        {
          item: 'AGARBATTI',
          openingStock: 12.949999999999996,
          adjustedOpeningStock: 6460.2,
          purchaseQuantity: 9,
          purchaseAmount: 700,
          RMK: 0.5,
          RMD: 16.949999999999996,
          RMKCET: 0,
          RMKSCHOOL: 14.449999999999996,
          unitPrice: 100,
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders clean quantities/amounts (no long decimals, Amt sub-header everywhere)', async () => {
    render(<MonthlyReport fromDate="2026-11-01" toDate="2026-11-30" />);

    expect(await screen.findByText('AGARBATTI')).toBeInTheDocument();
    // Opening stock artifact cleaned.
    expect(screen.getByText('12.95')).toBeInTheDocument();
    expect(screen.queryByText(/12\.949999/)).toBeNull();
    expect(screen.queryByText(/16\.949999/)).toBeNull();
    // Amounts always 2dp.
    expect(screen.getAllByText('6460.20').length).toBeGreaterThan(0);
    expect(screen.getAllByText('700.00').length).toBeGreaterThan(0);
    // All 9 amount sub-headers read "Amt" (Purchase included); no "Amount".
    expect(screen.getAllByText('Amt')).toHaveLength(9);
    expect(screen.queryByText('Amount')).toBeNull();
    // 19-column row: find the AGARBATTI row and count its cells.
    const row = screen.getByText('AGARBATTI').closest('tr');
    expect(row.children).toHaveLength(19);
    // Numeric cells carry the no-wrap class.
    expect(row.children[1].className).toContain('num');
    expect(row.children[0].className).toContain('item-name');
  });
});
