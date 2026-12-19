import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import DashBoard from './Dashboard';
import { CustomTooltip } from './DashboardLineChart';
import DashboardPieChart, { CustomTooltip as PieCustomTooltip } from './DashboardPieChart';

vi.mock('axios');

// recharts' ResponsiveContainer needs ResizeObserver, absent in jsdom.
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const MONTHLY = [
  { name: 'Rice', value: 7000 },
  { name: 'Dal', value: 2000 },
  { name: 'Oil', value: 700 },
  { name: 'Spice', value: 200 },
  { name: 'Salt', value: 100 },
];

describe('Dashboard expense cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({ data: [] }); // VendorExpiryModal: nothing expiring

    global.fetch = vi.fn((url) => {
      const u = String(url);
      let data = [];
      if (u.includes('/graph/category-amount-today')) data = [];
      else if (u.includes('/graph/category-amount-current-month')) data = MONTHLY;
      else if (u.includes('/graph/last-7-days')) {
        data = [
          { date: '19', count: 900 },
          { date: '13', count: 100 },
        ];
      } else if (u.includes('/attendance/report/daily')) {
        data = {
          date: '2026-12-19',
          grandTotal: 0,
          complete: false,
          recordedPairs: 0,
          institutions: [{ categories: [{ id: 1 }, { id: 2 }] }],
          categoryTotals: [],
        };
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows a ₹0.00 KPI empty state (not a blank box) on Today's Expense when nothing was spent today", async () => {
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );

    expect(await screen.findByText('₹0.00')).toBeInTheDocument();
    expect(screen.getByText('No expenses recorded today')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Record a purchase/ })).toHaveAttribute(
      'href',
      '/dashboard/purchase'
    );
  });

  it('groups sub-4% Monthly slices into Other in the legend with Indian formatting', async () => {
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );

    // Legend is rendered as HTML under the donut: Spice (2%) + Salt (1%) → Other ₹300.00 (3.0%).
    expect(await screen.findByText('Other')).toBeInTheDocument();
    expect(screen.getByText('₹300.00 (3.0%)')).toBeInTheDocument();
    expect(screen.getByText('₹7,000.00 (70.0%)')).toBeInTheDocument();
    // Card titles are all present.
    expect(screen.getByText("Today's Expense")).toBeInTheDocument();
    expect(screen.getByText('Monthly Expense')).toBeInTheDocument();
    expect(screen.getByText("Week's Expense")).toBeInTheDocument();
  });

  it('centre readout swaps to the hovered slice and restores TOTAL on mouse leave', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );

    // Resting state: donut centre shows the grand total (Monthly = ₹10,000).
    expect(await screen.findByText('₹10,000')).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getAllByText('Rice')).toHaveLength(1); // legend only

    // Hovering a slice (via its legend row, which drives the same state)
    // swaps the centre to that slice instead of colliding with TOTAL.
    const riceLegendItem = screen.getByText('Rice').closest('li');
    await user.hover(riceLegendItem);

    expect(screen.getAllByText('Rice')).toHaveLength(2); // legend + centre readout
    expect(screen.getByText('₹7,000')).toBeInTheDocument();
    expect(screen.getByText('70.0%')).toBeInTheDocument();
    expect(screen.queryByText('₹10,000')).toBeNull();

    // Mouse leave restores the total readout.
    await user.unhover(riceLegendItem);
    expect(await screen.findByText('₹10,000')).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getAllByText('Rice')).toHaveLength(1);
  });
});

describe("Week's Expense line-chart tooltip contrast", () => {
  afterEach(() => {
    cleanup();
  });

  it('renders the value in crisp white semibold (not the dark teal line colour) on the dark background', () => {
    render(
      <CustomTooltip
        active
        label="19"
        payload={[{ value: 52744, color: '#164863' }]}
      />
    );

    const value = screen.getByText('₹52,744.00');
    const valueStyle = getComputedStyle(value);
    expect(valueStyle.color).toBe('rgb(255, 255, 255)');
    expect(valueStyle.fontWeight).toBe('600');
    expect(valueStyle.whiteSpace).toBe('nowrap');
    expect(valueStyle.fontVariantNumeric).toBe('tabular-nums');

    // Date/day label sits in light slate above the value.
    const labelStyle = getComputedStyle(screen.getByText('19'));
    expect(labelStyle.color).toBe('rgb(203, 213, 225)'); // #cbd5e1

    // Dark background / radius / padding kept intact (matches Monthly tooltip).
    const wrapperStyle = getComputedStyle(value.closest('div'));
    expect(wrapperStyle.backgroundColor).toBe('rgb(30, 41, 59)'); // #1e293b
    expect(wrapperStyle.borderRadius).toBe('8px');
    expect(wrapperStyle.pointerEvents).toBe('none');
  });

  it('renders nothing when inactive', () => {
    const { container } = render(
      <CustomTooltip active={false} label="19" payload={[{ value: 1, color: '#164863' }]} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Monthly Expense donut tooltip (long names, right-edge clipping)', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders structured title/value lines instead of one long string', () => {
    render(
      <PieCustomTooltip
        active
        total={19463556}
        payload={[
          {
            name: 'MILK AND MILK PRODUCTS',
            value: 1887966,
            fill: '#66B2FF',
            payload: { fill: '#66B2FF' },
          },
        ]}
      />
    );

    // Title line: own element, ellipsised rather than stretching the box.
    const title = screen.getByText('MILK AND MILK PRODUCTS');
    const titleStyle = getComputedStyle(title);
    expect(titleStyle.whiteSpace).toBe('nowrap');
    expect(titleStyle.overflow).toBe('hidden');
    expect(titleStyle.textOverflow).toBe('ellipsis');
    expect(titleStyle.maxWidth).toBe('220px');

    // Value line: ₹ amount + share on one tabular, never-wrapping line.
    const value = screen.getByText('₹18,87,966.00 · 9.7%');
    const valueStyle = getComputedStyle(value);
    expect(valueStyle.whiteSpace).toBe('nowrap');
    expect(valueStyle.fontVariantNumeric).toBe('tabular-nums');

    // Wrapper: capped width, normal wrapping at box level, layered at
    // z-index 40, and never intercepts the mouse.
    const wrapperStyle = getComputedStyle(title.closest('div'));
    expect(wrapperStyle.whiteSpace).toBe('normal');
    expect(wrapperStyle.zIndex).toBe('40');
    expect(wrapperStyle.pointerEvents).toBe('none');
  });

  it('keeps the hovered long category centred at 11px/1.2 without crowding the amount', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter>
        <DashboardPieChart
          data={[
            { name: 'MILK AND MILK PRODUCTS', value: 1887966 },
            { name: 'RICE', value: 17575590 },
          ]}
        />
      </MemoryRouter>
    );

    const legendItem = (await screen.findByText('MILK AND MILK PRODUCTS')).closest('li');
    await user.hover(legendItem);

    // Centre readout now also shows the category (legend + centre = 2 hits).
    const occurrences = screen.getAllByText('MILK AND MILK PRODUCTS');
    expect(occurrences).toHaveLength(2);
    const centreCategory = occurrences.find((el) => el.className.includes('center-category'));
    expect(centreCategory).toBeTruthy();
    const centreStyle = getComputedStyle(centreCategory);
    expect(centreStyle.fontSize).toBe('11px');
    expect(['1.2', '13.2px']).toContain(centreStyle.lineHeight);

    expect(screen.getByText('₹18.88 L')).toBeInTheDocument();
    expect(screen.getByText('9.7%')).toBeInTheDocument();
  });
});
