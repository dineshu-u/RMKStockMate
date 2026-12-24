import React, { useState } from 'react';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import AppDatePicker from './AppDatePicker';
import styled from 'styled-components';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { thisMonthVsLastMonth, last7DaysVsPrevious7Days, thisMonth, previousMonth } from '../utils/reportDatePresets';

const ReportsContainer = styled.div`
  padding: 0 0 20px;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: stretch;
`;

const ReportsHeader = styled.h1`
  margin-bottom: 8px;
  color: #164863;
  margin-top: 0px;
  font-size: 2rem;
  text-align: center;
`;

const ReportsIntro = styled.p`
  margin: 0 0 8px;
  text-align: center;
  font-size: 16px;
  color: #334155;
`;

const SectionTitle = styled.h2`
  width: 100%;
  text-align: left;
  color: #164863;
  font-size: 22px;
  margin: 20px 0 12px;
  padding-bottom: 6px;
  border-bottom: 2px solid #164863;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const TwoColumnGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
  width: 100%;

  @media (max-width: 868px) {
    grid-template-columns: 1fr;
  }
`;

const ReportCardContainer = styled.div`
  background-color: #ffffff;
  padding: 22px;
  border-radius: 10px;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
  align-items: center;
  border: 1px solid #e1e8ed;
  height: 100%;
`;

const ReportCardTitle = styled.h2`
  margin-bottom: 14px;
  color: #164863;
  font-size: 22px;
  font-weight: 700;
  text-align: center;
`;

const PresetRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
  margin-bottom: 14px;
`;

const PresetButton = styled.button`
  flex: 1;
  min-width: 220px;
  background-color: #e6f0f5;
  color: #164863;
  border: 2px solid #164863;
  padding: 10px 18px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;

  &:hover {
    background-color: #D0E8F0;
  }

  @media (max-width: 768px) {
    flex: 1 1 100%;
    min-width: 0;
    min-height: 48px;
    font-size: 16px;
  }
`;

const DatePickerContainer = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  margin-bottom: 16px;

  .MuiFormControl-root {
    margin-bottom: 10px;
  }

  .MuiInputBase-input,
  .MuiInputLabel-root {
    font-size: 16px;
    color: #172b38;
  }
`;

const PeriodBox = styled.div`
  width: 100%;
  box-sizing: border-box;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  margin-bottom: 10px;
  text-align: center;

  h4 {
    margin: 0 0 6px;
    font-size: 16px;
    color: #164863;
    font-weight: bold;
    text-align: center;
  }
`;

/* From/To pickers centered as a wrapping row: equal space on both sides on
   wide cards, neatly stacked when the card is narrow. */
const PeriodPickersRow = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  width: 100%;
  box-sizing: border-box;

  .MuiFormControl-root {
    flex: 1 1 260px;
    max-width: 340px;
    min-width: 0;
    margin-bottom: 0 !important;
  }

  @media (max-width: 768px) {
    .MuiFormControl-root {
      flex: 1 1 100%;
      max-width: none;
    }
  }
`;

const FetchButton = styled.button`
  /* Blue for view/navigation actions. */
  background-color: #164863;
  color: white;
  border: none;
  padding: 12px 22px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 600;
  transition: background-color 0.3s ease;
  width: 100%;
  margin-top: auto;

  &:hover {
    background-color: #0d3449;
  }

  @media (max-width: 768px) {
    min-height: 48px;
    font-size: 16px;
  }
