import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Purchase from './Purchase';
import Dispatch from './Dispatch';
import AddEvent from './AddEvent';
import { getDraft, saveDraft, deleteDraft } from '../utils/drafts';

vi.mock('axios');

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

const DB_EVENT = {
  event_name: 'DB Event',
  institution: 'RMK',
  event_date: '2026-10-13',
  no_of_people: '100',
  meal_details: [
    {
      mealType: 'Lunch',
      meal_time: '12:00',
      items: [{ itemId: 21, name: 'Tomato', quantity: '5', type: 'Veg' }],
    },
  ],
};

const setupAxios = () => {
  axios.get.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/purchase/getItems')) return Promise.resolve({ data: ITEMS });
    if (u.includes('/dispatch/retrieve')) return Promise.resolve({ data: ITEMS });
    if (u.includes('/attendance/config')) {
      return Promise.resolve({
        data: { institutions: [{ id: 1, name: 'RMK' }, { id: 2, name: 'RMD' }] },
      });
    }
    if (u.includes('/eventItems')) {
      return Promise.resolve({ data: { items: [{ id: 21, name: 'Tomato' }] } });
    }
    if (u.includes('/event/eventdetail')) return Promise.resolve({ data: DB_EVENT });
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
  axios.post.mockImplementation((url) => {
    if (String(url).includes('/dispatch/getQuantity')) {
      return Promise.resolve({ data: { quantity: 500 } });
    }
    return Promise.resolve({ data: {} });
  });
  axios.put.mockResolvedValue({ data: {} });
};

describe('silent automatic draft saving', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAxios();
    getDraft.mockResolvedValue({ exists: false, payload: null, updated_at: null });
    saveDraft.mockResolvedValue({ saved: true });
    deleteDraft.mockResolvedValue({ deleted: true });
  });

  afterEach(() => {
    cleanup();
  });

  it('Purchase: no manual Save Draft/Clear UI, edits debounce-save silently', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Purchase />);

    await screen.findAllByRole('spinbutton');
    const qtyInput = document.querySelector('tbody input[type="number"]');
    await user.click(qtyInput);
    await user.type(qtyInput, '50');

    await waitFor(() => expect(saveDraft).toHaveBeenCalled());
    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(saveDraft).toHaveBeenCalledWith(
      'purchase',
      expect.objectContaining({
        rows: [expect.objectContaining({ quantity: '50' })],
      })
    );
    expect(screen.queryByRole('button', { name: /save draft/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^clear \/ reset$/i })).toHaveLength(0);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
    expect(screen.queryByText(/saved draft restored/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/draft saved/i)).not.toBeInTheDocument();
  });

  it('Purchase: restores a saved draft on mount without re-saving it', async () => {
    getDraft.mockResolvedValue({
      exists: true,
      updated_at: '2026-12-20T10:00:00.000Z',
      payload: {
        date: '2026-12-10',
        rows: [
          { id: 7, sno: 1, item: 'RICE', category: 'GRAINS', quantity: '25', amount: '40' },
        ],
      },
    });
    render(<Purchase />);

    expect(await screen.findByDisplayValue('25')).toBeInTheDocument();
    expect(screen.queryByText(/saved draft restored/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save draft/i })).not.toBeInTheDocument();

    // Give any (incorrect) mount-time auto-save a chance to fire.
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('Purchase: unmounting right after typing flushes the pending save', async () => {
    const user = userEvent.setup({ delay: null });
    const { unmount } = render(<Purchase />);

    await screen.findAllByRole('spinbutton');
    const qtyInput = document.querySelector('tbody input[type="number"]');
    await user.type(qtyInput, '9');
    unmount();

    await waitFor(() => expect(saveDraft).toHaveBeenCalled());
    expect(saveDraft).toHaveBeenCalledWith(
      'purchase',
      expect.objectContaining({
        rows: [expect.objectContaining({ quantity: '9' })],
      })
    );
  });

  it('Purchase: emptying the form back to blank deletes the draft instead of saving', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Purchase />);

    await screen.findAllByRole('spinbutton');
    const qtyInput = document.querySelector('tbody input[type="number"]');
    await user.type(qtyInput, '5');
    await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(1));

    await user.clear(qtyInput);
    await waitFor(() => expect(deleteDraft).toHaveBeenCalledWith('purchase'));
    expect(saveDraft).toHaveBeenCalledTimes(1);
  });

  it('Dispatch: shows only Submit (no Clear / Reset or Save Draft button)', async () => {
    render(<Dispatch />);
    await screen.findByPlaceholderText('Select item');

    expect(screen.queryAllByRole('button', { name: /^clear \/ reset$/i })).toHaveLength(0);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save draft/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/saved draft restored/i)).not.toBeInTheDocument();
  });

  it('AddEvent (create): typing auto-saves silently, no Clear button', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter>
        <AddEvent />
      </MemoryRouter>
    );

    const nameInput = await screen.findByLabelText('Event Name *');
    await user.type(nameInput, 'Graduation');

    await waitFor(() => expect(saveDraft).toHaveBeenCalled());
    expect(saveDraft).toHaveBeenCalledWith(
      'add_event',
      expect.objectContaining({ eventName: 'Graduation' })
    );
    expect(screen.queryByRole('button', { name: /save draft/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^clear \/ reset$/i })).toHaveLength(0);
    expect(screen.getByRole('button', { name: /submit/i })).toBeInTheDocument();
    expect(screen.queryByText(/saved draft restored/i)).not.toBeInTheDocument();
  });

  it('AddEvent (edit): draft overrides DB on load, only Update (no Clear) shown', async () => {
    getDraft.mockResolvedValue({
      exists: true,
      updated_at: '2026-12-20T10:00:00.000Z',
      payload: {
        eventName: 'Draft Event',
        institution: ['RMK'],
        eventDate: '2026-10-14',
        noOfPeople: '120',
        mealSections: [
          {
            uid: 'm1',
            id: 'm1',
            mealType: 'Lunch',
            meal_time: '12:00',
            items: [
              { uid: 'i1', id: 'i1', itemId: 21, name: 'Tomato', quantity: '5', type: 'Veg' },
            ],
          },
        ],
      },
    });
    render(
      <MemoryRouter initialEntries={['/dashboard/events/edit/5']}>
        <Routes>
          <Route path="/dashboard/events/edit/:id" element={<AddEvent />} />
        </Routes>
      </MemoryRouter>
    );

    const nameInput = await screen.findByLabelText('Event Name *');
    await waitFor(() => expect(nameInput).toHaveValue('Draft Event'));
    expect(screen.getByRole('button', { name: /update/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save draft/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^clear \/ reset$/i })).toHaveLength(0);
  });
});
