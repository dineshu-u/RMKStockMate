const express = require('express');
const db = require('../db'); // Ensure your db configuration is correct
const { sendEmail } = require('../utils/email');
const { generateAllExpensesPDF, generateWeeklyExpensePDF } = require('../utils/pdfGenerators');
const router = express.Router();

// Format a Date as YYYY-MM-DD in LOCAL time. Never use toISOString() here:
// it converts to UTC first, shifting IST dates a day back (Dec 1 local
// midnight = Nov 30 18:30 UTC), so month/today ranges were off by one day.
function formatLocalYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const getLast7Days = () => {
    const today = new Date();
    const last7Days = [];
    // Oldest → newest so the dashboard X-axis reads left-to-right
    // chronologically (e.g. 13 → 19) instead of reversed.
    for (let i = 6; i >= 0; i--) {
        const date = new Date(today);
        date.setDate(today.getDate() - i);
        last7Days.push(formatLocalYMD(date));
    }
    return last7Days;
};
router.get('/last-7-days', (req, res) => {
    const last7Days = getLast7Days();
    const resultsMap = last7Days.map(date => ({ date: date.split('-')[2], count: 0 })); // Extracting DD

    // Format date directly in MySQL query so it returns a clean YYYY-MM-DD string
    const query = `
        SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, SUM(amount) AS totalAmount
        FROM purchase
        WHERE date IN (?) AND deleted_at IS NULL
        GROUP BY date
    `;

    db.query(query, [last7Days], (error, results) => {
        if (error) {
            console.error('Database error in /last-7-days:', error);
            return res.status(500).json({ error: 'Database error' });
        }

        // Map the results to the response format safely
        results.forEach(row => {
            const dateStr = typeof row.date === 'string'
                ? row.date
                : formatLocalYMD(new Date(row.date));
            const day = dateStr.split('-')[2];
            const dateIndex = resultsMap.findIndex(item => item.date === day);
            if (dateIndex !== -1) {
                resultsMap[dateIndex].count = Math.floor(row.totalAmount || 0);
            }
        });

        res.json(resultsMap);
    });
});

const getCurrentMonthRange = () => {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);

    return {
        start: formatLocalYMD(firstDay),  // Format YYYY-MM-DD (local, no UTC shift)
        end: formatLocalYMD(lastDay)      // Format YYYY-MM-DD (local, no UTC shift)
    };
};

router.get('/category-amount-current-month', (req, res) => {
    const { start, end } = getCurrentMonthRange();

    // SQL query to sum the amounts grouped by category for the current month
    const query = `
        SELECT category, SUM(amount) AS totalAmount
        FROM purchase
        WHERE date BETWEEN ? AND ? AND deleted_at IS NULL
        GROUP BY category ORDER BY totalAmount desc
    `;

    db.query(query, [start, end], (error, results) => {
        if (error) {
            return res.status(500).json({ error: 'Database error' });
        }

        // Format results in the desired structure
        const formattedResults = results.map(row => ({
            name: row.category,   // "name" corresponds to category
            value: Math.floor(row.totalAmount)// "value" corresponds to the total amount
        }));

        res.json(formattedResults);
    });
});
const getTodayDate = () => {
    const today = new Date();
    return formatLocalYMD(today);  // Format: YYYY-MM-DD (local, no UTC shift)
};

router.get('/category-amount-today', (req, res) => {
    const today = getTodayDate();

    // SQL query to sum the amounts grouped by category for today
    const query = `
        SELECT category, SUM(amount) AS totalAmount
        FROM purchase
        WHERE date = ? AND deleted_at IS NULL
        GROUP BY category ORDER BY totalAmount desc
    `;

    db.query(query, [today], (error, results) => {
        if (error) {
            return res.status(500).json({ error: 'Database error' });
        }

        // Format results in the desired structure
        const formattedResults = results.map(row => ({
            name: row.category,    // "name" corresponds to category
            value: Math.floor(row.totalAmount) // "value" corresponds to the total amount spent
        }));
        console.log(formattedResults);
        res.json(formattedResults);
    });
});

