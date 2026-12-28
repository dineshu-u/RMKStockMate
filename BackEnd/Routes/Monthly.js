const express = require('express');
const db = require('../db');
let bodyParser = require('body-parser');
const { sendEmail, generateReportFilename } = require('../utils/email');
const { generateMonthlyLedgerPDF } = require('../utils/pdfGenerators');

const router = express.Router();

// MySQL SUM()/AVG() and JS float math can surface artifacts like
// 12.949999999999996. Round every quantity/amount the API returns (and the
// rows fed to the PDF generator) to 2dp; unitPrice is left raw because it is
// a rate that later amounts are multiplied by, and is rounded at display.
const round2 = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
};

function normalizeRows(rows) {
    return (rows || []).map((row) => ({
        ...row,
        purchaseQuantity: round2(row.purchaseQuantity),
        purchaseAmount: round2(row.purchaseAmount),
        openingStock: round2(row.openingStock),
        adjustedOpeningStock: round2(row.adjustedOpeningStock),
        RMK: round2(row.RMK),
        RMD: round2(row.RMD),
        RMKCET: round2(row.RMKCET),
        RMKSCHOOL: round2(row.RMKSCHOOL),
    }));
}

// First day of the previous month and of the month containing `fdate` (YYYY-MM-DD)
// as plain date literals, so `date >= ? AND date < ?` predicates stay sargable
// and hit the idx_item_date / idx_date indexes instead of wrapping `date` in DATE_FORMAT().
function monthBounds(fdate) {
    const [y, m] = fdate.split('-').map(Number);
    const thisStart = `${fdate.slice(0, 7)}-01`;
    const prevStart = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
    return { prevStart, thisStart };
}

router.get('/report', async (req, res) => {
    const { fdate, tdate } = req.query;
    if (!fdate || !tdate || !/^\d{4}-\d{2}-\d{2}$/.test(fdate)) {
        return res.status(400).json({ message: 'Valid fdate (YYYY-MM-DD) and tdate are required' });
    }
    const { prevStart, thisStart } = monthBounds(fdate);
    const [rows] = await db.promise().query(`
  SELECT 
    p_sub.item, 
    p_sub.purchaseQuantity, 
    p_sub.purchaseAmount,
    COALESCE(
        (SELECT quantity 
         FROM closingstock 
         WHERE item = p_sub.item 
           AND date <= ? 
         ORDER BY date DESC 
         LIMIT 1), 
        0
    ) AS openingStock, 
    COALESCE(
                (SELECT AVG(amountKg) 
                 FROM purchase 
                 WHERE item = p_sub.item 
                   AND date >= ? 
                   AND date < ? AND deleted_at IS NULL
                 ), 
                0
            ) * COALESCE(
                (SELECT quantity 
                 FROM closingstock 
                 WHERE item = p_sub.item 
                   AND date <= ? 
                 ORDER BY date DESC 
                 LIMIT 1), 
                0
            ) AS adjustedOpeningStock,

    COALESCE(d_sub.RMK, 0) AS RMK,
    COALESCE(d_sub.RMD, 0) AS RMD,
    COALESCE(d_sub.RMKCET, 0) AS RMKCET,
    COALESCE(d_sub.RMKSCHOOL, 0) AS RMKSCHOOL,
    p_sub.amountKg AS unitPrice
FROM (
    SELECT 
        item, 
        SUM(quantity) AS purchaseQuantity, 
        SUM(amount) AS purchaseAmount,
        AVG(amountKg) AS amountKg
    FROM purchase 
    WHERE date BETWEEN ? AND ? AND deleted_at IS NULL
    GROUP BY item
) p_sub
LEFT JOIN (
    SELECT 
        item, 
        SUM(RMK) AS RMK, 
        SUM(RMD) AS RMD, 
        SUM(RMKCET) AS RMKCET, 
        SUM(RMKSCHOOL) AS RMKSCHOOL 
    FROM dispatch1 
    WHERE date BETWEEN ? AND ? AND deleted_at IS NULL
    GROUP BY item
) d_sub
ON p_sub.item = d_sub.item;
    `, [fdate, prevStart, thisStart, fdate, fdate, tdate, fdate, tdate]);

    res.status(200).send(normalizeRows(rows));
});

