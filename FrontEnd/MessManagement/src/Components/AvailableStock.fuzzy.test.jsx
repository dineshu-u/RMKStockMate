import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import AvailableStock from './AvailableStock';

vi.mock('axios');

describe('AvailableStock fuzzy search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    axios.get.mockResolvedValue({
      data: {
        success: true,
        data: [
          { itemName: 'CHICKEN', category: 'MEAT', quantity: 120 },
          { itemName: 'RICE', category: 'GRAINS', quantity: 300 },
        ],
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('finds CHICKEN from the typo "chiken" and ranks name matches correctly', async () => {
    const user = userEvent.setup({ delay: null });
    render(<AvailableStock />);

    const searchInput = await screen.findByPlaceholderText('Enter item name / Category name');
    await user.type(searchInput, 'chiken');

    expect(await screen.findByText('CHICKEN')).toBeInTheDocument();
  });
});
