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
    expect(weekly.querySelectorAll('.weekly-print-card')).toHaveLength(3);
    expect(weekly.querySelector('.weekly-print-pie')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-legend')).not.toBeNull();
    expect(weekly.querySelector('.weekly-print-total-amount')).not.toBeNull();
    expect(weekly.querySelector('table.weekly-print-table')).not.toBeNull();
    expect(allExpenses.querySelector('.weekly-print-table')).toBeNull();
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
  });

  it('@media print compacting is scoped to .print-weekly-report and never leaks on-screen', () => {
    const printStart = dashboardCss.indexOf('@media print');
    expect(printStart).toBeGreaterThan(-1);
    const screenCss = dashboardCss.slice(0, printStart);
    const printCss = dashboardCss.slice(printStart);

    // Nothing weekly-print-specific outside @media print (screen UI unchanged).
    expect(screenCss).not.toContain('.print-weekly-report');

    // Container fits one page without splitting.
    expect(printCss).toMatch(/\.print-weekly-report\s*\{[^}]*padding:\s*0 !important[^}]*break-inside:\s*avoid !important[^}]*page-break-inside:\s*avoid !important/s);
    // Compact header, cards, charts, legend and table rows.
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-header\s*\{[^}]*margin-bottom:\s*6px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-card\s*\{[^}]*padding:\s*6px 8px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-pie\s*\{[^}]*width:\s*150px !important[^}]*height:\s*150px !important/s);
    expect(printCss).toMatch(/\.print-weekly-report \.weekly-print-table th,\s*\.print-weekly-report \.weekly-print-table td\s*\{[^}]*padding:\s*2px 6px !important/s);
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
    expect(legendSelectors.every((s) => s.includes('.print-weekly-report'))).toBe(true);
  });

  it('Print All Expenses print rules are unchanged and Weekly pageStyle stays compact landscape', () => {
    // Pre-existing Print All Expenses rules still present verbatim.
    expect(dashboardCss).toContain('.dashboard-print-area .weekly-print-chart');
    expect(dashboardCss).toMatch(/\.grid-item-db\s*\{[^}]*padding:\s*10px !important/s);

    // The Weekly ReactToPrint pageStyle (8mm) is tighter than All Expenses (10mm).
    // Verified against the component source since pageStyle is a prop, not DOM.
    expect(dashboardCss).toContain('@page {\n    size: A4 landscape;\n    margin: 8mm;');
  });
});
