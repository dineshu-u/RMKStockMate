import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Swal from 'sweetalert2';
import { readFileSync } from 'fs';
import { join } from 'path';
import RecentlyDeleted from './RecentlyDeleted';
import RecentlyDeletedDetail from './RecentlyDeletedDetail';

vi.mock('axios');
vi.mock('sweetalert2', () => ({
  default: ({
    fire: vi.fn(async () => ({ isConfirmed: true })),
  }),
}));

const PURCHASE_ROW = {
  id: 5,
  item: 'Chicken',
  category: 'Meat',
  quantity: 10,
  amountkg: 100,
  amount: 1000,
  date: '2026-12-01',
  deleted_at: '2026-12-20T10:00:00.000Z',
  daysLeft: 19,
};

function renderLanding() {
  render(
    <MemoryRouter initialEntries={['/dashboard/recently-deleted']}>
      <Routes>
        <Route path="/dashboard/recently-deleted" element={<RecentlyDeleted />} />
        <Route
          path="/dashboard/recently-deleted/:type"
          element={<div>Category detail page</div>}
        />
      </Routes>
    </MemoryRouter>
  );
}

function renderDetail(type) {
  render(
    <MemoryRouter initialEntries={[`/dashboard/recently-deleted/${type}`]}>
      <Routes>
        <Route
          path="/dashboard/recently-deleted/:type"
          element={<RecentlyDeletedDetail />}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('RecentlyDeleted landing page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation(async (url) => {
      if (String(url).includes('/recently-deleted/counts')) {
        return { data: { purchase: 2, dispatch: 0, events: 1, gallery: 3, vendors: 4 } };
      }
      return { data: [] };
    });
  });

  afterEach(() => cleanup());

  it('shows five category cards (incl. Vendors) with deleted count badges', async () => {
    renderLanding();

    expect(await screen.findByText('Recently Deleted')).toBeInTheDocument();
    for (const title of ['Purchase', 'Dispatch', 'Events', 'Gallery', 'Vendors']) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    expect(screen.getByLabelText('2 deleted')).toBeInTheDocument();
    expect(screen.getByLabelText('0 deleted')).toBeInTheDocument();
    expect(screen.getByLabelText('1 deleted')).toBeInTheDocument();
    expect(screen.getByLabelText('3 deleted')).toBeInTheDocument();
    expect(screen.getByLabelText('4 deleted')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /vendors: 4 deleted/i })).toHaveAttribute(
      'href',
      '/dashboard/recently-deleted/vendors'
    );
    expect(screen.getByText(/automatically deleted permanently after 30 days/i)).toBeInTheDocument();
  });

  it('clicking a card opens that category', async () => {
    const user = userEvent.setup({ delay: null });
    renderLanding();

    await user.click(await screen.findByRole('link', { name: /purchase: 2 deleted/i }));
    expect(await screen.findByText('Category detail page')).toBeInTheDocument();
  });
});

describe('RecentlyDeletedDetail page (Purchase)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    axios.get.mockResolvedValue({ data: [PURCHASE_ROW] });
    axios.post.mockResolvedValue({ data: { message: 'Restored successfully.' } });
    axios.delete.mockResolvedValue({ data: { message: 'Deleted permanently.' } });
  });

  afterEach(() => cleanup());

  it('lists deleted items with details, deleted date and days-left badge', async () => {
    renderDetail('purchase');

    expect(await screen.findByText('Chicken')).toBeInTheDocument();
    expect(screen.getByText('Back to Recently Deleted')).toBeInTheDocument();
    expect(
      screen.getByText('Items are automatically deleted permanently after 30 days')
    ).toBeInTheDocument();
    expect(screen.getByText('19 days left')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /empty section/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^restore$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /delete permanently/i })).toBeInTheDocument();
  });

  it('Restore posts and refreshes the list', async () => {
    const user = userEvent.setup({ delay: null });
    renderDetail('purchase');

    await user.click(await screen.findByRole('button', { name: /^restore$/i }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/recently-deleted/purchase/5/restore')
      )
    );
  });

  it('Delete Permanently confirms, then calls the permanent endpoint', async () => {
    const user = userEvent.setup({ delay: null });
    renderDetail('purchase');

    await user.click(await screen.findByRole('button', { name: /delete permanently/i }));
    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith(
        expect.stringContaining('/recently-deleted/purchase/5/permanent')
      )
    );
    expect(Swal.fire).toHaveBeenCalled();
  });

  it('Empty Section confirms, then empties the section', async () => {
    const user = userEvent.setup({ delay: null });
    renderDetail('purchase');

    await user.click(await screen.findByRole('button', { name: /empty section/i }));
    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith(
        expect.stringContaining('/recently-deleted/purchase/empty')
      )
    );
  });
});

