const express = require('express');
const db = require('../db');
const fs = require('fs');
const path = require('path');
const { sendEmail, generateReportFilename } = require('../utils/email');
const { generateItemComparisonPDF } = require('../utils/pdfGenerators');
require('dotenv').config();
const router = express.Router();

// Route to get all master items
router.get('/getItems', async (req, res) => {
  try {
    const [rows] = await db.promise().query('SELECT item, category FROM category ORDER BY item');
    res.status(200).json(rows);
  } catch (error) {
    console.error('Error fetching items:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Helper function to calculate item stats for an exact date range with accurate opening & closing stock
async function getItemMetrics(item, fdate, tdate) {
  // 1. Inward Purchases for this date range [fdate, tdate]
  const [pRows] = await db.promise().query(`
    SELECT 
      COALESCE(SUM(quantity), 0) AS purchaseQuantity,
      COALESCE(SUM(amount), 0) AS purchaseAmount,
      COALESCE(AVG(amountkg), 0) AS avgRate
    FROM purchase
    WHERE item = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
  `, [item, fdate, tdate]);

  const purchaseQty = Number(pRows[0]?.purchaseQuantity || 0);
  const purchaseAmt = Number(pRows[0]?.purchaseAmount || 0);
  let rate = Number(pRows[0]?.avgRate || 0);

  // If rate was 0 in this range (no purchases in exact window), fallback to latest known purchase rate up to tdate
  if (rate === 0) {
    const [rateRows] = await db.promise().query(`
      SELECT amountkg FROM purchase WHERE item = ? AND date <= ? AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1
    `, [item, tdate]);
    if (rateRows.length > 0) {
      rate = Number(rateRows[0].amountkg || 0);
    } else {
      const [latestRate] = await db.promise().query(`
        SELECT amountkg FROM purchase WHERE item = ? AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1
      `, [item]);
      rate = Number(latestRate[0]?.amountkg || 0);
    }
  }

  // 2. Dispatches across the 4 campuses for this date range [fdate, tdate]
  const [dRows] = await db.promise().query(`
    SELECT 
      COALESCE(SUM(RMK), 0) AS RMK,
      COALESCE(SUM(RMD), 0) AS RMD,
      COALESCE(SUM(RMKCET), 0) AS RMKCET,
      COALESCE(SUM(RMKSCHOOL), 0) AS RMKSCHOOL
    FROM dispatch1
    WHERE item = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
  `, [item, fdate, tdate]);

  const rmkQty = Number(dRows[0]?.RMK || 0);
  const rmdQty = Number(dRows[0]?.RMD || 0);
  const rmkcetQty = Number(dRows[0]?.RMKCET || 0);
  const schoolQty = Number(dRows[0]?.RMKSCHOOL || 0);

  const issuedQty = rmkQty + rmdQty + rmkcetQty + schoolQty;
  const rmkAmt = rmkQty * rate;
  const rmdAmt = rmdQty * rate;
  const rmkcetAmt = rmkcetQty * rate;
  const schoolAmt = schoolQty * rate;
  const issuedAmt = issuedQty * rate;

  // 3. Opening Stock as of fdate (Cumulative purchases before fdate - Cumulative dispatches before fdate)
  const [openPurchases] = await db.promise().query(`
    SELECT COALESCE(SUM(quantity), 0) AS totalOpenPurchase
    FROM purchase
    WHERE item = ? AND date < ? AND deleted_at IS NULL
  `, [item, fdate]);

  const [openDispatches] = await db.promise().query(`
    SELECT COALESCE(SUM(RMK + RMD + RMKCET + RMKSCHOOL), 0) AS totalOpenDispatch
    FROM dispatch1
    WHERE item = ? AND date < ? AND deleted_at IS NULL
  `, [item, fdate]);

  const openingStockQty = Math.max(
    0, 
    Number(openPurchases[0]?.totalOpenPurchase || 0) - Number(openDispatches[0]?.totalOpenDispatch || 0)
  );

  // 4. True Closing Stock at the end of the period (as of tdate)
  // Closing Stock = Opening Stock + Period Purchases - Period Issues
  const closingQty = Math.max(0, openingStockQty + purchaseQty - issuedQty);
  const closingAmt = closingQty * rate;

  return {
    item,
    fromDate: fdate,
    toDate: tdate,
    rate,
    openingStock: openingStockQty,
    Purchased_quantity: purchaseQty,
    Purchased_amount: purchaseAmt,
    RMK_quantity: rmkQty,
    RMK_amount: rmkAmt,
    RMD_quantity: rmdQty,
    RMD_amount: rmdAmt,
    RMKCET_quantity: rmkcetQty,
    RMKCET_amount: rmkcetAmt,
    RMKSCHOOL_quantity: schoolQty,
    RMKSCHOOL_amount: schoolAmt,
    Issued_quantity: issuedQty,
    Issued_amount: issuedAmt,
    Closing_quantity: closingQty,
    Closing_amount: closingAmt
  };
}

// Helper function to build month sequence for a date range
// Returns array of { month, year, monthName, start, end }
function buildMonthSequence(fdate, tdate) {
  const startDate = new Date(fdate);
  const endDate = new Date(tdate);
  
  const months = [];
  const current = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  
  while (current <= endDate) {
    const monthStart = new Date(current);
    const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 0);
    
    // Adjust for actual range boundaries
    const actualStart = current < startDate ? startDate : monthStart;
    const actualEnd = monthEnd > endDate ? endDate : monthEnd;
    
    // Only include if the month has any overlap with the range
    if (actualStart <= actualEnd) {
      months.push({
        month: current.getMonth(),
        year: current.getFullYear(),
        monthName: current.toLocaleString('default', { month: 'long' }),
        start: actualStart.toISOString().split('T')[0],
        end: actualEnd.toISOString().split('T')[0]
      });
    }
    
    current.setMonth(current.getMonth() + 1);
  }
  
  return months;
}

// Helper function to get monthly metrics for a specific month range
async function getItemMetricsForMonth(item, monthInfo) {
  const metrics = await getItemMetrics(item, monthInfo.start, monthInfo.end);
  return {
    month: monthInfo.month,
    year: monthInfo.year,
    monthName: monthInfo.monthName,
    start: monthInfo.start,
    end: monthInfo.end,
    RMK_quantity: metrics.RMK_quantity,
    RMD_quantity: metrics.RMD_quantity,
    RMKCET_quantity: metrics.RMKCET_quantity,
    RMKSCHOOL_quantity: metrics.RMKSCHOOL_quantity,
    Issued_quantity: metrics.Issued_quantity
  };
}

// Helper function to build monthly comparison by position/index (not by calendar month)
async function buildMonthlyComparison(item, fdate1, tdate1, fdate2, tdate2) {
  // Build month sequences independently for each period
  const period1Months = buildMonthSequence(fdate1, tdate1);
  const period2Months = buildMonthSequence(fdate2, tdate2);
  
  // Get metrics for all months in parallel
  const [period1Metrics, period2Metrics] = await Promise.all([
    Promise.all(period1Months.map(m => getItemMetricsForMonth(item, m))),
    Promise.all(period2Months.map(m => getItemMetricsForMonth(item, m)))
  ]);
  
  // Pair by position/index
  const monthlyComparison = [];
  const maxMonths = Math.max(period1Metrics.length, period2Metrics.length);
  
  for (let i = 0; i < maxMonths; i++) {
    const p1 = period1Metrics[i];
    const p2 = period2Metrics[i];
    
    if (p1 && p2) {
      // Both periods have this month position - compare them
      monthlyComparison.push({
        comparisonIndex: i + 1, // 1-based for display
        period1: {
          month: p1.month,
          year: p1.year,
          monthName: p1.monthName,
          start: p1.start,
          end: p1.end,
          RMK_quantity: p1.RMK_quantity,
          RMD_quantity: p1.RMD_quantity,
          RMKCET_quantity: p1.RMKCET_quantity,
          RMKSCHOOL_quantity: p1.RMKSCHOOL_quantity,
          Issued_quantity: p1.Issued_quantity
        },
        period2: {
          month: p2.month,
          year: p2.year,
          monthName: p2.monthName,
          start: p2.start,
          end: p2.end,
          RMK_quantity: p2.RMK_quantity,
          RMD_quantity: p2.RMD_quantity,
          RMKCET_quantity: p2.RMKCET_quantity,
          RMKSCHOOL_quantity: p2.RMKSCHOOL_quantity,
          Issued_quantity: p2.Issued_quantity
        },
        difference: {
          RMK_quantity: p2.RMK_quantity - p1.RMK_quantity,
          RMD_quantity: p2.RMD_quantity - p1.RMD_quantity,
          RMKCET_quantity: p2.RMKCET_quantity - p1.RMKCET_quantity,
          RMKSCHOOL_quantity: p2.RMKSCHOOL_quantity - p1.RMKSCHOOL_quantity,
          Issued_quantity: p2.Issued_quantity - p1.Issued_quantity
        }
      });
    } else if (p1 && !p2) {
      // Period 1 has month but Period 2 doesn't - unmatched
      monthlyComparison.push({
        comparisonIndex: i + 1,
        period1: {
          month: p1.month,
          year: p1.year,
          monthName: p1.monthName,
          start: p1.start,
          end: p1.end,
          RMK_quantity: p1.RMK_quantity,
          RMD_quantity: p1.RMD_quantity,
          RMKCET_quantity: p1.RMKCET_quantity,
          RMKSCHOOL_quantity: p1.RMKSCHOOL_quantity,
          Issued_quantity: p1.Issued_quantity
        },
        period2: null,
        difference: null,
        unmatched: 'period2'
      });
    } else if (!p1 && p2) {
      // Period 2 has month but Period 1 doesn't - unmatched
      monthlyComparison.push({
        comparisonIndex: i + 1,
        period1: null,
        period2: {
          month: p2.month,
          year: p2.year,
          monthName: p2.monthName,
          start: p2.start,
          end: p2.end,
          RMK_quantity: p2.RMK_quantity,
          RMD_quantity: p2.RMD_quantity,
          RMKCET_quantity: p2.RMKCET_quantity,
          RMKSCHOOL_quantity: p2.RMKSCHOOL_quantity,
          Issued_quantity: p2.Issued_quantity
        },
        difference: null,
        unmatched: 'period1'
      });
    }
  }
  
  return monthlyComparison;
}

// Helper function to generate every YYYY-MM-DD date string between fdate and tdate inclusive
function buildDaySequence(fdate, tdate) {
  const days = [];
  const start = new Date(`${fdate}T00:00:00Z`);
  const end = new Date(`${tdate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return days;
  }
  const current = new Date(start);
  while (current <= end) {
    days.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return days;
}

// Purchase rate for a period, mirroring getItemMetrics: average purchase
// rate (amountkg) within the range, falling back to the latest rate on/before
// the period end, then the latest rate overall.
async function getRateForRange(item, fdate, tdate) {
  const [pRows] = await db.promise().query(`
    SELECT COALESCE(AVG(amountkg), 0) AS avgRate
    FROM purchase
    WHERE item = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
  `, [item, fdate, tdate]);
  let rate = Number(pRows[0]?.avgRate || 0);
  if (rate === 0) {
    const [rateRows] = await db.promise().query(`
      SELECT amountkg FROM purchase WHERE item = ? AND date <= ? AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1
    `, [item, tdate]);
    if (rateRows.length > 0) {
      rate = Number(rateRows[0].amountkg || 0);
    } else {
      const [latestRate] = await db.promise().query(`
        SELECT amountkg FROM purchase WHERE item = ? AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1
      `, [item]);
      rate = Number(latestRate[0]?.amountkg || 0);
    }
  }
  return rate;
}

// Helper function to get daily dispatch metrics for a date range.
// Each day carries quantities AND amounts (quantity x period rate, the same
// pricing as getItemMetrics) under both legacy (*_quantity/*_amount) and
// short (rmkec/schools/total + *Amount) field names.
async function getDailyMetricsForRange(item, fdate, tdate) {
  const [rows] = await db.promise().query(`
    SELECT
      DATE_FORMAT(date, '%Y-%m-%d') AS day,
      COALESCE(SUM(RMK), 0) AS RMK,
      COALESCE(SUM(RMD), 0) AS RMD,
      COALESCE(SUM(RMKCET), 0) AS RMKCET,
      COALESCE(SUM(RMKSCHOOL), 0) AS RMKSCHOOL
    FROM dispatch1
    WHERE item = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
    GROUP BY DATE_FORMAT(date, '%Y-%m-%d')
    ORDER BY day ASC
  `, [item, fdate, tdate]);

  const rate = await getRateForRange(item, fdate, tdate);

  const byDay = new Map();
  for (const r of rows) {
    byDay.set(r.day, {
      RMK_quantity: Number(r.RMK || 0),
      RMD_quantity: Number(r.RMD || 0),
      RMKCET_quantity: Number(r.RMKCET || 0),
      RMKSCHOOL_quantity: Number(r.RMKSCHOOL || 0)
    });
  }

  return buildDaySequence(fdate, tdate).map((dateStr, idx) => {
    const m = byDay.get(dateStr) || {
      RMK_quantity: 0,
      RMD_quantity: 0,
      RMKCET_quantity: 0,
      RMKSCHOOL_quantity: 0
    };
    const issued = m.RMK_quantity + m.RMD_quantity + m.RMKCET_quantity + m.RMKSCHOOL_quantity;
    const day = {
      dayIndex: idx + 1,
      date: dateStr,
      rate,
      // Price per kg/unit that day: totalAmount/total (= period rate here),
      // or 0 when nothing was issued that day (UI shows '-').
      unitRate: issued > 0 ? issued * rate / issued : 0,
      RMK_quantity: m.RMK_quantity,
      RMK_amount: m.RMK_quantity * rate,
      RMD_quantity: m.RMD_quantity,
      RMD_amount: m.RMD_quantity * rate,
      RMKCET_quantity: m.RMKCET_quantity,
      RMKCET_amount: m.RMKCET_quantity * rate,
      RMKSCHOOL_quantity: m.RMKSCHOOL_quantity,
      RMKSCHOOL_amount: m.RMKSCHOOL_quantity * rate,
      Issued_quantity: issued,
      Issued_amount: issued * rate,
    };
    // Short field names used by the Day-Wise UI/PDF (Qty and ₹ columns).
    day.rmkec = day.RMK_quantity;
    day.rmkecAmount = day.RMK_amount;
    day.rmdec = day.RMD_quantity;
    day.rmdecAmount = day.RMD_amount;
    day.rmkcet = day.RMKCET_quantity;
    day.rmkcetAmount = day.RMKCET_amount;
    day.schools = day.RMKSCHOOL_quantity;
    day.schoolsAmount = day.RMKSCHOOL_amount;
    day.total = day.Issued_quantity;
    day.totalAmount = day.Issued_amount;
    return day;
  });
}

function sumDailyTotals(days) {
  const sum = (key) => days.reduce((acc, d) => acc + Number(d[key] || 0), 0);
  const totals = {
    // Short names (Day-Wise UI/PDF)
    rmkec: sum('rmkec'), rmkecAmount: sum('rmkecAmount'),
    rmdec: sum('rmdec'), rmdecAmount: sum('rmdecAmount'),
    rmkcet: sum('rmkcet'), rmkcetAmount: sum('rmkcetAmount'),
    schools: sum('schools'), schoolsAmount: sum('schoolsAmount'),
    total: sum('total'), totalAmount: sum('totalAmount'),
    // Legacy names (same values, for summary-style consumers)
    RMK_quantity: sum('RMK_quantity'), RMK_amount: sum('RMK_amount'),
    RMD_quantity: sum('RMD_quantity'), RMD_amount: sum('RMD_amount'),
    RMKCET_quantity: sum('RMKCET_quantity'), RMKCET_amount: sum('RMKCET_amount'),
    RMKSCHOOL_quantity: sum('RMKSCHOOL_quantity'), RMKSCHOOL_amount: sum('RMKSCHOOL_amount'),
    Issued_quantity: sum('Issued_quantity'), Issued_amount: sum('Issued_amount'),
  };
  // Rate is a per-day value only; the total row shows '-' (not summed/averaged).
  totals.unitRate = '-';
  return totals;
}

// Helper function to build day-wise comparison for Period 1 and Period 2,
// including precomputed per-period totals (Qty + ₹ for every college).
async function buildDailyComparison(itemName, fdate1, tdate1, fdate2, tdate2) {
  const [period1, period2] = await Promise.all([
    getDailyMetricsForRange(itemName, fdate1, tdate1),
    getDailyMetricsForRange(itemName, fdate2, tdate2)
  ]);
  return {
    period1,
    period2,
    totals: {
      period1: sumDailyTotals(period1),
      period2: sumDailyTotals(period2),
    },
  };
}

// Helper function to calculate item stats for an exact date range with accurate opening & closing stock
async function getItemMetrics(item, fdate, tdate) {
  // 1. Inward Purchases for this date range [fdate, tdate]
  const [pRows] = await db.promise().query(`
    SELECT 
      COALESCE(SUM(quantity), 0) AS purchaseQuantity,
      COALESCE(SUM(amount), 0) AS purchaseAmount,
      COALESCE(AVG(amountkg), 0) AS avgRate
    FROM purchase
    WHERE item = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
  `, [item, fdate, tdate]);

  const purchaseQty = Number(pRows[0]?.purchaseQuantity || 0);
  const purchaseAmt = Number(pRows[0]?.purchaseAmount || 0);
  let rate = Number(pRows[0]?.avgRate || 0);

  // If rate was 0 in this range (no purchases in exact window), fallback to latest known purchase rate up to tdate
  if (rate === 0) {
    const [rateRows] = await db.promise().query(`
      SELECT amountkg FROM purchase WHERE item = ? AND date <= ? AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1
    `, [item, tdate]);
    if (rateRows.length > 0) {
      rate = Number(rateRows[0].amountkg || 0);
    } else {
      const [latestRate] = await db.promise().query(`
        SELECT amountkg FROM purchase WHERE item = ? AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1
      `, [item]);
      rate = Number(latestRate[0]?.amountkg || 0);
    }
  }

  // 2. Dispatches across the 4 campuses for this date range [fdate, tdate]
  const [dRows] = await db.promise().query(`
    SELECT 
      COALESCE(SUM(RMK), 0) AS RMK,
      COALESCE(SUM(RMD), 0) AS RMD,
      COALESCE(SUM(RMKCET), 0) AS RMKCET,
      COALESCE(SUM(RMKSCHOOL), 0) AS RMKSCHOOL
    FROM dispatch1
    WHERE item = ? AND date BETWEEN ? AND ? AND deleted_at IS NULL
  `, [item, fdate, tdate]);

  const rmkQty = Number(dRows[0]?.RMK || 0);
  const rmdQty = Number(dRows[0]?.RMD || 0);
  const rmkcetQty = Number(dRows[0]?.RMKCET || 0);
  const schoolQty = Number(dRows[0]?.RMKSCHOOL || 0);

  const issuedQty = rmkQty + rmdQty + rmkcetQty + schoolQty;
  const rmkAmt = rmkQty * rate;
  const rmdAmt = rmdQty * rate;
  const rmkcetAmt = rmkcetQty * rate;
  const schoolAmt = schoolQty * rate;
  const issuedAmt = issuedQty * rate;

  // 3. Opening Stock as of fdate (Cumulative purchases before fdate - Cumulative dispatches before fdate)
  const [openPurchases] = await db.promise().query(`
    SELECT COALESCE(SUM(quantity), 0) AS totalOpenPurchase
    FROM purchase
    WHERE item = ? AND date < ? AND deleted_at IS NULL
  `, [item, fdate]);

  const [openDispatches] = await db.promise().query(`
    SELECT COALESCE(SUM(RMK + RMD + RMKCET + RMKSCHOOL), 0) AS totalOpenDispatch
    FROM dispatch1
    WHERE item = ? AND date < ? AND deleted_at IS NULL
  `, [item, fdate]);

  const openingStockQty = Math.max(
    0, 
    Number(openPurchases[0]?.totalOpenPurchase || 0) - Number(openDispatches[0]?.totalOpenDispatch || 0)
  );

  // 4. True Closing Stock at the end of the period (as of tdate)
  // Closing Stock = Opening Stock + Period Purchases - Period Issues
  const closingQty = Math.max(0, openingStockQty + purchaseQty - issuedQty);
  const closingAmt = closingQty * rate;

  return {
    item,
    fromDate: fdate,
    toDate: tdate,
    rate,
    openingStock: openingStockQty,
    Purchased_quantity: purchaseQty,
    Purchased_amount: purchaseAmt,
    RMK_quantity: rmkQty,
    RMK_amount: rmkAmt,
    RMD_quantity: rmdQty,
    RMD_amount: rmdAmt,
    RMKCET_quantity: rmkcetQty,
    RMKCET_amount: rmkcetAmt,
    RMKSCHOOL_quantity: schoolQty,
    RMKSCHOOL_amount: schoolAmt,
    Issued_quantity: issuedQty,
    Issued_amount: issuedAmt,
    Closing_quantity: closingQty,
    Closing_amount: closingAmt
  };
}

// Route to get item report (supports both single item and multi-item comparison)
router.get('/report', async (req, res) => {
  const { fdate1, tdate1, fdate2, tdate2, fdate, tdate, monthly, daily } = req.query;
  const isMonthly = monthly === 'true';
  const isDaily = daily === 'true';

  // Normalize requested items list (supports items array, comma-separated items, or single item)
  let itemList = [];
  if (req.query.items) {
    if (Array.isArray(req.query.items)) {
      itemList = req.query.items;
    } else if (typeof req.query.items === 'string') {
      itemList = req.query.items.split(',').map(s => s.trim()).filter(Boolean);
    }
  } else if (req.query.item) {
    if (Array.isArray(req.query.item)) {
      itemList = req.query.item;
    } else {
      itemList = [req.query.item.trim()];
    }
  }

  if (itemList.length === 0) {
    return res.status(400).json({ message: 'At least one item is required' });
  }

  try {
    // Case 1: Dual Date Range Comparison (Period 1 vs Period 2)
    if (fdate1 && tdate1 && fdate2 && tdate2) {
      const itemResults = await Promise.all(itemList.map(async (itemName) => {
        const period1 = await getItemMetrics(itemName, fdate1, tdate1);
        const period2 = await getItemMetrics(itemName, fdate2, tdate2);

        const baseResult = {
          item: itemName,
          period1: {
            ...period1,
            label: `Period 1 (${fdate1} to ${tdate1})`
          },
          period2: {
            ...period2,
            label: `Period 2 (${fdate2} to ${tdate2})`
          },
          difference: {
            purchaseQuantityDiff: period2.Purchased_quantity - period1.Purchased_quantity,
            purchaseAmountDiff: period2.Purchased_amount - period1.Purchased_amount,
            issuedQuantityDiff: period2.Issued_quantity - period1.Issued_quantity,
            issuedAmountDiff: period2.Issued_amount - period1.Issued_amount,
            closingQuantityDiff: period2.Closing_quantity - period1.Closing_quantity,
            closingAmountDiff: period2.Closing_amount - period1.Closing_amount,
            rmkQtyDiff: period2.RMK_quantity - period1.RMK_quantity,
            rmdQtyDiff: period2.RMD_quantity - period1.RMD_quantity,
            rmkcetQtyDiff: period2.RMKCET_quantity - period1.RMKCET_quantity,
            schoolQtyDiff: period2.RMKSCHOOL_quantity - period1.RMKSCHOOL_quantity
          }
        };

        // Add monthly breakdown if requested
        if (isMonthly) {
          const monthlyComparison = await buildMonthlyComparison(itemName, fdate1, tdate1, fdate2, tdate2);
          baseResult.monthly = monthlyComparison;
        }

        // Add daily breakdown if requested
        if (isDaily) {
          const dailyComparison = await buildDailyComparison(itemName, fdate1, tdate1, fdate2, tdate2);
          baseResult.daily = dailyComparison;
        }
        
        return baseResult;
      }));

      return res.status(200).json({
        type: 'comparison',
        items: itemResults,
        isMonthly,
        isDaily,
        // Backward compatibility fields for single-item consumers
        item: itemResults[0]?.item,
        period1: itemResults[0]?.period1,
        period2: itemResults[0]?.period2,
        difference: itemResults[0]?.difference
      });
    }

    // Case 2: Single Date Range
    const from = fdate || new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0];
    const to = tdate || new Date().toISOString().split('T')[0];
    const singleResults = await Promise.all(itemList.map(itemName => getItemMetrics(itemName, from, to)));
    return res.status(200).json(singleResults);
  } catch (error) {
    console.error('Error fetching item report data:', error);
    res.status(500).json({ error: 'An error occurred while fetching report data' });
  }
});

// POST /item/send-report - Send Item Comparison Report via email
router.post('/send-report', async (req, res) => {
  try {
    const { 
      recipientEmail, 
      subject, 
      message, 
      items, 
      fdate1, 
      tdate1, 
      fdate2, 
      tdate2,
      monthly,
      daily
    } = req.body;

    // Validate required fields
    if (!recipientEmail || !items || !fdate1 || !tdate1 || !fdate2 || !tdate2) {
      return res.status(400).json({ 
        message: 'Missing required fields: recipientEmail, items, fdate1, tdate1, fdate2, tdate2' 
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(recipientEmail)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }

    // Parse items (support both array and comma-separated string)
    let itemList = [];
    if (Array.isArray(items)) {
      itemList = items;
    } else if (typeof items === 'string') {
      itemList = items.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (itemList.length === 0) {
      return res.status(400).json({ message: 'At least one item is required' });
    }

    const isMonthly = monthly === true || monthly === 'true';
    const isDaily = daily === true || daily === 'true';
    const isResidentialOnly = req.body.residentialOnly === true || req.body.residentialOnly === 'true';

    // Generate report data for all items
    const reportData = [];
    for (const itemName of itemList) {
      const period1 = await getItemMetrics(itemName, fdate1, tdate1);
      const period2 = await getItemMetrics(itemName, fdate2, tdate2);

      const itemData = {
        item: itemName,
        period1: {
          ...period1,
          label: `Period 1 (${fdate1} to ${tdate1})`
        },
        period2: {
          ...period2,
          label: `Period 2 (${fdate2} to ${tdate2})`
        },
        difference: {
          rmkQtyDiff: period2.RMK_quantity - period1.RMK_quantity,
          rmdQtyDiff: period2.RMD_quantity - period1.RMD_quantity,
          rmkcetQtyDiff: period2.RMKCET_quantity - period1.RMKCET_quantity,
          schoolQtyDiff: period2.RMKSCHOOL_quantity - period1.RMKSCHOOL_quantity,
          issuedQtyDiff: period2.Issued_quantity - period1.Issued_quantity
        }
      };

      // Add monthly breakdown if requested
      if (isMonthly) {
        const monthlyComparison = await buildMonthlyComparison(itemName, fdate1, tdate1, fdate2, tdate2);
        itemData.monthly = monthlyComparison;
      }

      // Add daily breakdown if requested
      if (isDaily) {
        const dailyComparison = await buildDailyComparison(itemName, fdate1, tdate1, fdate2, tdate2);
        itemData.daily = dailyComparison;
      }

      reportData.push(itemData);
    }

    // Generate PDF (shared generator/alignment with the other reports)
    const pdfBuffer = await generateItemComparisonPDF(reportData, fdate1, tdate1, fdate2, tdate2, isMonthly, isDaily, isResidentialOnly);
    const filename = generateReportFilename(
      isResidentialOnly ? 'Residential Item Wise Comparison' : 'Item Wise Comparison',
      `${fdate1}_to_${tdate2}`
    );

    // Send email — same pattern as Category/Monthly/etc. (no extra verify() connection)
    await sendEmail({
      to: recipientEmail,
      subject: subject || 'RMKStockMate - Item-Wise Period Comparison Report',
      text: message || 'Please find attached the Item-Wise Period Comparison Report.',
      attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
    });

    res.status(200).json({ message: `Report sent successfully to ${recipientEmail}` });

  } catch (error) {
    console.error('Error sending report:', error);
    res.status(500).json({ message: 'Failed to send report. Please check email configuration and try again.' });
  }
});

module.exports = router;
// Reused by the AI Agent route (Routes/Agent.js) so the assistant's item
// comparisons and emailed PDFs are built with exactly the same logic.
module.exports.getItemMetrics = getItemMetrics;
module.exports.buildMonthlyComparison = buildMonthlyComparison;
module.exports.buildDailyComparison = buildDailyComparison;
module.exports.getRateForRange = getRateForRange;
// PDF generation + email sending now live in utils/pdfGenerators.js and
// utils/email.js (same as every other report), imported at the top.