`;

// Single Date Range Card (for Monthly Ledger, Category-wise Summary)
const SingleDateReportCard = ({ title, route, buttonText = "Fetch Report" }) => {
  const [fromDate, setFromDate] = useState(null);
  const [toDate, setToDate] = useState(null);
  const navigate = useNavigate();

  const handleFetch = () => {
    if (!fromDate || !toDate) {
      toast.error('Please select both the From date and the To date. Or use a quick preset above.');
      return;
    }

    const formattedFromDate = dayjs(fromDate).format('YYYY-MM-DD');
    const formattedToDate = dayjs(toDate).format('YYYY-MM-DD');
    navigate(route, { state: { fromDate: formattedFromDate, toDate: formattedToDate } });
  };

  const applyPreset = (preset) => {
    setFromDate(preset.fromDate);
    setToDate(preset.toDate);
  };

  return (
    <ReportCardContainer>
      <ReportCardTitle>{title}</ReportCardTitle>
      <PresetRow>
        <PresetButton type="button" onClick={() => applyPreset(thisMonth())}>
          This Month
        </PresetButton>
        <PresetButton type="button" onClick={() => applyPreset(previousMonth())}>
          Previous Month
        </PresetButton>
      </PresetRow>
      <DatePickerContainer>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <PeriodPickersRow>
            <AppDatePicker
              label="From Date"
              value={fromDate}
              onChange={(newValue) => setFromDate(newValue)}
              format="YYYY-MM-DD"
            />
            <AppDatePicker
              label="To Date"
              value={toDate}
              onChange={(newValue) => setToDate(newValue)}
              format="YYYY-MM-DD"
            />
          </PeriodPickersRow>
        </LocalizationProvider>
      </DatePickerContainer>
      <FetchButton onClick={handleFetch}>{buttonText}</FetchButton>
    </ReportCardContainer>
  );
};

// Dual Exact Date Range Card (for Item-Wise, Category, and Monthly Matrix Comparison)
const DualDateComparisonCard = ({ title, route, buttonText = "Compare Periods" }) => {
  const [fromDate1, setFromDate1] = useState(null);
  const [toDate1, setToDate1] = useState(null);
  const [fromDate2, setFromDate2] = useState(null);
  const [toDate2, setToDate2] = useState(null);
  const navigate = useNavigate();

  const handleFetch = () => {
    if (!fromDate1 || !toDate1 || !fromDate2 || !toDate2) {
      toast.error('Please select all four dates — From and To for Period 1 and Period 2. Or use a quick preset above.');
      return;
    }

    const f1 = dayjs(fromDate1).format('YYYY-MM-DD');
    const t1 = dayjs(toDate1).format('YYYY-MM-DD');
    const f2 = dayjs(fromDate2).format('YYYY-MM-DD');
    const t2 = dayjs(toDate2).format('YYYY-MM-DD');

    navigate(route, {
      state: {
        fromDate1: f1,
        toDate1: t1,
        fromDate2: f2,
        toDate2: t2
      }
    });
  };

  const applyPreset = (preset) => {
    setFromDate1(preset.fromDate1);
    setToDate1(preset.toDate1);
    setFromDate2(preset.fromDate2);
    setToDate2(preset.toDate2);
  };

  return (
    <ReportCardContainer>
      <ReportCardTitle>{title}</ReportCardTitle>
      <PresetRow>
        <PresetButton type="button" onClick={() => applyPreset(thisMonthVsLastMonth())}>
          This Month vs Last Month
        </PresetButton>
        <PresetButton type="button" onClick={() => applyPreset(last7DaysVsPrevious7Days())}>
          Last 7 Days vs Previous 7 Days
        </PresetButton>
      </PresetRow>
      <DatePickerContainer>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <PeriodBox>
            <h4>Period 1 (Older Period)</h4>
            <PeriodPickersRow>
              <AppDatePicker
                label="Period 1 From"
                value={fromDate1}
                onChange={(newValue) => setFromDate1(newValue)}
                format="YYYY-MM-DD"
              />
              <AppDatePicker
                label="Period 1 To"
                value={toDate1}
                onChange={(newValue) => setToDate1(newValue)}
                format="YYYY-MM-DD"
              />
            </PeriodPickersRow>
          </PeriodBox>

          <PeriodBox>
            <h4>Period 2 (Newer Period)</h4>
            <PeriodPickersRow>
              <AppDatePicker
                label="Period 2 From"
                value={fromDate2}
                onChange={(newValue) => setFromDate2(newValue)}
                format="YYYY-MM-DD"
              />
              <AppDatePicker
                label="Period 2 To"
                value={toDate2}
                onChange={(newValue) => setToDate2(newValue)}
                format="YYYY-MM-DD"
              />
            </PeriodPickersRow>
          </PeriodBox>
        </LocalizationProvider>
      </DatePickerContainer>
      <FetchButton onClick={handleFetch}>{buttonText}</FetchButton>
    </ReportCardContainer>
  );
};

const Reports = () => {
  return (
    <>
      <ReportsContainer>
        <ReportsHeader>REPORTS DASHBOARD</ReportsHeader>
        <ReportsIntro>Choose a report below, pick the dates (or use a quick preset), then click the blue button.</ReportsIntro>

        {/* 1. Comparison Reports Section (2 Columns: Row 1 = Item-wise & Category; Row 2 = Monthly Matrix) */}
        <SectionTitle>Comparison & Period Analysis Reports</SectionTitle>
        <TwoColumnGrid>
          <DualDateComparisonCard 
            title="Item-wise Comparison" 
            route="/dashboard/reports/item-wise" 
          />
          <DualDateComparisonCard 
            title="Category Comparison" 
            route="/dashboard/reports/categorycomparison" 
          />
          <DualDateComparisonCard 
            title="Monthly Matrix Comparison" 
            route="/dashboard/reports/comparison" 
            buttonText="Compare Month Ranges"
          />
        </TwoColumnGrid>

        {/* 2. Standard Ledger Reports Section (2 Columns) */}
        <SectionTitle>Standard Ledger & Summary Reports</SectionTitle>
        <TwoColumnGrid>
          <SingleDateReportCard 
            title="Monthly Ledger Report" 
            route="/dashboard/reports/monthly" 
          />
          <SingleDateReportCard 
            title="Category-wise Summary" 
            route="/dashboard/reports/category-wise" 
          />
        </TwoColumnGrid>
      </ReportsContainer>
      <ToastContainer />
    </>
  );
};

export default Reports;
