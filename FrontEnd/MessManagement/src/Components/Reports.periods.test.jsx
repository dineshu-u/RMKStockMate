import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
});
