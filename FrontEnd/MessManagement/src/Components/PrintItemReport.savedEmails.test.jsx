import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import PrintItemReport from './PrintItemReport';

vi.mock('axios');

const RESIDENTIAL_SAVED = [
  { id: 1, email: 'office@rmkec.ac.in', label: 'RMK Office', category: 'residential' },
  { id: 2, email: 'warden@example.com', label: 'Hostel Warden', category: 'all' },
];
const ALL_SAVED = [
  ...RESIDENTIAL_SAVED,
  { id: 3, email: 'accounts@example.com', label: 'Accounts', category: 'general' },
];

const COMPARISON = {
  type: 'comparison',
  items: [
    {
      item: 'CHICKEN',
      period1: { RMK_quantity: 10, RMD_quantity: 0, RMKCET_quantity: 0, RMKSCHOOL_quantity: 4, Issued_quantity: 14 },
      period2: { RMK_quantity: 25, RMD_quantity: 0, RMKCET_quantity: 0, RMKSCHOOL_quantity: 9, Issued_quantity: 34 },
      difference: {},
    },
  ],
};

const renderPage = () =>
  render(
    <MemoryRouter
      initialEntries={[
        {
          pathname: '/dashboard/reports/item-wise',
          state: {
            fromDate1: '2026-11-01',
            toDate1: '2026-11-30',
            fromDate2: '2026-12-01',
            toDate2: '2026-12-15',
          },
        },
      ]}
    >
      <PrintItemReport />
    </MemoryRouter>
  );

const selectChicken = async (user) => {
  const input = await screen.findByPlaceholderText(/Search and select items/);
  await user.click(input);
  await user.type(input, 'chi{Enter}');
  expect(await screen.findByText(/Item: CHICKEN/)).toBeInTheDocument();
};

describe('PrintItemReport saved email picker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    axios.get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/item/getItems')) {
        return Promise.resolve({ data: [{ item: 'CHICKEN', category: 'MEAT' }] });
      }
      if (u.includes('/item/report')) {
        return Promise.resolve({ data: COMPARISON });
      }
      if (u.includes('/emails')) {
        return Promise.resolve({
          data: u.includes('category=residential') ? RESIDENTIAL_SAVED : ALL_SAVED,
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    axios.post.mockImplementation((url, payload) => {
      if (String(url).includes('/emails')) {
        return Promise.resolve({
          data: { id: 99, email: payload.email, label: payload.label, category: payload.category },
        });
      }
      return Promise.resolve({ data: { message: 'ok' } });
    });
    axios.delete.mockResolvedValue({ data: { message: 'removed' } });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('searches saved emails by label/email and fills the To field on click', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();
    await selectChicken(user);

    await user.click(screen.getByRole('button', { name: 'Residential mail' }));
    const toInput = await screen.findByLabelText(/To \(Recipient Email\)/);

    // Residential fetch happened with the residential category filter.
    expect(
      axios.get.mock.calls.some(([url]) => String(url).includes('/emails?category=residential'))
    ).toBe(true);

    await user.type(toInput, 'rmk');
    expect(await screen.findByText('RMK Office')).toBeInTheDocument();
    expect(screen.queryByText('Hostel Warden')).not.toBeInTheDocument();

    await user.click(screen.getByText('office@rmkec.ac.in'));
    expect(toInput).toHaveValue('office@rmkec.ac.in');
  });

  it('offers "+ Save ... for future use" for a new valid email and saves it as general', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();
    await selectChicken(user);

    await user.click(screen.getAllByRole('button', { name: 'Send Email' })[0]);
    const toInput = await screen.findByLabelText(/To \(Recipient Email\)/);
    await user.type(toInput, 'newperson@example.com');

    const saveButton = await screen.findByRole('button', {
      name: /\+ Save newperson@example\.com for future use/,
    });
    await user.type(screen.getByPlaceholderText(/Label \(optional/), 'Warden');
    await user.click(saveButton);

    await waitFor(() => {
      const saveCall = axios.post.mock.calls.find(([url]) =>
        String(url).includes('/emails')
      );
      expect(saveCall).toBeTruthy();
      expect(saveCall[1]).toEqual({
        email: 'newperson@example.com',
        label: 'Warden',
        category: 'general',
      });
    });
  });

  it('deletes a saved email after confirmation', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();
    await selectChicken(user);

    await user.click(screen.getByRole('button', { name: 'Residential mail' }));
    const toInput = await screen.findByLabelText(/To \(Recipient Email\)/);
    await user.click(toInput);

    const deleteButton = await screen.findByRole('button', {
      name: 'Remove saved email office@rmkec.ac.in',
    });
    await user.click(deleteButton);

    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => {
      expect(axios.delete).toHaveBeenCalled();
      const url = String(axios.delete.mock.calls[0][0]);
      expect(url).toContain('/emails/1');
    });
    await waitFor(() => {
      expect(screen.queryByText('RMK Office')).not.toBeInTheDocument();
    });
  });
});
