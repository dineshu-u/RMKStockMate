import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import axios from 'axios';
import EventDetail from './EventDetail';

vi.mock('axios');

const EVENT = {
  id: 7,
  event_name: 'Annual Day',
  institution: 'RMK',
  event_date: '2026-11-30',
  day: 'Monday',
  no_of_people: 100,
  meal_details: [
    { mealType: 'Lunch', items: [{ name: 'Rice', quantity: '10', type: 'Veg' }] },
  ],
};

describe('EventDetail mail (no confirmation step)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({ data: EVENT });
    axios.post.mockResolvedValue({ data: { message: 'ok' } });
  });

  afterEach(() => {
    cleanup();
  });

  it('sends on a single Send Email click, with no "Yes, Send Email" confirmation step', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <MemoryRouter initialEntries={['/dashboard/eventlist/7']}>
        <Routes>
          <Route path="/dashboard/eventlist/:eventId" element={<EventDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Send Mail' }));
    expect(await screen.findByText('Send Event Menu Report')).toBeInTheDocument();
    expect(screen.queryByText('Send this report email?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yes, Send Email' })).toBeNull();

    await user.type(screen.getByPlaceholderText('name@example.com'), 'office@example.com');
    await user.click(screen.getByRole('button', { name: 'Send Email' }));

    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    const [url, payload] = axios.post.mock.calls[0];
    expect(String(url)).toContain('/event/send-report');
    expect(payload).toMatchObject({ eventId: '7', recipientEmail: 'office@example.com' });
    expect(axios.post).toHaveBeenCalledTimes(1);
  });
});
