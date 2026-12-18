import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import AgentDrawer from './AgentDrawer';

vi.mock('axios');

const renderDrawer = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AgentDrawer />
    </MemoryRouter>
  );

// Unsigned-but-unexpired JWT (header.payload.signature) for the auth gate.
const makeValidToken = () => {
  const enc = (obj) => btoa(JSON.stringify(obj)).replace(/=+$/, '');
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({
    id: 1,
    role: 'Admin',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.test-signature`;
};

describe('AgentDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem('token', makeValidToken());
  });

  afterEach(() => {
    cleanup();
  });

  it('shows an Ask Assistant button that opens the drawer with starter chips', async () => {
    const user = userEvent.setup({ delay: null });
    renderDrawer();

    await user.click(screen.getByRole('button', { name: 'Ask Assistant' }));

    expect(screen.getByText('StockMate Assistant')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show available stock' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Item-Wise Report' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Compare chicken for this month vs last month' })
    ).toBeInTheDocument();
  });

  it('sends a chip question to /ai/agent and shows the reply', async () => {
    const user = userEvent.setup({ delay: null });
    axios.post.mockResolvedValue({ data: { status: 'ok', reply: 'Chicken is out of stock.' } });
    renderDrawer();

    await user.click(screen.getByRole('button', { name: 'Ask Assistant' }));
    await user.click(screen.getByRole('button', { name: 'Show available stock' }));

    expect(await screen.findByText('Chicken is out of stock.')).toBeInTheDocument();
    const [url, body] = axios.post.mock.calls[0];
    expect(String(url)).toContain('/ai/agent');
    expect(body.messages).toEqual([{ role: 'user', content: 'Show available stock' }]);
  });

  it('renders assistant Markdown tables as styled HTML tables', async () => {
    const user = userEvent.setup({ delay: null });
    axios.post.mockResolvedValue({
      data: {
        status: 'ok',
        reply: [
          'Chicken purchases rose in December.',
          '',
          '| Metric | Nov 2026 | Dec 2026 | Change |',
          '| --- | ---: | ---: | ---: |',
          '| **Purchased** | 100 | 140 | +40 |',
          '| **Purchase amount** | ₹45,500 | ₹63,700 | ₹18,200 |',
        ].join('\n'),
      },
    });
    renderDrawer();

    await user.click(screen.getByRole('button', { name: 'Ask Assistant' }));
    await user.click(
      screen.getByRole('button', { name: 'Compare chicken for this month vs last month' })
    );

    const table = await screen.findByRole('table');
    expect(table).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Dec 2026' })).toBeInTheDocument();
    expect(screen.getByText('₹63,700')).toBeInTheDocument();
    // Raw Markdown pipes from the reply must not be visible.
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument();
  });

  it('can be dragged by its header and stays on screen', async () => {
    const user = userEvent.setup({ delay: null });
    renderDrawer();

    await user.click(screen.getByRole('button', { name: 'Ask Assistant' }));
    const panel = screen.getByRole('dialog');
    // jsdom reports a 0x0 rect at 0,0, and its PointerEvent drops clientX/Y,
    // so dispatch pointer-typed mouse events carrying real coordinates.
    const header = panel.firstElementChild;
    const pointer = (type, clientX, clientY) =>
      fireEvent(
        header,
        new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY })
      );
    pointer('pointerdown', 100, 50);
    pointer('pointermove', 180, 120);
    pointer('pointerup', 180, 120);

    expect(panel.style.left).toBe('80px');
    expect(panel.style.top).toBe('70px');
  });

  it('shows Approve/Cancel for confirmation_required and confirms via /ai/confirm', async () => {
    const user = userEvent.setup({ delay: null });
    axios.post
      .mockResolvedValueOnce({
        data: {
          status: 'confirmation_required',
          actionId: 'action-123',
          summary: 'Send the report for Chicken to someone@example.com.',
          payload: {
            to: 'someone@example.com',
            items: ['Chicken'],
            fdate1: '2026-11-01',
            tdate1: '2026-11-30',
            fdate2: '2026-12-01',
            tdate2: '2026-12-15',
          },
          reply: 'Please press Approve below.',
        },
      })
      .mockResolvedValueOnce({
        data: { status: 'sent', reply: 'Done — the report email was sent to someone@example.com.' },
      });
    renderDrawer();

    await user.click(screen.getByRole('button', { name: 'Ask Assistant' }));
    await user.type(screen.getByLabelText('Type your question'), 'Email the chicken report to someone@example.com');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(/Please confirm/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText(/report email was sent/)).toBeInTheDocument();
    const confirmCall = axios.post.mock.calls.find(([url]) => String(url).includes('/ai/confirm'));
    expect(confirmCall[1]).toEqual({ actionId: 'action-123', approved: true });
  });
});
