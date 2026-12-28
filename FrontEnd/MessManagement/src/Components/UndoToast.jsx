import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { API_BASE_URL } from '../utils/apiBase';
import { notifyStockUpdated } from '../utils/liveStock';

// ---------------------------------------------------------------------
// Undo Toast for destructive deletes (Purchase, Dispatch, View Event,
// Gallery Albums & Photos), built on react-toastify so it matches the
// app's existing email-success/"Restored" toasts exactly: white
// rounded card, subtle shadow, × close button, bottom progress bar,
// top-right corner.
//
// No ToastContainer is rendered here -- toasts are shown through the
// <ToastContainer /> each page already mounts (Purchase, Dispatch,
// EventDetail, Gallery, ...), so containers never duplicate/stack.
//
//   showUndoToast({ type, id, label }) after a successful delete shows
//   a 10-second toast (pauseOnHover, so hovering pauses the timer and
//   progress bar together and leaving resumes the exact remainder --
//   handled natively by Toastify). Clicking Undo immediately dismisses
//   that toast, POSTs /recently-deleted/:type/:id/restore, refreshes
//   the originating page via the stock/trash-restored events, then
//   shows toast.success('Restored', { autoClose: 2000, ... }) which
//   always disappears cleanly after 2 seconds.
//
// The default-export <UndoToast /> mounted in App.jsx is headless
// (renders null): it keeps the legacy
// `window.dispatchEvent(UNDO_TOAST_EVENT)` and prop-driven
// `<UndoToast undo={...} />` usages working by forwarding them to
// showUndoToast.
// ---------------------------------------------------------------------

export const UNDO_TOAST_DURATION_MS = 10000;
export const RESTORED_TOAST_DURATION_MS = 2000;
const ERROR_TOAST_DURATION_MS = 3500;

export const UNDO_TOAST_EVENT = 'stockmate:show-undo-toast';
export const TRASH_RESTORED_EVENT = 'stockmate:trash-restored';

const UndoBodyWrap = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding-right: 16px;
  box-sizing: border-box;
`;

const UndoMessage = styled.div`
  flex: 1;
  min-width: 0;
  font-size: 15px;
  line-height: 1.45;
  font-weight: 600;
  color: #1e293b;
  overflow-wrap: anywhere;
`;

const UndoButton = styled.button`
  flex-shrink: 0;
  min-height: 40px;
  padding: 8px 18px;
  border: 2px solid #f59e0b;
  border-radius: 8px;
  /* Amber with near-black text, kept from the previous custom toast:
     unmistakable inside the white Toastify card and never confused
     with the green email-success or red email-error actions. */
  background: #fbbf24;
  color: #1e1b4b;
  font-size: 15px;
  font-weight: 800;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #f59e0b;
  }

  &:focus-visible {
    outline: 3px solid #4f46e5;
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.65;
    cursor: wait;
  }
`;

function trashRestoredEvent(detail) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TRASH_RESTORED_EVENT, { detail }));
  }
}

function UndoToastBody({ detail, message, toastId, onUndo, onRestored }) {
  const [undoing, setUndoing] = useState(false);

  const handleUndoClick = async (e) => {
    e.stopPropagation();
    if (undoing) return;
    setUndoing(true);
    // Dismiss the Undo toast immediately, before the restore request.
    if (toastId != null) {
      toast.dismiss(toastId);
    }
    try {
      if (typeof onUndo === 'function') {
        await onUndo(detail);
      } else {
        const kindQuery = detail.kind ? `?kind=${encodeURIComponent(detail.kind)}` : '';
        await axios.post(
          `${API_BASE_URL}/recently-deleted/${detail.type}/${detail.id}/restore${kindQuery}`
        );
      }
      // Refresh whatever is on screen: Purchase/Dispatch re-fetch live
      // stock on stock-updated; the originating page listens for
      // trash-restored to re-fetch its own lists (history/gallery/event).
      notifyStockUpdated();
      trashRestoredEvent(detail);
      onRestored?.(detail);
      toast.success('Restored', {
        position: 'top-right',
        autoClose: 2000,
        pauseOnHover: false,
        hideProgressBar: false,
      });
    } catch (err) {
      console.error('Error restoring deleted item:', err);
      toast.error(
        err?.response?.data?.message ||
          'Sorry, this item could not be restored. You can restore it from Recently Deleted.',
        {
          position: 'top-right',
          autoClose: ERROR_TOAST_DURATION_MS,
          pauseOnHover: false,
          hideProgressBar: false,
        }
      );
    } finally {
      setUndoing(false);
    }
  };

  return (
    <UndoBodyWrap>
      <UndoMessage>{message}</UndoMessage>
      <UndoButton type="button" onClick={handleUndoClick} disabled={undoing} aria-label="Undo delete">
        {undoing ? 'Restoring...' : 'Undo'}
      </UndoButton>
    </UndoBodyWrap>
  );
}

// Show the 10-second Undo toast for a just-deleted item. Reuses
// whatever <ToastContainer /> the current page already mounted.
export function showUndoToast(detail, options = {}) {
  if (!detail || detail.type == null || detail.id == null) return null;
  const onUndo = options.onUndo || detail.onUndo;
  const onRestored = options.onRestored || detail.onRestored;
  const onClose = options.onClose || detail.onClose;
  const message =
    detail.message || (detail.label ? `${detail.label} deleted.` : 'Item deleted.');

  return toast(
    ({ toastProps }) => (
      <UndoToastBody
        detail={detail}
        message={message}
        toastId={toastProps?.toastId}
        onUndo={onUndo}
        onRestored={onRestored}
      />
    ),
    {
      position: 'top-right',
      autoClose: Number(detail.duration) || 10000,
      pauseOnHover: true,
      closeOnClick: false,
      hideProgressBar: false,
      ...(typeof onClose === 'function' ? { onClose: () => onClose(detail) } : {}),
    }
  );
}

function UndoToast(props) {
  const { onUndo, onRestored } = props;
  const controlledDetail = useMemo(() => {
    const propDetail = props.undo || props.undoItem || props.item || props.toast || null;
    return propDetail
      ? {
          type: props.type || propDetail.type,
          id: props.id ?? propDetail.id,
          kind: props.kind || propDetail.kind,
          label: props.label || propDetail.label,
          message: props.message || propDetail.message,
          duration: props.duration ?? propDetail.duration,
        }
      : null;
  }, [props.undo, props.undoItem, props.item, props.toast, props.type, props.id, props.kind, props.label, props.message, props.duration]);

  // Prop-driven usage: show the toast once per distinct undo item
  // (re-renders with the same item never stack duplicate toasts).
  const shownKeyRef = useRef(null);
  useEffect(() => {
    if (!controlledDetail) {
      shownKeyRef.current = null;
      return;
    }
    const key = `${controlledDetail.type}:${controlledDetail.id}:${controlledDetail.kind || ''}`;
    if (shownKeyRef.current === key) return;
    shownKeyRef.current = key;
    showUndoToast(controlledDetail, { onUndo, onRestored });
  }, [controlledDetail, onUndo, onRestored]);

  // Legacy event-driven usage: forward dispatched details to toast().
  useEffect(() => {
    const onShow = (e) => {
      const next = e?.detail || null;
      if (next) showUndoToast(next, { onUndo, onRestored });
    };
    window.addEventListener(UNDO_TOAST_EVENT, onShow);
    return () => window.removeEventListener(UNDO_TOAST_EVENT, onShow);
  }, [onUndo, onRestored]);

  return null;
}

export default UndoToast;
