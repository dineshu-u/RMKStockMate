import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Purchase from './Purchase';
import Dispatch from './Dispatch';
import { getDraft, saveDraft, deleteDraft } from '../utils/drafts';

vi.mock('axios');

// SweetAlert2 needs window.matchMedia in jsdom; auto-confirm instead.
// Plain async fn (not vi.fn) so restoreAllMocks cannot strip it.
vi.mock('sweetalert2', () => ({
  default: { fire: async () => ({ isConfirmed: true }) },
}));

vi.mock('../utils/drafts', () => ({
  getDraft: vi.fn(),
  saveDraft: vi.fn(async () => ({ saved: true })),
  deleteDraft: vi.fn(async () => ({ deleted: true })),
  getCurrentUserKey: () => 'test-user',
}));

const ITEMS = [
  { item: 'CHICKEN', category: 'MEAT' },
  { item: 'RICE', category: 'GRAINS' },
];

const RECENT_ROW = {
  id: 11,
  item: 'CHICKEN',
  category: 'MEAT',
  quantity: 10,
  amountkg: 100,
  amount: 1000,
  date: '2026-12-01',
};

// Mutable so a test can simulate stock changing server-side mid-session.
let liveStock = 500;

const setupAxios = () => {
  axios.get.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/purchase/getItems')) return Promise.resolve({ data: ITEMS });
    if (u.includes('/dispatch/retrieve')) return Promise.resolve({ data: ITEMS });
    if (u.includes('/stocks/availablestock')) {
      return Promise.resolve({
        data: {
          success: true,
          data: [{ itemName: 'CHICKEN', quantity: liveStock, category: 'MEAT' }],
        },
      });
    }
    if (u.includes('/recent')) return Promise.resolve({ data: [RECENT_ROW] });
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
  axios.post.mockImplementation((url) => {
    if (String(url).includes('/dispatch/getQuantity')) {
      return Promise.resolve({ data: { quantity: liveStock } });
    }
    return Promise.resolve({ data: 'ok' });
  });
  axios.put.mockResolvedValue({ data: {} });
  axios.delete.mockResolvedValue({ data: {} });
};

const selectChicken = async (user) => {
  const input = await screen.findByPlaceholderText('Select item');
  await user.click(input);
  await user.type(input, 'chi');
  await user.keyboard('{Enter}');
  return input;
};

const fireStockUpdated = () => {
  act(() => {
    window.dispatchEvent(new CustomEvent('stockmate:stock-updated'));
  });
};

