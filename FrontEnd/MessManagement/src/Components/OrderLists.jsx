import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import Swal from 'sweetalert2';
import dayjs from 'dayjs';
import { DemoContainer } from '@mui/x-date-pickers/internals/demo';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { saveAs } from 'file-saver';
import * as XLSX from 'xlsx';
import Fuse from 'fuse.js';
import { Autocomplete, TextField } from '@mui/material';
import { useReactToPrint } from 'react-to-print';
import {
  FaPrint,
  FaFileExcel,
  FaEnvelope,
  FaPlus,
  FaTrash,
  FaFileAlt,
  FaSearch,
} from 'react-icons/fa';
import AppDatePicker from './AppDatePicker';
import SavedEmailPicker from './SavedEmailPicker';
import { API_BASE_URL } from '../utils/apiBase';

// ---------------------------------------------------------------------------
// Order Lists: standalone Purchase Order + Soap List sheets.
// Matching RMKGROUPS-MESS-ITEMS.xlsx (PURCHASE / SOAP LIST sheets).
// Fully independent of the purchase/dispatch/current stock tables —
// saving here never touches stock.
// ---------------------------------------------------------------------------

const PURCHASE_COLUMNS = [
  { key: 'rmk', label: 'RMK' },
  { key: 'rmd', label: 'RMD' },
  { key: 'rmkcet', label: 'RMKCET' },
  { key: 'rmkrs', label: 'RMKRS' },
  { key: 'rmkmatsch', label: 'RMKMATSCH' },
  { key: 'patashala', label: 'PATASHALA' },
  { key: 'rmkschthvkd', label: 'RMKSCHTHVKD' },
  { key: 'sdpc', label: 'SDPC' },
];

const SOAP_COLUMNS = [
  { key: 'rmk', label: 'RMK' },
  { key: 'rmd', label: 'RMD' },
  { key: 'rmkcet', label: 'RMKCET' },
  { key: 'sdpc', label: 'SDPC' },
  { key: 'rmkms', label: 'RMKMS' },
  { key: 'rmkrs', label: 'RMKRS' },
  { key: 'rmkschool', label: 'RMK SCHOOL' },
  { key: 'patashalla', label: 'RMK PATASHAALA' },
  { key: 'directOther', label: 'DIRECT/OTHER' },
];