describe('RecentlyDeletedDetail page (Gallery)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({
      data: [
        {
          id: 7,
          kind: 'photo',
          title: 'team.jpg',
          name: 'team.jpg',
          filename: '7_1_abcd.webp',
          url: '/uploads/event-photos/7_1_abcd.webp',
          deleted_at: '2026-12-25T10:00:00.000Z',
          daysLeft: 24,
        },
      ],
    });
    axios.post.mockResolvedValue({ data: {} });
  });

  afterEach(() => cleanup());

  it('shows photo thumbnails and restores with the photo kind', async () => {
    const user = userEvent.setup({ delay: null });
    renderDetail('gallery');

    expect(await screen.findByText('team.jpg')).toBeInTheDocument();
    expect(screen.getByText('Photo')).toBeInTheDocument();
    const img = screen.getByAltText('team.jpg');
    expect(img.getAttribute('src')).toContain('7_1_abcd.webp');

    await user.click(screen.getByRole('button', { name: /^restore$/i }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/recently-deleted/gallery/7/restore?kind=photo')
      )
    );
  });
});

describe('RecentlyDeletedDetail page (Vendors)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    axios.get.mockResolvedValue({
      data: [
        {
          id: 3,
          name: 'Fresh Foods',
          address: 'Chennai',
          license_no: 'LIC-123',
          validity: '2026-01-01 to 2026-12-31',
          expiryDate: '2026-12-31',
          deleted_at: '2026-12-20T10:00:00.000Z',
          daysLeft: 12,
        },
      ],
    });
    axios.post.mockResolvedValue({ data: { message: 'Restored successfully.' } });
  });

  afterEach(() => cleanup());

  it('shows vendor name, license, expiry date and days left', async () => {
    renderDetail('vendors');

    expect(await screen.findByText('Fresh Foods')).toBeInTheDocument();
    expect(screen.getByText('License: LIC-123')).toBeInTheDocument();
    expect(screen.getByText('31 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('12 days left')).toBeInTheDocument();
    expect(screen.getByText('Contact / Phone')).toBeInTheDocument();
  });

  it('Restore posts to the vendors restore endpoint', async () => {
    const user = userEvent.setup({ delay: null });
    renderDetail('vendors');

    await user.click(await screen.findByRole('button', { name: /^restore$/i }));
    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/recently-deleted/vendors/3/restore')
      )
    );
  });
});

describe('RecentlyDeletedDetail alignment source guards', () => {
  afterEach(() => cleanup());

  it('detail tables use consistent padding, middle alignment and clean wrapping', () => {
    const src = readFileSync(
      join(process.cwd(), 'src/Components/RecentlyDeletedDetail.jsx'),
      'utf8'
    );
    expect(src).toContain('padding: 12px 14px');
    expect(src).toContain('vertical-align: middle');
    expect(src).toContain('white-space: normal');
    expect(src).toContain('word-break: break-word');
    expect(src).toContain('overflow-x: auto');
    // Numeric/date/badge/action columns are aligned consistently.
    expect(src).toContain("textAlign: 'right'");
    expect(src).toContain("textAlign: 'center'");
    expect(src).toContain('justify-content: center');
  });

  it('landing grid centers the second row of the 3+2 layout', () => {
    const src = readFileSync(
      join(process.cwd(), 'src/Components/RecentlyDeleted.jsx'),
      'utf8'
    );
    expect(src).toContain("type: 'vendors'");
    expect(src).toContain('nth-child(4)');
    expect(src).toContain('nth-child(5)');
  });
});
