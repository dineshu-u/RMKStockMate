import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { DemoContainer } from '@mui/x-date-pickers/internals/demo';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
import styled from 'styled-components';
import axios from 'axios';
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
  // Live available stock, derived fresh from the server — never stored
  // in rows or drafts, and refreshed without touching typed rows.
  const [stockMap, setStockMap] = useState(() => new Map());
  const [stockLoaded, setStockLoaded] = useState(false);

  const refreshStock = useCallback(async () => {
    try {
      setStockMap(await fetchLiveStockMap());
      setStockLoaded(true);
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

  const campusSum = (row) =>
    ['rmk', 'rmd', 'rmkcet', 'school'].reduce(
      (sum, field) => sum + (parseFloat(row[field] || 0) || 0),
      0
    );

  // Live total for a row: fresh stock map first; until it has loaded,
  // fall back to the total fetched when the item was selected (that
  // fetched value is display-only and never persisted in drafts).
  const getRowAvailable = (row) => {
    const live = getLiveAvailable(stockMap, row.item);
    if (live !== null) return live;
    if (stockLoaded) return null;
    const fetched = parseFloat(row.quantity);
    return row.item && Number.isFinite(fetched) ? fetched : null;
  };

  const getRowCurrentQuantity = (row) => {
    const available = getRowAvailable(row);
    return available === null ? row.currentQuantity ?? '' : available - campusSum(row);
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
    if (!selectedDate) {
      toast.error("Please enter the date");
      return;
    }
  
    const dateFormatted = selectedDate.format('YYYY-MM-DD');
  
    const arr = rows.map(row => ({
      ItemName: row.item.toUpperCase(),
      // Derived from the live stock map at submit time, never a stale
      // snapshot stored on the row/draft.
      CurrentQuantity: getRowCurrentQuantity(row),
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
      toast.error("Error updating items. Please try again.");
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
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <DemoContainer components={['DatePicker']}>
            <AppDatePicker
              label="Select date"
              className="date-picker"
              value={dayjs.isDayjs(selectedDate) ? selectedDate : null} // Ensuring date is a valid dayjs object
              onChange={(newValue) => setSelectedDate(newValue && dayjs.isDayjs(newValue) ? newValue : dayjs())}
              maxDate={dayjs()} // Use dayjs() for maxDate if you want today's date as the limit
              format="YYYY-MM-DD"
            />
        
          </DemoContainer>
        </LocalizationProvider>
        <Records>
          <InputNumber
            type='number'
            id='num-records'
            placeholder='No of rows to be added'
            ref={numRecordsRef}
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
            <tr key={row.id}>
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
                  onChange={(e) => handleInputChange(row.id, 'rmk', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.rmd}
                  placeholder="Quantity"
                  onChange={(e) => handleInputChange(row.id, 'rmd', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.rmkcet}
                  placeholder="Quantity"
                  onChange={(e) => handleInputChange(row.id, 'rmkcet', e.target.value)}
                />
              </td>
              <td>
                <input
                  type="number"
                  className="item-input"
                  value={row.school}
                  placeholder="Quantity"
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
