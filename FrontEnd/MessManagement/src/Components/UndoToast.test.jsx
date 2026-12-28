import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, act, fireEvent } from '@testing-library/react';
import axios from 'axios';
import { readFileSync } from 'fs';
import { join } from 'path';
import { toast } from 'react-toastify';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import UndoToast, { showUndoToast, UNDO_TOAST_EVENT } from './UndoToast';
import EventList from './EventList';

vi.mock('axios');
vi.mock('react-toastify', () => {
  const toastMock = vi.fn(() => 4242);
  toastMock.success = vi.fn(() => 5050);
  toastMock.error = vi.fn(() => 6060);
  toastMock.dismiss = vi.fn();
  return { toast: toastMock, ToastContainer: () => null, default: toastMock };
});

let lastToastCall = null;

// Render the toast body exactly as Toastify would invoke the content
// function, so the message + Undo button land in the DOM.
function renderUndoBody() {
  const node = lastToastCall.content({
    closeToast: vi.fn(),
    toastProps: { toastId: 4242 },
  });
  return render(<>{node}</>);
}

describe('UndoToast (react-toastify)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastToastCall = null;
    toast.mockImplementation((content, options) => {
      lastToastCall = { content, options };
      return 4242;
    });
    axios.post.mockResolvedValue({ data: { message: 'Restored successfully.' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('showUndoToast calls toast() with the exact 10s top-right options', () => {
    const toastId = showUndoToast({ type: 'purchase', id: 5, label: 'Chicken (10)' });

    expect(toastId).toBe(4242);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(lastToastCall.options).toEqual({
      position: 'top-right',
      autoClose: 10000,
      pauseOnHover: true,
      closeOnClick: false,
      hideProgressBar: false,
    });

    renderUndoBody();
    expect(screen.getByText('Chicken (10) deleted.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument();
  });

  it('Undo immediately dismisses the toast, POSTs the restore, then shows Restored (2s)', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    showUndoToast({ type: 'dispatch', id: 7, label: 'Rice (20)' });
    renderUndoBody();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    });

    // Dismissed first, with this toast's id, before the POST is sent.
    expect(toast.dismiss).toHaveBeenCalledWith(4242);
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/recently-deleted/dispatch/7/restore')
    );
    expect(toast.dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      axios.post.mock.invocationCallOrder[0]
    );

    expect(toast.success).toHaveBeenCalledWith('Restored', {
      position: 'top-right',
      autoClose: 2000,
      pauseOnHover: false,
      hideProgressBar: false,
    });
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'stockmate:stock-updated' })
    );
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'stockmate:trash-restored' })
    );
  });

  it('gallery undos carry the album/photo kind to the restore endpoint', async () => {
    showUndoToast({ type: 'gallery', kind: 'album', id: 3, label: 'Pongal' });
    renderUndoBody();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    });

    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/recently-deleted/gallery/3/restore?kind=album')
    );
    expect(toast.success).toHaveBeenCalled();
  });

  it('a failed restore dismisses the undo toast and shows an error toast', async () => {
    axios.post.mockRejectedValueOnce({ response: { data: { message: 'restore failed' } } });
    showUndoToast({ type: 'purchase', id: 9, label: 'Milk (4)' });
    renderUndoBody();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    });

    expect(toast.dismiss).toHaveBeenCalledWith(4242);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('restore failed', {
      position: 'top-right',
      autoClose: 3500,
      pauseOnHover: false,
      hideProgressBar: false,
    });
  });

  it('mounted <UndoToast /> is headless and forwards legacy show-undo-toast events', () => {
    const { container } = render(<UndoToast />);
    expect(container).toBeEmptyDOMElement();

    act(() => {
      window.dispatchEvent(
        new CustomEvent(UNDO_TOAST_EVENT, {
          detail: { type: 'events', id: 11, label: 'Annual Day' },
        })
      );
    });

    expect(toast).toHaveBeenCalledTimes(1);
    expect(lastToastCall.options).toMatchObject({
      position: 'top-right',
      autoClose: 10000,
      pauseOnHover: true,
      closeOnClick: false,
      hideProgressBar: false,
    });
  });

  it('prop-driven <UndoToast undo={...} /> shows once per item (no stacking)', () => {
    const undo = { type: 'purchase', id: 21, label: 'Eggs (12)' };
    const { rerender } = render(<UndoToast undo={undo} />);
    expect(toast).toHaveBeenCalledTimes(1);

    rerender(<UndoToast undo={undo} />);
    expect(toast).toHaveBeenCalledTimes(1);

    renderUndoBody();
    expect(screen.getByText('Eggs (12) deleted.')).toBeInTheDocument();
  });

  it('EventList re-shows the undo toast handed over in router state (after event delete)', () => {
    axios.get.mockResolvedValue({ data: [] });
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/dashboard/eventlist',
            state: { undoToast: { type: 'events', id: 11, label: 'Annual Day' } },
          },
        ]}
      >
        <Routes>
          <Route path="/dashboard/eventlist" element={<EventList />} />
        </Routes>
      </MemoryRouter>
    );

    expect(toast).toHaveBeenCalledTimes(1);
    expect(lastToastCall.options).toMatchObject({
      position: 'top-right',
      autoClose: 10000,
      pauseOnHover: true,
    });
    renderUndoBody();
    expect(screen.getByText('Annual Day deleted.')).toBeInTheDocument();
  });

  it('source guards: toastify-based, reuses page containers (renders none itself)', () => {
    const src = readFileSync(join(process.cwd(), 'src/Components/UndoToast.jsx'), 'utf8');
    const codeOnly = src
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n');

    // Exact spec options on both toasts.
    expect(codeOnly).toContain("position: 'top-right'");
    expect(codeOnly).toContain('pauseOnHover: true');
    expect(codeOnly).toContain('closeOnClick: false');
    expect(codeOnly).toContain('hideProgressBar: false');
    expect(codeOnly).toContain('autoClose: 2000');
    expect(codeOnly).toContain('toast.dismiss(toastId)');
    expect(codeOnly).toContain("toast.success('Restored'");

    // No custom fixed overlay anymore, and no container of its own.
    expect(codeOnly).not.toContain('position: fixed');
    expect(codeOnly).not.toContain('animation-play-state');
    expect(codeOnly).not.toContain('<ToastContainer');
    expect(codeOnly).not.toMatch(/import\s*\{[^}]*ToastContainer[^}]*\}\s*from\s*'react-toastify'/);
  });
});