router.post('/send-report', async (req, res) => {
  try {
    const { recipientEmail, subject, message, fdate, tdate, residentialOnly, reportScope } = req.body;
    const isResidential = residentialOnly === true || residentialOnly === 'true' || reportScope === 'residential';

    if (!recipientEmail) {
      return res.status(400).json({ message: 'Recipient email is required' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(recipientEmail)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }

    if (!fdate || !tdate) {
      return res.status(400).json({ message: 'Date range parameters (fdate, tdate) are required' });
    }

    const { prevStart, thisStart } = monthBounds(fdate);

    const sqlQuery = `
      SELECT 
        p_sub.item, 
        p_sub.purchaseQuantity, 
        p_sub.purchaseAmount,
        COALESCE(
            (SELECT quantity 
             FROM closingstock 
             WHERE item = p_sub.item 
               AND date <= ? 
             ORDER BY date DESC 
             LIMIT 1), 
            0
        ) AS openingStock, 
        COALESCE(
                (SELECT AVG(amountKg) 
                 FROM purchase 
                 WHERE item = p_sub.item 
                   AND date >= ? 
                   AND date < ? AND deleted_at IS NULL
                 ), 
                0
            ) * COALESCE(
                (SELECT quantity 
                 FROM closingstock 
                 WHERE item = p_sub.item 
                   AND date <= ? 
                 ORDER BY date DESC 
                 LIMIT 1), 
                0
            ) AS adjustedOpeningStock,

        COALESCE(d_sub.RMK, 0) AS RMK,
        COALESCE(d_sub.RMD, 0) AS RMD,
        COALESCE(d_sub.RMKCET, 0) AS RMKCET,
        COALESCE(d_sub.RMKSCHOOL, 0) AS RMKSCHOOL,
        p_sub.amountKg AS unitPrice
    FROM (
        SELECT 
            item, 
            SUM(quantity) AS purchaseQuantity, 
            SUM(amount) AS purchaseAmount,
            AVG(amountKg) AS amountKg
        FROM purchase 
        WHERE date BETWEEN ? AND ? AND deleted_at IS NULL
        GROUP BY item
    ) p_sub
    LEFT JOIN (
        SELECT 
            item, 
            SUM(RMK) AS RMK, 
            SUM(RMD) AS RMD, 
            SUM(RMKCET) AS RMKCET, 
            SUM(RMKSCHOOL) AS RMKSCHOOL 
        FROM dispatch1 
        WHERE date BETWEEN ? AND ? AND deleted_at IS NULL
        GROUP BY item
    ) d_sub
    ON p_sub.item = d_sub.item;
    `;

    const [rows] = await db.promise().query(sqlQuery, [fdate, prevStart, thisStart, fdate, fdate, tdate, fdate, tdate]);
    const reportData = normalizeRows(rows);

    const pdfBuffer = await generateMonthlyLedgerPDF(reportData, fdate, tdate, isResidential);
    const filename = isResidential
        ? generateReportFilename('Residential Monthly Ledger Report', `${fdate}_to_${tdate}`)
        : generateReportFilename('Monthly Ledger Report', `${fdate}_to_${tdate}`);

    await sendEmail({
      to: recipientEmail,
      subject: subject || (isResidential ? 'RMKStockMate - Residential Monthly Ledger Report' : 'RMKStockMate - Monthly Ledger Report'),
      text: message || (isResidential ? 'Please find attached the Residential Monthly Ledger Report.' : 'Please find attached the Monthly Ledger Report.'),
      attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }]
    });

    res.status(200).json({ message: `Report sent successfully to ${recipientEmail}` });
  } catch (error) {
    console.error('Error sending monthly ledger report:', error);
    res.status(500).json({ message: 'Failed to send report. Please check email configuration and try again.' });
  }
});

module.exports = router;
 