router.get('/category-amount-last-7-days', (req, res) => {
    const last7Days = getLast7Days();
    const query = `
        SELECT COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS category, SUM(amount) AS totalAmount
        FROM purchase
        WHERE DATE_FORMAT(date, '%Y-%m-%d') IN (?) AND deleted_at IS NULL
        GROUP BY COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized')
        ORDER BY totalAmount DESC
    `;

    db.query(query, [last7Days], (error, results) => {
        if (error) {
            console.error('Database error in /category-amount-last-7-days:', error);
            return res.status(500).json({ error: 'Database error' });
        }

        const formattedResults = results
            .map(row => ({
                name: row.category,
                value: Number(row.totalAmount || 0)
            }))
            .filter(row => row.value > 0);

        res.json(formattedResults);
    });
});

// ---------------------------------------------------------------------
// Dashboard expense emails (toolbar "Email All Expenses" /
// "Email Weekly Expense"). Both endpoints fetch FRESH data here on the
// server — using the same local-timezone helpers as the GET endpoints
// above (getTodayDate / getCurrentMonthRange / getLast7Days, never
// toISOString()) — so the emailed PDF always matches the dashboard's
// today, current-month (e.g. Dec 1–31) and exact last-7-days windows.
// ---------------------------------------------------------------------

async function fetchTodayCategories() {
    const [rows] = await db.promise().query(
        `SELECT category, SUM(amount) AS totalAmount
         FROM purchase
         WHERE date = ? AND deleted_at IS NULL
         GROUP BY category ORDER BY totalAmount desc`,
        [getTodayDate()]
    );
    return rows.map(row => ({
        name: row.category,
        value: Math.floor(Number(row.totalAmount || 0)),
    }));
}

async function fetchMonthlyCategories() {
    const { start, end } = getCurrentMonthRange();
    const [rows] = await db.promise().query(
        `SELECT category, SUM(amount) AS totalAmount
         FROM purchase
         WHERE date BETWEEN ? AND ? AND deleted_at IS NULL
         GROUP BY category ORDER BY totalAmount desc`,
        [start, end]
    );
    return rows.map(row => ({
        name: row.category,
        value: Math.floor(Number(row.totalAmount || 0)),
    }));
}

async function fetchLast7Daily() {
    const last7Days = getLast7Days();
    const [rows] = await db.promise().query(
        `SELECT DATE_FORMAT(date, '%Y-%m-%d') AS date, SUM(amount) AS totalAmount
         FROM purchase
         WHERE date IN (?) AND deleted_at IS NULL
         GROUP BY date`,
        [last7Days]
    );
    const byDate = new Map(rows.map(row => {
        const dateStr = typeof row.date === 'string'
            ? row.date
            : formatLocalYMD(new Date(row.date));
        return [dateStr, Math.floor(Number(row.totalAmount || 0))];
    }));
    // Zero-fill every day of the window, oldest → newest, like GET /last-7-days.
    return last7Days.map(date => ({ date, count: byDate.get(date) || 0 }));
}

