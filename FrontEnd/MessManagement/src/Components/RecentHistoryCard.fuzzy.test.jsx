import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import RecentHistoryCard from './RecentHistoryCard';
import { searchItems } from '../utils/itemSearch';

vi.mock('axios');

const PURCHASE_ROWS = [
  { id: 1, item: 'CHICKEN', category: 'MEAT', quantity: 10, amountkg: 100, amount: 1000, date: '2026-12-01' },
  { id: 2, item: 'RICE', category: 'GRAINS', quantity: 50, amountkg: 60, amount: 3000, date: '2026-12-02' },
  { id: 3, item: 'ONION', category: 'VEGETABLE', quantity: 20, amountkg: 40, amount: 800, date: '2026-11-15' },
];

const DISPATCH_ROWS = [
  { id: 1, item: 'CHICKEN', category: 'MEAT', RMK: 5, RMD: 2, RMKCET: 0, RMKSCHOOL: 3, quantity: 10, date: '2026-12-03' },
  { id: 2, item: 'RICE', category: 'GRAINS', RMK: 10, RMD: 0, RMKCET: 0, RMKSCHOOL: 0, quantity: 10, date: '2026-12-04' },
];

// Simulates the real backend: SQL LIKE over item/category/date
// (both date formats) before LIMIT; typos match nothing server-side.
const serverRecent = (rows, url) => {
  const u = String(url);
  const param = (name) => {
    const m = u.match(new RegExp(`[?&]${name}=([^&]*)`));
    return m ? decodeURIComponent(m[1]) : '';
  };
  const search = param('search').toLowerCase();
  const date = param('date');
  const limit = parseInt(param('limit'), 10) || 30;
  let out = rows;
  if (search) {
    out = out.filter((r) => {
      const formatted = r.date ? `${r.date.slice(8, 10)}-${r.date.slice(5, 7)}-${r.date.slice(0, 4)}` : '';
      return (
        String(r.item || '').toLowerCase().includes(search) ||
        String(r.category || '').toLowerCase().includes(search) ||
        String(r.date || '').includes(search) ||
        formatted.includes(search)
      );
    });
  }
  if (date) out = out.filter((r) => r.date === date);
  return out.slice(0, limit);
};

const setupAxios = () => {
  axios.get.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/purchase/recent')) return Promise.resolve({ data: serverRecent(PURCHASE_ROWS, u) });
    if (u.includes('/dispatch/recent')) return Promise.resolve({ data: serverRecent(DISPATCH_ROWS, u) });
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
};

const visibleItems = () =>
  Array.from(document.querySelectorAll('tbody tr')).map(
    (tr) => tr.querySelectorAll('td')[1]?.textContent
  );

describe('RecentHistoryCard fuzzy search (shared itemSearch helper)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAxios();
  });

  afterEach(() => {
    cleanup();
  });

  it('empty query keeps the full history in its original order', async () => {
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    expect(visibleItems()).toEqual(['CHICKEN', 'RICE', 'ONION']);
  });

  it('typo "chiken": server LIKE finds nothing, unfiltered fallback fetch + Fuse finds CHICKEN', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    const callsBefore = axios.get.mock.calls.length;
    const input = screen.getByLabelText('Search recent history');
    await user.type(input, 'chiken');

    // Instant client-side ranking over already-loaded rows.
    await waitFor(() => expect(visibleItems()).toEqual(['CHICKEN']));
    // The debounced server search fires with the typo (server returns
    // nothing for it), then the fallback refetches WITHOUT a search
    // term so the shared Fuse ranking can find the intended row.
    await waitFor(() => {
      const urls = axios.get.mock.calls.slice(callsBefore).map(([url]) => String(url));
      const searchIdx = urls.findIndex((u) => u.includes('search=chiken'));
      expect(searchIdx).toBeGreaterThan(-1);
      expect(urls.slice(searchIdx + 1).some((u) => !u.includes('search='))).toBe(true);
    });
    expect(visibleItems()).toEqual(['CHICKEN']);
  });

  it('matches by category, then by date', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    const input = screen.getByLabelText('Search recent history');

    await user.type(input, 'grains');
    await waitFor(() => expect(visibleItems()).toEqual(['RICE']));

    await user.clear(input);
    await user.type(input, '2026-12-02');
    await waitFor(() => expect(visibleItems()).toEqual(['RICE']));
  });

  it('clear (×) button empties the search and restores the full ordered history', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    const input = screen.getByLabelText('Search recent history');
    await user.type(input, 'rice');
    await waitFor(() => expect(visibleItems()).toEqual(['RICE']));

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(visibleItems()).toEqual(['CHICKEN', 'RICE', 'ONION']);
  });

  it('shows "No matching entries found" when nothing matches', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    await user.type(screen.getByLabelText('Search recent history'), 'zzzzzqq');
    expect(await screen.findByText('No matching entries found')).toBeInTheDocument();
  });

  it('dispatch mode: fuzzy item search, category and date search', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="dispatch" items={[]} />);
    await screen.findByText('2026-12-03');

    const input = screen.getByLabelText('Search recent history');

    await user.type(input, 'chiken');
    await waitFor(() => expect(visibleItems()).toEqual(['CHICKEN']));

    await user.clear(input);
    await user.type(input, 'meat');
    await waitFor(() => expect(visibleItems()).toEqual(['CHICKEN']));

    await user.clear(input);
    await user.type(input, '2026-12-04');
    await waitFor(() => expect(visibleItems()).toEqual(['RICE']));
  });

  it('helper hierarchy: item-name matches outrank category-only matches', () => {
    const ranked = searchItems(
      [
        { item: 'RICE', category: 'MEAT' },
        { item: 'MEAT BALLS', category: 'SNACK' },
      ],
      'meat'
    );
    expect(ranked.map((r) => r.item)).toEqual(['MEAT BALLS', 'RICE']);
  });
});
