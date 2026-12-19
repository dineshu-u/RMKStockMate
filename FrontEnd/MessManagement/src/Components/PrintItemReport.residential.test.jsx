import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import PrintItemReport from './PrintItemReport';

vi.mock('axios');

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

describe('PrintItemReport Residential mail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation((url) => {
      if (String(url).includes('/item/getItems')) {
        return Promise.resolve({ data: [{ item: 'CHICKEN', category: 'MEAT' }] });
      }
      if (String(url).includes('/item/report')) {
        return Promise.resolve({ data: COMPARISON });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    axios.post.mockResolvedValue({ data: { message: 'ok' } });
  });

  afterEach(() => {
    cleanup();
  });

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

  it('Residential mail opens the residential modal and sends residentialOnly: true', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();

    // Wait for the item catalog default selection to be ready.
    // No item is auto-selected on open — choose one explicitly.
    const itemInput = await screen.findByPlaceholderText(/Search and select items/);
    await user.click(itemInput);
    await user.type(itemInput, 'chi{Enter}');
    expect(await screen.findByText(/Item: CHICKEN/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Residential Mail' }));

    expect(
      await screen.findByText('Send Item Comparison Report', { exact: true })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toHaveValue(
      'RMKStockMate - Residential (Schools) Item-Wise Comparison Report'
    );
    expect(
      screen.getByTitle(/RMKStockMate_residential_item_wise_comparison_2026-11-01_to_2026-12-15\.pdf/)
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/To \(Recipient Email\)/), 'hostel@example.com');

    // No second confirmation step: one click on the modal's "Send Email"
    // (last button with that name) sends immediately.
    expect(screen.queryByRole('button', { name: 'Yes, Send Email' })).toBeNull();
    expect(screen.queryByText('Send Residential Item Comparison Report?')).toBeNull();
    const sendButtons = screen.getAllByRole('button', { name: 'Send Email' });
    await user.click(sendButtons[sendButtons.length - 1]);

    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    const [url, payload] = axios.post.mock.calls[0];
    expect(String(url)).toContain('/item/send-report');
    expect(payload).toMatchObject({
      recipientEmail: 'hostel@example.com',
      residentialOnly: true,
      fdate1: '2026-11-01',
      tdate2: '2026-12-15',
    });
  });

  it('regular Send Email does not set residentialOnly', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();
    // No item is auto-selected on open — choose one explicitly.
    const itemInput = await screen.findByPlaceholderText(/Search and select items/);
    await user.click(itemInput);
    await user.type(itemInput, 'chi{Enter}');
    expect(await screen.findByText(/Item: CHICKEN/)).toBeInTheDocument();

    const sendButtons = screen.getAllByRole('button', { name: 'Send Email' });
    await user.click(sendButtons[0]);

    expect(
      await screen.findByText('Send Item Comparison Report', { exact: true })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toHaveValue(
      'RMKStockMate - Item-Wise Period Comparison Report'
    );

    await user.type(screen.getByLabelText(/To \(Recipient Email\)/), 'hostel@example.com');
    expect(screen.queryByRole('button', { name: 'Yes, Send Email' })).toBeNull();
    const modalSendButtons = screen.getAllByRole('button', { name: 'Send Email' });
    await user.click(modalSendButtons[modalSendButtons.length - 1]);

    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    const [, payload] = axios.post.mock.calls[0];
    expect(payload.residentialOnly).toBe(false);
  });
});