async function fetchWeeklyCategories() {
    const last7Days = getLast7Days();
    const [rows] = await db.promise().query(
        `SELECT COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS category, SUM(amount) AS totalAmount
         FROM purchase
         WHERE DATE_FORMAT(date, '%Y-%m-%d') IN (?) AND deleted_at IS NULL
         GROUP BY COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized')
         ORDER BY totalAmount DESC`,
        [last7Days]
    );
    return rows
        .map(row => ({ name: row.category, value: Number(row.totalAmount || 0) }))
        .filter(row => row.value > 0);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function inrText(v) {
    return `Rs. ${Number(v || 0).toLocaleString('en-IN')}`;
}

// Plain-text + HTML summary bodies, mirroring the other report emails
// (message text plus a short summary table above the PDF attachment).
function buildExpenseEmailBodies({ message, summaryRows }) {
    const textLines = summaryRows.map(([label, value]) => `${label}: ${value}`);
    const text = `${message}\n\nSummary:\n${textLines.join('\n')}`;
    const htmlRows = summaryRows
        .map(([label, value]) => `<tr><td style="padding:6px 10px;border:1px solid #cbd5e1;">${escapeHtml(label)}</td><td style="padding:6px 10px;border:1px solid #cbd5e1;text-align:right;">${escapeHtml(value)}</td></tr>`)
        .join('');
    const html =
        `<div style="font-family:Arial,sans-serif;color:#1e293b;">` +
        `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>` +
        `<table style="border-collapse:collapse;margin-top:12px;">${htmlRows}</table>` +
        `<p style="color:#64748b;font-size:12px;">R.M.K. Group of Institutions — Food Management System</p>` +
        `</div>`;
    return { text, html };
}

function validateExpenseRecipient(req, res) {
    const recipientEmail = String(req.body?.recipientEmail || '').trim();
    if (!recipientEmail) {
        res.status(400).json({ message: 'Recipient email is required' });
        return null;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
        res.status(400).json({ message: 'Invalid email format' });
        return null;
    }
    return recipientEmail;
}

router.post('/send-all-expenses-email', async (req, res) => {
    try {
        const recipientEmail = validateExpenseRecipient(req, res);
        if (!recipientEmail) return;
        const { subject, message } = req.body || {};

        const today = getTodayDate();
        const { start: monthStart, end: monthEnd } = getCurrentMonthRange();
        const [todayCategories, monthlyCategories, weekly] = await Promise.all([
            fetchTodayCategories(),
            fetchMonthlyCategories(),
            fetchLast7Daily(),
        ]);

        const pdfBuffer = await generateAllExpensesPDF({ today: todayCategories, monthly: monthlyCategories, weekly });
        const filename = `RMKStockMate_All_Expenses_${today}.pdf`;
        const sum = (rows) => rows.reduce((a, r) => a + Number(r.value || 0), 0);
        const weeklyTotal = weekly.reduce((a, r) => a + Number(r.count || 0), 0);
        const { text, html } = buildExpenseEmailBodies({
            message: message || 'Please find attached the All Expenses Report.',
            summaryRows: [
                [`Today (${today})`, inrText(sum(todayCategories))],
                [`This month (${monthStart} to ${monthEnd})`, inrText(sum(monthlyCategories))],
                [`Last 7 days (${weekly[0]?.date || ''} to ${weekly[weekly.length - 1]?.date || ''})`, inrText(weeklyTotal)],
            ],
        });

        await sendEmail({
            to: recipientEmail,
            subject: subject || 'RMKStockMate - All Expenses Report',
            text,
            html,
            attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
        });

        return res.status(200).json({ message: `Report sent successfully to ${recipientEmail}` });
    } catch (error) {
        console.error('Error sending all expenses email:', error);
        return res.status(500).json({ message: 'Failed to send report. Please check email configuration and try again.' });
    }
});

router.post('/send-weekly-expense-email', async (req, res) => {
    try {
        const recipientEmail = validateExpenseRecipient(req, res);
        if (!recipientEmail) return;
        const { subject, message } = req.body || {};

        const today = getTodayDate();
        const [weekly, weeklyCategories] = await Promise.all([
            fetchLast7Daily(),
            fetchWeeklyCategories(),
        ]);

        const pdfBuffer = await generateWeeklyExpensePDF({ weekly, weeklyCategories });
        const filename = `RMKStockMate_Weekly_Expense_${today}.pdf`;
        const weeklyTotal = weekly.reduce((a, r) => a + Number(r.count || 0), 0);
        const rangeLabel = `${weekly[0]?.date || ''} to ${weekly[weekly.length - 1]?.date || ''}`;
        const { text, html } = buildExpenseEmailBodies({
            message: message || 'Please find attached the Weekly Expense Report.',
            summaryRows: [
                [`Last 7 days (${rangeLabel})`, inrText(weeklyTotal)],
                ...weekly.map((row) => [`${row.date}`, inrText(row.count)]),
            ],
        });

        await sendEmail({
            to: recipientEmail,
            subject: subject || 'RMKStockMate - Weekly Expense Report',
            text,
            html,
            attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
        });

        return res.status(200).json({ message: `Report sent successfully to ${recipientEmail}` });
    } catch (error) {
        console.error('Error sending weekly expense email:', error);
        return res.status(500).json({ message: 'Failed to send report. Please check email configuration and try again.' });
    }
});

module.exports = router;
// Exported for tests/manual verification of the local-date ranges.
module.exports.formatLocalYMD = formatLocalYMD;
module.exports.getCurrentMonthRange = getCurrentMonthRange;
module.exports.getTodayDate = getTodayDate;
module.exports.getLast7Days = getLast7Days;
module.exports.fetchTodayCategories = fetchTodayCategories;
module.exports.fetchMonthlyCategories = fetchMonthlyCategories;
module.exports.fetchLast7Daily = fetchLast7Daily;
module.exports.fetchWeeklyCategories = fetchWeeklyCategories;

