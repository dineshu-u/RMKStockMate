import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { DemoContainer } from '@mui/x-date-pickers/internals/demo';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
import styled from 'styled-components';
import axios from 'axios';
import Swal from 'sweetalert2';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { HashLoader } from 'react-spinners';
import { getDraft } from '../utils/drafts';
import { useAutoDraft } from '../utils/useAutoDraft';
import {
  STOCK_UPDATED_EVENT,
  notifyStockUpdated,
  fetchLiveStockMap,
  getLiveAvailable,
} from '../utils/liveStock';
import RecentHistoryCard from './RecentHistoryCard';
import { Autocomplete, TextField } from '@mui/material';
import { itemFilterOptions } from '../utils/itemSearch';
import dayjs from 'dayjs';
const Container = styled.div`
  h1 {
    color: #164863;
    text-align: center;
  }

  @media (max-width: 768px) {
    h1 {
      font-size: 1.5rem;
    }
  }
`;

const FormContainer = styled.div`
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 12px;
`;

const TableScroll = styled.div`
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  margin-bottom: 20px;
`;

const Records = styled.div`
  display: flex;
  flex-direction: column;

  label {
    margin-left: 12px;
  }
`;

const InputNumber = styled.input`
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  background-color: #f4f4f4;
  margin-left: 10px;
  margin-top: 24px;
  width: 190px;
  font-size: 13px;

  @media (max-width: 768px) {
    width: 100%;
    max-width: 100%;
    margin-left: 0;
    margin-top: 8px;
    box-sizing: border-box;
    font-size: 16px;
  }
`;

const AddButton = styled.button`
  padding: 8px 16px;
  border: none;
  border-radius: 4px;
  background-color: #164863;
  color: white;
  cursor: pointer;
  font-size: 14px;
  margin-top: 24px;
  margin-left: 10px;

  &:hover {
    background-color: #0a3d62;
  }

  @media (max-width: 768px) {
    width: 100%;
    margin-left: 0;
    margin-top: 8px;
    min-height: 44px;
    font-size: 16px;
  }
`;

const ItemTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-family: Arial, sans-serif;
  table-layout: auto;

  th, td {
    border: 1px solid #ddd;
    padding: 12px;
    text-align: left;
    transition: background-color 0.3s, color 0.3s;
    height: auto;
    min-height: 40px;
    vertical-align: top;
  }

  /* Balanced columns: wide Select Item, tighter numeric/action columns. */
  th:nth-child(1), td:nth-child(1) { width: 56px; }
  th:nth-child(2), td:nth-child(2) { width: 340px; min-width: 300px; }
  th:nth-child(3), td:nth-child(3) { width: 105px; }
  th:nth-child(8), td:nth-child(8) { width: 105px; }
  th:nth-child(9), td:nth-child(9) { width: 90px; }

  /* Long item names wrap onto a second line instead of truncating. */
  td.item-cell {
    min-width: 300px;
    white-space: normal;
    word-break: break-word;
    overflow: visible;
    height: auto;
  }

  th {
    background-color: #164863;
    color: white;
    font-size: 16px;
    font-weight: bold;
  }

  tbody tr {
    background-color: #f9f9f9;
  }

  tbody tr:nth-child(even) {
    background-color: #f1f1f1;
  }

  tbody tr:hover {
    background-color: #e0f7fa;
    color: #000;
  }

  td input:not(.MuiAutocomplete-input) {
    border: 1px solid #ccc;
    border-radius: 4px;
    padding: 8px;
    font-size: 14px;
    width: 90%;
    box-sizing: border-box;
    transition: border-color 0.3s, box-shadow 0.3s;
    background-color: #fff;
  }

  td input:not(.MuiAutocomplete-input):focus {
    border-color: #164863;
    outline: none;
    box-shadow: 0 0 5px rgba(22, 72, 99, 0.3);
  }

  /* No nested inner border / fixed height around the Autocomplete text:
     the control itself is the only border, and it grows with wrapped text. */
  td .MuiAutocomplete-input,
  td textarea.MuiAutocomplete-input {
    border: none;
    outline: none;
    height: auto;
    max-height: none;
    overflow: visible;
    white-space: normal;
    word-break: break-word;
    overflow-wrap: anywhere;
  }

  td input::placeholder {
    color: #888;
  }

  td select {
    border: 1px solid #ccc;
    border-radius: 4px;
    padding: 8px;
    font-size: 14px;
    width: 180px;
  }

  .sno {
    min-width: 50px;
  }

  /* Specific column widths */
  th:nth-child(4),
  td:nth-child(4) {
    width: 95px;
  }

  th:nth-child(5),
  td:nth-child(5) {
    width: 95px;
  }

  th:nth-child(6),
  td:nth-child(6) {
    width: 95px;
  }

  th:nth-child(7),
  td:nth-child(7) {
    width: 95px;
  }
