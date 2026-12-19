import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import PrintAttendanceReport from './PrintAttendanceReport';

vi.mock('axios');

describe('PrintAttendanceReport spacing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/attendance/config')) {
        return Promise.resolve({
          data: {
            institutions: [
              { id: 1, name: 'RMK', categories: [{ id: 1, name: 'Students' }] },
            ],
          },
        });
      }
      if (u.includes('/attendance/report/daily')) {
        return Promise.resolve({
          data: {
            date: '2026-12-16',
            institutions: [
              {
                id: 1,
                name: 'RMK',
                categories: [{ id: 1, name: 'Students', headcount: 500 }],
                total: 500,
                complete: true,
              },
            ],
            categoryTotals: [{ id: 1, name: 'Students', total: 500, missingCount: 0 }],
            grandTotal: 500,
            complete: true,
            recordedPairs: 1,
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('separates buttons, tabs, filter row and report card with clear gaps', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/attendance-report']}>
        <PrintAttendanceReport />
      </MemoryRouter>
    );

    // Capitalized Residential Mail button beside the other actions.
    expect(
      await screen.findByRole('button', { name: 'Residential Mail' })
    ).toBeInTheDocument();

    // Mode tabs have margin below them (floating date labels clear the buttons).
    const dailyTab = screen.getByRole('button', { name: 'Daily Summary' });
    const tabsRow = dailyTab.parentElement;
    expect(getComputedStyle(tabsRow).marginBottom).toBe('18px');

    // Filter selects are 44px tall; table headers are 15px.
    const institutionSelect = screen.getByDisplayValue('All Institutions');
    expect(getComputedStyle(institutionSelect).height).toBe('44px');
    const headerCell = await screen.findByRole('columnheader', { name: 'Students' });
    expect(getComputedStyle(headerCell).fontSize).toBe('15px');
  });
});
