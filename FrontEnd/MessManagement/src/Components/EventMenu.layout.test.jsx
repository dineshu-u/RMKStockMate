import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import EventDetail from './EventDetail';
import AddEvent from './AddEvent';
import {
  classifyEventItemSection,
  groupMealItemsBySection,
  sortMealsByTypeOrder,
} from '../utils/eventMenuSections';
import {
  addItem,
  createMealSection,
  normalizeEventItems,
  normalizeDietType,
  filterEventItemsByDietType,
  normalizeMealTypes,
  buildEventPayload,
} from '../utils/eventForm';

vi.mock('axios');
vi.mock('../utils/drafts', () => ({
  getDraft: vi.fn(async () => ({ exists: false, payload: null, updated_at: null })),
  saveDraft: vi.fn(async () => ({ saved: true })),
  deleteDraft: vi.fn(async () => ({ deleted: true })),
  getCurrentUserKey: () => 'test-user',
}));

// Stored in scrambled order on purpose: rendering must re-order sections.
const EVENT = {
  id: 7,
  event_name: 'Annual Day',
  institution: 'RMK',
  event_date: '2026-12-20',
  day: 'Sunday',
  no_of_people: '500',
  meal_details: [
    {
      mealType: 'Lunch',
      meal_time: '13:30',
      items: [
        { name: 'Ice Cream', quantity: '500 nos', type: 'Desserts' },
        { name: 'Chicken Curry', quantity: '10 kg', type: 'Non-Veg' },
        { name: 'Gulab Jamun', quantity: '5 kg', type: 'Sweets' },
        { name: 'Water Bottle', quantity: '500 nos', type: 'Common' },
        { name: 'Dal Fry', quantity: '8 kg', type: 'Veg' },
      ],
    },
  ],
};

const setupAxios = () => {
  axios.get.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/event/eventdetail')) return Promise.resolve({ data: EVENT });
    if (u.includes('/attendance/config')) {
      return Promise.resolve({
        data: { institutions: [{ id: 1, name: 'RMK' }, { id: 2, name: 'RMD' }] },
      });
    }
    if (u.includes('/event/meal-types')) {
      return Promise.resolve({
        data: {
          mealTypes: [
            { id: 1, name: 'Breakfast', sort_order: 1 },
            { id: 2, name: 'Lunch', sort_order: 2 },
            { id: 3, name: 'Dinner', sort_order: 3 },
            { id: 4, name: 'Snacks', sort_order: 4 },
            { id: 5, name: 'Beverages', sort_order: 5 },
            { id: 6, name: 'High Tea', sort_order: 99 },
          ],
        },
      });
    }
    if (u.includes('/eventItems')) {
      return Promise.resolve({
        data: {
          items: [
            { id: 21, name: 'Tomato', diet_type: 'veg' },
            { id: 22, name: 'Ice Cream', diet_type: 'dessert' },
            { id: 23, name: 'Gulab Jamun', diet_type: 'sweet' },
            { id: 24, name: 'Chicken Curry', diet_type: 'non_veg' },
            { id: 25, name: 'Rice', diet_type: 'common' },
          ],
        },
      });
    }
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
  axios.post.mockImplementation((url, body) => {
    if (String(url).includes('/event/meal-types')) {
      return Promise.resolve({
        data: { mealType: { id: 99, name: body?.name, sort_order: 99 }, duplicate: false },
      });
    }
    return Promise.resolve({ data: {} });
  });
  axios.put.mockResolvedValue({ data: {} });
};

