import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { toast } from 'react-toastify';
import VendorList from './VendorList';

vi.mock('axios');
vi.mock('react-toastify', () => {
  const toastMock = vi.fn(() => 4242);
  toastMock.success = vi.fn(() => 5050);
  toastMock.error = vi.fn(() => 6060);
  toastMock.dismiss = vi.fn();
  return { toast: toastMock, ToastContainer: () => null, default: toastMock };
});

const VENDOR = {
  id: 3,
  name: 'Fresh Foods',
  address: 'Chennai',
  license_no: 'LIC-123',
  validity: '2026-01-01 to 2026-12-31',
};

let lastToastCall = null;

describe('VendorList delete (10-second Undo toast)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastToastCall = null;
    toast.mockImplementation((content, options) => {
      lastToastCall = { content, options };
      return 4242;
    });
    axios.get.mockResolvedValue({ data: [VENDOR] });
    axios.delete.mockResolvedValue({ data: { message: 'Vendor deleted successfully' } });
    axios.post.mockResolvedValue({ data: { message: 'Restored successfully.' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('deleting a vendor shows the 10s Undo toast; Undo restores and refreshes the list', async () => {
    const user = userEvent.setup({ delay: null });
    render(<VendorList />);

    expect(await screen.findByText('Fresh Foods')).toBeInTheDocument();

    // Row icon buttons: Edit then Delete (last button on the page).
    const buttons = screen.getAllByRole('button');
    await user.click(buttons[buttons.length - 1]);

    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith(expect.stringContaining('/event/vendors/3'))
    );
    await waitFor(() => expect(screen.queryByText('Fresh Foods')).not.toBeInTheDocument());

    // The react-toastify Undo toast (10s, pausable, top-right).
    expect(toast).toHaveBeenCalledTimes(1);
    expect(lastToastCall.options).toEqual({
      position: 'top-right',
      autoClose: 10000,
      pauseOnHover: true,
      closeOnClick: false,
      hideProgressBar: false,
    });

    // Render the toast body as Toastify would, then click Undo.
    const node = lastToastCall.content({
      closeToast: vi.fn(),
      toastProps: { toastId: 4242 },
    });
    render(<>{node}</>);
    expect(screen.getByText('Fresh Foods deleted.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    });

    expect(toast.dismiss).toHaveBeenCalledWith(4242);
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/recently-deleted/vendors/3/restore')
    );
    expect(toast.success).toHaveBeenCalledWith('Restored', {
      position: 'top-right',
      autoClose: 2000,
      pauseOnHover: false,
      hideProgressBar: false,
    });

    // The restored vendor reappears after the list refresh.
    expect(await screen.findByText('Fresh Foods')).toBeInTheDocument();
  });
});
