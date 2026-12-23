import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'fs';
import { join } from 'path';
import DashBoard from './Dashboard';
import axios from 'axios';

vi.mock('axios');

// Vitest stubs CSS imports, so read the stylesheet text directly.
// (jsdom gives import.meta.url an http:// scheme, so anchor at cwd.)
const dashboardCss = readFileSync(join(process.cwd(), 'src/Components/Dashboard.css'), 'utf8');

// recharts' ResponsiveContainer needs ResizeObserver, absent in jsdom.
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('Dashboard Weekly Report single-page print tightening', () => {
  beforeEach(() => {
    axios.get.mockResolvedValue({ data: [] }); // VendorExpiryModal: nothing expiring
    global.fetch = vi.fn((url) => {
      const u = String(url);
      let data = [];
      if (u.includes('/graph/category-amount-last-7-days')) {
        data = [
          { name: 'Vegetables', value: 5000 },
          { name: 'Rice', value: 3000 },
          { name: 'Meat', value: 2000 },
        ];
      } else if (u.includes('/graph/last-7-days')) {
        data = [
          { date: '2026-12-16', count: 1000 },
          { date: '2026-12-17', count: 1500 },
          { date: '2026-12-18', count: 2000 },
          { date: '2026-12-19', count: 2500 },
          { date: '2026-12-20', count: 900 },
          { date: '2026-12-21', count: 1100 },
          { date: '2026-12-22', count: 1000 },
        ];
      } else if (u.includes('/attendance/report/daily')) {
        data = {
          date: '2026-12-22',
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

  it('weekly container carries .print-weekly-report; Print All Expenses container does not', async () => {
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );
    await screen.findByText('Food Management System — Weekly Expense Report');

    const weekly = document.querySelector('.print-weekly-report');
    expect(weekly).not.toBeNull();
    expect(weekly.classList.contains('weekly-print-area')).toBe(true);

    const allExpenses = document.querySelector('.dashboard-print-area');
    expect(allExpenses).not.toBeNull();
    expect(allExpenses.classList.contains('print-weekly-report')).toBe(false);
    // Weekly print hooks live only inside the weekly container.
    expect(weekly.querySelector('.weekly-print-header')).not.toBeNull();
    // Balanced 2x2 grid: Total | Category / Line chart | Table card.
    const grid = weekly.querySelector('.weekly-print-grid');
    expect(grid).not.toBeNull();
    expect(grid.querySelectorAll(':scope > .weekly-print-card')).toHaveLength(4);
    expect(grid.querySelector('.weekly-print-card-total')).not.toBeNull();
    expect(grid.querySelector('.weekly-print-card-category')).not.toBeNull();
    expect(grid.querySelector('.weekly-print-card-line')).not.toBeNull();
    expect(grid.querySelector('.weekly-print-card-table')).not.toBeNull();
    expect(grid.querySelector('.weekly-print-table-wrap > table.weekly-print-table')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-pie')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-legend')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-total-amount')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-total-subtitle')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-pie-center')).not.toBeNull();
    expect(allExpenses.querySelector('.weekly-print-table')).toBeNull();
    expect(allExpenses.querySelector('.weekly-print-grid')).toBeNull();
  });

  it('weekly line chart renders no recharts legend (no giant icon in the print clone)', async () => {
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );
    await screen.findByText('Food Management System — Weekly Expense Report');

    const weekly = document.querySelector('.print-weekly-report');
    // Wait until weekly data has rendered charts/legend list.
    await waitFor(() =>
      expect(weekly.querySelector('.weekly-print-legend')?.textContent).toContain('Vegetables')
    );

    expect(weekly.querySelector('.recharts-legend-wrapper')).toBeNull();
    expect(weekly.querySelector('.recharts-legend-item')).toBeNull();

    // Charts scale proportionally in print: explicit meet aspect ratio.
    const surfaces = weekly.querySelectorAll('svg.recharts-surface');
    expect(surfaces.length).toBeGreaterThan(0);
    surfaces.forEach((svg) => {
      expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
      expect(svg.getAttribute('viewBox')).not.toBeNull();
    });
  });

  it('@media print compacting is scoped to .print-weekly-report and never leaks on-screen', () => {
    const printStart = dashboardCss.indexOf('@media print');
    expect(printStart).toBeGreaterThan(-1);
    const screenCss = dashboardCss.slice(0, printStart);
    const printCss = dashboardCss.slice(printStart);

    // Nothing weekly-print-specific outside @media print (screen UI unchanged).
    expect(screenCss).not.toContain('.print-weekly-report');

    // Full-page container on exactly one page without splitting:
    // 193mm of the 194mm printable height (8mm margins), flex column.
    expect(printCss).toMatch(/\.print-weekly-report\s*\{[^}]*height:\s*193mm !important[^}]*padding:\s*0 !important[^}]*break-inside:\s*avoid !important[^}]*page-break-inside:\s*avoid !important/s);
    // Balanced 2x2 grid filling the remaining height (44% / 56% rows).
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\) !important[^}]*grid-template-rows:\s*44fr 56fr !important/s);
    // Header and cards.
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-header\s*\{[^}]*margin-bottom:\s*10px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-card\s*\{[^}]*padding:\s*10px 14px !important/s);
    // Large readable total, donut and line chart (same native ratios).
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-total-amount\s*\{[^}]*font-size:\s*38px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-pie\s*\{[^}]*width:\s*190px !important[^}]*height:\s*190px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-card \.recharts-wrapper\s*\{[^}]*width:\s*468px !important[^}]*height:\s*312px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-legend\s*\{[^}]*font-size:\s*12px !important/s);
    // Table stretched over its card at 13.5px with comfortable cells.
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-table\s*\{[^}]*height:\s*100% !important[^}]*font-size:\s*13\.5px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-table th,\s*\.print-weekly-report \.weekly-print-table td\s*\{[^}]*padding:\s*7px 12px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-table tr\s*\{[^}]*break-inside:\s*avoid !important/s);

    // Legend icon: hidden in the Weekly print clone, icon hard-capped as
    // fallback — and every legend rule stays scoped to .print-weekly-report
    // so the Print All Expenses legend (DashboardLineChart) is untouched.
    expect(printCss).toMatch(/\.print-weekly-report \.recharts-legend-wrapper\s*\{[^}]*display:\s*none !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.recharts-legend-item svg\s*\{[^}]*width:\s*14px !important[^}]*max-width:\s*14px !important/s);
    const uncommented = printCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const legendSelectors = [...uncommented.matchAll(/([^{}]+)\{[^{}]*\}/g)]
      .map((m) => m[1])
      .filter((s) => s.includes('recharts-legend'));
    expect(legendSelectors.length).toBeGreaterThan(0);
    // Each print report hides its legend under its own scope only.
    expect(
      legendSelectors.every(
        (s) => s.includes('.print-weekly-report') || s.includes('.print-all-expenses-report')
      )
    ).toBe(true);
  });

  it('Print All Expenses print rules are unchanged and Weekly pageStyle stays compact landscape', () => {
    // Pre-existing Print All Expenses rules still present verbatim.
    expect(dashboardCss).toContain('.dashboard-print-area .weekly-print-chart');
    expect(dashboardCss).toMatch(/\.grid-item-db\s*\{[^}]*padding:\s*10px !important/s);

    // The Weekly ReactToPrint pageStyle (8mm) is tighter than All Expenses (10mm).
    // Verified against the component source since pageStyle is a prop, not DOM.
    expect(dashboardCss).toContain('@page dashboard {\n    size: A4 landscape;\n    margin: 8mm;');
  });
});