describe('Event Menu section order (Sweets -> Non-Veg | Veg -> Common Items -> Desserts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAxios();
  });

  afterEach(() => {
    cleanup();
  });

  it('classifier groups legacy and new types into the five sections', () => {
    expect(classifyEventItemSection({ type: 'Sweets' })).toBe('sweets');
    expect(classifyEventItemSection({ type: 'Desserts' })).toBe('desserts');
    expect(classifyEventItemSection({ type: 'Ice Cream' })).toBe('desserts');
    expect(classifyEventItemSection({ diet_type: 'non_veg' })).toBe('non_veg');
    expect(classifyEventItemSection({ type: 'Veg' })).toBe('veg');
    expect(classifyEventItemSection({})).toBe('common');

    const groups = groupMealItemsBySection(EVENT.meal_details[0].items);
    expect(groups.sweets.map((i) => i.name)).toEqual(['Gulab Jamun']);
    expect(groups.desserts.map((i) => i.name)).toEqual(['Ice Cream']);
    expect(groups.common.map((i) => i.name)).toEqual(['Water Bottle']);
  });

  it('addItem can preset a section type for per-section add buttons', () => {
    const sections = [createMealSection()];
    const next = addItem(sections, sections[0].uid, 'Desserts');
    expect(next[0].items).toHaveLength(2);
    expect(next[0].items[1].type).toBe('Desserts');
    // The util default stays untyped for legacy callers; the form itself
    // only creates rows inside a section (initial row starts as Common).
    expect(addItem(sections, sections[0].uid)[0].items[1].type).toBe('');
    expect(sections[0].items[0].type).toBe('Common');
  });

  it('payload derives type + diet_type from the section automatically', () => {
    const payload = buildEventPayload({
      eventName: 'Annual Day',
      institution: ['RMK'],
      eventDate: '2026-12-20',
      noOfPeople: '500',
      mealSections: [
        {
          mealType: 'Lunch',
          meal_time: '',
          items: [
            { itemId: 23, name: 'Gulab Jamun', quantity: '5', type: 'Sweets' },
            { itemId: 21, name: 'Tomato', quantity: '3', type: 'Veg' },
            { itemId: 25, name: 'Rice', quantity: '9', type: '' },
          ],
        },
      ],
    });
    expect(payload.meal_details[0].items).toEqual([
      { itemId: 23, name: 'Gulab Jamun', quantity: '5', type: 'Sweets', diet_type: 'sweet' },
      { itemId: 21, name: 'Tomato', quantity: '3', type: 'Veg', diet_type: 'veg' },
      { itemId: 25, name: 'Rice', quantity: '9', type: 'Common', diet_type: 'common' },
    ]);
  });

  it('catalogue diet_type is normalized and filtered strictly per section', () => {
    const items = normalizeEventItems({
      items: [
        { id: 1, name: 'Jalebi', diet_type: 'sweets' },
        { id: 2, name: 'Kulfi', diet_type: 'dessert' },
        { id: 3, name: 'Mutton', diet_type: 'non-veg' },
        { id: 4, name: 'Dal', diet_type: 'veg' },
        { id: 5, name: 'Rice', diet_type: 'common' },
        { id: 6, name: 'Legacy', diet_type: 'bogus' },
        { id: 7, name: 'NoType' },
      ],
    });
    const byId = Object.fromEntries(items.map((i) => [i.id, i.diet_type]));
    expect(byId).toEqual({ 1: 'sweet', 2: 'dessert', 3: 'non_veg', 4: 'veg', 5: 'common', 6: 'common', 7: 'common' });
    expect(normalizeDietType('SWEETS')).toBe('sweet');

    expect(filterEventItemsByDietType(items, 'sweet').map((i) => i.name)).toEqual(['Jalebi']);
    expect(filterEventItemsByDietType(items, 'veg').map((i) => i.name)).toEqual(['Dal']);
    // Selected older item outside the section filter stays selectable.
    const withSelected = filterEventItemsByDietType(items, 'sweet', 4);
    expect(withSelected.map((i) => i.name)).toEqual(['Jalebi', 'Dal']);
  });

  it('View Event Menu renders sections in canonical order with grouped items', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/event/7']}>
        <Routes>
          <Route path="/dashboard/event/:eventId" element={<EventDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByText('Gulab Jamun');
    // Meal time formatting preserved.
    expect(screen.getByText('1:30 PM')).toBeInTheDocument();

    const headings = ['Sweets', 'Non-Veg', 'Veg', 'Common Items', 'Desserts'].map((label) => {
      const el = screen.getByText(label, { exact: true });
      expect(el).toBeInTheDocument();
      return { label, el };
    });
    const positions = headings.map(({ el }) => {
      const all = Array.from(document.querySelectorAll('*'));
      return all.indexOf(el);
    });
    expect(positions).toEqual([...positions].sort((a, b) => a - b));

    // Items sit under their own section heading.
    const sectionCardOf = (label) =>
      screen.getByText(label, { exact: true }).parentElement;
    expect(sectionCardOf('Sweets').textContent).toContain('Gulab Jamun');
    expect(sectionCardOf('Non-Veg').textContent).toContain('Chicken Curry');
    expect(sectionCardOf('Veg').textContent).toContain('Dal Fry');
    expect(sectionCardOf('Common Items').textContent).toContain('Water Bottle');
    expect(sectionCardOf('Desserts').textContent).toContain('Ice Cream');
  });

  it('Add Event shows all five sections in order; per-section add presets the type', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/dashboard/event']}>
        <Routes>
          <Route path="/dashboard/event" element={<AddEvent />} />
        </Routes>
      </MemoryRouter>
    );

    // Sections are visible (empty) before anything is typed.
    await screen.findByRole('heading', { name: 'Sweets' });
    const headingOrder = ['Sweets', 'Non-Veg', 'Veg', 'Common Items', 'Desserts'].map((label) =>
      screen.getByRole('heading', { name: label })
    );
    const all = Array.from(document.querySelectorAll('*'));
    const positions = headingOrder.map((el) => all.indexOf(el));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));

    // No "New Items" section and no generic header add button: the
    // untouched first row starts visible inside Common Items.
    expect(screen.queryByRole('heading', { name: 'New Items' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add Item' })).toBeNull();

    // No per-row Item Type dropdown anywhere: the section determines
    // the type automatically.
    expect(screen.queryAllByLabelText('Type *')).toHaveLength(0);
    expect(
      Array.from(document.querySelectorAll('select')).some((s) =>
        Array.from(s.options).some((o) => o.value === 'Sweets')
      )
    ).toBe(false);
    const sectionCard = (label) =>
      screen.getByRole('heading', { name: label }).parentElement;
    expect(
      within(sectionCard('Common Items')).getAllByPlaceholderText('Search event item')
    ).toHaveLength(1);

    // Per-section add creates a row inside that section (typed by it).
    await user.click(screen.getByRole('button', { name: 'Add Desserts Item' }));
    await waitFor(() =>
      expect(
        within(sectionCard('Desserts')).getAllByPlaceholderText('Search event item')
      ).toHaveLength(1)
    );

    // Per-section add for Common works too.
    await user.click(screen.getByRole('button', { name: 'Add Common Item' }));
    await waitFor(() =>
      expect(
        within(sectionCard('Common Items')).getAllByPlaceholderText('Search event item')
      ).toHaveLength(2)
    );
  });

  it('Sweets dropdown is strictly sweet-only, with fuzzy search inside the filter', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/dashboard/event']}>
        <Routes>
          <Route path="/dashboard/event" element={<AddEvent />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByRole('heading', { name: 'Sweets' });
    await user.click(screen.getByRole('button', { name: 'Add Sweets Item' }));

    const sweetsCard = screen.getByRole('heading', { name: 'Sweets' }).parentElement;
    const input = within(sweetsCard).getByPlaceholderText('Search event item');
    await user.click(input);

    // Only sweet catalogue items are offered.
    await waitFor(() =>
      expect(within(sweetsCard).getByRole('option', { name: 'Gulab Jamun' })).toBeInTheDocument()
    );
    expect(within(sweetsCard).queryByRole('option', { name: 'Tomato' })).toBeNull();
    expect(within(sweetsCard).queryByRole('option', { name: 'Ice Cream' })).toBeNull();

    // Fuzzy search works inside the filtered list: a typo finds the
    // sweet item, and a veg name still finds nothing (strict filter).
    await user.type(input, 'gulb');
    await waitFor(() =>
      expect(within(sweetsCard).getByRole('option', { name: 'Gulab Jamun' })).toBeInTheDocument()
    );
    await user.clear(input);
    await user.type(input, 'tomato');
    await waitFor(() =>
      expect(within(sweetsCard).queryByRole('option', { name: 'Tomato' })).toBeNull()
    );
  });

  it('older saved event item still renders in edit mode even when catalogue diet_type differs', async () => {
    // Tomato is catalogue diet_type 'veg' here, but the saved event row
    // carries type 'Common' — it must stay visible under Common Items.
    axios.get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/attendance/config')) {
        return Promise.resolve({
          data: { institutions: [{ id: 1, name: 'RMK' }, { id: 2, name: 'RMD' }] },
        });
      }
      if (u.includes('/eventItems')) {
        return Promise.resolve({
          data: {
            items: [
              { id: 21, name: 'Tomato', diet_type: 'veg' },
              { id: 25, name: 'Rice', diet_type: 'common' },
            ],
          },
        });
      }
      if (u.includes('/event/eventdetail')) {
        return Promise.resolve({
          data: {
            ...EVENT,
            meal_details: [
              {
                mealType: 'Lunch',
                meal_time: '12:00',
                items: [{ itemId: 21, name: 'Tomato', quantity: '5', type: 'Common' }],
              },
            ],
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/events/edit/7']}>
        <Routes>
          <Route path="/dashboard/events/edit/:id" element={<AddEvent />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByLabelText('Event Name *');
    const commonCard = screen.getByRole('heading', { name: 'Common Items' }).parentElement;
    await waitFor(() =>
      expect(within(commonCard).getByDisplayValue('Tomato')).toBeInTheDocument()
    );
  });

  it('normalizeMealTypes dedupes case-insensitively and keeps defaults present', () => {
    expect(
      normalizeMealTypes({
        mealTypes: [{ name: 'Lunch' }, { name: 'lunch' }, { name: 'High Tea' }, 'Dinner'],
      })
    ).toEqual(['Lunch', 'High Tea', 'Dinner', 'Breakfast', 'Snacks', 'Beverages']);
    expect(normalizeMealTypes(undefined)).toEqual([
      'Breakfast',
      'Lunch',
      'Dinner',
      'Snacks',
      'Beverages',
    ]);
    // Standards sort first in usual order; customs after, stable.
    const meals = [
      { mealType: 'High Tea' },
      { mealType: 'Dinner' },
      { mealType: 'Breakfast' },
      { mealType: 'Evening Snacks' },
      { mealType: 'Lunch' },
    ];
    expect(sortMealsByTypeOrder(meals).map((m) => m.mealType)).toEqual([
      'Breakfast',
      'Lunch',
      'Dinner',
      'High Tea',
      'Evening Snacks',
    ]);
  });

  it('custom meal type: searchable combobox with inline + Add create', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/dashboard/event']}>
        <Routes>
          <Route path="/dashboard/event" element={<AddEvent />} />
        </Routes>
      </MemoryRouter>
    );

    const input = await screen.findByLabelText('Meal Type *');
    await user.click(input);

    // Dynamically loaded catalogue (incl. previously saved custom type).
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'High Tea' })).toBeInTheDocument()
    );

    // Fuzzy/typo-tolerant filtering inside the dropdown.
    await user.type(input, 'hihg tea');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'High Tea' })).toBeInTheDocument()
    );

    // Exact match (case-insensitive) offers no create row.
    await user.clear(input);
    await user.type(input, 'lunch');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Lunch' })).toBeInTheDocument()
    );
    expect(screen.queryByRole('option', { name: /Add .lunch./i })).toBeNull();

    // Non-matching name shows the single "+ Add ..." create option.
    await user.clear(input);
    await user.type(input, 'Evening Snacks');
    const createRow = await screen.findByRole('option', { name: /Add .Evening Snacks./ });
    await user.click(createRow);

    // Saved via the backend and selected immediately; dropdown closes.
    await waitFor(() => expect(screen.getByDisplayValue('Evening Snacks')).toBeInTheDocument());
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/event/meal-types'),
      { name: 'Evening Snacks' }
    );
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());

    // Reopening shows the new type in the refreshed list (reusable).
    await user.click(input);
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Evening Snacks' })).toBeInTheDocument()
    );
    await user.keyboard('{Escape}');

    // Enter on the highlighted create row also saves + selects.
    await user.click(input);
    await user.type(input, 'Festive Lunch');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByDisplayValue('Festive Lunch')).toBeInTheDocument());
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/event/meal-types'),
      { name: 'Festive Lunch' }
    );
  });
});
