import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import VendorList from './VendorList';

vi.mock('axios');

describe('VendorList mail (no confirmation step)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({
      data: [
        { id: 1, name: 'Fresh Foods', address: 'Chennai', license_no: 'LIC1', validity: '2025-01-01 to 2030-01-01' },
      ],
    });
    axios.post.mockResolvedValue({ data: { message: 'ok' } });
  });

  afterEach(() => {
    cleanup();
  });

  it('sends on a single Send Email click, with no "Yes, Send Email" confirmation step', async () => {
    const user = userEvent.setup({ delay: null });
    render(<VendorList />);

    await user.click(await screen.findByRole('button', { name: 'Send Mail' }));
    expect(await screen.findByText('Send Vendor List Report')).toBeInTheDocument();
    expect(screen.queryByText('Send this report email?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yes, Send Email' })).toBeNull();

    await user.type(screen.getByPlaceholderText('name@example.com'), 'office@example.com');
    await user.click(screen.getByRole('button', { name: 'Send Email' }));

    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    const [url, payload] = axios.post.mock.calls[0];
    expect(String(url)).toContain('/event/vendors/send-report');
    expect(payload).toMatchObject({ recipientEmail: 'office@example.com' });
    expect(axios.post).toHaveBeenCalledTimes(1);
  });
});
