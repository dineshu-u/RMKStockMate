import { useCallback, useEffect, useRef } from 'react';
import { saveDraft, deleteDraft } from './drafts';

// Silent background draft auto-save shared by Purchase, Dispatch and
// AddEvent (create + edit). The component owns the initial fetch/restore
// and passes `enabled` (its isHydrated flag) once that finishes, so the
// initial empty state can never overwrite a saved draft before it loads.
//
// - `payload`        current serializable form state (dates as strings)
// - `isEmpty`        true when the form holds nothing worth saving
// - `baselinePayload` blank state (create) or DB state (edit): returning
//                    to it deletes the draft instead of saving it
//
// Behaviour: while dirty (payload differs from what is already stored)
// a PUT is debounced by ~600ms; pending saves flush on unmount and on
// visibilitychange->hidden; empty/baseline payloads DELETE instead;
// failures only console.warn. `clearDraft(nextPayload)` cancels any
// pending save, deletes the stored draft and re-baselines to
// `nextPayload` (blank after Clear/Submit, DB state after an edit reload).

const DEFAULT_DEBOUNCE_MS = 600;

// Row ids/uIds are regenerated on every reset, so they must not make an
// otherwise identical form look dirty.
function stripVolatileKeys(value) {
  if (Array.isArray(value)) return value.map(stripVolatileKeys);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value)
      .sort()
      .forEach((key) => {
        if (key === 'id' || key === 'uid') return;
        out[key] = stripVolatileKeys(value[key]);
      });
    return out;
  }
  return value;
}

function compareKey(payload) {
  try {
    return JSON.stringify(stripVolatileKeys(payload ?? null));
  } catch {
    return String(payload);
  }
}

export function useAutoDraft({
  formType,
  payload,
  isEmpty = false,
  enabled = false,
  baselinePayload = null,
  debounceMs = DEFAULT_DEBOUNCE_MS,
}) {
  const isHydratedRef = useRef(false);
  const wasEnabledRef = useRef(false);
  const baselineKeyRef = useRef(null);
  const syncedKeyRef = useRef(null);
  const suppressKeyRef = useRef(null);
  const pendingRef = useRef(false);
  const timerRef = useRef(null);
  const latestRef = useRef({ formType, payload, isEmpty });
  const baselinePayloadRef = useRef(baselinePayload);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flush = useCallback(async () => {
    if (!isHydratedRef.current || !pendingRef.current) return;
    const { formType: type, payload: current, isEmpty: empty } = latestRef.current;
    if (!type || current === undefined || current === null) {
      pendingRef.current = false;
      return;
    }
    const key = compareKey(current);
    if (key === syncedKeyRef.current) {
      pendingRef.current = false;
      return;
    }
    pendingRef.current = false;
    try {
      if (empty || key === baselineKeyRef.current) {
        await deleteDraft(type);
      } else {
        await saveDraft(type, current);
      }
      syncedKeyRef.current = key;
      // A newer edit may have landed while the request was in flight.
      if (compareKey(latestRef.current.payload) !== syncedKeyRef.current) {
        pendingRef.current = true;
      }
    } catch (error) {
      console.warn(`[drafts] Background draft save failed for "${type}".`, error);
      pendingRef.current = true;
    }
  }, []);

  // Cancel without deleting: used before a Clear/Submit completes so no
  // debounced save can fire (or resurrect) in the meantime. The current
  // payload stays suppressed until the form moves to the synced payload.
  const cancelPendingSave = useCallback(() => {
    clearTimer();
    pendingRef.current = false;
    suppressKeyRef.current = compareKey(latestRef.current.payload);
  }, [clearTimer]);

  const clearDraft = useCallback(
    async (nextPayload) => {
      cancelPendingSave();
      const target = nextPayload ?? latestRef.current.payload;
      const key = compareKey(target);
      syncedKeyRef.current = key;
      baselineKeyRef.current = key;
      pendingRef.current = false;
      const type = latestRef.current.formType;
      if (!type) return;
      try {
        await deleteDraft(type);
      } catch (error) {
        console.warn(`[drafts] Background draft delete failed for "${type}".`, error);
      }
    },
    [cancelPendingSave]
  );

  // Latest snapshot for the flush callbacks (declared first so it runs
  // before the auto-save effect below on every commit).
  useEffect(() => {
    latestRef.current = { formType, payload, isEmpty };
    baselinePayloadRef.current = baselinePayload;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    if (!wasEnabledRef.current) {
      // Hydration just finished: whatever is on screen now (blank, DB
      // state, or a restored draft) is already reflected server-side.
      wasEnabledRef.current = true;
      isHydratedRef.current = true;
      baselineKeyRef.current = compareKey(baselinePayloadRef.current ?? payload);
      syncedKeyRef.current = compareKey(payload);
      pendingRef.current = false;
      return undefined;
    }

    const isDirty = compareKey(payload) !== syncedKeyRef.current;
    if (!isDirty) {
      suppressKeyRef.current = null;
      clearTimer();
      pendingRef.current = false;
      return undefined;
    }
    if (suppressKeyRef.current && compareKey(payload) === suppressKeyRef.current) {
      return undefined;
    }

    pendingRef.current = true;
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      flush();
    }, debounceMs);
    return clearTimer;
  }, [enabled, payload, isEmpty, formType, debounceMs, clearTimer, flush]);

  // Flush a pending save when the page is hidden or the form unmounts
  // (route navigation), so the last keystrokes are never lost.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearTimer();
      flush();
    };
  }, [clearTimer, flush]);

  return { clearDraft, cancelPendingSave, flushPendingSave: flush };
}

export default useAutoDraft;
