import { API_BASE_URL } from '../utils/apiBase';
import React, { useState, useEffect, useMemo, forwardRef, useImperativeHandle } from 'react';
import styled from 'styled-components';
import axios from 'axios';
import Logo from '../assets/Logo.png';
import { HashLoader } from 'react-spinners';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { Autocomplete, TextField } from '@mui/material';
import { useLocation } from 'react-router-dom';
import dayjs from 'dayjs';
import { thisMonthVsLastMonth, last7DaysVsPrevious7Days } from '../utils/reportDatePresets';
import { itemFilterOptions } from '../utils/itemSearch';

const Container = styled.div`
  width: 100%;
  margin: 0;
  padding: 0 0 20px;

  @media print {
    margin: 10px;
    padding: 0;
    max-width: 100%;
  }

  h1 {
    color: #164863;
    text-align: center;
    margin: 0 0 12px 0;
    font-size: 2rem;
    font-weight: 700;
  }
`;

const ControlsWrapper = styled.div`
  background: #ffffff;
  padding: 20px;
  border-radius: 10px;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08);
  margin-bottom: 20px;
  border: 1px solid #e2e8f0;
  width: 100%;

  @media print {
    display: none;
  }
`;

const StepSection = styled.section`
  margin-bottom: 20px;

  &:last-child {
    margin-bottom: 0;
  }
`;

const StepHeading = styled.h2`
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 700;
  color: #164863;
`;

const StepHelp = styled.p`
  margin: 0 0 12px;
  font-size: 15px;
  line-height: 1.5;
  color: #334155;
`;

const PresetRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
`;

const PresetButton = styled.button`
  background-color: #e6f0f5;
  color: #164863;
  border: 2px solid #164863;
  padding: 10px 18px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 600;
  transition: background-color 0.2s ease;

  &:hover {
    background-color: #D0E8F0;
  }
`;

const ViewToggleRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
`;

const MultiSelectContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const MultiSelectHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  label {
    font-weight: 700;
    color: #164863;
    font-size: 18px;
  }

  .btn-group {
    display: flex;
    gap: 8px;
  }
`;

const SmallBtn = styled.button`
  background-color: ${props => props.secondary ? '#e6f0f5' : '#164863'};
  color: ${props => props.secondary ? '#164863' : '#ffffff'};
  border: 2px solid ${props => props.secondary ? '#164863' : '#164863'};
  padding: 10px 18px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
  transition: all 0.2s ease;

  &:hover {
    background-color: ${props => props.secondary ? '#D0E8F0' : '#0d3449'};
  }
`;

const SearchSelectRow = styled.div`
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
`;

const ChipsWrapper = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 38px;
  padding: 8px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  align-items: center;
`;

const ItemChip = styled.div`
  display: inline-flex;
  align-items: center;
  background-color: #164863;
  color: #ffffff;
  padding: 7px 14px;
  border-radius: 20px;
  font-size: 15px;
  font-weight: 600;
  gap: 8px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);

  button {
    background: transparent;
    border: none;
    color: #ffffff;
    cursor: pointer;
    font-size: 1.1rem;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    margin-left: 2px;
    opacity: 0.85;

    &:hover {
      opacity: 1;
      color: #f87171;
    }
  }
`;

const EmptyChipsNotice = styled.span`
  color: #334155;
  font-size: 15px;
  padding-left: 4px;
`;

const DatePickersRow = styled.div`
  display: flex;
  justify-content: flex-start;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
`;

const PeriodCard = styled.div`
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 14px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 320px;

  @media (max-width: 768px) {
    min-width: 0;
    width: 100%;
    box-sizing: border-box;
    padding: 12px;
  }

  h4 {
    margin: 0;
    font-size: 16px;
    color: #164863;
    font-weight: 700;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 6px;
  }

  .MuiFormControl-root {
    flex: 1;
  }

  .MuiInputBase-input {
    font-size: 16px;
    color: #172b38;
  }
`;

const DateFieldRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  span {
    width: 64px;
    font-weight: 700;
    color: #172b38;
    font-size: 16px;
  }

  .MuiFormControl-root {
    flex: 1;
  }
`;

const ActionButton = styled.button`
  /* Blue for view/navigation actions. */
  background-color: #164863;
  color: white;
  border: none;
  padding: 12px 22px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 700;
  height: fit-content;
  align-self: center;
  box-shadow: 0 3px 6px rgba(0, 0, 0, 0.12);
  transition: all 0.2s ease;

  &:hover {
    background-color: #0d3449;
    box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
  }

  &:active {
    transform: translateY(1px);
  }

  @media (max-width: 768px) {
    width: 100%;
    min-height: 48px;
    font-size: 16px;
  }
`;

const ToggleButton = styled.button`
  background-color: ${props => props.active ? '#164863' : '#ffffff'};
  color: ${props => props.active ? 'white' : '#164863'};
  border: 2px solid #164863;
  padding: 12px 22px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 700;
  height: fit-content;
  align-self: center;
  box-shadow: ${props => props.active ? '0 0 0 3px rgba(22, 72, 99, 0.35)' : '0 3px 6px rgba(0, 0, 0, 0.08)'};
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  gap: 8px;

  &:hover {
    background-color: ${props => props.active ? '#0d3449' : '#D0E8F0'};
    border-color: #164863;
    color: ${props => props.active ? 'white' : '#164863'};
  }

  &:active {
    transform: translateY(1px);
  }
