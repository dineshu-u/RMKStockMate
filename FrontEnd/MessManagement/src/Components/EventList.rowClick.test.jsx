import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import EventList from './EventList';

vi.mock('axios');

const EVENTS = [
  {
    id: 7,
    event_name: 'Annual Day',
    event_date: '2026-12-20',
    meal_details: [{ mealType: 'Lunch', items: [{ name: 'Rice', type: 'Common' }] }],
  },
  {
    id: 8,
    event_name: 'Sports Day',
    event_date: '2026-12-21',
    meal_details: [],
  },
];

const renderList = () => {
  render(
    <MemoryRouter initialEntries={['/dashboard/eventlist']}>
      <Routes>
        <Route path="/dashboard/eventlist" element={<EventList />} />
        <Route
          path="/dashboard/eventlist/:id"
          element={<div>Event opened</div>}
        />
      </Routes>
    </MemoryRouter>
  );
};

describe('EventList full-row click', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({ data: EVENTS });
  });

  afterEach(() => {
    cleanup();
  });

  it('clicking anywhere on the row (date cell) opens the event', async () => {
    const user = userEvent.setup({ delay: null });
    renderList();
    const dateCell = await screen.findByText('20-12-2026');
    await user.click(dateCell);
    expect(await screen.findByText('Event opened')).toBeInTheDocument();
  });

  it('clicking the event name link still works (single navigation)', async () => {
    const user = userEvent.setup({ delay: null });
    renderList();
    await user.click(await screen.findByRole('link', { name: 'Annual Day' }));
    expect(await screen.findByText('Event opened')).toBeInTheDocument();
  });

  it('row is keyboard-focusable and opens on Enter and Space', async () => {
    const user = userEvent.setup({ delay: null });
    renderList();
    await screen.findByText('Annual Day');

    const row = screen.getByText('Annual Day').closest('tr');
    expect(row).toHaveAttribute('tabindex', '0');

    row.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Event opened')).toBeInTheDocument();
  });

  it('Space on the focused row also opens the event', async () => {
    const user = userEvent.setup({ delay: null });
    renderList();
    await screen.findByText('Sports Day');

    const row = screen.getByText('Sports Day').closest('tr');
    row.focus();
    await user.keyboard('[Space]');
    expect(await screen.findByText('Event opened')).toBeInTheDocument();
  });

  it('rows render with pointer cursor styling via the row component', async () => {
    renderList();
    const row = (await screen.findByText('Annual Day')).closest('tr');
    // Styled-components injects the class CSS into the document head.
    const css = Array.from(document.querySelectorAll('style'))
      .map((s) => s.textContent)
      .join('\n');
    expect(row.className).toBeTruthy();
    expect(css).toContain('cursor:pointer');
  });
});
