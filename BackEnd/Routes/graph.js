const express = require('express');
const db = require('../db'); // Ensure your db configuration is correct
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
        WHERE date IN (?)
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
        WHERE date BETWEEN ? AND ?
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
        WHERE date = ?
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
        WHERE DATE_FORMAT(date, '%Y-%m-%d') IN (?)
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

module.exports = router;
// Exported for tests/manual verification of the local-date ranges.
module.exports.formatLocalYMD = formatLocalYMD;
module.exports.getCurrentMonthRange = getCurrentMonthRange;
module.exports.getTodayDate = getTodayDate;
module.exports.getLast7Days = getLast7Days;

