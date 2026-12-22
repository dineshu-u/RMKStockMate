import React, { useState, useRef, useEffect } from 'react';
import styled from 'styled-components';
import { DemoContainer } from '@mui/x-date-pickers/internals/demo';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
import axios from 'axios';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { HashLoader } from 'react-spinners';
import { getDraft, saveDraft, deleteDraft } from '../utils/drafts';
import RecentHistoryCard from './RecentHistoryCard';
import { Autocomplete, TextField } from '@mui/material';
import { itemFilterOptions } from '../utils/itemSearch';
import dayjs from 'dayjs';
const Container = styled.div`
  h1 {
    color: #164863;
    text-align: center;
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
  th:nth-child(4), td:nth-child(4) { width: 105px; }
  th:nth-child(5), td:nth-child(5) { width: 105px; }
  th:nth-child(6), td:nth-child(6) { width: 120px; }
  th:nth-child(7), td:nth-child(7) { width: 90px; }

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
  const [rows, setRows] = useState([{ id: Date.now(), sno: 1, quantity: '', amount: '' }]);
  const numRecordsRef = useRef(null);
  const [date, setDate] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [draftBanner, setDraftBanner] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);

  useEffect(() => {
    getDraft('purchase')
      .then((res) => {
        if (res?.exists && res.payload) {
          if (Array.isArray(res.payload.rows) && res.payload.rows.length > 0) {
            setRows(res.payload.rows);
          }
          if (res.payload.date) {
            setDate(dayjs(res.payload.date));
          }
          setDraftBanner(res.updated_at ? new Date(res.updated_at).toLocaleString() : 'earlier');
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      const payload = {
        date: date ? (date.format ? date.format('YYYY-MM-DD') : String(date)) : null,
        rows,
      };
      await saveDraft('purchase', payload);
      toast.success('Draft saved');
    } catch {
      toast.error('Could not save draft');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleDiscardDraft = async () => {
    try {
      await deleteDraft('purchase');
      setRows([{ id: Date.now(), sno: 1, quantity: '', amount: '', item: '', category: '' }]);
      setDate(null);
      setDraftBanner('');
      toast.info('Draft discarded');
    } catch {
      toast.error('Could not discard draft');
    }
  };

  useEffect(() => {
    const fetchItems = async () => {
      try {
        console.log("Fetching items...");
        const response = await axios.get(`${import.meta.env.VITE_RMK_MESS_URL}/purchase/getItems`);
        console.log("Items fetched:", response.data);
        setItems(response.data);
      } catch (error) {
        console.error("Error fetching items:", error);
      }
    };
    fetchItems();
  }, []);

  const fetchCategoryForItem = (itemName) => {
    const item = items.find(i => i.item === itemName);
    return item ? item.category : '';
  };
  const handleDeleteRow = (id) => {
    setRows(prevRows => prevRows.filter(row => row.id !== id));
  };
  
  const handleAddSingleRow = () => {
    const newRow = { id: Date.now(), sno: rows.length + 1, item: '', category: '', quantity: '', amount: '' };
    setRows((prev) => [...prev, newRow]);
    setTimeout(() => {
      itemInputRefs.current[newRow.id]?.focus();
    }, 0);
  };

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
    if (!date) {
      toast.error("Please enter the date.");
      return;
    }
  
    const invalidRows = rows.filter(row => !row.item || !row.quantity || !row.amount);
  
    if (invalidRows.length > 0) {
      toast.error("Please fill in all the fields for each row.");
      return;
    }
  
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
      const response = await axios.post(`${import.meta.env.VITE_RMK_MESS_URL}/purchase/add`, {
        date: formattedDate,
        arr: formattedRowsData
      });
      console.log("Response from server:", response.data);
      toast.success("Items added successfully");
      setHistoryRefreshKey((k) => k + 1);
      deleteDraft('purchase').catch(() => {});
      setDraftBanner('');
  
      setRows([{ id: Date.now(), sno: 1, quantity: '', amount: '' }]);
      setDate(null);
      numRecordsRef.current.value = '';
  
    } catch (error) {
      console.error("Error submitting data:", error);
      toast.error("Error submitting data");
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

        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <DemoContainer components={['DatePicker']}>
          <AppDatePicker
              label="Select date"
              className="date-picker"
              value={dayjs.isDayjs(date) ? date : null} // Ensuring date is a valid dayjs object
              onChange={(newDate) => setDate(newDate && dayjs.isDayjs(newDate) ? newDate : dayjs())}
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
            <th>Category</th>
            <th>Quantity</th>
            <th>Amount</th>
            <th>Total Amount</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id}>
              <td className="sno">{row.sno}</td>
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
              <td>{row.category}</td>
              <td>
                <input
                  type="number"
                  value={row.quantity}
                  onChange={(e) => handleInputChange(row.id, 'quantity', e.target.value)}
                  required
                />
              </td>
              <td>
                <input
                  type="number"
                  value={row.amount}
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
        <button
          type="button"
          onClick={handleSaveDraft}
          disabled={savingDraft || loading}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: 42, backgroundColor: '#475569', color: '#fff', border: 'none', borderRadius: 6, padding: '0 22px', fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer', margin: 0, boxSizing: 'border-box' }}
        >
          {savingDraft ? 'Saving...' : 'Save Draft'}
        </button>
        <SubmitButton onClick={handleSubmit} disabled={loading} style={{ height: 42, margin: 0, boxSizing: 'border-box' }}>Submit</SubmitButton>
      </SubmitContainer>
      {draftBanner && (
        <div style={{ marginTop: 12, padding: '8px 14px', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.88rem', color: '#0c4a6e' }}>
          <span>Saved draft restored (last saved {draftBanner})</span>
          <button type="button" onClick={handleDiscardDraft} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 4, padding: '4px 10px', cursor: 'pointer', fontWeight: 600 }}>
            Discard Draft
          </button>
        </div>
      )}
      <ToastContainer />
      <RecentHistoryCard mode="purchase" items={items} refreshKey={historyRefreshKey} />
    </Container>
  );
};

export default Purchase;
