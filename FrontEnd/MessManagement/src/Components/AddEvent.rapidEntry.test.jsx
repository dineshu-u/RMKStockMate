import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Swal from 'sweetalert2';
import AddEvent from './AddEvent';

vi.mock('axios');
vi.mock('sweetalert2', () => ({
  default: { fire: vi.fn(async () => ({ isConfirmed: true })) },
}));
vi.mock('../utils/drafts', () => ({
  getDraft: vi.fn(async () => ({ exists: false, payload: null, updated_at: null })),
  saveDraft: vi.fn(async () => ({ saved: true })),
  deleteDraft: vi.fn(async () => ({ deleted: true })),
  getCurrentUserKey: () => 'test-user',
}));

const setupAxios = () => {
  axios.get.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/attendance/config')) {
      return Promise.resolve({
        data: { institutions: [{ id: 1, name: 'RMK' }, { id: 2, name: 'RMD' }] },
      });
    }
    if (u.includes('/event/meal-types')) {
      return Promise.resolve({
        data: { mealTypes: [{ id: 2, name: 'Lunch', sort_order: 2 }] },
      });
    }
    if (u.includes('/eventItems')) {
      return Promise.resolve({
        data: {
          items: [
            { id: 21, name: 'Tomato', diet_type: 'veg' },
            { id: 23, name: 'Gulab Jamun', diet_type: 'sweet' },
            { id: 24, name: 'Chicken Curry', diet_type: 'non_veg' },
            { id: 25, name: 'Rice', diet_type: 'common' },
            { id: 26, name: 'Water', diet_type: 'common' },
          ],
        },
      });
    }
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
  axios.post.mockResolvedValue({ data: {} });
};

const renderForm = async () => {
  const user = userEvent.setup({ delay: null });
  render(
    <MemoryRouter>
      <AddEvent />
    </MemoryRouter>
  );
  await screen.findByPlaceholderText('Search event item');
  return user;
};

const itemInputs = () => screen.getAllByPlaceholderText('Search event item');

const sectionInputs = (headingName) =>
  within(screen.getByRole('heading', { name: headingName }).parentElement).getAllByPlaceholderText(
    'Search event item'
  );

const itemSubmitCalls = () =>
  axios.post.mock.calls.filter(([url]) => String(url).includes('/event/addevent'));

