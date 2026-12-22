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

const setupAxios = () => {
  axios.get.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/purchase/recent')) return Promise.resolve({ data: PURCHASE_ROWS });
    if (u.includes('/dispatch/recent')) return Promise.resolve({ data: DISPATCH_ROWS });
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

  it('typo "chiken" still finds CHICKEN instantly (Fuse fallback), then a debounced server re-search fires', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    const callsBefore = axios.get.mock.calls.length;
    const input = screen.getByLabelText('Search recent history');
    await user.type(input, 'chiken');

    // Instant client-side ranking over already-loaded rows.
    await waitFor(() => expect(visibleItems()).toEqual(['CHICKEN']));
    // The debounced (250ms) server search then refetches across the full
    // table with the raised limit, so matches beyond the latest 30 are found.
    await waitFor(() => expect(axios.get.mock.calls.length).toBeGreaterThan(callsBefore));
    const urls = axios.get.mock.calls.map(([url]) => String(url));
    expect(urls.at(-1)).toContain('/purchase/recent?');
    expect(urls.at(-1)).toContain('search=chiken');
    expect(urls.at(-1)).toContain('limit=200');
    expect(visibleItems()).toEqual(['CHICKEN']);
  });

  it('matches by category, then by raw and formatted date', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="purchase" items={[]} />);
    await screen.findByText('2026-12-01');

    const input = screen.getByLabelText('Search recent history');

    await user.type(input, 'grains');
    await waitFor(() => expect(visibleItems()).toEqual(['RICE']));

    await user.clear(input);
    await user.type(input, '2026-12-02');
    await waitFor(() => expect(visibleItems()).toEqual(['RICE']));

    await user.clear(input);
    await user.type(input, '01-12-2026');
    await waitFor(() => expect(visibleItems()).toEqual(['CHICKEN']));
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

  it('dispatch mode: fuzzy item search and campus/date other-field search', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentHistoryCard mode="dispatch" items={[]} />);
    await screen.findByText('2026-12-03');

    const input = screen.getByLabelText('Search recent history');

    await user.type(input, 'chiken');
    await waitFor(() => expect(visibleItems()).toEqual(['CHICKEN']));

    await user.clear(input);
    await user.type(input, 'schools');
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
