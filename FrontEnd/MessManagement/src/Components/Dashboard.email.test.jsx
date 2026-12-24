import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import DashBoard from './Dashboard';

vi.mock('axios');

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('Dashboard expense email (single-step, no confirmation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/emails')) return Promise.resolve({ data: { emails: [] } });
      return Promise.resolve({ data: [] }); // VendorExpiryModal: nothing expiring
    });
    axios.post.mockResolvedValue({ data: {} });
    global.fetch = vi.fn((url) => {
      const u = String(url);
      let data = [];
      if (u.includes('/attendance/report/daily')) {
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

  it('All Expenses: one Send Email click validates and sends (no confirmation step)', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Email All Expenses' }));
    expect(await screen.findByText('Send All Expenses Report')).toBeInTheDocument();
    expect(screen.queryByText('Confirm Email')).toBeNull();

    await user.type(screen.getByLabelText('To (Recipient Email) *'), 'boss@example.com');
    await user.click(screen.getByRole('button', { name: 'Send Email' }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/graph/send-all-expenses-email'),
        expect.objectContaining({ recipientEmail: 'boss@example.com' })
      )
    );
    // Modal closed after the single-step send; no confirmation appeared.
    await waitFor(() => expect(screen.queryByText('Send All Expenses Report')).toBeNull());
    expect(screen.queryByText('Confirm Email')).toBeNull();
  });

  it('Weekly Expense: invalid recipient is rejected without sending; valid sends in one click', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter>
        <DashBoard />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Email Weekly Expense' }));
    expect(await screen.findByText('Send Weekly Expense Report')).toBeInTheDocument();

    const input = screen.getByLabelText('To (Recipient Email) *');
    await user.type(input, 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Send Email' }));
    expect(axios.post).not.toHaveBeenCalled();
    expect(screen.getByText('Send Weekly Expense Report')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'team@example.com');
    await user.click(screen.getByRole('button', { name: 'Send Email' }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/graph/send-weekly-expense-email'),
        expect.objectContaining({ recipientEmail: 'team@example.com' })
      )
    );
    expect(screen.queryByText('Confirm Email')).toBeNull();
  });
});