`;

const SubmitContainer = styled.div`
  margin-top: 20px;
  text-align: center;

  .add-button {
    padding: 10px 20px;
    border: none;
    border-radius: 4px;
    background-color: #164863;
    color: white;
    font-size: 16px;
    cursor: pointer;
    transition: background-color 0.3s, transform 0.2s;
    margin-right: 10px;

    &:hover {
      background-color: #0a3d62;
    }

    &:active {
      transform: scale(0.98);
    }
  }
`;

const SubmitButton = styled.button`
  padding: 10px 20px;
  border: none;
  border-radius: 4px;
  background-color: #4caf50;
  color: white;
  font-size: 16px;
  cursor: pointer;
  transition: background-color 0.3s, transform 0.2s;

  &:hover {
    background-color: #45a049;
  }

  &:active {
    transform: scale(0.98);
  }
`;

const createBlankDispatchRow = () => ({
  id: Date.now(),
  sno: 1,
  item: '',
  quantity: '',
  currentQuantity: '',
  rmk: '',
  rmd: '',
  rmkcet: '',
  school: '',
});

// --- Submit validation helpers ---------------------------------------------
// Errors are collected per row (keyed by row id) so every invalid row can
// be highlighted and reported by its 1-based serial number (S.No).
const ROW_ERRORS_SHOWN_LIMIT = 5;
const ROW_ERROR_STYLE = { backgroundColor: '#fef2f2' };
const FIELD_ERROR_STYLE = {
  borderColor: '#dc2626',
  backgroundColor: '#fef2f2',
  boxShadow: '0 0 0 1px #dc2626',
};
// Campus quantity columns, in display order.
const CAMPUS_FIELDS = [
  { field: 'rmk', label: 'RMKEC' },
  { field: 'rmd', label: 'RMDEC' },
  { field: 'rmkcet', label: 'RMKCET' },
  { field: 'school', label: 'Schools' },
];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatValidationNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '');
  return String(parseFloat(num.toFixed(3)));
}

function buildRowErrorEntries(errorsMap, rowsToValidate) {
  return (rowsToValidate || [])
    .map((row, index) => ({
      serial: index + 1,
      messages: Object.values(errorsMap?.[row.id] || {}).filter(Boolean),
    }))
    .filter((entry) => entry.messages.length > 0);
}

function getServerErrorMessage(error, fallback = '') {
  const data = error?.response?.data;
  if (typeof data === 'string' && data.trim()) return data.trim();
  const fromData = data?.message || data?.error || '';
  if (fromData) return String(fromData);
  if (Array.isArray(data?.errors) && data.errors.length) {
    return data.errors
      .map((entry) => (typeof entry === 'string' ? entry : entry?.message || entry?.error || ''))
      .filter(Boolean)
      .join('; ');
  }
  return error?.message && error.message !== 'Network Error' ? String(error.message) : fallback;
}

function scrollElementIntoCenter(element) {
  if (element && typeof element.scrollIntoView === 'function') {
    try {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      element.scrollIntoView();
    }
  }
}

function focusElement(element) {
  if (!element || typeof element.focus !== 'function') return;
  try {
    element.focus({ preventScroll: true });
  } catch {
    element.focus();
  }
}
const DeleteButton = styled.button`
  background-color: #d9534f; /* Bootstrap danger color */
  color: white;
  border: none;
  border-radius: 4px;
  padding: 8px 12px;
  cursor: pointer;
  transition: background-color 0.3s;

  &:hover {
    background-color: #c9302c; /* Darker shade on hover */
  }

  &:focus {
    outline: none;
  }

  &:disabled {
    background-color: #e7e7e7; /* Light gray for disabled */
    color: #a9a9a9; /* Darker gray for text */
    cursor: not-allowed;
  }
