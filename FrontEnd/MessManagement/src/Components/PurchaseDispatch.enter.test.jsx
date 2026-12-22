import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Purchase from './Purchase';
import Dispatch from './Dispatch';

vi.mock('axios');

vi.mock('../utils/drafts', () => ({
  getDraft: vi.fn(async () => ({ exists: false, payload: null, updated_at: null })),
  saveDraft: vi.fn(async () => ({ saved: true })),
  deleteDraft: vi.fn(async () => ({ deleted: true })),
  getCurrentUserKey: () => 'test-user',
}));

const ITEMS = [
  { item: 'CHICKEN', category: 'MEAT' },
  { item: 'MEAT BALLS', category: 'SNACK' },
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
    // Multi-line textarea (not a single-line input) so long names wrap/grow.
    expect(input.tagName).toBe('TEXTAREA');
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
    expect(input.tagName).toBe('TEXTAREA');
    await user.click(input);
    await user.type(input, 'chi');
    await user.keyboard('{Enter}');

    expect(input).toHaveValue('CHICKEN (MEAT)');
    expect((await screen.findAllByDisplayValue('500')).length).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText('Total Quantity')).toHaveValue(500);
  });

  it('Purchase ranks item-name matches above category-only matches', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Purchase />);

    const input = await screen.findByPlaceholderText('Select item');
    await user.click(input);
    // 'meat' is a name prefix for MEAT BALLS but only the category of CHICKEN;
    // the name match must win (and is the auto-highlighted top option).
    await user.type(input, 'meat');
    await user.keyboard('{Enter}');

    expect(input).toHaveValue('MEAT BALLS (SNACK)');
    expect(await screen.findByText('SNACK')).toBeInTheDocument();
  });
});