`;

const GlobalInfoBanner = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  background: #f1f5f9;
  padding: 16px 20px;
  border-radius: 8px;
  border-left: 5px solid #164863;

  .banner-title {
    h3 {
      margin: 0 0 4px;
      font-size: 18px;
      color: #164863;
      font-weight: 700;
    }
    span {
      font-size: 15px;
      color: #334155;
      font-weight: 600;
    }
  }

  .periods-summary {
    display: flex;
    gap: 35px;

    .period-block {
      display: flex;
      flex-direction: column;
      gap: 3px;

      strong {
        color: #164863;
        font-size: 15px;
        margin-bottom: 2px;
      }

      div {
        font-size: 15px;
        color: #172b38;
        font-weight: 500;
      }
    }
  }

  @media (max-width: 768px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
`;

const ItemSection = styled.div`
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 20px;
  margin-bottom: 30px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  page-break-inside: avoid;

  @media print {
    border: none;
    padding: 10px 0;
    box-shadow: none;
    margin-bottom: 25px;
  }
`;

const ItemSectionHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 2px solid #164863;
  padding-bottom: 8px;
  margin-bottom: 16px;

  h2 {
    margin: 0;
    color: #164863;
    font-size: 1.35rem;
    font-weight: 700;
  }
`;

const MonthlySection = styled.div`
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 16px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);

  @media print {
    border: 1px solid #cbd5e1;
    padding: 12px;
    box-shadow: none;
    margin-bottom: 12px;
  }
`;

const MonthlyHeader = styled.div`
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid #cbd5e1;

  h3 {
    margin: 0;
    color: #164863;
    font-size: 1.1rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
`;

const TableWrapper = styled.div`
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin-bottom: 20px;
  border-radius: 6px;
  border: 1px solid #cbd5e1;
`;

const ItemTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-family: Arial, sans-serif;
  min-width: 850px;

  th, td {
    border: 1px solid #cbd5e1;
    padding: 10px 12px;
    text-align: center;
    font-size: 15px;
    color: #172b38;
  }

  th {
    background-color: #164863;
    color: white;
    font-size: 15px;
    font-weight: 700;
  }

  tbody tr {
    background-color: #ffffff;
  }

  tbody tr:nth-child(even) {
    background-color: #f8fafc;
  }

  tbody tr:hover {
    background-color: #f1f5f9;
  }

  @media print {
    /* Fit wide tables (e.g. 25-column Day-Wise) on the landscape page. */
    min-width: 0 !important;
    width: 100% !important;

    th, td {
      font-size: 7.5px !important;
      padding: 3px 2px !important;
    }
  }
`;

const SummaryCardsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-top: 15px;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }

  @media print {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
`;

const SummaryCard = styled.div`
  background-color: #f8fafc;
  border: 1px solid #cbd5e1;
  border-left: 5px solid ${props => props.color || '#164863'};
  border-radius: 8px;
  padding: 12px 16px;
  text-align: center;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);

  h4 {
    margin: 0 0 5px;
    font-size: 15px;
    color: #334155;
    text-transform: uppercase;
    font-weight: 700;
  }

  p {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 800;
    color: #164863;
  }

  span {
    display: block;
    margin-top: 4px;
    font-size: 0.85rem;
    color: #059669;
    font-weight: 600;
  }
`;

const ValidationAlert = styled.div`
  background-color: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  padding: 14px 20px;
  border-radius: 8px;
  text-align: center;
  font-weight: 600;
  margin: 20px 0;
  font-size: 1rem;
`;

const PrintHeader = styled.div`
  display: none;
  text-align: center;
  margin-bottom: 15px;

  img {
    width: 140px;
    height: auto;
  }

  h1 {
    font-size: 24px;
    margin: 5px 0;
  }

  @media print {
    display: block;
  }
`;

const Footer = styled.footer`
  text-align: center;
  padding: 12px;
  background-color: #164863;
  color: white;
  margin-top: 25px;
  display: none;
  border-radius: 4px;
  font-size: 12px;

  @media print {
    display: block;
  }
