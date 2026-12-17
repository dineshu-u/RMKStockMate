import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Purchase from './Purchase';
import Dispatch from './Dispatch';

vi.mock('axios');

const ITEMS = [
  { item: 'CHICKEN', category: 'MEAT' },
  { item: 'RICE', category: 'GRAINS' },
];

describe('Purchase/Dispatch item Autocomplete Enter-to-select', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockImplementation((url) => {
      if (String(url).includes('/purchase/getItems')) {
        return Promise.resolve({ data: ITEMS });
      }
      if (String(url).includes('/dispatch/retrieve')) {
        return Promise.resolve({ data: ITEMS });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    axios.post.mockImplementation((url) => {
      if (String(url).includes('/dispatch/getQuantity')) {
        return Promise.resolve({ data: { quantity: 500 } });
      }
      return Promise.resolve({ data: {} });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('Purchase: pressing Enter after typing adds the top item match (category fills)', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Purchase />);

    const input = await screen.findByPlaceholderText('Select item');
    await user.click(input);
    await user.type(input, 'chi');
    await user.keyboard('{Enter}');

    expect(await screen.findByText('MEAT')).toBeInTheDocument();
    expect(input).toHaveValue('CHICKEN (MEAT)');
  });

  it('Dispatch: pressing Enter after typing adds the top item match (total quantity loads)', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Dispatch />);

    const input = await screen.findByPlaceholderText('Select item');
    await user.click(input);
    await user.type(input, 'chi');
    await user.keyboard('{Enter}');

    expect(input).toHaveValue('CHICKEN (MEAT)');
    expect((await screen.findAllByDisplayValue('500')).length).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText('Total Quantity')).toHaveValue(500);
  });
});