describe('live available stock sync (Purchase/Dispatch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAxios();
    liveStock = 500;
    getDraft.mockResolvedValue({ exists: false, payload: null, updated_at: null });
    saveDraft.mockResolvedValue({ saved: true });
    deleteDraft.mockResolvedValue({ deleted: true });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Purchase: shows fresh stock, drafts never persist stock fields, event refresh keeps typed qty', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Purchase />);

    const itemInput = await selectChicken(user);
    expect(await screen.findByText('500')).toBeInTheDocument();

    const [qtyInput, amountInput] = document.querySelectorAll('tbody input[type="number"]');
    await user.type(qtyInput, '10');
    await user.type(amountInput, '2');

    await waitFor(() => expect(saveDraft).toHaveBeenCalled());
    const savedRow = saveDraft.mock.calls.at(-1)[1].rows[0];
    expect(savedRow).toMatchObject({ item: 'CHICKEN', quantity: '10' });
    expect(savedRow).not.toHaveProperty('availableQty');
    expect(savedRow).not.toHaveProperty('availableStock');
    expect(savedRow).not.toHaveProperty('stock');
    expect(savedRow).not.toHaveProperty('currentQuantity');

    liveStock = 650;
    fireStockUpdated();

    expect(await screen.findByText('650')).toBeInTheDocument();
    expect(screen.queryByText('500')).not.toBeInTheDocument();
    expect(itemInput).toHaveValue('CHICKEN (MEAT)');
    expect(qtyInput).toHaveValue(10);
  });

  it('Purchase: restored draft with stale stock fields shows live stock and keeps typed values', async () => {
    const user = userEvent.setup({ delay: null });
    getDraft.mockResolvedValue({
      exists: true,
      updated_at: '2026-12-20T10:00:00.000Z',
      payload: {
        date: null,
        rows: [
          {
            id: 7,
            sno: 1,
            item: 'CHICKEN',
            category: 'MEAT',
            quantity: '25',
            amount: '40',
            availableQty: 999,
            stock: 999,
            currentQuantity: 999,
          },
        ],
      },
    });
    render(<Purchase />);

    expect(await screen.findByText('500')).toBeInTheDocument();
    expect(screen.queryByText('999')).not.toBeInTheDocument();
    const qtyInput = document.querySelectorAll('tbody input[type="number"]')[0];
    expect(qtyInput).toHaveValue(25);

    const amountInput = document.querySelectorAll('tbody input[type="number"]')[1];
    await user.clear(amountInput);
    await user.type(amountInput, '41');
    await waitFor(() => expect(saveDraft).toHaveBeenCalled());
    const savedRow = saveDraft.mock.calls.at(-1)[1].rows[0];
    expect(savedRow).toMatchObject({ item: 'CHICKEN', quantity: '25', amount: '41' });
    expect(savedRow).not.toHaveProperty('availableQty');
    expect(savedRow).not.toHaveProperty('stock');
  });

  it('Dispatch: live total/current derive from stock map, validation uses live stock, refresh keeps typed campus qty', async () => {
    const user = userEvent.setup({ delay: null });
    getDraft.mockResolvedValue({
      exists: true,
      updated_at: '2026-12-20T10:00:00.000Z',
      payload: {
        selectedDate: null,
        rows: [
          {
            id: 3,
            sno: 1,
            item: 'CHICKEN',
            quantity: 999,
            currentQuantity: 999,
            rmk: '100',
            rmd: '',
            rmkcet: '',
            school: '',
          },
        ],
      },
    });
    render(<Dispatch />);

    await screen.findByPlaceholderText('Total Quantity');
    // Re-query inside waitFor: restoring the draft replaces the row node.
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Total Quantity')).toHaveValue(500) // live, not stale 999
    );
    const totalInput = screen.getByPlaceholderText('Total Quantity');
    expect(screen.getByPlaceholderText('Current Quantity')).toHaveValue(400);

    const rmkInput = screen.getAllByPlaceholderText('Quantity')[0];
    expect(rmkInput).toHaveValue(100);

    // 600 exceeds the live 500 (it would have passed against stale 999);
    // per-keystroke validation rejects the final keystroke, leaving 60.
    await user.clear(rmkInput);
    await user.type(rmkInput, '600');
    expect(rmkInput).not.toHaveValue(600);

    await user.clear(rmkInput);
    await user.type(rmkInput, '450');
    expect(rmkInput).toHaveValue(450);
    expect(screen.getByPlaceholderText('Current Quantity')).toHaveValue(50);

    await waitFor(() => expect(saveDraft).toHaveBeenCalled());
    const savedRow = saveDraft.mock.calls.at(-1)[1].rows[0];
    expect(savedRow).toMatchObject({ item: 'CHICKEN', rmk: '450' });
    expect(savedRow).not.toHaveProperty('quantity');
    expect(savedRow).not.toHaveProperty('currentQuantity');
    expect(savedRow).not.toHaveProperty('availableQty');

    liveStock = 300;
    fireStockUpdated();

    await waitFor(() => expect(totalInput).toHaveValue(300));
    expect(rmkInput).toHaveValue(450); // typed campus quantity untouched
  });

  it('RecentHistoryCard delete dispatches stock-updated and the form re-fetches live stock', async () => {
    const user = userEvent.setup({ delay: null });
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    render(<Purchase />);

    await selectChicken(user);
    expect(await screen.findByText('500')).toBeInTheDocument();

    const qtyInput = document.querySelectorAll('tbody input[type="number"]')[0];
    await user.type(qtyInput, '10');

    await screen.findByText('2026-12-01'); // history rows loaded
    liveStock = 650;
    const deleteButtons = screen.getAllByRole('button', { name: /delete/i });
    await user.click(deleteButtons.at(-1)); // history row Delete (form row Delete comes first); Swal auto-confirms

    await waitFor(() =>
      expect(axios.delete).toHaveBeenCalledWith(expect.stringContaining('/purchase/11'))
    );
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'stockmate:stock-updated' })
    );
    expect(await screen.findByText('650')).toBeInTheDocument();
    expect(qtyInput).toHaveValue(10);
  });

  it('RecentHistoryCard edit dispatches stock-updated after a successful PUT', async () => {
    const user = userEvent.setup({ delay: null });
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    render(<Purchase />);

    await screen.findByText('2026-12-01'); // history rows loaded
    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    await user.click(await screen.findByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/purchase/11'), expect.anything())
    );
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'stockmate:stock-updated' })
    );
  });

  it('Purchase submit dispatches stock-updated after a successful POST', async () => {
    const user = userEvent.setup({ delay: null });
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    render(<Purchase />);

    await selectChicken(user);
    const [qtyInput, amountInput] = document.querySelectorAll('tbody input[type="number"]');
    await user.type(qtyInput, '10');
    await user.type(amountInput, '2');

    const dateInput = screen.getByLabelText(/select date/i);
    await user.click(dateInput);
    await user.keyboard('2026-12-10');
    await user.keyboard('{Enter}');

    await user.click(screen.getByRole('button', { name: /^submit$/i }));

    await waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/purchase/add'),
        expect.objectContaining({ date: '2026-12-10' })
      )
    );
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'stockmate:stock-updated' })
    );
  });
});