`;

export const ItemReport = forwardRef(({ fromDate, toDate, fromDate1, toDate1, fromDate2, toDate2 }, ref) => {
  const location = useLocation();
  const navState = location?.state || {};

  // Extract dates from props OR router navigation state
  const propF1 = fromDate1 || navState.fromDate1;
  const propT1 = toDate1 || navState.toDate1;
  const propF2 = fromDate2 || navState.fromDate2;
  const propT2 = toDate2 || navState.toDate2;

  const parseDate = (d, fallback) => {
    if (!d) return fallback;
    const parsed = dayjs(d);
    return parsed.isValid() ? parsed : fallback;
  };

  const defaultF1 = dayjs().subtract(1, 'month').startOf('month');
  const defaultT1 = dayjs().subtract(1, 'month').startOf('month').add(3, 'day');
  const defaultF2 = dayjs().startOf('month');
  const defaultT2 = dayjs().startOf('month').add(3, 'day');

  // Master catalog
  const [itemsList, setItemsList] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [itemSearchInput, setItemSearchInput] = useState('');
  
  // Results & Loading
  const [comparisonResults, setComparisonResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState('');

  // Global exact dates for Period 1 and Period 2
  const [f1, setF1] = useState(parseDate(propF1, defaultF1));
  const [t1, setT1] = useState(parseDate(propT1, defaultT1));
  const [f2, setF2] = useState(parseDate(propF2, defaultF2));
  const [t2, setT2] = useState(parseDate(propT2, defaultT2));

  // Monthly breakdown view
  const [monthlyView, setMonthlyView] = useState(false);
  // Day-wise comparison view
  const [dailyView, setDailyView] = useState(false);

  // Expose current dates and selected items to parent (PrintItemReport) via ref
  useImperativeHandle(ref, () => ({
    getCurrentDates: () => ({
      f1: f1?.format('YYYY-MM-DD'),
      t1: t1?.format('YYYY-MM-DD'),
      f2: f2?.format('YYYY-MM-DD'),
      t2: t2?.format('YYYY-MM-DD'),
      monthlyView,
      dailyView
    }),
    getSelectedItems: () => selectedItems
  }), [f1, t1, f2, t2, monthlyView, dailyView, selectedItems]);

  // Sync state whenever props or navigation state change
  useEffect(() => {
    if (propF1) setF1(parseDate(propF1, defaultF1));
    if (propT1) setT1(parseDate(propT1, defaultT1));
    if (propF2) setF2(parseDate(propF2, defaultF2));
    if (propT2) setT2(parseDate(propT2, defaultT2));
  }, [propF1, propT1, propF2, propT2]);

  // Load master catalog on mount
  useEffect(() => {
    axios.get(`${API_BASE_URL}/item/getItems`)
      .then(response => {
        const list = Array.isArray(response.data) ? response.data : [];
        setItemsList(list);
        // No item is selected automatically — the user (or the AI
        // Assistant via aiFilters) chooses which items to compare.
      })
      .catch(error => {
        console.error('Error fetching items list:', error);
        setValidationError("Sorry, we couldn't load the list of items. Please refresh the page and try again.");
      });
  }, []);

  // Handler to remove item from multi-select
  const handleRemoveItem = (itemName) => {
    const nextItems = selectedItems.filter(i => i !== itemName);
    setSelectedItems(nextItems);
    if (nextItems.length === 0) {
      setComparisonResults([]);
      setValidationError('Please select at least one item first.');
    }
  };

  const handleSelectAll = () => {
    setSelectedItems(itemsList.map(i => i.item));
    setValidationError('');
  };

  const handleClearAll = () => {
    setSelectedItems([]);
    setComparisonResults([]);
    setValidationError('Please select at least one item first.');
  };

  // Fetch comparison data for all selected items in one API call
  const fetchMultiItemComparison = (itemsToFetch = selectedItems, customF1 = f1, customT1 = t1, customF2 = f2, customT2 = t2, useMonthly = monthlyView, useDaily = dailyView) => {
    if (!itemsToFetch || itemsToFetch.length === 0) {
      setValidationError('Please select at least one item first.');
      setComparisonResults([]);
      return;
    }

    if ([customF1, customT1, customF2, customT2].some((d) => !dayjs(d).isValid())) {
      setValidationError('Please choose a From date and a To date for both Period 1 and Period 2, then click Compare Periods.');
      setComparisonResults([]);
      return;
    }

    setValidationError('');
    setLoading(true);

    const fdate1Str = dayjs(customF1).isValid() ? dayjs(customF1).format('YYYY-MM-DD') : dayjs(f1).format('YYYY-MM-DD');
    const tdate1Str = dayjs(customT1).isValid() ? dayjs(customT1).format('YYYY-MM-DD') : dayjs(t1).format('YYYY-MM-DD');
    const fdate2Str = dayjs(customF2).isValid() ? dayjs(customF2).format('YYYY-MM-DD') : dayjs(f2).format('YYYY-MM-DD');
    const tdate2Str = dayjs(customT2).isValid() ? dayjs(customT2).format('YYYY-MM-DD') : dayjs(t2).format('YYYY-MM-DD');

    const params = {
      items: itemsToFetch.join(','),
      fdate1: fdate1Str,
      tdate1: tdate1Str,
      fdate2: fdate2Str,
      tdate2: tdate2Str,
      monthly: useMonthly ? 'true' : 'false',
      daily: useDaily ? 'true' : 'false'
    };

    axios.get(`${API_BASE_URL}/item/report`, { params })
      .then(response => {
        const resp = response.data;
        if (resp && resp.type === 'comparison' && Array.isArray(resp.items)) {
          setComparisonResults(resp.items);
        } else if (resp && resp.type === 'comparison') {
          setComparisonResults([resp]);
        } else if (Array.isArray(resp)) {
          setComparisonResults(resp.map(r => ({
            item: r.item || 'Item',
            period1: r,
            period2: r,
            difference: { purchaseQuantityDiff: 0, purchaseAmountDiff: 0, issuedQuantityDiff: 0, issuedAmountDiff: 0 }
          })));
        } else {
          setComparisonResults([]);
        }
        setLoading(false);
      })
      .catch(error => {
        console.error('Error fetching item comparison:', error);
        setComparisonResults([]);
        setValidationError("Sorry, we couldn't load the report. Please check your connection, then click Compare Periods to try again.");
        setLoading(false);
      });
  };

  // Step 2 quick presets: fill all four dates and load the report in one click.
  const applyDatePreset = (preset) => {
    setF1(preset.fromDate1);
    setT1(preset.toDate1);
    setF2(preset.fromDate2);
    setT2(preset.toDate2);
    fetchMultiItemComparison(selectedItems, preset.fromDate1, preset.toDate1, preset.fromDate2, preset.toDate2, monthlyView, dailyView);
  };

  // Step 3 view tabs: Summary, Monthly Breakdown, or Day Wise Comparison.
  const handleSelectView = (view) => {
    const nextMonthly = view === 'monthly';
    const nextDaily = view === 'daily';
    setMonthlyView(nextMonthly);
    setDailyView(nextDaily);
    fetchMultiItemComparison(selectedItems, f1, t1, f2, t2, nextMonthly, nextDaily);
  };

  // Re-fetch whenever selectedItems list changes
  useEffect(() => {
    if (selectedItems.length > 0) {
      fetchMultiItemComparison(selectedItems, f1, t1, f2, t2, monthlyView, dailyView);
    }
  }, [selectedItems, propF1, propT1, propF2, propT2, monthlyView, dailyView]);

  // Auto-apply filters forwarded by StockMate Assistant (navigate_to)
  useEffect(() => {
    const aiFilters = location.state?.aiFilters;
    if (!aiFilters) return;

    const nextF1 = aiFilters.fdate1 ? parseDate(aiFilters.fdate1, f1) : f1;
    const nextT1 = aiFilters.tdate1 ? parseDate(aiFilters.tdate1, t1) : t1;
    const nextF2 = aiFilters.fdate2 ? parseDate(aiFilters.fdate2, f2) : f2;
    const nextT2 = aiFilters.tdate2 ? parseDate(aiFilters.tdate2, t2) : t2;
    const nextMonthly = aiFilters.mode === 'monthly' ? true : aiFilters.mode ? false : monthlyView;
    const nextDaily = aiFilters.mode === 'daily' ? true : aiFilters.mode ? false : dailyView;
    const nextItems =
      Array.isArray(aiFilters.items) && aiFilters.items.length > 0
        ? aiFilters.items
        : selectedItems;

    if (aiFilters.fdate1) setF1(nextF1);
    if (aiFilters.tdate1) setT1(nextT1);
    if (aiFilters.fdate2) setF2(nextF2);
    if (aiFilters.tdate2) setT2(nextT2);
    if (aiFilters.mode) {
      setMonthlyView(nextMonthly);
      setDailyView(nextDaily);
    }
    if (Array.isArray(aiFilters.items) && aiFilters.items.length > 0) {
      setSelectedItems(nextItems);
    }
    if (nextItems.length > 0) {
      fetchMultiItemComparison(nextItems, nextF1, nextT1, nextF2, nextT2, nextMonthly, nextDaily);
    }
  }, [location.state?.aiFilters]);

  const formatNumber = (num) => Number(num || 0).toFixed(2);

  // Currency for Day-Wise ₹ columns: Indian grouping, 2 decimal places.
  const formatRupee = (num) =>
    `₹${Number(num || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Items still available to add (not already selected), in catalog order.
  // With autoHighlight on the Autocomplete below, the top filtered option is
  // highlighted, so pressing Enter adds it (MUI's own Enter handling).
  const availableItemOptions = useMemo(
    () => itemsList.filter((i) => !selectedItems.includes(i.item)),
    [itemsList, selectedItems]
  );

  const p1FromStr = f1 && dayjs(f1).isValid() ? dayjs(f1).format('YYYY-MM-DD') : '';
  const p1ToStr = t1 && dayjs(t1).isValid() ? dayjs(t1).format('YYYY-MM-DD') : '';
  const p2FromStr = f2 && dayjs(f2).isValid() ? dayjs(f2).format('YYYY-MM-DD') : '';
  const p2ToStr = t2 && dayjs(t2).isValid() ? dayjs(t2).format('YYYY-MM-DD') : '';

  return (
    <Container ref={ref} className="print-container">
      <PrintHeader>
        <div className="content">
          <img src={Logo} alt="College Logo" />
          <h1>FOOD MANAGEMENT SYSTEM</h1>
          <h2>Item-Wise Period Comparison Report</h2>
        </div>
      </PrintHeader>

      <h1>Item-Wise Comparison Report</h1>

      {/* Interactive Controls Bar — in numbered steps */}
      <ControlsWrapper>
        {/* Step 1: Multi-Item Selection Area */}
        <StepSection>
          <StepHeading>Step 1: Select Items</StepHeading>
          <StepHelp>Choose one or more items to compare. Type to search, then press Enter to add the top match — or click an item.</StepHelp>
          <MultiSelectContainer>
            <MultiSelectHeader>
              <label htmlFor="item-select">Items to Compare ({selectedItems.length} selected):</label>
              <div className="btn-group">
                <SmallBtn type="button" secondary onClick={handleSelectAll}>Select All</SmallBtn>
                <SmallBtn type="button" secondary onClick={handleClearAll}>Clear All</SmallBtn>
              </div>
            </MultiSelectHeader>

            <SearchSelectRow>
              <Autocomplete
                id="item-select"
                fullWidth
                size="small"
                blurOnSelect
                clearOnBlur
                autoHighlight
                filterOptions={itemFilterOptions}
                options={availableItemOptions}
                value={null}
                inputValue={itemSearchInput}
                onInputChange={(_event, newInputValue, reason) => {
                  if (reason !== 'reset') {
                    setItemSearchInput(newInputValue);
                  }
                }}
                onChange={(_event, newValue) => {
                  if (newValue && !selectedItems.includes(newValue.item)) {
                    setSelectedItems((prev) => [...prev, newValue.item]);
                    setValidationError('');
                  }
                  setItemSearchInput('');
                }}
                getOptionLabel={(option) => `${option.item} (${option.category})`}
                isOptionEqualToValue={(option, val) => option.item === val.item}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Search and select items... (press Enter for top match)"
                    aria-label="Choose an item to add"
                  />
                )}
              />
            </SearchSelectRow>

            {/* Selected Item Chips */}
            <ChipsWrapper>
              {selectedItems.length > 0 ? (
                selectedItems.map((item, idx) => (
                  <ItemChip key={idx}>
                    <span>{item}</span>
                    <button type="button" onClick={() => handleRemoveItem(item)} aria-label={`Remove ${item}`} title="Remove item">×</button>
                  </ItemChip>
                ))
              ) : (
                <EmptyChipsNotice>Please select at least one item first — choose an item from the list above.</EmptyChipsNotice>
              )}
            </ChipsWrapper>
          </MultiSelectContainer>
        </StepSection>

        {/* Step 2: Date Ranges, with one-click quick presets */}
        <StepSection>
          <StepHeading>Step 2: Select Date Ranges</StepHeading>
          <StepHelp>Use a quick preset below, or choose your own dates. Period 1 is the older period and Period 2 is the newer period.</StepHelp>
          <PresetRow>
            <PresetButton type="button" onClick={() => applyDatePreset(thisMonthVsLastMonth())}>
              This Month vs Last Month
            </PresetButton>
            <PresetButton type="button" onClick={() => applyDatePreset(last7DaysVsPrevious7Days())}>
              Last 7 Days vs Previous 7 Days
            </PresetButton>
          </PresetRow>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <DatePickersRow>
              <PeriodCard>
                <h4>Period 1 (Older Period)</h4>
                <DateFieldRow>
                  <span>From:</span>
                  <AppDatePicker
                    value={f1}
                    onChange={(nv) => setF1(nv)}
                    format="YYYY-MM-DD"
                    slotProps={{ textField: { size: 'small' } }}
                  />
                </DateFieldRow>
                <DateFieldRow>
                  <span>To:</span>
                  <AppDatePicker
                    value={t1}
                    onChange={(nv) => setT1(nv)}
                    format="YYYY-MM-DD"
                    slotProps={{ textField: { size: 'small' } }}
                  />
                </DateFieldRow>
              </PeriodCard>

              <PeriodCard>
                <h4>Period 2 (Newer Period)</h4>
                <DateFieldRow>
                  <span>From:</span>
                  <AppDatePicker
                    value={f2}
                    onChange={(nv) => setF2(nv)}
                    format="YYYY-MM-DD"
                    slotProps={{ textField: { size: 'small' } }}
                  />
                </DateFieldRow>
                <DateFieldRow>
                  <span>To:</span>
                  <AppDatePicker
                    value={t2}
                    onChange={(nv) => setT2(nv)}
                    format="YYYY-MM-DD"
                    slotProps={{ textField: { size: 'small' } }}
                  />
                </DateFieldRow>
              </PeriodCard>

              <ActionButton type="button" onClick={() => fetchMultiItemComparison(selectedItems, f1, t1, f2, t2, monthlyView, dailyView)}>
                Compare Periods
              </ActionButton>
            </DatePickersRow>
          </LocalizationProvider>
        </StepSection>

        {/* Step 3: Report View */}
        <StepSection>
          <StepHeading>Step 3: Choose Report View</StepHeading>
          <StepHelp>Summary shows the two totals. Monthly Breakdown compares month by month. Day Wise Comparison compares day by day.</StepHelp>
          <ViewToggleRow role="tablist" aria-label="Report view">
            <ToggleButton
              type="button"
              role="tab"
              aria-selected={!monthlyView && !dailyView}
              active={!monthlyView && !dailyView}
              onClick={() => handleSelectView('summary')}
            >
              Summary
            </ToggleButton>
            <ToggleButton
              type="button"
              role="tab"
              aria-selected={monthlyView}
              active={monthlyView}
              onClick={() => handleSelectView('monthly')}
            >
              📊 Monthly Breakdown
            </ToggleButton>
            <ToggleButton
              type="button"
              role="tab"
              aria-selected={dailyView}
              active={dailyView}
              onClick={() => handleSelectView('daily')}
            >
              📋 Day Wise Comparison
            </ToggleButton>
          </ViewToggleRow>
        </StepSection>
      </ControlsWrapper>

      {/* Global Date Banner */}
      <GlobalInfoBanner>
        <div className="banner-title">
          <h3>Period Comparison Overview</h3>
          <span>Comparing {comparisonResults.length} Item{comparisonResults.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="periods-summary">
          <div className="period-block">
            <strong>Period 1:</strong>
            <div>From: {p1FromStr}</div>
            <div>To: {p1ToStr}</div>
          </div>
          <div className="period-block">
            <strong>Period 2:</strong>
            <div>From: {p2FromStr}</div>
            <div>To: {p2ToStr}</div>
          </div>
        </div>
      </GlobalInfoBanner>

      {validationError && (
        <ValidationAlert>
          ⚠️ {validationError}
        </ValidationAlert>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
          <HashLoader color="#164863" loading={loading} size={60} />
        </div>
      ) : (
        <>
          {/* Vertical list of item comparison sections */}
          {comparisonResults.length > 0 ? (
            comparisonResults.map((itemResult, idx) => {
              const p1 = itemResult.period1 || {};
              const p2 = itemResult.period2 || {};
              const itemName = itemResult.item || `Item ${idx + 1}`;
              const monthlyData = itemResult.monthly || [];
              const dailyData = itemResult.daily || null;

              const p1Label = p1.fromDate && p1.toDate ? `${p1.fromDate} to ${p1.toDate}` : `${p1FromStr} to ${p1ToStr}`;
              const p2Label = p2.fromDate && p2.toDate ? `${p2.fromDate} to ${p2.toDate}` : `${p2FromStr} to ${p2ToStr}`;

              // Extract only the 5 quantity fields we care about
              const p1RMK = Number(p1.RMK_quantity || 0);
              const p1RMD = Number(p1.RMD_quantity || 0);
              const p1RMKCET = Number(p1.RMKCET_quantity || 0);
              const p1School = Number(p1.RMKSCHOOL_quantity || 0);
              const p1Total = Number(p1.Issued_quantity || 0);

              const p2RMK = Number(p2.RMK_quantity || 0);
              const p2RMD = Number(p2.RMD_quantity || 0);
              const p2RMKCET = Number(p2.RMKCET_quantity || 0);
              const p2School = Number(p2.RMKSCHOOL_quantity || 0);
              const p2Total = Number(p2.Issued_quantity || 0);

              // Differences: Period 2 - Period 1
              const diffRMK = p2RMK - p1RMK;
              const diffRMD = p2RMD - p1RMD;
              const diffRMKCET = p2RMKCET - p1RMKCET;
              const diffSchool = p2School - p1School;
              const diffTotal = p2Total - p1Total;

              const diffColor = (val) => val >= 0 ? '#059669' : '#dc2626';

              // Month name formatter
              const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                'July', 'August', 'September', 'October', 'November', 'December'];

              return (
                <ItemSection key={idx} className="item-section">
                  <ItemSectionHeader>
                    <h2>Item: {itemName}</h2>
                  </ItemSectionHeader>

{/* Monthly Breakdown View */}
                   {monthlyView && monthlyData.length > 0 ? (
                     <>
                       {monthlyData.map((month, mIdx) => (
                         <MonthlySection key={mIdx}>
                           <MonthlyHeader>
                             <h3>MONTH {month.comparisonIndex || mIdx + 1}</h3>
                             <div style={{fontSize: '15px', color: '#334155', marginTop: '4px'}}>
                               <span>Period 1: {month.period1 ? `${month.period1.monthName} ${month.period1.year}` : 'No corresponding month in Period 1'}</span>
                               <span style={{marginLeft: '20px'}}>Period 2: {month.period2 ? `${month.period2.monthName} ${month.period2.year}` : 'No corresponding month in Period 2'}</span>
                             </div>
                           </MonthlyHeader>
                           <TableWrapper>
                             <ItemTable>
                               <thead>
                                 <tr>
                                   <th style={{ width: '20%' }}>Period</th>
                                   <th>RMKEC</th>
                                   <th>RMDEC</th>
                                   <th>RMKCET</th>
                                   <th>Schools</th>
                                   <th>Total Issued</th>
                                 </tr>
                               </thead>
                               <tbody>
                                 {/* Period 1 Row */}
                                 <tr>
                                   <td style={{ textAlign: 'left', fontWeight: 'bold', backgroundColor: '#f1f5f9' }}>
                                     Period 1
                                   </td>
                                   {month.period1 ? (
                                     <>
                                       <td>{formatNumber(month.period1.RMK_quantity)}</td>
                                       <td>{formatNumber(month.period1.RMD_quantity)}</td>
                                       <td>{formatNumber(month.period1.RMKCET_quantity)}</td>
                                       <td>{formatNumber(month.period1.RMKSCHOOL_quantity)}</td>
                                       <td>{formatNumber(month.period1.Issued_quantity)}</td>
                                     </>
                                   ) : (
                                     <>
                                       <td>-</td>
                                       <td>-</td>
                                       <td>-</td>
                                       <td>-</td>
                                       <td>-</td>
                                     </>
                                   )}
                                 </tr>

                                 {/* Period 2 Row */}
                                 <tr>
                                   <td style={{ textAlign: 'left', fontWeight: 'bold', backgroundColor: '#f1f5f9' }}>
                                     Period 2
                                   </td>
                                   {month.period2 ? (
                                     <>
                                       <td>{formatNumber(month.period2.RMK_quantity)}</td>
                                       <td>{formatNumber(month.period2.RMD_quantity)}</td>
                                       <td>{formatNumber(month.period2.RMKCET_quantity)}</td>
                                       <td>{formatNumber(month.period2.RMKSCHOOL_quantity)}</td>
                                       <td>{formatNumber(month.period2.Issued_quantity)}</td>
                                     </>
                                   ) : (
                                     <>
                                       <td>-</td>
                                       <td>-</td>
                                       <td>-</td>
                                       <td>-</td>
                                       <td>-</td>
                                     </>
                                   )}
                                 </tr>

                                 {/* Difference Row or Unmatched */}
                                 {month.unmatched ? (
                                   <tr style={{ backgroundColor: '#fef2f2', fontWeight: 'bold' }}>
                                     <td style={{ textAlign: 'left', color: '#dc2626' }} colSpan="6">
                                       {month.unmatched === 'period1' 
                                         ? 'No corresponding month in Period 1' 
                                         : 'No corresponding month in Period 2'}
                                     </td>
                                   </tr>
                                 ) : (
                                   <tr style={{ backgroundColor: '#e2e8f0', fontWeight: 'bold' }}>
                                     <td style={{ textAlign: 'left' }}>
                                       <strong>Difference</strong>
                                     </td>
                                     <td style={{ color: diffColor(month.difference?.RMK_quantity) }}>{formatNumber(month.difference?.RMK_quantity)}</td>
                                     <td style={{ color: diffColor(month.difference?.RMD_quantity) }}>{formatNumber(month.difference?.RMD_quantity)}</td>
                                     <td style={{ color: diffColor(month.difference?.RMKCET_quantity) }}>{formatNumber(month.difference?.RMKCET_quantity)}</td>
                                     <td style={{ color: diffColor(month.difference?.RMKSCHOOL_quantity) }}>{formatNumber(month.difference?.RMKSCHOOL_quantity)}</td>
                                     <td style={{ color: diffColor(month.difference?.Issued_quantity) }}>{formatNumber(month.difference?.Issued_quantity)}</td>
                                   </tr>
                                 )}
                               </tbody>
                             </ItemTable>
                           </TableWrapper>
                         </MonthlySection>
                       ))}
                     </>
                   ) : dailyView && dailyData ? (
                     <TableWrapper style={{ overflowX: 'auto' }}>
                       <ItemTable style={{ fontSize: '13px', minWidth: '1750px' }}>
                         <thead>
                           <tr>
                             <th rowSpan="3" style={{ width: '64px', verticalAlign: 'middle', textAlign: 'left', padding: '8px 8px', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 3, backgroundColor: '#164863' }}>Day</th>
                             <th colSpan="12" style={{ textAlign: 'center', padding: '7px 6px', borderLeft: '2px solid #94a3b8' }}>
                               Period 1 ({p1Label})
                             </th>
                             <th colSpan="12" style={{ textAlign: 'center', padding: '7px 6px', borderLeft: '2px solid #94a3b8' }}>
                               Period 2 ({p2Label})
                             </th>
                           </tr>
                           <tr>
                             <th rowSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap', borderLeft: '2px solid #94a3b8' }}>Date</th>
                              <th rowSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Rate (₹/kg)</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>RMKEC</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>RMDEC</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>RMKCET</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Schools</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Total</th>
                             <th rowSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap', borderLeft: '2px solid #94a3b8' }}>Date</th>
                              <th rowSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Rate (₹/kg)</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>RMKEC</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>RMDEC</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>RMKCET</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Schools</th>
                             <th colSpan="2" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Total</th>
                           </tr>
                           <tr>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap', borderLeft: '2px solid #94a3b8' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>Qty</th>
                             <th style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>₹</th>
                           </tr>
                         </thead>
                         <tbody>
                           {(() => {
                             const p1Days = dailyData.period1 || [];
                             const p2Days = dailyData.period2 || [];
                             const maxDays = Math.max(p1Days.length, p2Days.length);
                             const colleges = [
                               ['RMKEC', 'RMK_quantity', 'rmkec', 'RMK_amount', 'rmkecAmount'],
                               ['RMDEC', 'RMD_quantity', 'rmdec', 'RMD_amount', 'rmdecAmount'],
                               ['RMKCET', 'RMKCET_quantity', 'rmkcet', 'RMKCET_amount', 'rmkcetAmount'],
                               ['Schools', 'RMKSCHOOL_quantity', 'schools', 'RMKSCHOOL_amount', 'schoolsAmount'],
                               ['Total', 'Issued_quantity', 'total', 'Issued_amount', 'totalAmount'],
                             ];
                             const sumField = (days, legacy, short) =>
                               days.reduce((acc, d) => acc + Number(d?.[legacy] ?? d?.[short] ?? 0), 0);
                             const totalQty = (days, totals, legacy, short) =>
                               totals?.[legacy] ?? totals?.[short] ?? sumField(days, legacy, short);
                             const totalAmt = (days, totals, legacy, short) => totalQty(days, totals, legacy, short);
                              const formatRate = (d) => {
                                const r = Number(d?.unitRate ?? d?.rate ?? 0);
                                return d && r > 0 ? formatRupee(r) : '-';
                              };
                              // Rate is per-day only; the Total row always shows '-'.
                              const formatTotalRate = () => '-';
                             const p1Totals = dailyData.totals?.period1;
                             const p2Totals = dailyData.totals?.period2;
                             if (maxDays === 0) {
                               return (
                                 <tr>
                                   <td colSpan="25" style={{ textAlign: 'center', color: '#334155', fontSize: '15px', padding: '12px' }}>
                                     No data for these dates. Please choose different dates above and try again.
                                   </td>
                                 </tr>
                               );
                             }
                             const periodCells = (d) => (
                               <>
                                 <td style={{ padding: '6px 5px', whiteSpace: 'nowrap', borderLeft: '2px solid #cbd5e1' }}>{d ? d.date : '-'}</td>
                                  <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatRate(d)}</td>
                                 {colleges.map(([label, legacyQ, shortQ, legacyA, shortA]) => (
                                   <React.Fragment key={label}>
                                     <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{d ? formatNumber(d[legacyQ] ?? d[shortQ] ?? 0) : '-'}</td>
                                     <td style={{ padding: '6px 5px', whiteSpace: 'nowrap', fontWeight: label === 'Total' ? '600' : undefined }}>{d ? formatRupee(d[legacyA] ?? d[shortA] ?? 0) : '-'}</td>
                                   </React.Fragment>
                                 ))}
                               </>
                             );
                             const dayRows = Array.from({ length: maxDays }, (_, dIdx) => {
                               const d1 = p1Days[dIdx];
                               const d2 = p2Days[dIdx];
                               const rowBg = dIdx % 2 === 0 ? '#f1f5f9' : '#ffffff';
                               return (
                                 <tr
                                   key={dIdx}
                                   style={{ backgroundColor: rowBg }}
                                 >
                                   <td style={{ textAlign: 'left', fontWeight: '600', padding: '6px 8px', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 1, backgroundColor: rowBg }}>
                                     {`Day ${dIdx + 1}`}
                                   </td>
                                   {periodCells(d1)}
                                   {periodCells(d2)}
                                 </tr>
                               );
                             });
                             const totalRow = (
                               <tr key="total" style={{ backgroundColor: '#e2e8f0', fontWeight: '700' }}>
                                 <td style={{ textAlign: 'left', padding: '6px 8px', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 1, backgroundColor: '#e2e8f0' }}>Total</td>
                                 <td style={{ padding: '6px 5px', whiteSpace: 'nowrap', borderLeft: '2px solid #cbd5e1' }}>-</td>
                                 <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatTotalRate(p1Days, p1Totals)}</td>
                                 {colleges.map(([label, legacyQ, shortQ, legacyA, shortA]) => (
                                   <React.Fragment key={label}>
                                     <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatNumber(totalQty(p1Days, p1Totals, legacyQ, shortQ))}</td>
                                     <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatRupee(totalAmt(p1Days, p1Totals, legacyA, shortA))}</td>
                                   </React.Fragment>
                                 ))}
                                 <td style={{ padding: '6px 5px', whiteSpace: 'nowrap', borderLeft: '2px solid #cbd5e1' }}>-</td>
                                 <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatTotalRate(p2Days, p2Totals)}</td>
                                 {colleges.map(([label, legacyQ, shortQ, legacyA, shortA]) => (
                                   <React.Fragment key={label}>
                                     <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatNumber(totalQty(p2Days, p2Totals, legacyQ, shortQ))}</td>
                                     <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>{formatRupee(totalAmt(p2Days, p2Totals, legacyA, shortA))}</td>
                                   </React.Fragment>
                                 ))}
                               </tr>
                             );
                             return [...dayRows, totalRow];
                           })()}
                         </tbody>
                       </ItemTable>
                     </TableWrapper>
                   ) : (
                    // Regular Aggregate View
                    <>
                      {/* Comparison Table - Quantity Only */}
                      <TableWrapper>
                        <ItemTable>
                          <thead>
                            <tr>
                              <th style={{ width: '20%' }}>Period</th>
                              <th>RMKEC</th>
                              <th>RMDEC</th>
                              <th>RMKCET</th>
                              <th>Schools</th>
                              <th>Total Issued</th>
                            </tr>
                          </thead>
                          <tbody>
                            {/* Period 1 Row */}
                            <tr>
                              <td style={{ textAlign: 'left', fontWeight: 'bold', backgroundColor: '#f1f5f9' }}>
                                Period 1 ({p1Label})
                              </td>
                              <td>{formatNumber(p1RMK)}</td>
                              <td>{formatNumber(p1RMD)}</td>
                              <td>{formatNumber(p1RMKCET)}</td>
                              <td>{formatNumber(p1School)}</td>
                              <td>{formatNumber(p1Total)}</td>
                            </tr>

                            {/* Period 2 Row */}
                            <tr>
                              <td style={{ textAlign: 'left', fontWeight: 'bold', backgroundColor: '#f1f5f9' }}>
                                Period 2 ({p2Label})
                              </td>
                              <td>{formatNumber(p2RMK)}</td>
                              <td>{formatNumber(p2RMD)}</td>
                              <td>{formatNumber(p2RMKCET)}</td>
                              <td>{formatNumber(p2School)}</td>
                              <td>{formatNumber(p2Total)}</td>
                            </tr>

                            {/* Difference Row */}
                            <tr style={{ backgroundColor: '#e2e8f0', fontWeight: 'bold' }}>
                              <td style={{ textAlign: 'left' }}>
                                <strong>Difference (Period 2 - Period 1)</strong>
                              </td>
                              <td style={{ color: diffColor(diffRMK) }}>{formatNumber(diffRMK)}</td>
                              <td style={{ color: diffColor(diffRMD) }}>{formatNumber(diffRMD)}</td>
                              <td style={{ color: diffColor(diffRMKCET) }}>{formatNumber(diffRMKCET)}</td>
                              <td style={{ color: diffColor(diffSchool) }}>{formatNumber(diffSchool)}</td>
                              <td style={{ color: diffColor(diffTotal) }}>{formatNumber(diffTotal)}</td>
                            </tr>
                          </tbody>
                        </ItemTable>
                      </TableWrapper>

                      {/* Quantity-based Summary Cards */}
                      <SummaryCardsGrid>
                        <SummaryCard color="#2563eb">
                          <h4>Period 1 Total Issued</h4>
                          <p>{formatNumber(p1Total)} units</p>
                        </SummaryCard>
                        <SummaryCard color="#0891b2">
                          <h4>Period 2 Total Issued</h4>
                          <p>{formatNumber(p2Total)} units</p>
                        </SummaryCard>
                        <SummaryCard color={diffTotal >= 0 ? '#059669' : '#e11d48'}>
                          <h4>Total Issued Difference</h4>
                          <p>{diffTotal >= 0 ? '+' : ''}{formatNumber(diffTotal)} units</p>
                        </SummaryCard>
                      </SummaryCardsGrid>
                    </>
                  )}
                </ItemSection>
              );
            })
          ) : (
            !validationError && (
              <div style={{ textAlign: 'center', padding: '24px', color: '#334155', fontSize: '16px' }}>
                No report to show yet. Please select at least one item, choose the dates above, then pick a report view in Step 3.
              </div>
            )
          )}
        </>
      )}

      <Footer>
        Copyright © 2024. All rights reserved to DEPARTMENT of INFORMATION TECHNOLOGY - RMKEC
      </Footer>
    </Container>
  );
});
