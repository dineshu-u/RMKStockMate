import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import PrintMonthlyReport from './PrintMonthlyReport';

vi.mock('axios');

describe('PrintMonthlyReport saved email picker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/emails')) {
        return Promise.resolve({
          data: [
            { id: 1, email: 'office@rmkec.ac.in', label: 'RMK Office', category: 'general' },
            { id: 2, email: 'warden@example.com', label: 'Hostel Warden', category: 'all' },
          ],
        });
      }
      if (u.includes('/monthly/report')) {
        return Promise.resolve({ data: [] });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    axios.post.mockResolvedValue({ data: { message: 'ok' } });
  });

  afterEach(() => {
    cleanup();
  });

  it('searches saved emails in the Monthly report modal and fills the To field', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/dashboard/reports/monthly',
            state: { fromDate: '2026-11-01', toDate: '2026-11-30' },
          },
        ]}
      >
        <PrintMonthlyReport />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Send Report' }));
    const toInput = await screen.findByLabelText(/To \(Recipient Email\)/);

    await user.type(toInput, 'rmk');
    expect(await screen.findByText('RMK Office')).toBeInTheDocument();

    await user.click(screen.getByText('office@rmkec.ac.in'));
    expect(toInput).toHaveValue('office@rmkec.ac.in');
  });
});
