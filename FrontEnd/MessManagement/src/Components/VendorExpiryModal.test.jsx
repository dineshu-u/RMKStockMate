import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import VendorExpiryModal from './VendorExpiryModal';

vi.mock('axios');

const VENDORS = [
  { id: 1, name: 'Old Vendor', expiryDate: '2026-12-14', status: 'expired', daysRemaining: -2 },
  { id: 2, name: 'Soon Vendor', expiryDate: '2026-12-18', status: 'expiring_soon', daysRemaining: 2 },
];

const renderModal = (withRoutes = false) =>
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <VendorExpiryModal />
      {withRoutes && (
        <Routes>
          <Route path="/dashboard/vendors" element={<div>VendorsPage</div>} />
        </Routes>
      )}
    </MemoryRouter>
  );

describe('VendorExpiryModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    axios.get.mockResolvedValue({
      data: { days: 3, expiredCount: 1, expiringSoonCount: 1, vendors: VENDORS },
    });
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
  });

  it('opens automatically with summary, badges and formatted expiry dates', async () => {
    renderModal();

    expect(await screen.findByText('Vendor Contract Alert')).toBeInTheDocument();
    expect(screen.getByText(/1 vendor expired and 1 expiring within 3 days/)).toBeInTheDocument();
    expect(screen.getByText('Old Vendor')).toBeInTheDocument();
    expect(screen.getByText('Expired 2 days ago')).toBeInTheDocument();
    expect(screen.getByText('Licence expiry: 14 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('Soon Vendor')).toBeInTheDocument();
    expect(screen.getByText('Expires in 2 days')).toBeInTheDocument();
    expect(
      axios.get.mock.calls.some(([url]) =>
        String(url).includes('/event/vendors/expiring?days=3')
      )
    ).toBe(true);
  });

  it('Dismiss closes it and suppresses it for the rest of the session', async () => {
    const user = userEvent.setup({ delay: null });
    renderModal();

    await user.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(window.sessionStorage.getItem('vendorExpiryDismissed')).toBe('1');
    await waitFor(() => {
      expect(screen.queryByText('Vendor Contract Alert')).not.toBeInTheDocument();
    });

    // A remount in the same session does not fetch or reopen.
    axios.get.mockClear();
    cleanup();
    renderModal();
    expect(axios.get).not.toHaveBeenCalled();
    expect(screen.queryByText('Vendor Contract Alert')).not.toBeInTheDocument();
  });

  it('View Vendors navigates to the vendors page and closes the modal', async () => {
    const user = userEvent.setup({ delay: null });
    renderModal(true);

    await user.click(await screen.findByRole('button', { name: 'View Vendors' }));

    expect(await screen.findByText('VendorsPage')).toBeInTheDocument();
    expect(screen.queryByText('Vendor Contract Alert')).not.toBeInTheDocument();
  });

  it('stays hidden and does not fetch when already dismissed this session', async () => {
    window.sessionStorage.setItem('vendorExpiryDismissed', '1');
    renderModal();

    expect(axios.get).not.toHaveBeenCalled();
    expect(screen.queryByText('Vendor Contract Alert')).not.toBeInTheDocument();
  });
});
