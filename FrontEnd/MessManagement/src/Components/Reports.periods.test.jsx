import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import Reports from './Reports';

describe('Reports period boxes', () => {
  afterEach(() => {
    cleanup();
  });

  it('centers period headings and the From/To picker row in every dual-date card', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/reports']}>
        <Reports />
      </MemoryRouter>
    );

    // All three dual-date cards (Item-wise, Category, Monthly Matrix).
    const period1Headings = await screen.findAllByText('Period 1 (Older Period)');
    const period2Headings = await screen.findAllByText('Period 2 (Newer Period)');
    expect(period1Headings).toHaveLength(3);
    expect(period2Headings).toHaveLength(3);

    for (const heading of [...period1Headings, ...period2Headings]) {
      expect(getComputedStyle(heading).textAlign).toBe('center');

      // The pickers row is the sibling container right after the heading.
      const row = heading.nextElementSibling;
      expect(row).toBeTruthy();
      const style = getComputedStyle(row);
      expect(style.display).toBe('flex');
      expect(style.justifyContent).toBe('center');
      expect(style.flexWrap).toBe('wrap');

      // Both date inputs live inside that centered row.
      expect(row.querySelectorAll('input').length).toBeGreaterThanOrEqual(2);
    }
  });

  it('single-date cards also render their From/To pickers', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/reports']}>
        <Reports />
      </MemoryRouter>
    );

    expect((await screen.findAllByLabelText('From Date')).length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('To Date').length).toBeGreaterThan(0);
    expect(screen.getByText('Monthly Ledger Report')).toBeInTheDocument();
    expect(screen.getByText('Category-wise Summary')).toBeInTheDocument();
  });

  it('single-date cards have This Month / Previous Month quick buttons that fill From/To', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/dashboard/reports']}>
        <Reports />
      </MemoryRouter>
    );

    const monthlyCard = (await screen.findByText('Monthly Ledger Report')).closest('div');
    const categoryCard = screen.getByText('Category-wise Summary').closest('div');

    // Both single-date cards get both quick buttons.
    expect(within(monthlyCard).getByRole('button', { name: 'This Month' })).toBeInTheDocument();
    expect(within(monthlyCard).getByRole('button', { name: 'Previous Month' })).toBeInTheDocument();
    expect(within(categoryCard).getByRole('button', { name: 'This Month' })).toBeInTheDocument();
    expect(within(categoryCard).getByRole('button', { name: 'Previous Month' })).toBeInTheDocument();

    const inputValues = (card) => [...card.querySelectorAll('input')].map((i) => i.value);
    const today = dayjs();

    // Monthly Ledger: "This Month" fills 1st of this month -> today.
    await user.click(within(monthlyCard).getByRole('button', { name: 'This Month' }));
    expect(inputValues(monthlyCard)).toContain(today.startOf('month').format('YYYY-MM-DD'));
    expect(inputValues(monthlyCard)).toContain(today.format('YYYY-MM-DD'));

    // Monthly Ledger: "Previous Month" fills the whole of last month.
    const lastMonth = today.subtract(1, 'month');
    await user.click(within(monthlyCard).getByRole('button', { name: 'Previous Month' }));
    expect(inputValues(monthlyCard)).toContain(lastMonth.startOf('month').format('YYYY-MM-DD'));
    expect(inputValues(monthlyCard)).toContain(lastMonth.endOf('month').format('YYYY-MM-DD'));

    // Category-wise: presets work independently of the Monthly card.
    await user.click(within(categoryCard).getByRole('button', { name: 'This Month' }));
    expect(inputValues(categoryCard)).toContain(today.startOf('month').format('YYYY-MM-DD'));
    expect(inputValues(categoryCard)).toContain(today.format('YYYY-MM-DD'));
  });
});