const TAB_CONFIG = {
  purchase: {
    label: 'Purchase Order',
    filePrefix: 'Purchase_Order',
    columns: PURCHASE_COLUMNS,
    showUnit: true,
  },
  soap: {
    label: 'Soap List',
    filePrefix: 'Soap_List',
    columns: SOAP_COLUMNS,
    showUnit: false,
  },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const blankTabState = () => ({
  sheetId: null,
  orderDate: null,
  requiredDate: null,
  notes: '',
  // catalog_item_id -> { unit, quantities: { columnKey: string } }
  entries: {},
  dateError: false,
  requiredDateError: false,
  // catalog_item_id -> { unit?: msg, [columnKey]: msg } (submit validation)
  rowErrors: {},
});

// Typing-only decimal sanitizer: digits and one decimal point survive,
// everything else (letters, signs, extra dots) is stripped as typed.
function sanitizeDecimalInput(value) {
  const cleaned = String(value ?? '').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

function fmtNum(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return String(parseFloat(num.toFixed(3)));
}

function formatDMY(isoDate) {
  const parts = String(isoDate || '').slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : String(isoDate || '');
}

function formatSavedSheetLabel(sheet) {
  const total = Number(sheet?.grand_total || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const req = sheet?.required_date ? ` (Req: ${formatDMY(sheet.required_date)})` : '';
  return `${formatDMY(sheet?.order_date)}${req} — Total: ${total}`;
}

function formatPickerDate(value) {
  return value && dayjs.isDayjs(value) && value.isValid() ? value.format('YYYY-MM-DD') : null;
}

function isValidPickerDate(value) {
  return Boolean(value && dayjs.isDayjs(value) && value.isValid());
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- styled components -------------------------------------------------------

const Container = styled.div`
  width: 100%;
  margin: 0;
  h1 {
    color: #164863;
    text-align: center;
    margin-bottom: 6px;
  }
`;

const TabsBar = styled.div`
  display: flex;
  justify-content: center;
  gap: 8px;
  margin: 10px 0 16px;
  flex-wrap: wrap;
`;

const TabButton = styled.button`
  padding: 10px 26px;
  border-radius: 8px;
  border: 1px solid #164863;
  background: ${(p) => (p.$active ? '#164863' : '#ffffff')};
  color: ${(p) => (p.$active ? '#ffffff' : '#164863')};
  font-weight: 700;
  font-size: 15px;
  cursor: pointer;
  &:hover {
    background: ${(p) => (p.$active ? '#0a3d62' : '#e0f7fa')};
  }
`;

const Toolbar = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: center;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 14px;
`;

const DateField = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  label {
    font-size: 13px;
    font-weight: 600;
    color: #334155;
    margin-left: 2px;
  }
`;

const DatePickerFrame = styled.div`
  border-radius: 6px;
  outline: ${(p) => (p.$error ? '2px solid #dc2626' : 'none')};
  background: ${(p) => (p.$error ? '#fef2f2' : 'transparent')};
  padding: 2px;
`;

const ToolbarButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 16px;
  border: none;
  border-radius: 6px;
  background: ${(p) => p.$bg || '#164863'};
  color: #ffffff;
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;
  &:hover:not(:disabled) {
    filter: brightness(0.92);
  }
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const SmallInput = styled.input`
  padding: 9px 10px;
  width: 190px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 14px;
  background: #ffffff;
  &:focus {
    outline: 2px solid #164863;
    outline-offset: 0;
  }
`;

// Compact Saved Sheets dropdown (auto-loads on select).
const HistorySelect = styled.select`
  padding: 0 10px;
  width: 320px;
  max-width: 90vw;
  height: 38px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 13px;
  background: #ffffff;
  color: #172b38;
  &:focus {
    outline: 2px solid #164863;
    outline-offset: 0;
  }
`;

// Lightweight UNIT display shown on every row except the one being
// edited (the MUI Autocomplete mounts only there — see OrderTableRow).
const UnitDisplayButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 104px;
  max-width: 100%;
  height: 36px;
  padding: 6px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  background: #ffffff;
  font-size: 13px;
  text-align: left;
  color: ${(p) => (p.$empty ? '#94a3b8' : '#172b38')};
  cursor: pointer;
  &:hover {
    border-color: #164863;
  }
  .unit-caret {
    color: #64748b;
    font-size: 11px;
    flex-shrink: 0;
  }
`;

const FIELD_ERROR_STYLE = {
  borderColor: '#dc2626',
  backgroundColor: '#fef2f2',
  boxShadow: '0 0 0 1px #dc2626',
};
const ROW_ERROR_STYLE = { backgroundColor: '#fef2f2' };

const SearchWrapper = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  svg {
    position: absolute;
    left: 10px;
    color: #94a3b8;
    pointer-events: none;
  }
`;

const SearchInput = styled.input`
  padding: 9px 12px 9px 32px;
  width: 260px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 14px;
  background: #ffffff;
  &:focus {
    outline: 2px solid #164863;
    outline-offset: 0;
  }
`;

// Full-width table area: no inner card/max-height scroll box — the
// page (layout) scrolls, with thead/tfoot sticky against it, and the
// table spans the full width beside the sidebar.
const TableScroll = styled.div`
  overflow-x: auto;
  overflow-y: visible;
  -webkit-overflow-scrolling: touch;
  width: 100%;
  margin: 0;
  padding: 0;
`;

const ItemTable = styled.table`
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-family: Arial, sans-serif;
  font-size: 14px;

  th, td {
    border-right: 1px solid #e2e8f0;
    border-bottom: 1px solid #e2e8f0;
    padding: 6px 8px;
    text-align: left;
    vertical-align: middle;
    background: #ffffff;
  }

  thead th {
    background-color: #164863;
    color: #ffffff;
    font-weight: bold;
    position: sticky;
    top: 0;
    z-index: 5;
    text-align: center;
    white-space: nowrap;
  }
  thead th.item-col {
    text-align: left;
  }

  tfoot td {
    background-color: #164863;
    color: #ffffff;
    font-weight: 700;
    position: sticky;
    bottom: 0;
    z-index: 5;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  tfoot td.label-cell {
    text-align: right;
  }

  td.num-cell {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  td.total-cell {
    font-weight: 700;
    background: #f8fafc;
  }
  td.sno-cell {
    text-align: center;
    color: #64748b;
    white-space: nowrap;
  }
  td.item-name {
    min-width: 240px;
    white-space: normal;
    word-break: break-word;
  }

  tr.category-row td {
    background-color: #e2e8f0;
    color: #164863;
    font-weight: 700;
    letter-spacing: 0.3px;
  }

  td input.qty-input {
    width: 84px;
    max-width: 100%;
    box-sizing: border-box;
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    font-size: 14px;
    text-align: right;
    font-variant-numeric: tabular-nums;
    background: #ffffff;
    &:focus {
      outline: 2px solid #164863;
      outline-offset: 0;
    }
  }

`;

const StatusText = styled.p`
  text-align: center;
  color: #64748b;
  padding: 28px 0;
`;

// Email modal (same pattern as Dashboard / Reports pages)
const EmailModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  /* Below SweetAlert2's container (z-index 1060) so the Send Email
     confirmation popup renders ABOVE this modal — at 1200 the Swal
     popup was hidden behind the overlay and mail never sent. */
  z-index: 1050;
  padding: 16px;
  box-sizing: border-box;
`;

const EmailModal = styled.div`
  background: #ffffff;
  border-radius: 12px;
  padding: 24px;
  width: min(520px, 100%);
  max-height: 92vh;
  overflow-y: auto;
  box-sizing: border-box;
`;

const EmailModalTitle = styled.h3`
  margin: 0 0 4px;
  color: #164863;
  font-size: 1.25rem;
`;

const EmailModalSubtitle = styled.p`
  margin: 0 0 16px;
  color: #64748b;
  font-size: 0.9rem;
`;

const EmailFormGroup = styled.div`
  margin-top: 14px;
`;

const EmailLabel = styled.label`
  display: block;
  font-weight: 600;
  color: #334155;
  margin-bottom: 6px;
  font-size: 0.9rem;
`;

const EmailInput = styled.input`
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  box-sizing: border-box;
  font-size: 0.95rem;
  &:focus {
    outline: 2px solid #164863;
    outline-offset: 0;
  }
`;

const EmailTextArea = styled.textarea`
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  box-sizing: border-box;
  font-size: 0.95rem;
  min-height: 70px;
  resize: vertical;
  font-family: inherit;
  &:focus {
    outline: 2px solid #164863;
    outline-offset: 0;
  }
`;

const EmailAttachmentInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  color: #334155;
  font-size: 0.85rem;
`;

const EmailModalActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
`;

const EmailCancelButton = styled.button`
  padding: 9px 18px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  font-weight: 600;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #f1f5f9;
  }
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const EmailSendModalButton = styled.button`
  padding: 9px 18px;
  border-radius: 6px;
  border: none;
  background: #ea580c;
  color: #ffffff;
  font-weight: 700;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #c2410c;
  }
  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const PrintPreviewRoot = styled.div`
  font-family: Arial, sans-serif;
  color: #1e293b;
`;

const PrintPreviewTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  th, td {
    border: 1px solid #cbd5e1;
    padding: 5px 6px;
    text-align: left;
  }
  th {
    background-color: #164863;
    color: #ffffff;
    text-align: center;
  }
  th.item-col { text-align: left; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  td.center { text-align: center; }
  td.sno { text-align: center; color: #64748b; }
  tr.category-row td {
    background-color: #e2e8f0;
    color: #164863;
    font-weight: 700;
  }
  tfoot td {
    background-color: #f1f5f9;
    font-weight: 700;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  tfoot td.label-cell { text-align: right; }
`;

// --- component ---------------------------------------------------------------

// One table row, memoized: with stable callbacks + only this row's slice
// of state as props, typing in one cell re-renders ONLY this row (not all
// 198). The MUI Autocomplete for UNIT is lazy-mounted — only the row in
// isActiveUnitEdit renders it; every other row shows a plain button.
const OrderTableRow = React.memo(function OrderTableRow({
  item,
  serial,
  entry,
  columns,
  showUnit,
  units,
  rowTotal,
  rowError,
  isActiveUnitEdit,
  isCreatingUnit,
  onQtyChange,
  onUnitChange,
  onUnitCreate,
  onUnitActivate,
  onUnitClose,
  qtyInputRef,
  unitInputRef,
  rowRef,
}) {
  const quantities = entry?.quantities || null;
  const unitValue = entry?.unit ?? item.default_unit ?? '';
  const typed = String(unitValue || '').trim();
  const isNewUnit =
    typed !== '' && !units.some((u) => u.name.toLowerCase() === typed.toLowerCase());
  const unitOptions = [
    ...units.map((u) => u.name),
    ...(isNewUnit ? [{ __add: true, value: typed, label: `+ Add "${typed}"` }] : []),
  ];
  const unitHasError = Boolean(rowError?.unit);

  return (
    <tr
      ref={(el) => rowRef(el, item.id)}
      style={rowError ? ROW_ERROR_STYLE : undefined}
    >
      <td className="sno-cell">{serial}</td>
      <td className="item-name">{item.item_name}</td>
      {showUnit && (
        <td>
          {isActiveUnitEdit ? (
            <Autocomplete
              size="small"
              freeSolo
              autoFocus
              openOnFocus
              clearOnBlur={false}
              disabled={isCreatingUnit}
              options={unitOptions}
              value={unitValue || null}
              getOptionLabel={(option) =>
                typeof option === 'string' ? option : option.label || option.name || ''
              }
              isOptionEqualToValue={(option, value) => {
                // The synthetic "+ Add" action is never the selected
                // value — otherwise MUI displays its label in the input.
                if (option && typeof option === 'object' && option.__add) return false;
                const optionValue =
                  typeof option === 'string' ? option : option.value ?? option.name ?? option.label;
                const selectedValue = typeof value === 'string' ? value : value?.name ?? value?.value ?? '';
                return optionValue === selectedValue;
              }}
              onChange={(_event, newValue) => {
                if (newValue && typeof newValue === 'object' && newValue.__add) {
                  // Clear first so MUI resyncs its input from the + Add
                  // label back to the created unit name once POST resolves.
                  onUnitChange(item, '');
                  void onUnitCreate(item, newValue.value);
                  return;
                }
                const next = typeof newValue === 'string' ? newValue : newValue?.name || '';
                onUnitChange(item, next);
              }}
              onInputChange={(_event, newValue, reason) => {
                // Ignore the echoed "+ Add ..." label on selection;
                // the creation handler sets the real unit name.
                if (reason === 'input' && !/^\+ Add "/.test(newValue || '')) {
                  onUnitChange(item, newValue);
                }
              }}
              onClose={(_event, reason) => {
                if (
                  reason === 'blur' ||
                  reason === 'selectOption' ||
                  reason === 'escape' ||
                  reason === 'clickaway'
                ) {
                  onUnitClose(item.id);
                }
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  size="small"
                  placeholder="Unit"
                  error={unitHasError}
                  title={rowError?.unit}
                  inputProps={{ ...params.inputProps, 'aria-label': `Unit for ${item.item_name}` }}
                  inputRef={(el) => unitInputRef(el, item.id)}
                />
              )}
              sx={{
                width: 104,
                maxWidth: '100%',
                '& .MuiAutocomplete-inputRoot': {
                  height: 'auto',
                  minHeight: 36,
                  padding: '2px 8px',
                  alignItems: 'center',
                  backgroundColor: '#ffffff',
                },
                '& .MuiOutlinedInput-root': {
                  '& fieldset': { borderColor: unitHasError ? '#dc2626' : '#cbd5e1' },
                },
                '& .MuiAutocomplete-input': {
                  padding: '2px 0',
                  fontSize: 13,
                  lineHeight: '1.2',
                },
                '& .MuiAutocomplete-listbox': { padding: '4px 0' },
                '& .MuiAutocomplete-option': {
                  fontSize: 12,
                  padding: '6px 10px',
                  lineHeight: '1.2',
                  minHeight: 'auto',
                  whiteSpace: 'nowrap',
                },
                '& .MuiAutocomplete-endAdornment': { top: '50%', transform: 'translateY(-50%)' },
                ...(unitHasError
                  ? {
                      '& .MuiOutlinedInput-root': { backgroundColor: '#fef2f2' },
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#dc2626', borderWidth: 2 },
                    }
                  : {}),
              }}
            />
          ) : (
            <UnitDisplayButton
              type="button"
              $empty={!unitValue}
              aria-label={`Unit for ${item.item_name}`}
              title="Click to change unit"
              onClick={() => onUnitActivate(item.id)}
            >
              <span>{unitValue || 'Select unit'}</span>
              <span className="unit-caret">▾</span>
            </UnitDisplayButton>
          )}
        </td>
      )}
      {columns.map((col) => {
        const fieldError = rowError?.[col.key];
        return (
          <td key={col.key} className="num-cell">
            <input
              type="number"
              className="qty-input"
              min="0"
              step="any"
              inputMode="decimal"
              ref={(el) => qtyInputRef(el, item.id, col.key)}
              style={fieldError ? FIELD_ERROR_STYLE : undefined}
              aria-invalid={Boolean(fieldError)}
              title={fieldError}
              value={quantities?.[col.key] ?? ''}
              onChange={(e) => onQtyChange(item.id, col.key, e.target.value)}
              onWheel={(e) => e.currentTarget.blur()}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault();
              }}
              aria-label={`${col.label} quantity for ${item.item_name}`}
              placeholder="0"
            />
          </td>
        );
      })}
      <td className="num-cell total-cell">{fmtNum(rowTotal)}</td>
    </tr>
  );
});

function OrderLists() {
  const [activeTab, setActiveTab] = useState('purchase');
  const [tabsState, setTabsState] = useState({ purchase: blankTabState(), soap: blankTabState() });
  const [units, setUnits] = useState([]);
  const [catalogs, setCatalogs] = useState({ purchase: [], soap: [] });
  const [histories, setHistories] = useState({ purchase: [], soap: [] });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [creatingUnitFor, setCreatingUnitFor] = useState(null);

  // Silent auto-save bookkeeping (mirrors useAutoDraft): per-tab dirty
  // tracking, debounce timers, the in-flight save promise that stops
  // rapid typing from ever creating duplicate sheets, and the payload
  // key last known to be stored server-side.
  const hydratedRef = useRef(false);
  const mountedRef = useRef(true);
  const activeSheetIdsRef = useRef({ purchase: null, soap: null });
  const dirtyTabsRef = useRef({ purchase: false, soap: false });
  const saveTimersRef = useRef({ purchase: null, soap: null });
  const savePromiseRef = useRef({ purchase: null, soap: null });
  const lastSavedKeyRef = useRef({ purchase: null, soap: null });
  const latestTabsStateRef = useRef(tabsState);
  const catalogsRef = useRef(catalogs);
  latestTabsStateRef.current = tabsState;
  catalogsRef.current = catalogs;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  // Validation focus/highlight targets.
  const orderDateRef = useRef(null);
  const requiredDateRef = useRef(null);
  const rowRefs = useRef({});
  const qtyInputRefs = useRef({});
  const unitInputRefs = useRef({});
  const promptOpenRef = useRef(false);
  const loadingSheetRef = useRef(false);

  const [printing, setPrinting] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const previewRef = useRef(null);
  const pendingPrintRef = useRef(false);
  // Only ONE row at a time mounts the UNIT Autocomplete (lazy-mount):
  // the display button is shown everywhere else (perf with 198 rows).
  const [activeUnitItemId, setActiveUnitItemId] = useState(null);

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailSheetId, setEmailSheetId] = useState(null);

  const config = TAB_CONFIG[activeTab];
  const columns = config.columns;
  const tabState = tabsState[activeTab];
  const catalog = catalogs[activeTab] || [];

  const updateTab = useCallback((tab, updater) => {
    setTabsState((prev) => ({ ...prev, [tab]: updater(prev[tab]) }));
  }, []);

  const fetchUnits = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/order-lists/units`);
      if (Array.isArray(res.data)) setUnits(res.data);
    } catch (error) {
      console.error('Error fetching order units:', error);
      toast.error('Could not load units. Please try again.');
    }
  }, []);

  const fetchCatalog = useCallback(async (listType) => {
    try {
      const res = await axios.get(`${API_BASE_URL}/order-lists/catalog/${listType}`);
      if (Array.isArray(res.data)) {
        catalogsRef.current = { ...catalogsRef.current, [listType]: res.data };
        setCatalogs((prev) => ({ ...prev, [listType]: res.data }));
      }
    } catch (error) {
      console.error(`Error fetching ${listType} catalog:`, error);
      toast.error(`Could not load the ${TAB_CONFIG[listType].label} items.`);
    }
  }, []);

  const fetchHistory = useCallback(async (listType) => {
    try {
      const res = await axios.get(`${API_BASE_URL}/order-lists/sheets/${listType}`);
      if (Array.isArray(res.data)) {
        setHistories((prev) => ({ ...prev, [listType]: res.data }));
      }
    } catch (error) {
      console.error(`Error fetching ${listType} history:`, error);
    }
  }, []);

  // Build the save payload for a tab snapshot. Returns { payload } or
  // { error: 'date' | 'entries' } — auto-save stays silent on these
  // (the sheet simply isn't savable yet), Print/Email surface them.
  const buildSheetPayload = useCallback((tab, state) => {
    if (!isValidPickerDate(state?.orderDate)) return { error: 'date' };
    if (state?.requiredDate && !isValidPickerDate(state.requiredDate)) return { error: 'requiredDate' };
    const tabConfig = TAB_CONFIG[tab];
    const tabCatalog = catalogsRef.current[tab] || [];
    const entries = [];
    tabCatalog.forEach((item) => {
      const entry = state.entries?.[item.id];
      if (!entry) return;
      const quantities = {};
      let hasAny = false;
      tabConfig.columns.forEach((col) => {
        const n = parseFloat(entry.quantities?.[col.key]);
        if (Number.isFinite(n) && n > 0) {
          quantities[col.key] = n;
          hasAny = true;
        }
      });
      if (hasAny) {
        entries.push({
          catalog_item_id: item.id,
          unit: tabConfig.showUnit ? (entry.unit === null || entry.unit === undefined ? item.default_unit || null : entry.unit || null) : null,
          quantities,
        });
      }
    });
    if (!entries.length) return { error: 'entries' };
    return {
      payload: {
        list_type: tab,
        order_date: formatPickerDate(state.orderDate),
        required_date: formatPickerDate(state.requiredDate),
        notes: (state.notes || '').trim() || null,
        entries,
      },
    };
  }, []);

  // Flush a tab's pending edits to order_sheets. POSTs once for a new
  // sheet (the returned id is kept in activeSheetIdsRef so the in-flight
  // loop can never create a duplicate), PUTs afterwards, and loops
  // while edits landed during the request. Failures only console.warn —
  // auto-save never pops anything up while the user is typing.
  const flushAutoSave = useCallback((tab) => {
    if (!hydratedRef.current) return Promise.resolve(activeSheetIdsRef.current[tab] ?? null);
    if (savePromiseRef.current[tab]) return savePromiseRef.current[tab];
    if (saveTimersRef.current[tab]) {
      clearTimeout(saveTimersRef.current[tab]);
      saveTimersRef.current[tab] = null;
    }
    const runLoop = async () => {
      while (dirtyTabsRef.current[tab]) {
        const snapshot = latestTabsStateRef.current[tab];
        const built = buildSheetPayload(tab, snapshot);
        if (built.error) break; // stays dirty; next edit retries
        const payloadKey = JSON.stringify(built.payload);
        const existingId = activeSheetIdsRef.current[tab] ?? snapshot?.sheetId ?? null;
        if (existingId && lastSavedKeyRef.current[tab] === payloadKey) {
          dirtyTabsRef.current[tab] = false;
          break;
        }
        dirtyTabsRef.current[tab] = false;
        try {
          const res = existingId
            ? await axios.put(`${API_BASE_URL}/order-lists/sheets/${existingId}`, built.payload)
            : await axios.post(`${API_BASE_URL}/order-lists/sheets`, built.payload);
          const savedId = res.data?.sheet?.id || existingId;
          activeSheetIdsRef.current[tab] = savedId;
          lastSavedKeyRef.current[tab] = payloadKey;
          if (mountedRef.current) {
            if (savedId) {
              updateTab(tab, (prev) => (prev.sheetId === savedId ? prev : { ...prev, sheetId: savedId }));
            }
            fetchHistory(tab);
          }
          // Edits made during the request re-set dirty -> loop saves them.
        } catch (error) {
          console.warn(`[orderLists] Background auto-save failed for "${tab}".`, error);
          dirtyTabsRef.current[tab] = true;
          break;
        }
      }
      return activeSheetIdsRef.current[tab] ?? null;
    };
    // Clear the in-flight ref from .finally (always a microtask): an
    // async loop that finishes synchronously (nothing dirty) would
    // otherwise clear the ref before the assignment below stores the
    // already-resolved promise, wedging every later flush.
    const run = runLoop().finally(() => {
      if (savePromiseRef.current[tab] === run) savePromiseRef.current[tab] = null;
    });
    savePromiseRef.current[tab] = run;
    return run;
  }, [buildSheetPayload, fetchHistory, updateTab]);

  // Debounce ~600ms after an edit (quantity/unit/dates/notes), exactly
  // like useAutoDraft in the other forms.
  const scheduleAutoSave = useCallback((tab) => {
    if (!hydratedRef.current) return;
    dirtyTabsRef.current[tab] = true;
    if (saveTimersRef.current[tab]) clearTimeout(saveTimersRef.current[tab]);
    saveTimersRef.current[tab] = setTimeout(() => {
      saveTimersRef.current[tab] = null;
      void flushAutoSave(tab);
    }, 600);
  }, [flushAutoSave]);

  // --- Row-level validation (mirrors Purchase.jsx / Dispatch.jsx) ----------
  const validateOrderSheet = () => {
    const state = tabState;
    const headerErrors = [];
    let orderInvalid = false;
    let requiredInvalid = false;
    if (!isValidPickerDate(state.orderDate)) {
      orderInvalid = true;
      headerErrors.push(state.orderDate ? 'Order Date: Invalid Order Date' : 'Order Date: Missing Order Date');
    }
    if (state.requiredDate && !isValidPickerDate(state.requiredDate)) {
      requiredInvalid = true;
      headerErrors.push('Required Date: Invalid Required Date');
    }
    const errorsMap = {};
    const rowEntries = [];
    catalog.forEach((item, idx) => {
      const entry = state.entries?.[item.id];
      const byColumn = {};
      let hasQty = false;
      columns.forEach((col) => {
        const raw = entry?.quantities?.[col.key];
        if (raw === null || raw === undefined || String(raw).trim() === '') return;
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0) byColumn[col.key] = `Invalid ${col.label} Quantity`;
        else if (n > 0) hasQty = true;
      });
      const effectiveUnit = String(entry?.unit ?? item.default_unit ?? '').trim();
      const missingUnit = config.showUnit && hasQty && !effectiveUnit;
      if (missingUnit || Object.keys(byColumn).length) {
        const ordered = {};
        if (missingUnit) ordered.unit = 'Missing Unit';
        Object.assign(ordered, byColumn);
        errorsMap[item.id] = ordered;
        rowEntries.push({
          serial: idx + 1,
          itemId: item.id,
          itemName: item.item_name,
          messages: Object.values(ordered),
        });
      }
    });
    return {
      headerErrors,
      rowEntries,
      errorsMap,
      orderInvalid,
      requiredInvalid,
      hasErrors: headerErrors.length > 0 || rowEntries.length > 0,
    };
  };

  const focusElement = (el) => {
    if (!el || typeof el.focus !== 'function') return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  };

  const scrollIntoCenter = (el) => {
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        el.scrollIntoView();
      }
    }
  };

  const focusOrderDateField = () => {
    scrollIntoCenter(orderDateRef.current);
    focusElement(orderDateRef.current?.querySelector?.('input'));
  };

  const focusRequiredDateField = () => {
    scrollIntoCenter(requiredDateRef.current);
    focusElement(requiredDateRef.current?.querySelector?.('input'));
  };

  const focusFirstValidationError = (result) => {
    if (result.orderInvalid) {
      focusOrderDateField();
      return;
    }
    if (result.requiredInvalid) {
      focusRequiredDateField();
      return;
    }
    const first = result.rowEntries[0];
    if (!first) return;
    scrollIntoCenter(rowRefs.current[first.itemId]);
    const errs = result.errorsMap[first.itemId] || {};
    if (errs.unit) {
      // UNIT Autocomplete is lazy-mounted: activate this row's editor
      // first, then focus its input once mounted.
      setActiveUnitItemId(first.itemId);
      setTimeout(() => focusElement(unitInputRefs.current[first.itemId]), 60);
      return;
    }
    const col = columns.find((c) => errs[c.key]);
    if (col) focusElement(qtyInputRefs.current[`${first.itemId}-${col.key}`]);
  };

  const showValidationAlert = async (result, onClose) => {
    const lines = [];
    result.headerErrors.forEach((line) => lines.push(`<div>${escapeHtml(line)}</div>`));
    result.rowEntries.slice(0, 5).forEach((entry) => {
      lines.push(
        `<div>Row ${entry.serial} (${escapeHtml(entry.itemName)}): ${entry.messages.map(escapeHtml).join(', ')}</div>`
      );
    });
    if (result.rowEntries.length > 5) {
      lines.push(`<div>...and ${result.rowEntries.length - 5} more rows</div>`);
    }
    // Focus/scroll to the invalid field ONLY after the popup closes:
    // focusing inside #root before Swal.fire opens gets blocked when
    // Swal applies aria-hidden to #root. didClose fires after that
    // aria-hidden is removed; the post-await call is a guarded fallback
    // for environments where didClose never fires (e.g. mocked Swal).
    let closeHandled = false;
    const handleClosed = () => {
      if (closeHandled) return;
      closeHandled = true;
      if (typeof onClose === 'function') onClose();
    };
    document.activeElement?.blur();
    try {
      const validationResult = await Swal.fire({
        icon: 'error',
        title: 'Please fix the following errors',
        html: `<div style="text-align:left">${lines.join('')}</div>`,
        confirmButtonText: 'OK',
        confirmButtonColor: '#dc2626',
        didClose: handleClosed,
      });
      handleClosed();
      return validationResult;
    } catch (err) {
      console.warn('[orderLists] Validation alert could not be displayed.', err);
      handleClosed();
      return undefined;
    }
  };

  // Returns true when the sheet validates (stored errors cleared).
  const runValidation = () => {
    const result = validateOrderSheet();
    if (!result.hasErrors) {
      updateTab(activeTab, (prev) => ({ ...prev, dateError: false, requiredDateError: false, rowErrors: {} }));
      return true;
    }
    updateTab(activeTab, (prev) => ({
      ...prev,
      dateError: result.orderInvalid,
      requiredDateError: result.requiredInvalid,
      rowErrors: result.errorsMap,
    }));
    // Focus/scroll happens in showValidationAlert's didClose — never
    // before Swal.fire opens (aria-hidden would block the focus).
    void showValidationAlert(result, () => focusFirstValidationError(result));
    return false;
  };

  const clearTabFieldError = useCallback((tab, itemId, field) => {
    updateTab(tab, (prev) => {
      const rowErr = prev.rowErrors?.[itemId];
      if (!rowErr?.[field]) return prev;
      const updated = { ...rowErr };
      delete updated[field];
      const next = { ...(prev.rowErrors || {}) };
      if (Object.keys(updated).length) next[itemId] = updated;
      else delete next[itemId];
      return { ...prev, rowErrors: next };
    });
  }, [updateTab]);

  // --- Missing Order Date prompt (tab switch / leaving the page) ----------
  const hasTabEdits = (state) => {
    if (!state) return false;
    if (state.sheetId !== null && state.sheetId !== undefined) return true;
    if (String(state.notes || '').trim()) return true;
    if (state.requiredDate) return true;
    return Object.values(state.entries || {}).some(
      (e) => e?.unit || Object.values(e?.quantities || {}).some((v) => String(v).trim() !== '')
    );
  };

  const getMissingDateTab = () => {
    for (const tab of ['purchase', 'soap']) {
      const state = latestTabsStateRef.current[tab];
      if (state && dirtyTabsRef.current[tab] && !isValidPickerDate(state.orderDate) && hasTabEdits(state)) {
        return tab;
      }
    }
    return null;
  };

  const discardTabPending = (tab) => {
    dirtyTabsRef.current[tab] = false;
    if (saveTimersRef.current[tab]) {
      clearTimeout(saveTimersRef.current[tab]);
      saveTimersRef.current[tab] = null;
    }
  };

  const focusOrderDateForTab = (tab) => {
    updateTab(tab, (prev) => ({ ...prev, dateError: true }));
    if (tab === activeTabRef.current) {
      focusOrderDateField();
    } else {
      setActiveTab(tab);
      setTimeout(() => focusOrderDateField(), 80);
    }
  };

  const promptForOrderDate = async (tab) => {
    if (promptOpenRef.current) return 'enter';
    promptOpenRef.current = true;
    try {
      document.activeElement?.blur();
      const result = await Swal.fire({
        icon: 'warning',
        title: 'Order Date Required',
        text: 'Please enter an Order Date so your changes can be saved automatically.',
        showCancelButton: true,
        confirmButtonText: 'Enter Date',
        confirmButtonColor: '#164863',
        cancelButtonText: 'Discard & Leave',
        cancelButtonColor: '#dc2626',
        reverseButtons: true,
        allowEscapeKey: true,
      });
      if (result.isConfirmed) return 'enter';
      if (result.dismiss === 'cancel') return 'discard';
      return 'enter'; // Esc / backdrop: stay on the page
    } catch (err) {
      console.warn('[orderLists] Missing-date prompt could not be displayed.', err);
      return 'enter';
    } finally {
      promptOpenRef.current = false;
    }
  };

  // Navigation guards: browser refresh/close (beforeunload) and SPA
  // sidebar navigation (capture-phase anchor clicks) both prompt when
  // a tab has unsaved edits but no Order Date.
  useEffect(() => {
    const onBeforeUnload = (event) => {
      if (getMissingDateTab()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const onClickCapture = async (event) => {
      if (promptOpenRef.current) return;
      const anchor = event.target?.closest?.('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href) return;
      let url;
      try {
        url = new URL(href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      const tab = getMissingDateTab();
      if (!tab) return;
      event.preventDefault();
      event.stopPropagation();
      const decision = await promptForOrderDate(tab);
      if (decision === 'enter') {
        focusOrderDateForTab(tab);
      } else {
        discardTabPending(tab);
        anchor.click();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClickCapture, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClickCapture, true);
    };
    // Ref-based helpers only; registered once for the page lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    mountedRef.current = true;
    (async () => {
      await Promise.all([
        fetchUnits(),
        fetchCatalog('purchase'),
        fetchCatalog('soap'),
        fetchHistory('purchase'),
        fetchHistory('soap'),
      ]);
      if (!cancelled) {
        hydratedRef.current = true;
        setLoading(false);
      }
    })();
    const flushBoth = () => {
      void flushAutoSave('purchase');
      void flushAutoSave('soap');
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushBoth();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushBoth();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchUnits, fetchCatalog, fetchHistory]);

  const switchTab = async (tab) => {
    if (tab === activeTab) return;
    const outgoing = activeTab;
    const outgoingState = latestTabsStateRef.current[outgoing];
    const needsDatePrompt =
      dirtyTabsRef.current[outgoing] &&
      !isValidPickerDate(outgoingState?.orderDate) &&
      hasTabEdits(outgoingState);
    if (needsDatePrompt) {
      const decision = await promptForOrderDate(outgoing);
      if (decision === 'enter') {
        focusOrderDateForTab(outgoing);
        return; // stay on this tab until the date saves the edits
      }
      discardTabPending(outgoing);
    } else {
      // Flush the outgoing tab's pending edits so nothing is lost.
      void flushAutoSave(outgoing);
    }
    setActiveTab(tab);
    setSearchTerm('');
  };

  // 1-based position of each catalog item in the full (unfiltered) list.
  const catalogIndexById = useMemo(() => {
    const map = new Map();
    catalog.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [catalog]);

  const groupCatalog = useCallback((items) => {
    const sections = [];
    const byCategory = new Map();
    items.forEach((item) => {
      const category = item.category || '';
      if (!byCategory.has(category)) {
        const section = { category, items: [] };
        byCategory.set(category, section);
        sections.push(section);
      }
      byCategory.get(category).items.push(item);
    });
    return sections;
  }, []);

  const fuse = useMemo(() => {
    if (!catalog.length) return null;
    return new Fuse(catalog, {
      keys: ['item_name', 'category'],
      threshold: 0.4,
      ignoreLocation: true,
    });
  }, [catalog]);

  const visibleItems = useMemo(() => {
    const term = searchTerm.trim();
    if (!term || !fuse) return catalog;
    return fuse.search(term).map((r) => r.item);
  }, [catalog, fuse, searchTerm]);

  const visibleSections = useMemo(() => groupCatalog(visibleItems), [groupCatalog, visibleItems]);

  const getEntry = useCallback(
    (item) => tabState.entries[item.id] || { unit: item.default_unit || '', quantities: {} },
    [tabState.entries]
  );

  const rowTotal = useCallback(
    (item) => {
      const entry = getEntry(item);
      return columns.reduce((sum, col) => {
        const n = parseFloat(entry.quantities?.[col.key]);
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0);
    },
    [columns, getEntry]
  );

  // Column-wise totals over the WHOLE sheet (not just the search view).
  const { columnTotals, grandTotal } = useMemo(() => {
    const totals = {};
    columns.forEach((col) => {
      totals[col.key] = catalog.reduce((sum, item) => {
        const n = parseFloat(tabState.entries[item.id]?.quantities?.[col.key]);
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0);
    });
    const grand = Object.values(totals).reduce((s, v) => s + v, 0);
    return { columnTotals: totals, grandTotal: grand };
  }, [catalog, columns, tabState.entries]);

  // Stable ref-based handlers: memoized rows must receive identical
  // callback references on every render or React.memo cannot bail out.
  const handleQtyChange = useCallback((itemId, columnKey, value) => {
    const tab = activeTabRef.current;
    const sanitized = sanitizeDecimalInput(value);
    const item = (catalogsRef.current[tab] || []).find((i) => i.id === itemId);
    updateTab(tab, (prev) => ({
      ...prev,
      entries: {
        ...prev.entries,
        [itemId]: {
          unit: prev.entries[itemId]?.unit ?? item?.default_unit ?? '',
          quantities: { ...(prev.entries[itemId]?.quantities || {}), [columnKey]: sanitized },
        },
      },
    }));
    // Fixing a field clears its error highlight straight away.
    clearTabFieldError(tab, itemId, columnKey);
    const prevQuantities = latestTabsStateRef.current[tab]?.entries?.[itemId]?.quantities || {};
    const nextQuantities = { ...prevQuantities, [columnKey]: sanitized };
    const nextTotal = Object.values(nextQuantities).reduce((sum, v) => {
      const n = parseFloat(v);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    if (nextTotal <= 0) clearTabFieldError(tab, itemId, 'unit');
    scheduleAutoSave(tab);
  }, [clearTabFieldError, scheduleAutoSave, updateTab]);

  const handleUnitChange = useCallback((item, unit) => {
    const tab = activeTabRef.current;
    updateTab(tab, (prev) => ({
      ...prev,
      entries: {
        ...prev.entries,
        [item.id]: {
          unit,
          quantities: { ...(prev.entries[item.id]?.quantities || {}) },
        },
      },
    }));
    clearTabFieldError(tab, item.id, 'unit');
    scheduleAutoSave(tab);
  }, [clearTabFieldError, scheduleAutoSave, updateTab]);

  const handleUnitActivate = useCallback((itemId) => {
    setActiveUnitItemId(itemId);
  }, []);

  const handleUnitClose = useCallback((itemId) => {
    setActiveUnitItemId((prev) => (prev === itemId ? null : prev));
  }, []);

  const setQtyInputRef = useCallback((el, itemId, columnKey) => {
    qtyInputRefs.current[`${itemId}-${columnKey}`] = el;
  }, []);

  const setUnitInputRef = useCallback((el, itemId) => {
    unitInputRefs.current[itemId] = el;
  }, []);

  const setRowRef = useCallback((el, itemId) => {
    rowRefs.current[itemId] = el;
  }, []);

  // Print/Email need a persisted sheet: flush the pending auto-save,
  // then surface why it cannot save yet (missing date / no quantities).
  const flushAndGetSheetId = async () => {
    const id = await flushAutoSave(activeTab);
    if (id) return id;
    const built = buildSheetPayload(activeTab, tabState);
    if (built.error === 'date') {
      updateTab(activeTab, (prev) => ({ ...prev, dateError: true }));
      toast.error(`Please select the Order Date for the ${config.label}.`);
    } else if (built.error === 'requiredDate') {
      updateTab(activeTab, (prev) => ({ ...prev, requiredDateError: true }));
      toast.error('Please enter a valid Required Date (or clear it).');
    } else {
      toast.error('Enter at least one quantity before printing or emailing this order list.');
    }
    return null;
  };


  // Print fires react-to-print directly on the hidden printable area
  // (1 click -> browser print dialog; no modal, no new tab).
  const triggerBrowserPrint = useReactToPrint({
    content: () => previewRef.current,
    documentTitle: `${config.filePrefix}_${previewData?.sheet?.order_date || 'order'}`,
    pageStyle: '@page { size: landscape; margin: 10mm; }',
    onPrintError: (location, error) => {
      console.warn('[orderLists] Browser print failed.', location, error);
    },
  });

  // After the fetched sheet renders into the hidden printable area,
  // fire the pending print.
  useEffect(() => {
    if (!pendingPrintRef.current || !previewData) return undefined;
    pendingPrintRef.current = false;
    const timer = setTimeout(() => {
      try {
        triggerBrowserPrint();
      } catch (err) {
        console.warn('[orderLists] Browser print could not be opened.', err);
      } finally {
        setPrinting(false);
      }
    }, 30);
    return () => clearTimeout(timer);
  }, [previewData, triggerBrowserPrint]);

  const handlePrint = async () => {
    if (!runValidation()) return;
    const id = await flushAndGetSheetId();
    if (!id) return;
    setPrinting(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/order-lists/sheets/detail/${id}`);
      setPreviewData(res.data);
      pendingPrintRef.current = true; // effect above prints once rendered
    } catch (error) {
      console.error('Error loading order sheet for printing:', error);
      toast.error('Sorry, the order list could not be loaded for printing.');
      setPrinting(false);
    }
  };

  const handleDownloadExcel = () => {
    if (!runValidation()) return;
    const orderDateStr = formatPickerDate(tabState.orderDate) || 'order';
    const rows = [
      ['RMK GROUP OF INSTITUTIONS'],
      [config.label],
      ['Order Date', formatPickerDate(tabState.orderDate) || '', 'Required Date', formatPickerDate(tabState.requiredDate) || ''],
      [],
    ];
    rows.push([
      'S.NO',
      'ITEMS',
      ...(config.showUnit ? ['UNIT'] : []),
      ...columns.map((c) => c.label),
      'ROW TOTAL',
    ]);
    groupCatalog(catalog).forEach((section) => {
      if (section.category) {
        rows.push(['', section.category]);
      }
      section.items.forEach((item) => {
        const entry = getEntry(item);
        rows.push([
          (catalogIndexById.get(item.id) ?? 0) + 1,
          item.item_name,
          ...(config.showUnit ? [entry.unit || item.default_unit || ''] : []),
          ...columns.map((col) => {
            const n = parseFloat(entry.quantities?.[col.key]);
            return Number.isFinite(n) && n > 0 ? n : '';
          }),
          rowTotal(item),
        ]);
      });
    });
    rows.push([
      '',
      'TOTAL',
      ...(config.showUnit ? [''] : []),
      ...columns.map((col) => columnTotals[col.key] || 0),
      grandTotal,
    ]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 38 },
      ...(config.showUnit ? [{ wch: 10 }] : []),
      ...columns.map(() => ({ wch: 14 })),
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, config.label.slice(0, 31));
    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    saveAs(
      new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      `${config.filePrefix}_${orderDateStr}.xlsx`
    );
  };

  const openEmailModal = async () => {
    // Release focus from the toolbar button before any overlay/Swal
    // applies aria-hidden to #root (avoids the "Blocked aria-hidden on
    // an element because its descendant retained focus" warning).
    document.activeElement?.blur();
    if (!runValidation()) return;
    const id = await flushAndGetSheetId();
    if (!id) return;
    setEmailSheetId(id);
    const dateStr = formatPickerDate(tabState.orderDate) || '';
    setEmailSubject(`RMKStockMate - ${config.label} - ${dateStr}`.trim());
    setEmailMessage(`Please find attached the ${config.label} for ${dateStr}.`);
    setRecipientEmail('');
    setEmailModalOpen(true);
  };

  const closeEmailModal = () => {
    if (isSendingEmail) return;
    setEmailModalOpen(false);
    setRecipientEmail('');
  };

  const handleSendEmail = async () => {
    // No confirmation step: Send posts immediately. Blur first so the
    // focused button never blocks aria-hidden when the success popup
    // later applies it to #root.
    document.activeElement?.blur();
    const email = recipientEmail.trim();
    if (!EMAIL_RE.test(email)) {
      toast.error('Please enter a valid email address, like name@example.com.');
      return;
    }
    const sheetId = emailSheetId || tabState.sheetId;
    if (!sheetId) {
      toast.error('Save the order list before sending it by email.');
      return;
    }
    setIsSendingEmail(true);
    try {
      await axios.post(`${API_BASE_URL}/order-lists/sheets/${sheetId}/send-email`, {
        recipientEmail: email,
        subject: emailSubject.trim(),
        message: emailMessage.trim(),
      });
      setEmailModalOpen(false);
      setRecipientEmail('');
      document.activeElement?.blur();
      await Swal.fire({
        icon: 'success',
        title: 'Email Sent!',
        text: `${config.label} sent successfully to ${email}.`,
        confirmButtonText: 'OK',
        confirmButtonColor: '#15803d',
      });
    } catch (error) {
      console.error('Error sending order list email:', error);
      toast.error(error.response?.data?.message || 'Sorry, the email could not be sent. Please check the email address and try again.');
    } finally {
      setIsSendingEmail(false);
    }
  };

  // Inline unit creation from a row's UNIT Autocomplete: POST the new
  // unit, add it to the shared units state (every row sees it right
  // away) and select it on this row.
  const handleCreateUnitForRow = useCallback(async (item, typedName) => {
    const name = String(typedName || '').trim();
    if (!name) return;
    setCreatingUnitFor(item.id);
    try {
      const res = await axios.post(`${API_BASE_URL}/order-lists/units`, { name });
      const created = res.data?.unit;
      if (created) {
        setUnits((prev) =>
          prev.some((u) => u.id === created.id || u.name.toLowerCase() === created.name.toLowerCase())
            ? prev
            : [...prev, created].sort((a, b) => a.id - b.id)
        );
        handleUnitChange(item, created.name);
        toast.success(`Unit "${created.name}" added.`);
      } else {
        fetchUnits();
        handleUnitChange(item, name);
      }
    } catch (error) {
      console.error('Error adding unit:', error);
      // Duplicate (e.g. same unit typed with different case): refresh
      // the list and adopt the canonical spelling on this row.
      try {
        const res = await axios.get(`${API_BASE_URL}/order-lists/units`);
        if (Array.isArray(res.data)) {
          setUnits(res.data);
          const existing = res.data.find((u) => u.name.toLowerCase() === name.toLowerCase());
          if (existing) handleUnitChange(item, existing.name);
        }
      } catch {
        // Keep the typed text on the row.
      }
      toast.error(error.response?.data?.message || `Sorry, unit "${name}" could not be added.`);
    } finally {
      setCreatingUnitFor(null);
    }
  }, [fetchUnits, handleUnitChange]);


  const handleAddCatalogItem = async () => {
    const categories = [...new Set(catalog.map((i) => i.category).filter(Boolean))];
    const unitOptions = config.showUnit
      ? units.map((u) => `<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}</option>`).join('')
      : '<option value="">No unit (Soap List)</option>';
    document.activeElement?.blur();
    const result = await Swal.fire({
      title: `Add Item to ${config.label} Master List`,
      html: `
        <div style="display:flex;flex-direction:column;gap:10px;text-align:left">
          <input id="ol-item-name" class="swal2-input" placeholder="Item name *" style="margin:0;width:100%;box-sizing:border-box">
          <input id="ol-item-cat" class="swal2-input" list="ol-item-cats" placeholder="Category (optional)" style="margin:0;width:100%;box-sizing:border-box">
          <datalist id="ol-item-cats">${categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('')}</datalist>
          <select id="ol-item-unit" class="swal2-input" style="margin:0;width:100%;box-sizing:border-box">${unitOptions}</select>
        </div>`,
      showCancelButton: true,
      confirmButtonText: 'Add Item',
      confirmButtonColor: '#15803d',
      cancelButtonText: 'Cancel',
      cancelButtonColor: '#64748b',
      preConfirm: () => {
        const name = (document.getElementById('ol-item-name')?.value || '').trim();
        if (!name) {
          Swal.showValidationMessage('Item name is required.');
          return false;
        }
        return {
          item_name: name,
          category: (document.getElementById('ol-item-cat')?.value || '').trim() || null,
          default_unit: config.showUnit ? document.getElementById('ol-item-unit')?.value || null : null,
        };
      },
    });
    if (!result.isConfirmed || !result.value) return;
    try {
      await axios.post(`${API_BASE_URL}/order-lists/catalog/${activeTab}`, result.value);
      await fetchCatalog(activeTab);
      toast.success(`"${result.value.item_name}" added to the master list.`);
    } catch (error) {
      console.error('Error adding catalog item:', error);
      toast.error(error.response?.data?.message || 'Sorry, the item could not be added.');
    }
  };

  // Clicking a saved-sheet row loads it straight into the editor.
  const handleLoadHistory = async (sheetId) => {
    const id = Number(sheetId);
    if (!id || loadingSheetRef.current) return;
    loadingSheetRef.current = true;
    // Persist any pending edits on the current sheet before replacing it.
    await flushAutoSave(activeTab);
    try {
      const res = await axios.get(`${API_BASE_URL}/order-lists/sheets/detail/${id}`);
      const detail = res.data;
      const entries = {};
      (detail.entries || []).forEach((entry) => {
        const quantities = {};
        Object.entries(entry.quantities || {}).forEach(([key, value]) => {
          const n = Number(value);
          if (Number.isFinite(n) && n > 0) quantities[key] = String(n);
        });
        entries[entry.catalog_item_id] = { unit: entry.unit || '', quantities };
      });
      const loadedState = {
        sheetId: detail.sheet.id,
        orderDate: detail.sheet.order_date ? dayjs(detail.sheet.order_date) : null,
        requiredDate: detail.sheet.required_date ? dayjs(detail.sheet.required_date) : null,
        notes: detail.sheet.notes || '',
        entries,
        dateError: false,
        requiredDateError: false,
        rowErrors: {},
      };
      updateTab(activeTab, () => loadedState);
      // The loaded sheet is already stored server-side: baseline the
      // auto-save refs so loading alone never triggers a save.
      activeSheetIdsRef.current[activeTab] = detail.sheet.id;
      const built = buildSheetPayload(activeTab, loadedState);
      lastSavedKeyRef.current[activeTab] = built.payload ? JSON.stringify(built.payload) : null;
      dirtyTabsRef.current[activeTab] = false;
      if (saveTimersRef.current[activeTab]) {
        clearTimeout(saveTimersRef.current[activeTab]);
        saveTimersRef.current[activeTab] = null;
      }
      toast.success(`${config.label} loaded (${detail.sheet.order_date || ''}).`);
    } catch (error) {
      console.error('Error loading order sheet:', error);
      toast.error(error.response?.data?.message || 'Sorry, the saved order list could not be loaded.');
    } finally {
      loadingSheetRef.current = false;
    }
  };

  const handleDeleteHistory = async (sheetId) => {
    const id = Number(sheetId);
    if (!id) return;
    const target = (histories[activeTab] || []).find((s) => s.id === id);
    document.activeElement?.blur();
    const result = await Swal.fire({
      title: 'Delete Order List?',
      text: `Delete the ${config.label} dated ${target?.order_date || ''}? This cannot be undone.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Delete',
      confirmButtonColor: '#dc2626',
      cancelButtonText: 'Cancel',
      cancelButtonColor: '#64748b',
      focusConfirm: true,
      allowEnterKey: true,
      allowEscapeKey: true,
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;
    try {
      await axios.delete(`${API_BASE_URL}/order-lists/sheets/${id}`);
      toast.success('Order list deleted successfully.');
      if (tabState.sheetId === id || activeSheetIdsRef.current[activeTab] === id) {
        if (saveTimersRef.current[activeTab]) {
          clearTimeout(saveTimersRef.current[activeTab]);
          saveTimersRef.current[activeTab] = null;
        }
        activeSheetIdsRef.current[activeTab] = null;
        lastSavedKeyRef.current[activeTab] = null;
        dirtyTabsRef.current[activeTab] = false;
        updateTab(activeTab, () => blankTabState());
      }
      fetchHistory(activeTab);
    } catch (error) {
      console.error('Error deleting order sheet:', error);
      toast.error(error.response?.data?.message || 'Sorry, the order list could not be deleted.');
    }
  };

  const handleNewSheet = async () => {
    const hasData =
      tabState.sheetId !== null ||
      tabState.orderDate !== null ||
      tabState.requiredDate !== null ||
      String(tabState.notes || '').trim() !== '' ||
      Object.values(tabState.entries).some((e) => Object.values(e.quantities || {}).some((v) => String(v).trim() !== ''));
    if (hasData) {
      document.activeElement?.blur();
      const result = await Swal.fire({
        title: 'Start a New Sheet?',
        text: 'The current sheet is auto-saved in the saved list. Start a new blank sheet?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Start New Sheet',
        confirmButtonColor: '#164863',
        cancelButtonText: 'Cancel',
        cancelButtonColor: '#64748b',
        reverseButtons: true,
        focusConfirm: true,
        allowEnterKey: true,
        allowEscapeKey: true,
      });
      if (!result.isConfirmed) return;
    }
    // Flush pending edits on the outgoing sheet, then reset this tab
    // to a brand-new blank sheet (no order date needed to start).
    await flushAutoSave(activeTab);
    activeSheetIdsRef.current[activeTab] = null;
    lastSavedKeyRef.current[activeTab] = null;
    dirtyTabsRef.current[activeTab] = false;
    updateTab(activeTab, () => blankTabState());
  };

  const historyOptions = histories[activeTab] || [];

  // Print-preview derivations from the saved sheet detail.
  const previewColumns =
    previewData?.columns && previewData.columns.length ? previewData.columns : columns;
  const previewEntries = previewData?.entries || [];
  const previewIndexById = useMemo(() => {
    const map = new Map();
    previewEntries.forEach((entry, idx) => map.set(entry.id ?? entry.catalog_item_id, idx));
    return map;
  }, [previewEntries]);
  const previewSections = useMemo(() => groupCatalog(previewEntries), [groupCatalog, previewEntries]);
  const previewColumnTotals = useMemo(() => {
    const totals = {};
    previewColumns.forEach((col) => {
      totals[col.key] = previewEntries.reduce((sum, entry) => {
        const n = Number(entry.quantities?.[col.key]);
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0);
    });
    return totals;
  }, [previewColumns, previewEntries]);
  const previewGrandTotal = Object.values(previewColumnTotals).reduce((s, v) => s + v, 0);
  const previewRowTotal = (entry) =>
    previewColumns.reduce((sum, col) => {
      const n = Number(entry.quantities?.[col.key]);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);

  return (
    <Container>
      <h1>Order Lists</h1>

      <TabsBar>
        <TabButton type="button" $active={activeTab === 'purchase'} onClick={() => void switchTab('purchase')}>
          Purchase Order
        </TabButton>
        <TabButton type="button" $active={activeTab === 'soap'} onClick={() => void switchTab('soap')}>
          Soap List
        </TabButton>
      </TabsBar>

      <Toolbar>
        <DateField>
          <label>Order Date *</label>
          <DatePickerFrame ref={orderDateRef} $error={tabState.dateError}>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DemoContainer components={['DatePicker']}>
                <AppDatePicker
                  label="Order Date"
                  value={tabState.orderDate && dayjs.isDayjs(tabState.orderDate) ? tabState.orderDate : null}
                  onChange={(newValue) => {
                    updateTab(activeTab, (prev) => ({
                      ...prev,
                      orderDate: newValue && dayjs.isDayjs(newValue) ? newValue : null,
                      dateError: false,
                    }));
                    scheduleAutoSave(activeTab);
                  }}
                  format="YYYY-MM-DD"
                />
              </DemoContainer>
            </LocalizationProvider>
          </DatePickerFrame>
        </DateField>

        <DateField>
          <label>Required Date</label>
          <DatePickerFrame ref={requiredDateRef} $error={tabState.requiredDateError}>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DemoContainer components={['DatePicker']}>
                <AppDatePicker
                  label="Required Date"
                  value={tabState.requiredDate && dayjs.isDayjs(tabState.requiredDate) ? tabState.requiredDate : null}
                  onChange={(newValue) => {
                    updateTab(activeTab, (prev) => ({
                      ...prev,
                      requiredDate: newValue && dayjs.isDayjs(newValue) ? newValue : null,
                      requiredDateError: false,
                    }));
                    scheduleAutoSave(activeTab);
                  }}
                  format="YYYY-MM-DD"
                />
              </DemoContainer>
            </LocalizationProvider>
          </DatePickerFrame>
        </DateField>

        <DateField>
          <label htmlFor="order-notes">Notes (optional)</label>
          <SmallInput
            id="order-notes"
            type="text"
            value={tabState.notes}
            onChange={(e) => {
              updateTab(activeTab, (prev) => ({ ...prev, notes: e.target.value }));
              scheduleAutoSave(activeTab);
            }}
            placeholder="Optional note..."
            maxLength={255}
          />
        </DateField>

        <DateField>
          <label htmlFor="saved-sheets-select">Saved Sheets</label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <HistorySelect
              id="saved-sheets-select"
              aria-label="Saved Sheets"
              value={tabState.sheetId ? String(tabState.sheetId) : ''}
              onChange={(e) => {
                const id = Number(e.target.value);
                if (id) void handleLoadHistory(id);
              }}
            >
              <option value="">Saved Sheets</option>
              {historyOptions.map((sheet) => (
                <option key={sheet.id} value={sheet.id}>
                  {formatSavedSheetLabel(sheet)}
                </option>
              ))}
            </HistorySelect>
            <ToolbarButton
              type="button"
              $bg="#b91c1c"
              style={{ height: 38, padding: '0 14px' }}
              disabled={!tabState.sheetId}
              aria-label="Delete selected saved sheet"
              onClick={() => {
                if (tabState.sheetId) void handleDeleteHistory(tabState.sheetId);
              }}
            >
              <FaTrash size={13} /> Delete
            </ToolbarButton>
          </div>
        </DateField>
      </Toolbar>

      <Toolbar>
        <ToolbarButton type="button" $bg="#0f4c6c" onClick={handlePrint} disabled={loading || printing}>
          <FaPrint /> {printing ? 'Preparing print...' : 'Print'}
        </ToolbarButton>
        <ToolbarButton type="button" $bg="#0369a1" onClick={handleDownloadExcel} disabled={loading}>
          <FaFileExcel /> Download Excel
        </ToolbarButton>
        <ToolbarButton type="button" $bg="#ea580c" onClick={openEmailModal} disabled={loading}>
          <FaEnvelope /> Send Email
        </ToolbarButton>
        <ToolbarButton type="button" $bg="#64748b" onClick={handleNewSheet}>
          <FaFileAlt /> + New Sheet
        </ToolbarButton>
        <ToolbarButton type="button" $bg="#7c3aed" onClick={handleAddCatalogItem}>
          <FaPlus /> Add Item
        </ToolbarButton>
        <SearchWrapper>
          <FaSearch />
          <SearchInput
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search items..."
            aria-label="Search items"
          />
        </SearchWrapper>
      </Toolbar>

      {loading ? (
        <StatusText>Loading {config.label} items...</StatusText>
      ) : catalog.length === 0 ? (
        <StatusText>No items found for this list yet.</StatusText>
      ) : (
        <TableScroll>
          <ItemTable>
            <thead>
              <tr>
                <th>S.NO</th>
                <th className="item-col">ITEMS</th>
                {config.showUnit && <th>UNIT</th>}
                {columns.map((col) => (
                  <th key={col.key}>{col.label}</th>
                ))}
                <th>ROW TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {visibleSections.map((section) => (
                <React.Fragment key={section.category || '__none__'}>
                  {section.category && (
                    <tr className="category-row">
                      <td colSpan={3 + columns.length + (config.showUnit ? 1 : 0)}>{section.category}</td>
                    </tr>
                  )}
                  {section.items.map((item) => {
                    const entry = tabState.entries[item.id] || null;
                    const rowTotalValue = columns.reduce((sum, col) => {
                      const n = parseFloat(entry?.quantities?.[col.key]);
                      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
                    }, 0);
                    return (
                      <OrderTableRow
                        key={item.id}
                        item={item}
                        serial={(catalogIndexById.get(item.id) ?? 0) + 1}
                        entry={entry}
                        columns={columns}
                        showUnit={config.showUnit}
                        units={units}
                        rowTotal={rowTotalValue}
                        rowError={tabState.rowErrors?.[item.id] || null}
                        isActiveUnitEdit={activeUnitItemId === item.id}
                        isCreatingUnit={creatingUnitFor === item.id}
                        onQtyChange={handleQtyChange}
                        onUnitChange={handleUnitChange}
                        onUnitCreate={handleCreateUnitForRow}
                        onUnitActivate={handleUnitActivate}
                        onUnitClose={handleUnitClose}
                        qtyInputRef={setQtyInputRef}
                        unitInputRef={setUnitInputRef}
                        rowRef={setRowRef}
                      />
                    );
                  })}
                </React.Fragment>
              ))}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={3 + columns.length + (config.showUnit ? 1 : 0)}>No items match your search.</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="label-cell" colSpan={2 + (config.showUnit ? 1 : 0)}>
                  TOTAL
                </td>
                {columns.map((col) => (
                  <td key={col.key}>{fmtNum(columnTotals[col.key] || 0)}</td>
                ))}
                <td>{fmtNum(grandTotal)}</td>
              </tr>
            </tfoot>
          </ItemTable>
        </TableScroll>
      )}

      {/* Hidden printable area: Print triggers react-to-print directly
          (1 click -> browser print dialog, no modal, no new tab). */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', top: 0, width: '1100px' }}>
        <PrintPreviewRoot ref={previewRef}>
          {previewData && (
            <>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: '#164863' }}>
                    R.M.K. GROUP OF INSTITUTIONS
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#164863', marginTop: 4 }}>
                    FOOD MANAGEMENT SYSTEM
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#164863', marginTop: 6 }}>
                    {config.label.toUpperCase()}
                  </div>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    margin: '14px 0 10px',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#164863',
                  }}
                >
                  <span>{`Order Date: ${previewData.sheet?.order_date || '-'}`}</span>
                  <span>{`Required Date: ${previewData.sheet?.required_date || '-'}`}</span>
                </div>
                {previewData.sheet?.notes && (
                  <div style={{ fontSize: 12, color: '#334155', marginBottom: 8 }}>
                    {`Notes: ${previewData.sheet.notes}`}
                  </div>
                )}
                <PrintPreviewTable>
                  <thead>
                    <tr>
                      <th>S.NO</th>
                      <th className="item-col">ITEMS</th>
                      {config.showUnit && <th>UNIT</th>}
                      {previewColumns.map((col) => (
                        <th key={col.key}>{col.label}</th>
                      ))}
                      <th>ROW TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewSections.map((section) => (
                      <React.Fragment key={`${section.category || '__none__'}-preview`}>
                        {section.category && (
                          <tr className="category-row">
                            <td colSpan={3 + previewColumns.length + (config.showUnit ? 1 : 0)}>
                              {section.category}
                            </td>
                          </tr>
                        )}
                        {section.items.map((entry) => (
                          <tr key={entry.id ?? entry.catalog_item_id}>
                            <td className="sno">
                              {(previewIndexById.get(entry.id ?? entry.catalog_item_id) ?? 0) + 1}
                            </td>
                            <td>{entry.item_name}</td>
                            {config.showUnit && (
                              <td className="center">{entry.unit || entry.catalog_default_unit || ''}</td>
                            )}
                            {previewColumns.map((col) => {
                              const n = Number(entry.quantities?.[col.key]);
                              return (
                                <td key={col.key} className="num">
                                  {Number.isFinite(n) && n > 0 ? fmtNum(n) : ''}
                                </td>
                              );
                            })}
                            <td className="num">{fmtNum(previewRowTotal(entry) || Number(entry.row_total || 0))}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                    {previewEntries.length === 0 && (
                      <tr>
                        <td colSpan={3 + previewColumns.length + (config.showUnit ? 1 : 0)}>
                          No items in this order list.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className="label-cell" colSpan={2 + (config.showUnit ? 1 : 0)}>
                        TOTAL
                      </td>
                      {previewColumns.map((col) => (
                        <td key={col.key}>{fmtNum(previewColumnTotals[col.key] || 0)}</td>
                      ))}
                      <td>{fmtNum(previewGrandTotal)}</td>
                    </tr>
                  </tfoot>
                </PrintPreviewTable>
                <div style={{ textAlign: 'right', fontWeight: 700, color: '#164863', marginTop: 10, fontSize: 14 }}>
                  {`Grand Total: ${fmtNum(previewGrandTotal)}`}
                </div>
            </>
          )}
        </PrintPreviewRoot>
      </div>


      {emailModalOpen && (
        <EmailModalOverlay className="no-print" onClick={closeEmailModal}>
          <EmailModal onClick={(e) => e.stopPropagation()}>
            <EmailModalTitle>{`Send ${config.label}`}</EmailModalTitle>
            <EmailModalSubtitle>Enter recipient details to send the order list via email</EmailModalSubtitle>

            <SavedEmailPicker
              value={recipientEmail}
              onChange={(value) => setRecipientEmail(value)}
              scopeCategory="general"
            />

            <EmailFormGroup>
              <EmailLabel htmlFor="orderListEmailSubject">Subject</EmailLabel>
              <EmailInput
                id="orderListEmailSubject"
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
              />
            </EmailFormGroup>

            <EmailFormGroup>
              <EmailLabel htmlFor="orderListEmailMessage">Message (Optional)</EmailLabel>
              <EmailTextArea
                id="orderListEmailMessage"
                value={emailMessage}
                onChange={(e) => setEmailMessage(e.target.value)}
                placeholder="Optional message to include in the email..."
              />
            </EmailFormGroup>

            <EmailAttachmentInfo>
              <FaFileExcel />
              <span>{`${config.filePrefix}_${formatPickerDate(tabState.orderDate) || 'order'}.pdf`}</span>
            </EmailAttachmentInfo>

            <EmailModalActions>
              <EmailCancelButton onClick={closeEmailModal} disabled={isSendingEmail}>
                Cancel
              </EmailCancelButton>
              <EmailSendModalButton onClick={handleSendEmail} disabled={isSendingEmail}>
                {isSendingEmail ? 'Sending...' : 'Send Email'}
              </EmailSendModalButton>
            </EmailModalActions>
          </EmailModal>
        </EmailModalOverlay>
      )}

      <ToastContainer position="top-right" autoClose={4000} />
    </Container>
  );
}

export default OrderLists;
