import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import styled from 'styled-components';
import { DemoContainer } from '@mui/x-date-pickers/internals/demo';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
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
  th:nth-child(3), td:nth-child(3) { width: 130px; }
  th:nth-child(4), td:nth-child(4) { width: 130px; }
  th:nth-child(5), td:nth-child(5) { width: 105px; }
  th:nth-child(6), td:nth-child(6) { width: 105px; }
  th:nth-child(7), td:nth-child(7) { width: 120px; }
  th:nth-child(8), td:nth-child(8) { width: 90px; }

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
  }

  td input:not(.MuiAutocomplete-input):focus {
    outline: 2px solid #164863;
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

const createBlankPurchaseRow = () => ({
  id: Date.now(),
  sno: 1,
  item: '',
  category: '',
  quantity: '',
  amount: '',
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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parsePositiveField(value) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return { status: 'missing', value: null };
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return { status: 'invalid', value: num };
  return { status: 'ok', value: num };
}

function validatePurchaseRows(rowsToValidate) {
  const errors = {};
  (rowsToValidate || []).forEach((row) => {
    const rowErrors = {};
    if (!String(row.item || '').trim()) rowErrors.item = 'Missing Item';
    const quantity = parsePositiveField(row.quantity);
    if (quantity.status === 'missing') rowErrors.quantity = 'Missing Quantity';
    else if (quantity.status === 'invalid') rowErrors.quantity = 'Invalid Quantity';
    const amount = parsePositiveField(row.amount);
    if (amount.status === 'missing') rowErrors.amount = 'Missing Rate/Amount';
    else if (amount.status === 'invalid') rowErrors.amount = 'Invalid Rate/Amount';
    if (Object.keys(rowErrors).length) errors[row.id] = rowErrors;
  });
  return errors;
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

// Map a backend failure back to rows when its message mentions a row
// ("Row 3") or a row's item name. Unmapped failures return {} and the
// caller falls back to a plain toast.
function mapBackendErrorToPurchaseRows(error, rowsToValidate) {
  const message = getServerErrorMessage(error, '');
  if (!message) return {};
  const lower = message.toLowerCase();
  const errors = {};
  (rowsToValidate || []).forEach((row, index) => {
    const serial = index + 1;
    const rowPattern = new RegExp(`\\brow\\s*#?\\s*${serial}\\b`, 'i');
    const snoPattern = row.sno ? new RegExp(`\\brow\\s*#?\\s*${row.sno}\\b`, 'i') : null;
    const mentionsRow = rowPattern.test(message) || (snoPattern ? snoPattern.test(message) : false);
    const itemName = String(row.item || '').trim();
    const mentionsItem = itemName && lower.includes(itemName.toLowerCase());
    if (mentionsRow || mentionsItem) {
      errors[row.id] = { _row: message };
    }
  });
  return errors;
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
const Purchase = () => {
  const [rows, setRows] = useState(() => [createBlankPurchaseRow()]);
  const numRecordsRef = useRef(null);
  const [date, setDate] = useState(null);
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [isHydrated, setIsHydrated] = useState(false);
  // Submit validation state: errors keyed by row id -> field ->
  // message, plus a flag for the required header Date field.
  const [rowErrors, setRowErrors] = useState({});
  const [dateError, setDateError] = useState(false);
  const rowRefs = useRef({});
  const dateRef = useRef(null);
  // Inline item creation: the typed text that has no match (drives the "+ Add"
  // option) and the row whose "+ Add" dialog is currently open.
  const [createQuery, setCreateQuery] = useState('');
  const [creatingRowId, setCreatingRowId] = useState(null);
  // Live available stock, derived fresh from the server — never stored
  // in rows or drafts, and refreshed without touching typed rows.
  const [stockMap, setStockMap] = useState(() => new Map());

  const refreshStock = useCallback(async () => {
    try {
      setStockMap(await fetchLiveStockMap());
    } catch (error) {
      console.warn('[stock] Could not fetch live stock.', error);
    }
  }, []);

  useEffect(() => {
    refreshStock();
    const onStockUpdated = () => refreshStock();
    window.addEventListener(STOCK_UPDATED_EVENT, onStockUpdated);
    return () => window.removeEventListener(STOCK_UPDATED_EVENT, onStockUpdated);
  }, [refreshStock]);

  const blankPayload = useMemo(() => ({ date: null, rows: [createBlankPurchaseRow()] }), []);
  // Drafts persist only user-entered fields — no stock snapshot can leak in.
  const draftPayload = useMemo(
    () => ({
      date: date ? (date.format ? date.format('YYYY-MM-DD') : String(date)) : null,
      rows: rows.map((row) => ({
        id: row.id,
        sno: row.sno,
        item: row.item || '',
        category: row.category || '',
        quantity: row.quantity ?? '',
        amount: row.amount ?? '',
      })),
    }),
    [date, rows]
  );
  const isDraftEmpty =
    !draftPayload.date &&
    rows.every((row) => !row.item && !row.quantity && !row.amount);

  // Silent auto-save: enabled only after the initial draft fetch below settles.
  const { clearDraft } = useAutoDraft({
    formType: 'purchase',
    payload: draftPayload,
    isEmpty: isDraftEmpty,
    enabled: isHydrated,
    baselinePayload: blankPayload,
  });

  useEffect(() => {
    let cancelled = false;
    getDraft('purchase')
      .then((res) => {
        if (cancelled || !res?.exists || !res.payload) return;
        if (Array.isArray(res.payload.rows) && res.payload.rows.length > 0) {
          // Keep only user-entered fields; any stale stock fields saved by
          // older drafts are dropped (live stock comes from stockMap).
          setRows(
            res.payload.rows.map((row, index) => ({
              id: row.id ?? Date.now() + index,
              sno: row.sno ?? index + 1,
              item: row.item || '',
              category: row.category || '',
              quantity: row.quantity ?? '',
              amount: row.amount ?? '',
            }))
          );
        }
        if (res.payload.date) {
          setDate(dayjs(res.payload.date));
        }
      })
      .catch((error) => {
        console.warn('[drafts] Could not restore the purchase draft.', error);
      })
      .finally(() => {
        if (!cancelled) setIsHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const fetchItems = async () => {
      try {
        console.log("Fetching items...");
        const response = await axios.get(`${API_BASE_URL}/purchase/getItems`);
        console.log("Items fetched:", response.data);
        setItems(response.data);
      } catch (error) {
        console.error("Error fetching items:", error);
      }
    };
    const fetchCategories = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/addItems/getCategory`);
        setCategories(Array.isArray(response.data) ? response.data : []);
      } catch (error) {
        console.warn('Could not load item categories.', error);
      }
    };
    fetchItems();
    fetchCategories();
  }, []);

  const fetchCategoryForItem = (itemName) => {
    const item = items.find(i => i.item === itemName);
    return item ? item.category : '';
  };

  // Autocomplete option list shared by every row's item picker. Mirrors the
  // SearchableSelect "+ Add" pattern used for Meal Type in AddEvent: when the
  // typed name has no exact match in the catalogue, append a compact
  // "+ Add "<typed>"" option so the user can create it inline.
  const createQueryMemo = String(createQuery ?? '').trim();
  const hasExactMatch = Boolean(createQueryMemo) && items.some((i) => String(i.item).trim().toLowerCase() === createQueryMemo.toLowerCase());
  const showCreateOption = Boolean(createQueryMemo) && !hasExactMatch && creatingRowId === null;
  const autocompleteOptions = useMemo(() => {
    const filtered = itemFilterOptions(items, { inputValue: createQueryMemo });
    return showCreateOption
      ? [...filtered, { __createOption: true, item: `+ Add "${escapeHtml(createQueryMemo)}"` }]
      : filtered;
  }, [items, createQueryMemo, showCreateOption]);

  // Inline "+ Add "<item>"" creation: opens a compact SweetAlert2 popup (Item
  // Name pre-filled + Category selector), saves via POST /addItems/insert,
  // then adds the new item to the catalogue and auto-selects it in this row.
  const handleCreateItem = async (rowId, typedName) => {
    document.activeElement?.blur();
    setCreatingRowId(rowId);
    setCreateQuery('');
    let result;
    try {
      result = await Swal.fire({
        title: 'Add New Item',
        html: `
          <div style="display:flex;flex-direction:column;gap:9px;text-align:left">
            <label style="display:block;font-weight:600;font-size:0.9rem;margin-bottom:2px">Item Name</label>
            <input id="purchase-swal-item-name" class="swal2-input" value="${escapeHtml(String(typedName ?? ''))}" style="margin:0;width:100%;box-sizing:border-box;padding:6px">
            <label style="display:block;font-weight:600;font-size:0.9rem;margin-bottom:2px">Category</label>
            <select id="purchase-swal-item-category" class="swal2-input" style="margin:0;width:100%;box-sizing:border-box;padding:6px">
              ${categories.map((c) => `<option value="${escapeHtml(String(c.category))}">${escapeHtml(String(c.category))}</option>`).join('')}
            </select>
          </div>
        `,
        focusConfirm: false,
        showCancelButton: true,
        confirmButtonText: 'Add Item',
        confirmButtonColor: '#0f4c6c',
        cancelButtonText: 'Cancel',
        preConfirm: () => {
          const name = document.getElementById('purchase-swal-item-name')?.value.trim();
          const category = document.getElementById('purchase-swal-item-category')?.value;
          if (!name) {
            Swal.showValidationMessage('Item name is required.');
            return false;
          }
          if (!category) {
            Swal.showValidationMessage('Please choose a category.');
            return false;
          }
          return { name, category };
        },
      });
    } catch {
      result = undefined;
    }
    if (!result || !result.isConfirmed) {
      setCreatingRowId(null);
      return;
    }

    const { name, category } = result.value;

    // Client-side duplicate check (case-insensitive) before hitting the server.
    if (items.some((i) => String(i.item).trim().toLowerCase() === name.toLowerCase())) {
      toast.info(`"${name}" already exists — select it from the list instead.`);
      setCreatingRowId(null);
      return;
    }

    try {
      const response = await axios.post(`${API_BASE_URL}/addItems/insert`, {
        itemName: name,
        category,
      });

      const created = { item: name, category };
      setItems((prev) => [...prev, created]);
      // Auto-select the new item in the row that asked for it and clear any
      // field highlight on that row.
      handleInputChange(rowId, 'item', name);
      clearRowFieldError(rowId, 'item');
      window.dispatchEvent(new CustomEvent('stockmate:stock-updated'));
      toast.success(`"${name}" added.`);

      // Surface a duplicate only if the backend reports one.
      if (response.data?.duplicate) {
        toast.info(response.data.message || `"${name}" already existed; it has been selected.`);
      }
    } catch (error) {
      if (error?.response?.status === 400) {
        toast.info(`"${name}" already exists — select it from the list instead.`);
      } else {
        console.error('Error creating item:', error);
        toast.error('Could not add the item. Please try again.');
      }
    } finally {
      setCreatingRowId(null);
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
  
  const handleAddSingleRow = () => {
    const newRow = { id: Date.now(), sno: rows.length + 1, item: '', category: '', quantity: '', amount: '' };
    setRows((prev) => [...prev, newRow]);
    setTimeout(() => {
      itemInputRefs.current[newRow.id]?.focus();
    }, 0);
  };

  const itemInputRefs = useRef({});
  const quantityInputRefs = useRef({});
  const amountInputRefs = useRef({});

  // Clear one field's highlight as soon as the user edits/fixes it.
  const clearRowFieldError = (id, field) => {
    setRowErrors((prev) => {
      if (!prev[id]?.[field]) return prev;
      const next = { ...prev };
      const updated = { ...next[id] };
      delete updated[field];
      if (Object.keys(updated).length) next[id] = updated;
      else delete next[id];
      return next;
    });
  };

  const getFieldElement = (rowId, field) => {
    if (field === 'quantity') return quantityInputRefs.current[rowId];
    if (field === 'amount') return amountInputRefs.current[rowId];
    return itemInputRefs.current[rowId];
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
    const fieldOrder = ['item', 'quantity', 'amount'];
    const field =
      fieldOrder.find((f) => errorsMap[firstRow.id]?.[f]) ||
      (errorsMap[firstRow.id]?._row ? 'item' : null);
    scrollElementIntoCenter(rowRefs.current[firstRow.id]);
    if (field) focusElement(getFieldElement(firstRow.id, field));
  };

  // Concise Swal summary: header lines first, then up to 5 row lines
  // ("Row 3: Missing Item, Missing Quantity"), capped cleanly.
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
      console.warn('[purchase] Validation alert could not be displayed.', err);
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

  const handleAddRows = () => {
    const numberOfRows = parseInt(numRecordsRef.current.value, 10);
    if (numberOfRows > 0) {
      const lastSno = rows.length > 0 ? rows[rows.length - 1].sno : 0;
      const newRows = Array.from({ length: numberOfRows }, (_, index) => ({
        id: Date.now() + index,
        sno: lastSno + index + 1,
        quantity: '',
        amount: '',
        item: '',
        category: ''
      }));
      setRows(prevRows => [...prevRows, ...newRows]);
      numRecordsRef.current.value = '';
    }
  };

  const handleInputChange = (id, field, value) => {
    clearRowFieldError(id, field);
    if (field === 'item') {
      const category = fetchCategoryForItem(value);
      setRows(prevRows =>
        prevRows.map(row =>
          row.id === id ? { ...row, [field]: value, category } : row
        )
      );
    } else {
      setRows(prevRows =>
        prevRows.map(row =>
          row.id === id ? { ...row, [field]: value } : row
        )
      );
    }
  };

  const handleAddOneRow = () => {
    const lastSno = rows.length > 0 ? rows[rows.length - 1].sno : 0;
    setRows(prevRows => [
      ...prevRows,
      { id: Date.now(), sno: lastSno + 1, quantity: '', amount: '' }
    ]);
  };

  const handleSubmit = async () => {
    // Validate the header Date and every row before calling the API.
    // The draft is left untouched on failure (auto-draft intact).
    const headerErrors = [];
    if (!date) headerErrors.push('Date: Missing Date');
    const errors = validatePurchaseRows(rows);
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
  
    const updatedRows = rows.map(row => ({
      ...row,
      amount: isNaN(row.amount) ? 0 : row.amount,
      quantity: isNaN(row.quantity) ? 0 : row.quantity,
      totalAmount: (isNaN(row.quantity) ? 0 : row.quantity) * (isNaN(row.amount) ? 0 : row.amount) // Calculate totalAmount
    }));
  
    const formattedDate = date.format('YYYY-MM-DD');
  
    const formattedRowsData = updatedRows.map(row => ({
      ...row,
      amount: isNaN(row.amount) ? 0 : row.amount,
      quantity: isNaN(row.quantity) ? 0 : row.quantity,
      totalAmount: isNaN(row.totalAmount) ? 0 : row.totalAmount
    }));
  
    try {
      setLoading(true);
      console.log("Submitting data...", { date: formattedDate, arr: formattedRowsData });
      const response = await axios.post(`${API_BASE_URL}/purchase/add`, {
        date: formattedDate,
        arr: formattedRowsData
      });
      console.log("Response from server:", response.data);
      toast.success("Items added successfully");
      notifyStockUpdated();
      setHistoryRefreshKey((k) => k + 1);
      await clearDraft(blankPayload);

      setRows([createBlankPurchaseRow()]);
      setDate(null);
      numRecordsRef.current.value = '';
  
    } catch (error) {
      console.error("Error submitting data:", error);
      // Map backend errors that mention a row/item back to that row;
      // the typed draft stays put either way.
      const mappedErrors = mapBackendErrorToPurchaseRows(error, rows);
      if (Object.keys(mappedErrors).length > 0) {
        setRowErrors(mappedErrors);
        focusFirstValidationError(mappedErrors);
        await showValidationAlert(mappedErrors, []);
        focusFirstValidationError(mappedErrors);
      } else {
        toast.error("Error submitting data");
      }
    }
    finally {
      setLoading(false);  
    }
  };
  

  return (
    <Container>
      <h1>PURCHASE</h1>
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
              value={dayjs.isDayjs(date) ? date : null} // Ensuring date is a valid dayjs object
              onChange={(newDate) => {
                setDateError(false);
                setDate(newDate && dayjs.isDayjs(newDate) ? newDate : dayjs());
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
            <th>Category</th>
            <th>Available Stock</th>
            <th>Quantity</th>
            <th>Amount</th>
            <th>Total Amount</th>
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
              <td className="sno">{row.sno}</td>
              <td className="item-cell">
                {/* Item picker: real matches plus the compact "+ Add "<typed>"" option
                   when the typed name has no match (computed above as
                   `autocompleteOptions`, mirroring AddEvent's Meal Type pattern). */}
                <Autocomplete
                  size="small"
                  fullWidth
                  autoHighlight
                  filterOptions={(options) => options}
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
                  options={autocompleteOptions}
                  value={items.find((i) => i.item === row.item) || null}
                  onInputChange={(_e, value, reason) => {
                    setCreateQuery(reason === 'input' ? String(value ?? '') : '');
                  }}
                  onChange={(_e, newVal) => {
                    if (newVal?.__createOption) {
                      handleCreateItem(row.id, createQuery);
                      return;
                    }
                    handleInputChange(row.id, 'item', newVal ? newVal.item : '');
                  }}
                  getOptionLabel={(option) => option.__createOption
                    ? option.item
                    : (option.category ? `${option.item} (${option.category})` : option.item)}
                  isOptionEqualToValue={(option, val) => {
                    if (option.__createOption) return false;
                    if (!val) return false;
                    return option.item === val.item;
                  }}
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
              <td>{row.category}</td>
              <td>{row.item ? (getLiveAvailable(stockMap, row.item) ?? '—') : '—'}</td>
              <td>
                <input
                  type="number"
                  value={row.quantity}
                  ref={(el) => {
                    quantityInputRefs.current[row.id] = el;
                  }}
                  style={rowErrors[row.id]?.quantity ? FIELD_ERROR_STYLE : undefined}
                  aria-invalid={!!rowErrors[row.id]?.quantity}
                  title={rowErrors[row.id]?.quantity}
                  onChange={(e) => handleInputChange(row.id, 'quantity', e.target.value)}
                  required
                />
              </td>
              <td>
                <input
                  type="number"
                  value={row.amount}
                  ref={(el) => {
                    amountInputRefs.current[row.id] = el;
                  }}
                  style={rowErrors[row.id]?.amount ? FIELD_ERROR_STYLE : undefined}
                  aria-invalid={!!rowErrors[row.id]?.amount}
                  title={rowErrors[row.id]?.amount}
                  onChange={(e) => handleInputChange(row.id, 'amount', e.target.value)}
                  onKeyDown={(e) => handleLastInputKeyDown(e, index)}
                  required
                />
              </td>
              <td>
                {row.quantity && row.amount ? row.quantity * row.amount : 0}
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
        <button className="add-button" onClick={handleAddOneRow} style={{ height: 42, margin: 0, boxSizing: 'border-box' }}>Add One Row</button>
        <SubmitButton onClick={handleSubmit} disabled={loading} style={{ height: 42, margin: 0, boxSizing: 'border-box' }}>Submit</SubmitButton>
      </SubmitContainer>
      <ToastContainer />
      <RecentHistoryCard mode="purchase" items={items} refreshKey={historyRefreshKey} />
    </Container>
  );
};

export default Purchase;