`;
function Dispatch() {
  const [rows, setRows] = useState(() => [createBlankDispatchRow()]);
  const [items, setItems] = useState([]);
  const numRecordsRef = useRef(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [isHydrated, setIsHydrated] = useState(false);
  // Submit validation state: errors keyed by row id -> field ->
  // message, plus a flag for the required header Date field.
  const [rowErrors, setRowErrors] = useState({});
  const [dateError, setDateError] = useState(false);
  const rowRefs = useRef({});
  const dateRef = useRef(null);
  const campusInputRefs = useRef({});
  // Live available stock, derived fresh from the server — never stored
  // in rows or drafts, and refreshed without touching typed rows.
  const [stockMap, setStockMap] = useState(() => new Map());
  const [stockLoaded, setStockLoaded] = useState(false);

  const refreshStock = useCallback(async () => {
    try {
      const freshMap = await fetchLiveStockMap();
      setStockMap(freshMap);
      setStockLoaded(true);
      return freshMap;
    } catch (error) {
      console.warn('[stock] Could not fetch live stock.', error);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshStock();
    const onStockUpdated = () => refreshStock();
    window.addEventListener(STOCK_UPDATED_EVENT, onStockUpdated);
    return () => window.removeEventListener(STOCK_UPDATED_EVENT, onStockUpdated);
  }, [refreshStock]);

  const campusSum = (row) =>
    ['rmk', 'rmd', 'rmkcet', 'school'].reduce(
      (sum, field) => sum + (parseFloat(row[field] || 0) || 0),
      0
    );

  // Live total for a row: fresh stock map first; until it has loaded,
  // fall back to the total fetched when the item was selected (that
  // fetched value is display-only and never persisted in drafts).
  const getRowAvailable = (row, map = stockMap) => {
    const live = getLiveAvailable(map, row.item);
    if (live !== null) return live;
    const current = getLiveAvailable(stockMap, row.item);
    if (current !== null) return current;
    if (stockLoaded) return null;
    const fetched = parseFloat(row.quantity);
    return row.item && Number.isFinite(fetched) ? fetched : null;
  };

  const getRowCurrentQuantity = (row, map = stockMap) => {
    const available = getRowAvailable(row, map);
    return available === null ? row.currentQuantity ?? '' : available - campusSum(row);
  };

  // Available stock for submit-time validation: fresh map first, then
  // the mounted map, then the total fetched when the item was selected.
  const getAvailableForValidation = (row, map) => {
    const available = getRowAvailable(row, map);
    if (available !== null) return available;
    const fetched = parseFloat(row.quantity);
    return row.item && row.quantity !== '' && row.quantity != null && Number.isFinite(fetched)
      ? fetched
      : null;
  };

  const validateDispatchRows = (rowsToValidate, mapToUse) => {
    const errors = {};
    (rowsToValidate || []).forEach((row) => {
      const rowErrorsForRow = {};
      if (!String(row.item || '').trim()) rowErrorsForRow.item = 'Missing Item';
      let hasInvalidCampus = false;
      CAMPUS_FIELDS.forEach(({ field, label }) => {
        const raw = row[field];
        if (raw === '' || raw === null || raw === undefined || String(raw).trim() === '') return;
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0) {
          rowErrorsForRow[field] = `Invalid ${label} Quantity`;
          hasInvalidCampus = true;
        }
      });
      if (!hasInvalidCampus) {
        const total = campusSum(row);
        if (total <= 0) {
          rowErrorsForRow.quantity = 'Missing Quantity';
        } else {
          const available = getAvailableForValidation(row, mapToUse);
          if (available !== null && total > available) {
            rowErrorsForRow.quantity = `Quantity (${formatValidationNumber(total)}) exceeds available stock (${formatValidationNumber(available)})`;
          }
        }
      }
      if (Object.keys(rowErrorsForRow).length) errors[row.id] = rowErrorsForRow;
    });
    return errors;
  };

  // Map a backend failure back to rows when its message mentions a row
  // ("Row 3") or a row's item name; stock failures land on Quantity.
  const mapBackendErrorToDispatchRows = (error, mapToUse) => {
    const message = getServerErrorMessage(error, '');
    if (!message) return {};
    const lower = message.toLowerCase();
    const errors = {};
    (rows || []).forEach((row, index) => {
      const serial = index + 1;
      const rowPattern = new RegExp(`\\brow\\s*#?\\s*${serial}\\b`, 'i');
      const snoPattern = row.sno ? new RegExp(`\\brow\\s*#?\\s*${row.sno}\\b`, 'i') : null;
      const mentionsRow = rowPattern.test(message) || (snoPattern ? snoPattern.test(message) : false);
      const itemName = String(row.item || '').trim();
      const mentionsItem = itemName && lower.includes(itemName.toLowerCase());
      if (!mentionsRow && !mentionsItem) return;
      if (/insufficient|exceed|available stock|stock/i.test(message)) {
        const total = campusSum(row);
        const available = getAvailableForValidation(row, mapToUse);
        const text =
          available !== null && total > available
            ? `Quantity (${formatValidationNumber(total)}) exceeds available stock (${formatValidationNumber(available)})`
            : message;
        errors[row.id] = { quantity: text };
      } else {
        errors[row.id] = { _row: message };
      }
    });
    return errors;
  };

  const blankPayload = useMemo(
    () => ({
      selectedDate: null,
      rows: [{ sno: 1, item: '', rmk: '', rmd: '', rmkcet: '', school: '' }],
    }),
    []
  );
  // Drafts persist only user-entered fields (item + campus quantities);
  // fetched totals / stock snapshots are derived live instead.
  const draftPayload = useMemo(
    () => ({
      selectedDate: selectedDate
        ? selectedDate.format
          ? selectedDate.format('YYYY-MM-DD')
          : String(selectedDate)
        : null,
      rows: rows.map((row) => ({
        id: row.id,
        sno: row.sno,
        item: row.item || '',
        rmk: row.rmk ?? '',
        rmd: row.rmd ?? '',
        rmkcet: row.rmkcet ?? '',
        school: row.school ?? '',
      })),
    }),
    [selectedDate, rows]
  );
  const isDraftEmpty =
    !draftPayload.selectedDate &&
    rows.every((row) => !row.item && !row.rmk && !row.rmd && !row.rmkcet && !row.school);

  // Silent auto-save: enabled only after the initial draft fetch below settles.
  const { clearDraft } = useAutoDraft({
    formType: 'dispatch',
    payload: draftPayload,
    isEmpty: isDraftEmpty,
    enabled: isHydrated,
    baselinePayload: blankPayload,
  });

  useEffect(() => {
    let cancelled = false;
    getDraft('dispatch')
      .then((res) => {
        if (cancelled || !res?.exists || !res.payload) return;
        if (Array.isArray(res.payload.rows) && res.payload.rows.length > 0) {
          // Keep only user-entered fields; stale stock totals saved by
          // older drafts are dropped (live stock comes from stockMap).
          setRows(
            res.payload.rows.map((row, index) => ({
              id: row.id ?? Date.now() + index,
              sno: row.sno ?? index + 1,
              item: row.item || '',
              quantity: '',
              currentQuantity: '',
              rmk: row.rmk ?? '',
              rmd: row.rmd ?? '',
              rmkcet: row.rmkcet ?? '',
              school: row.school ?? '',
            }))
          );
        }
        if (res.payload.selectedDate) {
          setSelectedDate(dayjs(res.payload.selectedDate));
        }
      })
      .catch((error) => {
        console.warn('[drafts] Could not restore the dispatch draft.', error);
      })
      .finally(() => {
        if (!cancelled) setIsHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async () => {
    // Validate the header Date and every row before calling the API.
    // Refresh live stock first so the available-stock check runs
    // against current numbers; the draft is left untouched on failure.
    const headerErrors = [];
    if (!selectedDate) headerErrors.push('Date: Missing Date');
    const freshMap = await refreshStock();
    const mapToUse = freshMap || stockMap;
    const errors = validateDispatchRows(rows, mapToUse);
    const hasRowErrors = Object.keys(errors).length > 0;

    if (headerErrors.length > 0 || hasRowErrors) {
      const focusDate = headerErrors.length > 0;
      setDateError(focusDate);
      setRowErrors(errors);
      focusFirstValidationError(errors, { focusDate });
      await showValidationAlert(errors, headerErrors);
      // The alert steals focus while open; restore it on dismiss.
      focusFirstValidationError(errors, { focusDate });
      return;
    }
    setRowErrors({});
    setDateError(false);

    const dateFormatted = selectedDate.format('YYYY-MM-DD');

    const arr = rows.map(row => ({
      ItemName: row.item.toUpperCase(),
      // Derived from the live stock map at submit time, never a stale
      // snapshot stored on the row/draft.
      CurrentQuantity: getRowCurrentQuantity(row, mapToUse),
      RMK: row.rmk || 0,
      RMD: row.rmd || 0,
      RMKCET: row.rmkcet || 0,
      SCHOOL: row.school || 0,
      DATE: dateFormatted,
    }));

    try {
      setLoading(true);
      const response = await axios.post(`${API_BASE_URL}/dispatch/updateDispatch`, { ItemArray: arr });
      toast.success("Items updated successfully");
      notifyStockUpdated();
      setHistoryRefreshKey((k) => k + 1);
      await clearDraft(blankPayload);
      setRows([createBlankDispatchRow()]);
      setSelectedDate(null);
      numRecordsRef.current.value = '';
    } catch (error) {
      console.error("Error updating items:", error);
      // Map backend errors that mention a row/item back to that row;
      // the typed draft stays put either way.
      const mappedErrors = mapBackendErrorToDispatchRows(error, mapToUse);
      if (Object.keys(mappedErrors).length > 0) {
        setRowErrors(mappedErrors);
        focusFirstValidationError(mappedErrors);
        await showValidationAlert(mappedErrors, []);
        focusFirstValidationError(mappedErrors);
      } else {
        toast.error("Error updating items. Please try again.");
      }
    }
    finally {
      setLoading(false);
    }
  };
  
  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/dispatch/retrieve`);
        setItems(response.data);
      } catch (error) {
        console.error("Error fetching data:", error);
      }
    };    
    fetchData();
  }, []);

  const itemInputRefs = useRef({});

  // Clear a field's highlight as soon as the user edits/fixes it.
  // Editing any campus field also clears the row's total-Quantity
  // error (missing total / exceeds available stock).
  const clearRowFieldError = (id, field) => {
    const fields = Array.isArray(field) ? field : [field];
    setRowErrors((prev) => {
      if (!prev[id] || !fields.some((f) => prev[id]?.[f])) return prev;
      const next = { ...prev };
      const updated = { ...next[id] };
      fields.forEach((f) => delete updated[f]);
      if (Object.keys(updated).length) next[id] = updated;
      else delete next[id];
      return next;
    });
  };

  const getFieldElement = (row, field) => {
    if (!row) return null;
    if (field === 'item') return itemInputRefs.current[row.id];
    if (field === 'quantity') {
      // Total-quantity errors belong to the campus inputs: focus the
      // first campus that has a quantity, else the first campus field.
      const withValue = CAMPUS_FIELDS.find(({ field: f }) => parseFloat(row[f] || 0) > 0);
      const targetField = withValue ? withValue.field : CAMPUS_FIELDS[0].field;
      return campusInputRefs.current[`${row.id}-${targetField}`];
    }
    return campusInputRefs.current[`${row.id}-${field}`];
  };

  // Scroll the first error (header Date first, then the lowest-S.No row)
  // into the center of the viewport and focus its first bad input.
  const focusFirstValidationError = (errorsMap, { focusDate = false } = {}) => {
    if (focusDate) {
      scrollElementIntoCenter(dateRef.current);
      focusElement(dateRef.current?.querySelector?.('input'));
      return;
    }
    const firstRow = rows.find((row) => errorsMap?.[row.id]);
    if (!firstRow) return;
    const fieldOrder = ['item', ...CAMPUS_FIELDS.map(({ field }) => field), 'quantity'];
    const field =
      fieldOrder.find((f) => errorsMap[firstRow.id]?.[f]) ||
      (errorsMap[firstRow.id]?._row ? 'item' : null);
    scrollElementIntoCenter(rowRefs.current[firstRow.id]);
    if (field) focusElement(getFieldElement(firstRow, field));
  };

  // Concise Swal summary: header lines first, then up to 5 row lines
  // ("Row 7: Quantity (50) exceeds available stock (20)"), capped cleanly.
  const showValidationAlert = async (errorsMap, headerErrors = []) => {
    const entries = buildRowErrorEntries(errorsMap, rows);
    const lines = [];
    (headerErrors || []).forEach((line) => lines.push(`<div>${escapeHtml(line)}</div>`));
    entries.slice(0, ROW_ERRORS_SHOWN_LIMIT).forEach((entry) => {
      lines.push(`<div>Row ${entry.serial}: ${entry.messages.map(escapeHtml).join(', ')}</div>`);
    });
    if (entries.length > ROW_ERRORS_SHOWN_LIMIT) {
      lines.push(`<div>...and ${entries.length - ROW_ERRORS_SHOWN_LIMIT} more rows</div>`);
    }
    try {
      return await Swal.fire({
        icon: 'error',
        title: 'Please fix the following errors',
        html: `<div style="text-align:left">${lines.join('')}</div>`,
        confirmButtonText: 'OK',
        confirmButtonColor: '#dc2626',
      });
    } catch (err) {
      // Highlighting/focus (applied by the caller) still stand even if
      // the dialog itself cannot open (e.g. missing browser APIs).
      console.warn('[dispatch] Validation alert could not be displayed.', err);
      return undefined;
    }
  };

  const handleLastInputKeyDown = (e, index) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (index === rows.length - 1) {
      handleAddSingleRow();
    } else {
      const nextRow = rows[index + 1];
      if (nextRow) itemInputRefs.current[nextRow.id]?.focus();
    }
  };

  const handleAddSingleRow = () => {
    const newRow = {
      id: Date.now(),
      sno: rows.length + 1,
      item: '',
      quantity: '',
      rmk: '',
      rmd: '',
      rmkcet: '',
      school: '',
      currentQuantity: '',
    };
    setRows((prev) => [...prev, newRow]);
    setTimeout(() => {
      itemInputRefs.current[newRow.id]?.focus();
    }, 0);
  };

  const handleAddRows = () => {
    const numberOfRows = parseInt(numRecordsRef.current.value, 10);
    if (numberOfRows > 0) {
      const lastSno = rows.length > 0 ? rows[rows.length - 1].sno : 0;
      const newRows = Array.from({ length: numberOfRows }, (_, index) => ({
        id: Date.now() + index,
        sno: lastSno + index + 1,
        item: '',
        quantity: '',
        currentQuantity: '',
        rmk: '',
        rmd: '',
        rmkcet: '',
        school: '',
      }));
      setRows(prevRows => [...prevRows, ...newRows]);
      numRecordsRef.current.value = '';
    }
  };

  const fetchTotalForItem = async (itemName) => {
    try {
      const response = await axios.post(`${API_BASE_URL}/dispatch/getQuantity`, {
        itemName: itemName,
      });
      return parseFloat(response.data.quantity || 0); 
    } catch (error) {
      console.error("Error fetching quantity:", error);
      return 0; 
    }
  };
  
  const calculateCurrentQuantity = (row, availableOverride) => {
    const quantity =
      availableOverride !== undefined && availableOverride !== null
        ? availableOverride
        : parseFloat(row.quantity || 0);
    return quantity - campusSum(row);
};

  const handleAddOneRow = () => {
    const lastSno = rows.length > 0 ? rows[rows.length - 1].sno : 0;
    setRows(prevRows => [
      ...prevRows,
      { id: Date.now(), sno: lastSno + 1, quantity: '', amount: '' }
    ]);
  };

  const handleInputChange = async (id, field, value) => {
    if (field === 'item') {
      clearRowFieldError(id, 'item');
      const newQuantity = await fetchTotalForItem(value);
      setRows(prevRows =>
        prevRows.map(row => {
          if (row.id === id) {
            return {
              ...row,
              item: value,
              quantity: newQuantity,
              rmk: '',
              rmd: '',
              rmkcet: '',
              school: '',
              currentQuantity: newQuantity, 
            };
          }
          return row;
        })
      );
    } else {
      // Editing a campus quantity also clears the row's total-Quantity
      // error (missing total / exceeds available stock).
      clearRowFieldError(id, [field, 'quantity']);
      setRows(prevRows =>
        prevRows.map(row => {
          if (row.id === id) {
            const updatedRow = { ...row, [field]: value };
            // Validate against the live stock map, not the row's stored
            // total — typed campus quantities are never overwritten.
            const liveAvailable = getRowAvailable(row);
            const basisQty =
              liveAvailable !== null ? liveAvailable : parseFloat(updatedRow.quantity || 0);
            const currentQuantity = calculateCurrentQuantity(updatedRow, basisQty);

            if (currentQuantity < 0) {
              toast.error("Dispatch quantity exceeds the current quantity.");
              return row;
            }

            if (
              parseFloat(updatedRow.rmk || 0) > basisQty ||
              parseFloat(updatedRow.rmd || 0) > basisQty ||
              parseFloat(updatedRow.rmkcet || 0) > basisQty ||
              parseFloat(updatedRow.school || 0) > basisQty
          ) {
              toast.error("Quantities for RMK, RMD, RMKCET, and School cannot be more than the total quantity.");
              return row;
          }
  
            return {
              ...updatedRow,
              currentQuantity: currentQuantity,
            };
          }
          return row;
        })
      );
    }
  };
  const handleDeleteRow = (id) => {
    setRows(prevRows => prevRows.filter(row => row.id !== id));
    setRowErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  
  return (
    <Container>
      <h1>DISPATCH</h1>
      <FormContainer>
      {loading && (
          <div style={{
            position: 'fixed',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: 'rgba(255, 255, 255, 0.7)',
          }}>
            <HashLoader color="#164863" loading={loading} size={90} />
          </div>
        )}
        <div
          ref={dateRef}
          style={dateError ? { outline: '2px solid #dc2626', backgroundColor: '#fef2f2', borderRadius: 4 } : undefined}
        >
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <DemoContainer components={['DatePicker']}>
            <AppDatePicker
              label="Select date"
              className="date-picker"
              value={dayjs.isDayjs(selectedDate) ? selectedDate : null} // Ensuring date is a valid dayjs object
              onChange={(newValue) => {
                setDateError(false);
                setSelectedDate(newValue && dayjs.isDayjs(newValue) ? newValue : dayjs());
              }}
              maxDate={dayjs()} // Use dayjs() for maxDate if you want today's date as the limit
              format="YYYY-MM-DD"
            />

          </DemoContainer>
        </LocalizationProvider>
        </div>
        <Records>
          <InputNumber
            type='number'
            id='num-records'
            placeholder='No of rows to be added'
            ref={numRecordsRef}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddRows();
              }
            }}
          />
        </Records>
        <AddButton onClick={handleAddRows}>Add</AddButton>
      </FormContainer>
      <TableScroll>
      <ItemTable>
        <thead>
          <tr>
            <th>SNo</th>
            <th>Select Item</th>
            <th>Total Quantity</th>
            <th>RMKEC</th>
            <th>RMDEC</th>
            <th>RMKCET</th>
            <th>Schools</th>
            <th>Current Quantity</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={row.id}
              ref={(el) => {
                rowRefs.current[row.id] = el;
              }}
              style={rowErrors[row.id] ? ROW_ERROR_STYLE : undefined}
            >
              <td className='sno'>{row.sno}</td>
              <td className="item-cell">
                <Autocomplete
                  size="small"
                  fullWidth
                  autoHighlight
                  filterOptions={itemFilterOptions}
                  sx={{
                    minWidth: 300,
                    '& .MuiAutocomplete-inputRoot': { height: 'auto', minHeight: 40, alignItems: 'flex-start' },
                    '& .MuiAutocomplete-input': { whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere', overflow: 'visible', textOverflow: 'clip', height: 'auto', maxHeight: 'none' },
                    '& .MuiAutocomplete-option': { whiteSpace: 'normal', wordBreak: 'break-word', overflow: 'visible', textOverflow: 'clip', height: 'auto', minHeight: 40 },
                    '& .MuiAutocomplete-endAdornment': { top: '50%', transform: 'translateY(-50%)' },
                    ...(rowErrors[row.id]?.item
                      ? {
                          '& .MuiOutlinedInput-root': { backgroundColor: '#fef2f2' },
                          '& .MuiOutlinedInput-notchedOutline': { borderColor: '#dc2626', borderWidth: 2 },
                        }
                      : {}),
                  }}
                  options={items}
                  value={items.find((i) => i.item === row.item) || null}
                  onChange={(_e, newVal) => handleInputChange(row.id, 'item', newVal ? newVal.item : '')}
                  getOptionLabel={(option) => (option.category ? `${option.item} (${option.category})` : option.item)}
                  isOptionEqualToValue={(option, val) => option.item === val.item}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      multiline
                      error={!!rowErrors[row.id]?.item}
                      title={rowErrors[row.id]?.item}
                      inputProps={{
                        ...params.inputProps,
                        onKeyDown: (event) => {
                          params.inputProps?.onKeyDown?.(event);
                          // Multiline textarea: never insert a newline on Enter
                          // (MUI already preventDefaults when it selects an option).
                          if (event.key === 'Enter' && !event.defaultPrevented) {
                            event.preventDefault();
                          }
                        },
                      }}
                      inputRef={(el) => {
                        if (typeof params.inputRef === 'function') {
                          params.inputRef(el);
                        } else if (params.inputRef) {
                          params.inputRef.current = el;
                        }
                        itemInputRefs.current[row.id] = el;
                      }}
                      placeholder="Select item"
                    />
                  )}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={getRowAvailable(row) ?? ''}
                  placeholder="Total Quantity"
                  onChange={(e) => handleInputChange(row.id, 'quantity', e.target.value)}
                  readOnly
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.rmk}
                  placeholder="Quantity"
                  ref={(el) => {
                    campusInputRefs.current[`${row.id}-rmk`] = el;
                  }}
                  style={rowErrors[row.id]?.rmk || rowErrors[row.id]?.quantity ? FIELD_ERROR_STYLE : undefined}
                  aria-invalid={!!(rowErrors[row.id]?.rmk || rowErrors[row.id]?.quantity)}
                  title={rowErrors[row.id]?.rmk || rowErrors[row.id]?.quantity}
                  onChange={(e) => handleInputChange(row.id, 'rmk', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.rmd}
                  placeholder="Quantity"
                  ref={(el) => {
                    campusInputRefs.current[`${row.id}-rmd`] = el;
                  }}
                  style={rowErrors[row.id]?.rmd || rowErrors[row.id]?.quantity ? FIELD_ERROR_STYLE : undefined}
                  aria-invalid={!!(rowErrors[row.id]?.rmd || rowErrors[row.id]?.quantity)}
                  title={rowErrors[row.id]?.rmd || rowErrors[row.id]?.quantity}
                  onChange={(e) => handleInputChange(row.id, 'rmd', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.rmkcet}
                  placeholder="Quantity"
                  ref={(el) => {
                    campusInputRefs.current[`${row.id}-rmkcet`] = el;
                  }}
                  style={rowErrors[row.id]?.rmkcet || rowErrors[row.id]?.quantity ? FIELD_ERROR_STYLE : undefined}
                  aria-invalid={!!(rowErrors[row.id]?.rmkcet || rowErrors[row.id]?.quantity)}
                  title={rowErrors[row.id]?.rmkcet || rowErrors[row.id]?.quantity}
                  onChange={(e) => handleInputChange(row.id, 'rmkcet', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.school}
                  placeholder="Quantity"
                  ref={(el) => {
                    campusInputRefs.current[`${row.id}-school`] = el;
                  }}
                  style={rowErrors[row.id]?.school || rowErrors[row.id]?.quantity ? FIELD_ERROR_STYLE : undefined}
                  aria-invalid={!!(rowErrors[row.id]?.school || rowErrors[row.id]?.quantity)}
                  title={rowErrors[row.id]?.school || rowErrors[row.id]?.quantity}
                  onChange={(e) => handleInputChange(row.id, 'school', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={getRowCurrentQuantity(row)}
                  placeholder="Current Quantity"
                  onChange={(e) => handleInputChange(row.id, 'currentQuantity', e.target.value)}
                  onKeyDown={(e) => handleLastInputKeyDown(e, index)}
                />
              </td>
              <td>
              <DeleteButton onClick={() => handleDeleteRow(row.id)}>Delete</DeleteButton>
              </td>
            </tr>
          ))}
        </tbody>
      </ItemTable>
      </TableScroll>
      <SubmitContainer style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <SubmitButton className="add-button" onClick={handleAddOneRow} style={{ height: 42, margin: 0, boxSizing: 'border-box' }}>Add</SubmitButton>
        <SubmitButton onClick={handleSubmit} disabled={loading} style={{ height: 42, margin: 0, boxSizing: 'border-box' }}>Submit</SubmitButton>
      </SubmitContainer>
      <ToastContainer />
      <RecentHistoryCard mode="dispatch" items={items} refreshKey={historyRefreshKey} />
    </Container>
  );
}

export default Dispatch;