describe('Add Event rapid item entry (Enter adds the next row)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAxios();
  });

  afterEach(() => {
    cleanup();
  });

  it('Enter with the dropdown open selects the highlighted item — no new row, no form submit', async () => {
    const user = await renderForm();

    const input = itemInputs()[0];
    await user.click(input);
    await user.type(input, 'Rice');
    await user.keyboard('{Enter}');

    // The highlighted option was confirmed in the same row...
    await waitFor(() => expect(input).toHaveValue('Rice'));
    // ...and nothing else happened: still one row, list closed, and the
    // event form was NOT submitted (errors only appear after a submit).
    expect(itemInputs()).toHaveLength(1);
    expect(screen.queryByRole('option', { name: 'Rice' })).not.toBeInTheDocument();
    expect(screen.queryByText('Select an event item from the list.')).not.toBeInTheDocument();
    expect(itemSubmitCalls()).toHaveLength(0);
  });

  it('Enter with the dropdown closed on a filled row appends an empty row in the same section and focuses it', async () => {
    const user = await renderForm();

    const input = itemInputs()[0];
    await user.click(input);
    await user.type(input, 'Rice');
    await user.keyboard('{Enter}'); // open -> select Rice, list closes
    await waitFor(() => expect(input).toHaveValue('Rice'));

    await user.keyboard('{Enter}'); // closed -> rapid entry

    await waitFor(() => expect(itemInputs()).toHaveLength(2));
    const second = itemInputs()[1];
    expect(second).toHaveValue('');
    // Focus moved straight to the new row's dropdown (same Common section).
    await waitFor(() => expect(document.activeElement).toBe(second));
    expect(sectionInputs('Common Items')).toHaveLength(2);

    // Typing continues in the new row without touching the mouse.
    await user.keyboard('Water');
    await user.keyboard('{Enter}'); // select Water in row 2
    await waitFor(() => expect(second).toHaveValue('Water'));
    expect(itemInputs()).toHaveLength(2);

    await user.keyboard('{Enter}'); // closed again -> third row, focused
    await waitFor(() => expect(itemInputs()).toHaveLength(3));
    await waitFor(() => expect(document.activeElement).toBe(itemInputs()[2]));
    expect(itemSubmitCalls()).toHaveLength(0);
  });

  it('Enter on an empty row (dropdown closed) neither spawns rows nor submits', async () => {
    const user = await renderForm();

    const input = itemInputs()[0];
    await user.click(input); // opens the list
    await user.keyboard('{Escape}'); // close it, still empty
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');

    expect(itemInputs()).toHaveLength(1);
    expect(screen.queryByText('Select an event item from the list.')).not.toBeInTheDocument();
    expect(itemSubmitCalls()).toHaveLength(0);
  });

  it('rapid entry stays inside its section: a filled Sweets row spawns the next Sweets row', async () => {
    const user = await renderForm();

    // Manual "+ Add Item" still works and creates the first Sweets row.
    await user.click(screen.getByRole('button', { name: 'Add Sweets Item' }));
    await waitFor(() => expect(sectionInputs('Sweets')).toHaveLength(1));

    const sweetInput = sectionInputs('Sweets')[0];
    await user.click(sweetInput);
    await user.type(sweetInput, 'Gulab');
    await user.keyboard('{Enter}'); // open -> select Gulab Jamun
    await waitFor(() => expect(sweetInput).toHaveValue('Gulab Jamun'));
    expect(sectionInputs('Sweets')).toHaveLength(1);

    await user.keyboard('{Enter}'); // closed -> new Sweets row
    await waitFor(() => expect(sectionInputs('Sweets')).toHaveLength(2));
    const nextSweet = sectionInputs('Sweets')[1];
    expect(nextSweet).toHaveValue('');
    await waitFor(() => expect(document.activeElement).toBe(nextSweet));

    // The new row is a Sweets row: its (auto-opened) list offers only the
    // sweet catalogue items, and no other section grew a row.
    expect(await screen.findByRole('option', { name: 'Gulab Jamun' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Rice' })).not.toBeInTheDocument();
    expect(sectionInputs('Common Items')).toHaveLength(1);
    expect(itemSubmitCalls()).toHaveLength(0);
  });

  it('removing a filled item row is one-click: no confirmation popup', async () => {
    const user = await renderForm();

    // Fill two rows (Rice, then Water via rapid entry).
    const first = itemInputs()[0];
    await user.click(first);
    await user.type(first, 'Rice');
    await user.keyboard('{Enter}'); // select Rice
    await waitFor(() => expect(first).toHaveValue('Rice'));
    await user.keyboard('{Enter}'); // spawn row 2
    await waitFor(() => expect(itemInputs()).toHaveLength(2));
    const second = itemInputs()[1];
    await user.type(second, 'Water');
    await user.keyboard('{Enter}'); // select Water
    await waitFor(() => expect(second).toHaveValue('Water'));

    // Even with confirm() rigged to refuse, the row must go immediately
    // -- proving no confirmation gates item-row removal anymore.
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: /remove rice/i }));

    await waitFor(() => expect(itemInputs()).toHaveLength(1));
    expect(itemInputs()[0]).toHaveValue('Water');
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('Delete Meal asks via Swal.fire (naming the meal) and cancels cleanly', async () => {
    Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
    const user = await renderForm();

    const mealInput = await screen.findByLabelText('Meal Type *');
    await user.click(mealInput);
    await user.type(mealInput, 'Lunch');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(mealInput).toHaveValue('Lunch'));

    await user.click(screen.getByRole('button', { name: /delete meal/i }));

    expect(Swal.fire).toHaveBeenCalledTimes(1);
    expect(Swal.fire).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Delete this meal?',
        confirmButtonText: 'Yes, Delete Meal',
        cancelButtonText: 'Cancel',
        confirmButtonColor: '#dc2626',
        showCancelButton: true,
      })
    );
    expect(String(Swal.fire.mock.calls[0][0].text)).toContain('Lunch');

    // Cancelled: the section is still there, untouched.
    expect(itemInputs()).toHaveLength(1);
    expect(mealInput).toHaveValue('Lunch');
  });

  it('Delete Meal removes the whole section only after Swal confirms', async () => {
    const user = await renderForm();

    // Fill the meal so the wipe is meaningful.
    const input = itemInputs()[0];
    await user.click(input);
    await user.type(input, 'Rice');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(input).toHaveValue('Rice'));

    await user.click(screen.getByRole('button', { name: /delete meal/i }));

    await waitFor(() =>
      expect(screen.queryAllByPlaceholderText('Search event item')).toHaveLength(0)
    );
    expect(Swal.fire).toHaveBeenCalledTimes(1);
    expect(Swal.fire.mock.calls[0][0].title).toBe('Delete this meal?');
  });
});
