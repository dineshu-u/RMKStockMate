import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { toast } from 'react-toastify';
import EventPhotos from './EventPhotos';

vi.mock('axios');
vi.mock('react-toastify', () => {
  const toastMock = vi.fn(() => 4242);
  toastMock.success = vi.fn(() => 5050);
  toastMock.error = vi.fn(() => 6060);
  toastMock.warning = vi.fn(() => 7070);
  toastMock.dismiss = vi.fn();
  return { toast: toastMock, ToastContainer: () => null, default: toastMock };
});

const PHOTOS = [
  { id: 11, filename: 'a.webp', original_name: 'a.jpg', file_size: 700000, mime_type: 'image/webp', caption: null, url: '/uploads/event-photos/a.webp' },
  { id: 12, filename: 'b.webp', original_name: 'b.jpg', file_size: 700000, mime_type: 'image/webp', caption: null, url: '/uploads/event-photos/b.webp' },
  { id: 13, filename: 'c.webp', original_name: 'c.jpg', file_size: 100000, mime_type: 'image/webp', caption: null, url: '/uploads/event-photos/c.webp' },
];

async function renderGallery() {
  const user = userEvent.setup({ delay: null });
  const photoRef = { current: null };
  render(<EventPhotos ref={photoRef} albumId={9} albumName="Pongal Day" />);
  await screen.findByText('a.jpg');
  return { user, photoRef };
}

describe('EventPhotos Select Photos -> Send Photos (email)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation(async (url) => {
      if (String(url).includes('/emails')) return { data: [] };
      return { data: PHOTOS };
    });
    axios.post.mockResolvedValue({ data: { message: 'Photos sent successfully to office@example.com' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('selection mode: checkboxes, Select All toggle, Cancel exits and clears', async () => {
    const { user, photoRef } = await renderGallery();

    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Select Photos' }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Select All' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // Still "Select Photos" while nothing is picked.
    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();

    await user.click(screen.getAllByRole('checkbox')[0]);
    // "Select Photos" keeps its fixed label; sending now happens from the
    // album header's "Send Photos (N)" button -- none lives in this bar.
    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send Photos/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();
  });

  it('Select All picks everything; toggling again clears; main button at 0 exits mode', async () => {
    const { user, photoRef } = await renderGallery();

    await user.click(screen.getByRole('button', { name: 'Select Photos' }));
    await user.click(screen.getByRole('button', { name: 'Select All' }));
    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deselect All' })).toBeInTheDocument();
    // No send button in the grid bar; it moved to the album header.
    expect(screen.queryByRole('button', { name: /Send Photos/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Deselect All' }));
    expect(screen.queryByRole('button', { name: /Send Photos/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Select Photos' }));
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('Send Photos (N) opens the email modal and posts the selection', async () => {
    const { user, photoRef } = await renderGallery();

    await user.click(screen.getByRole('button', { name: 'Select Photos' }));
    await user.click(screen.getByRole('button', { name: 'Select All' }));

    // No send button in the grid bar; the header's "Send Photos (3)" opens
    // the same modal via the exposed ref.
    expect(screen.queryByRole('button', { name: /Send Photos/ })).not.toBeInTheDocument();
    photoRef.current.openEmailModal();

    const dialog = await screen.findByRole('dialog', { name: 'Send Photos' });
    expect(within(dialog).getByLabelText('Subject')).toHaveValue(
      'RMKStockMate - Event Photos: Pongal Day'
    );
    expect(within(dialog).getByText('3 photos selected (1.4 MB)')).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/To \(Recipient Email\)/),
      'office@example.com'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Send Email' }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/event-photos/send-email'),
        expect.objectContaining({
          to: 'office@example.com',
          subject: 'RMKStockMate - Event Photos: Pongal Day',
          photoIds: [11, 12, 13],
          albumName: 'Pongal Day',
        })
      )
    );
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('Photos sent successfully')
    );

    // Modal closed and selection mode exited cleanly.
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Send Photos' })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: 'Select Photos' })).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('backend oversize rejection surfaces via error toast and keeps the modal open', async () => {
    axios.post.mockRejectedValueOnce({
      response: {
        data: { message: 'Selected photos are too large for email (over 20 MB). Please send fewer photos at once.' },
      },
    });
    const { user, photoRef } = await renderGallery();

    await user.click(screen.getByRole('button', { name: 'Select Photos' }));
    await user.click(screen.getAllByRole('checkbox')[0]);
    photoRef.current.openEmailModal();

    const dialog = await screen.findByRole('dialog', { name: 'Send Photos' });
    await user.type(
      within(dialog).getByLabelText(/To \(Recipient Email\)/),
      'office@example.com'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Send Email' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Selected photos are too large for email (over 20 MB). Please send fewer photos at once.'
      )
    );
    expect(screen.getByRole('dialog', { name: 'Send Photos' })).toBeInTheDocument();
  });
});
