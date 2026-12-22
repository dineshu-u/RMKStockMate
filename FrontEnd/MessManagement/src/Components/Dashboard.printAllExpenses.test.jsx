import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'fs';
import { join } from 'path';
import DashBoard from './Dashboard';
import axios from 'axios';

vi.mock('axios');

// Vitest stubs CSS imports, so read the stylesheet text directly.
const dashboardCss = readFileSync(join(process.cwd(), 'src/Components/Dashboard.css'), 'utf8');

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('Dashboard Print All Expenses full-page 2x2 print layout', () => {
  beforeEach(() => {
    axios.get.mockResolvedValue({ data: [] }); // VendorExpiryModal
    global.fetch = vi.fn((url) => {
      const u = String(url);
      let data = [];
      if (u.includes('/graph/category-amount-current-month')) {
        data = [
          { name: 'Vegetables', value: 5000 },
          { name: 'Rice', value: 3000 },
          { name: 'Meat', value: 2000 },
        ];
      } else if (u.includes('/graph/category-amount-last-7-days')) {
        data = [{ name: 'Vegetables', value: 5000 }];
      } else if (u.includes('/graph/last-7-days')) {
        data = [
          { date: '2026-12-16', count: 1000 },
          { date: '2026-12-17', count: 1500 },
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

  it('all-expenses quadrants render inside .print-all-expenses-report; weekly print untouched', async () => {
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );
    await screen.findByText('Food Management System — All Expenses Report');

    const allExp = document.querySelector('.dashboard-print-area.print-all-expenses-report');
    expect(allExp).not.toBeNull();

    // Weekly print layout intact and independent.
    const weekly = document.querySelector('.print-weekly-report');
    expect(weekly).not.toBeNull();
    expect(weekly.classList.contains('print-all-expenses-report')).toBe(false);
    expect(weekly.querySelector('.weekly-print-grid')).not.toBeNull();
    expect(weekly.querySelectorAll(':scope .weekly-print-card')).toHaveLength(4);
    expect(allExp.querySelector('.weekly-print-grid')).toBeNull();

    // Row 1 left: Total Expense = this-month total (5000+3000+2000).
    const totalCard = allExp.querySelector('.all-exp-card-total');
    expect(totalCard).not.toBeNull();
    expect(totalCard.querySelector('.all-exp-total-amount')?.textContent).toContain('₹10,000');
    expect(totalCard.querySelector('.all-exp-total-subtitle')?.textContent).toContain('This Month Total');

    // Row 1 right: Expense by Category donut + legend.
    const categoryCard = allExp.querySelector('.all-exp-card-category');
    expect(categoryCard).not.toBeNull();
    await waitFor(() =>
      expect(categoryCard.querySelector('.all-exp-donut-wrap')?.textContent).toContain('Vegetables')
    );

    // Row 2 left: trend wrap (inside the dissolving Week card).
    const weekCard = allExp.querySelector('.all-exp-card-week');
    expect(weekCard).not.toBeNull();
    expect(weekCard.querySelector('.all-exp-trend-wrap')).not.toBeNull();

    // Row 2 right: expense table with bold total row.
    const tableWrap = allExp.querySelector('.all-exp-table-wrap');
    expect(tableWrap).not.toBeNull();
    const table = tableWrap.querySelector('table.all-exp-table');
    expect(table).not.toBeNull();
    expect(table.textContent).toContain('7-Day Total');
    expect(table.textContent).toContain('Amount (INR)');

    // Today card is print-hidden; screen titles still present in DOM.
    expect(allExp.querySelector('.grid-item-db.no-print')).not.toBeNull();
  });

  it('all-expenses chart SVGs carry preserveAspectRatio="xMidYMid meet"', async () => {
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );
    await screen.findByText('Food Management System — All Expenses Report');

    const allExp = document.querySelector('.print-all-expenses-report');
    await waitFor(() =>
      expect(allExp.querySelector('.all-exp-donut-wrap')?.textContent).toContain('Vegetables')
    );

    const surfaces = allExp.querySelectorAll('svg.recharts-surface');
    expect(surfaces.length).toBeGreaterThan(0);
    surfaces.forEach((svg) => {
      expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    });
  });

  it('@media print 2x2 rules are scoped to .print-all-expenses-report and never leak on-screen', () => {
    const printStart = dashboardCss.indexOf('@media print');
    const screenCss = dashboardCss.slice(0, printStart);
    const printCss = dashboardCss.slice(printStart);

    expect(screenCss).not.toContain('.print-all-expenses-report');
    expect(screenCss).not.toContain('.all-exp-');

    // Full-page single page (193mm of 194mm printable at 8mm margins).
    expect(printCss).toMatch(/\.dashboard-print-area\.print-all-expenses-report\s*\{[^}]*height:\s*193mm !important[^}]*break-inside:\s*avoid !important/s);
    // 2x2 grid areas, 44fr / 56fr rows.
    expect(printCss).toMatch(/\.print-all-expenses-report \.home-grid-db\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\) !important[^}]*grid-template-rows:\s*44fr 56fr !important[^}]*"total category" "trend table"/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-card-total\s*\{[^}]*grid-area:\s*total !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-card-category\s*\{[^}]*grid-area:\s*category !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-trend-wrap\s*\{[^}]*grid-area:\s*trend !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-table-wrap\s*\{[^}]*grid-area:\s*table !important/s);
    // Week card dissolves into the bottom quadrants.
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-card-week\s*\{[^}]*display:\s*contents !important/s);
    // Large total, donut, trend, stretched table.
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-total-amount\s*\{[^}]*font-size:\s*38px !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-donut-wrap svg\.recharts-surface\s*\{[^}]*width:\s*190px !important[^}]*height:\s*190px !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-trend-wrap svg\.recharts-surface\s*\{[^}]*width:\s*468px !important[^}]*height:\s*312px !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.all-exp-table\s*\{[^}]*height:\s*100% !important[^}]*font-size:\s*13\.5px !important/s);
    // Legend hidden in this print only, icon hard-capped as fallback.
    expect(printCss).toMatch(/\.print-all-expenses-report \.recharts-legend-wrapper\s*\{[^}]*display:\s*none !important/s);
    expect(printCss).toMatch(/\.print-all-expenses-report \.recharts-legend-item svg\s*\{[^}]*width:\s*14px !important/s);

    // Every all-expenses scoped rule stays inside this report's scope:
    // no bare .all-exp-* selectors outside .print-all-expenses-report.
    const uncommented = printCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const allExpSelectors = [...uncommented.matchAll(/([^{}]+)\{[^{}]*\}/g)]
      .map((m) => m[1])
      .filter((s) => s.includes('.all-exp-') || s.includes('.print-all-expenses-report'));
    expect(allExpSelectors.length).toBeGreaterThan(0);
    expect(allExpSelectors.every((s) => s.includes('.print-all-expenses-report'))).toBe(true);
  });

  it('weekly print rules remain intact alongside the new all-expenses block', () => {
    expect(dashboardCss).toContain('.print-weekly-report .weekly-print-grid');
    expect(dashboardCss).toMatch(/\.print-weekly-report \.weekly-print-total-amount\s*\{[^}]*font-size:\s*38px !important/s);
    expect(dashboardCss).toMatch(/\.print-weekly-report \.recharts-legend-wrapper\s*\{[^}]*display:\s*none !important/s);
  });
});
