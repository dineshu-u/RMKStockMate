import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { ItemReport } from './ItemReport';

vi.mock('axios');

const ITEMS = [
  { item: 'CHICKEN', category: 'MEAT' },
  { item: 'RICE', category: 'GRAINS' },
];

const COMPARISON = {
  type: 'comparison',
  items: [
    {
      item: 'CHICKEN',
      period1: { RMK_quantity: 10, RMD_quantity: 0, RMKCET_quantity: 0, RMKSCHOOL_quantity: 0, Issued_quantity: 10 },
      period2: { RMK_quantity: 25, RMD_quantity: 0, RMKCET_quantity: 0, RMKSCHOOL_quantity: 0, Issued_quantity: 25 },
      difference: {},
      monthly: [],
    },
  ],
};

describe('ItemReport aiFilters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation((url) => {
      if (String(url).includes('/item/getItems')) {
        return Promise.resolve({ data: ITEMS });
      }
      if (String(url).includes('/item/report')) {
        return Promise.resolve({ data: COMPARISON });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('pre-fills dates, item and mode from aiFilters and fetches immediately', async () => {
    const aiFilters = {
      items: ['Chicken'],
      fdate1: '2026-11-01',
      tdate1: '2026-11-30',
      fdate2: '2026-12-01',
      tdate2: '2026-12-15',
      mode: 'monthly',
      timestamp: 12345,
    };

    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/dashboard/reports/item-wise', state: { aiFilters } },
        ]}
      >
        <ItemReport />
      </MemoryRouter>
    );

    // The requested item is selected and its results section is shown.
    // (findAll: a refetch rerender may detach the exact heading node found.)
    const headings = await screen.findAllByText(/Item: CHICKEN/, {}, { timeout: 5000 });
    expect(headings.length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/1 selected/)).length).toBeGreaterThan(0);

    await waitFor(() => {
      const reportCall = axios.get.mock.calls.find(([url]) =>
        String(url).includes('/item/report')
      );
      expect(reportCall).toBeTruthy();
      expect(reportCall[1].params).toMatchObject({
        items: 'Chicken',
        fdate1: '2026-11-01',
        tdate1: '2026-11-30',
        fdate2: '2026-12-01',
        tdate2: '2026-12-15',
        monthly: 'true',
        daily: 'false',
      });
    });
  });

  it('selects no item automatically when opened without aiFilters', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/reports/item-wise']}>
        <ItemReport />
      </MemoryRouter>
    );

    // Catalog loads (options appear) but nothing is pre-selected or fetched.
    expect(await screen.findByText(/0 selected/)).toBeInTheDocument();
    expect(
      screen.getByText(/Please select at least one item first/)
    ).toBeInTheDocument();
    const reportCalls = axios.get.mock.calls.filter(([url]) =>
      String(url).includes('/item/report')
    );
    expect(reportCalls).toHaveLength(0);
  });

  it('pressing Enter in the item search adds the top match', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/dashboard/reports/item-wise']}>
        <ItemReport />
      </MemoryRouter>
    );

    const input = await screen.findByLabelText('Choose an item to add');
    await user.click(input);
    await user.type(input, 'chi');
    await user.keyboard('{Enter}');

    expect(await screen.findByText(/1 selected/)).toBeInTheDocument();
    expect((await screen.findAllByText(/Item: CHICKEN/)).length).toBeGreaterThan(0);
  });

  it('day-wise view shows Qty/₹ sub-columns, sticky Day and a Total footer row', async () => {
    const day = (date, rmk, rmd, cet, school, issued, rate) => ({
      date,
      RMK_quantity: rmk, RMK_amount: rmk * rate,
      RMD_quantity: rmd, RMD_amount: rmd * rate,
      RMKCET_quantity: cet, RMKCET_amount: cet * rate,
      RMKSCHOOL_quantity: school, RMKSCHOOL_amount: school * rate,
      Issued_quantity: issued, Issued_amount: issued * rate,
      rmkec: rmk, rmkecAmount: rmk * rate,
      rmdec: rmd, rmdecAmount: rmd * rate,
      rmkcet: cet, rmkcetAmount: cet * rate,
      schools: school, schoolsAmount: school * rate,
      total: issued, totalAmount: issued * rate,
    });
    const dailyComparison = {
      type: 'comparison',
      items: [
        {
          item: 'CHICKEN',
          period1: { RMK_quantity: 8, RMD_quantity: 9, RMKCET_quantity: 10, RMKSCHOOL_quantity: 12, Issued_quantity: 39 },
          period2: { RMK_quantity: 3, RMD_quantity: 5, RMKCET_quantity: 5, RMKSCHOOL_quantity: 7, Issued_quantity: 20 },
          difference: {},
          daily: {
            period1: [day('2026-11-01', 7, 8, 9, 10, 34, 100), day('2026-11-02', 1, 1, 1, 2, 5, 100)],
            period2: [day('2026-12-01', 3, 4, 5, 6, 18, 100), day('2026-12-02', 0, 1, 0, 1, 2, 100)],
            totals: {
              period1: { schools: 12, schoolsAmount: 1200, total: 39, totalAmount: 3900 },
              period2: { schools: 7, schoolsAmount: 700, total: 20, totalAmount: 2000 },
            },
          },
        },
      ],
    };
    axios.get.mockImplementation((url) => {
      if (String(url).includes('/item/getItems')) return Promise.resolve({ data: ITEMS });
      if (String(url).includes('/item/report')) return Promise.resolve({ data: dailyComparison });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/dashboard/reports/item-wise',
            state: {
              aiFilters: {
                items: ['Chicken'],
                fdate1: '2026-11-01', tdate1: '2026-11-30',
                fdate2: '2026-12-01', tdate2: '2026-12-15',
                mode: 'daily',
                timestamp: 999,
              },
            },
          },
        ]}
      >
        <ItemReport />
      </MemoryRouter>
    );

    // Qty and ₹ sub-headers for every college in both periods (5 colleges × 2).
    expect(await screen.findAllByText('Qty')).toHaveLength(10);
    expect(await screen.findAllByText('₹')).toHaveLength(10);
    // Rate (₹/kg) column right after Date in both periods.
    expect(screen.getAllByText('Rate (₹/kg)')).toHaveLength(2);
    expect((await screen.findAllByText('₹100.00')).length).toBeGreaterThanOrEqual(1);

    // Day cell is sticky.
    const dayCell = await screen.findByText('Day 1');
    expect(dayCell.style.position).toBe('sticky');

    // ₹ amount for a day and the Total footer sums (from backend totals).
    expect((await screen.findAllByText('₹1,000.00')).length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText('₹1,200.00')).toBeInTheDocument();
    expect(await screen.findByText('₹2,000.00')).toBeInTheDocument();
    expect(screen.getAllByText('Total').length).toBeGreaterThanOrEqual(3);
  });
});
