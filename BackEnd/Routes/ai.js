const express = require('express');
const router = express.Router();
const db = require('../db');
const {
  isApiKeyConfigured,
  answerMessQuestion,
  generateDashboardBriefing,
  parsePeriodQuery,
  summarizeComparison,
} = require('../aiService');

const dbQuery = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.query(sql, params, (err, results) => {
      if (err) return reject(err);
      resolve(results);
    });
  });

const BRIEFING_TTL_MS = 15 * 60 * 1000;
let briefingCache = {
  data: null,
  timestamp: 0,
};

/**
 * Read-only aggregation of mess financials, stock, campus dispatches, vendors, and upcoming events.
 * All totals, percentages, and campus splits are computed in SQL / Node.js.
 */
async function getMessSummaryContext() {
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  const [
    todaySpendRows,
    monthSpendRows,
    topExpenseCategories,
    lowStockItems,
    campusDispatchRows,
    upcomingEvents,
    vendorCounts,
  ] = await Promise.all([
    dbQuery(
      `SELECT COALESCE(SUM(amount), 0) AS totalSpend, COUNT(*) AS entries
       FROM purchase WHERE date = ? AND deleted_at IS NULL`,
      [today]
    ),
    dbQuery(
      `SELECT COALESCE(SUM(amount), 0) AS totalSpend, COUNT(*) AS entries
       FROM purchase WHERE date LIKE ? AND deleted_at IS NULL`,
      [`${monthPrefix}%`]
    ),
    dbQuery(
      `SELECT category, ROUND(SUM(amount), 2) AS totalAmount
       FROM purchase WHERE date LIKE ? AND deleted_at IS NULL
       GROUP BY category ORDER BY totalAmount DESC LIMIT 5`,
      [`${monthPrefix}%`]
    ),
    dbQuery(
      `SELECT item, category, ROUND(quantity, 2) AS quantity
       FROM current WHERE quantity <= 10
       ORDER BY quantity ASC LIMIT 10`
    ),
    dbQuery(
      `SELECT place AS campus, ROUND(SUM(quantity), 2) AS totalQuantity, COUNT(*) AS dispatchCount
       FROM dispatch WHERE DATE_FORMAT(date, '%Y-%m') = ?
       GROUP BY place ORDER BY totalQuantity DESC`,
      [monthPrefix]
    ),
    dbQuery(
      `SELECT event_name, institution, DATE_FORMAT(event_date, '%Y-%m-%d') AS eventDate, no_of_people
       FROM events WHERE event_date >= ? AND deleted_at IS NULL
       ORDER BY event_date ASC LIMIT 5`,
      [today]
    ),
    dbQuery(`SELECT COUNT(*) AS totalVendors FROM vendor`),
  ]);

  const totalDispatchQty = campusDispatchRows.reduce(
    (sum, r) => sum + Number(r.totalQuantity || 0),
    0
  );

  const campusSplits = campusDispatchRows.map((r) => ({
    campus: r.campus,
    totalQuantity: Number(r.totalQuantity || 0),
    dispatchCount: r.dispatchCount,
    sharePercent:
      totalDispatchQty > 0
        ? Number(((Number(r.totalQuantity || 0) / totalDispatchQty) * 100).toFixed(1))
        : 0,
  }));

  return {
    asOfDate: today,
    currentMonth: monthPrefix,
    todayPurchase: {
      totalSpendINR: Number(todaySpendRows[0]?.totalSpend || 0),
      entries: todaySpendRows[0]?.entries || 0,
    },
    monthlyPurchase: {
      totalSpendINR: Number(monthSpendRows[0]?.totalSpend || 0),
      entries: monthSpendRows[0]?.entries || 0,
      topCategories: topExpenseCategories,
    },
    lowStockAlerts: lowStockItems,
    campusDispatchThisMonth: campusSplits,
    upcomingEvents,
    totalVendors: vendorCounts[0]?.totalVendors || 0,
  };
}

// POST /api/ai/ask
router.post('/ask', async (req, res) => {
  try {
    const question = String(req.body?.question || '').trim();
    if (!question) {
      return res.status(400).json({ error: 'Question is required.' });
    }

    const summaryContext = await getMessSummaryContext();

    if (!isApiKeyConfigured()) {
      return res.json({
        fallback: true,
        answer:
          'AI assistant is currently in offline fallback mode (NVIDIA_API_KEY not configured). ' +
          `Monthly spend so far is ₹${summaryContext.monthlyPurchase.totalSpendINR.toLocaleString()} ` +
          `with ${summaryContext.lowStockAlerts.length} low-stock item(s).`,
        summaryContext,
      });
    }

    const answer = await answerMessQuestion(question, summaryContext);
    return res.json({ fallback: false, answer });
  } catch (err) {
    console.error('AI /ask error:', err.message);
    return res.status(200).json({
      fallback: true,
      answer:
        'AI service is temporarily unavailable. All StockMate reports and inventory features continue to work normally.',
    });
  }
});

// GET /api/ai/dashboard-briefing
router.get('/dashboard-briefing', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const now = Date.now();

    if (!forceRefresh && briefingCache.data && now - briefingCache.timestamp < BRIEFING_TTL_MS) {
      return res.json({ ...briefingCache.data, cached: true });
    }

    const summaryContext = await getMessSummaryContext();

    if (!isApiKeyConfigured()) {
      const fallbackBullets = [
        `Monthly spend (${summaryContext.currentMonth}): ₹${summaryContext.monthlyPurchase.totalSpendINR.toLocaleString()} across ${summaryContext.monthlyPurchase.entries} entries.`,
        `Today's spend (${summaryContext.asOfDate}): ₹${summaryContext.todayPurchase.totalSpendINR.toLocaleString()}.`,
        `Low-stock items (≤10 units): ${summaryContext.lowStockAlerts.length} item(s) need attention.`,
      ];
      return res.json({
        fallback: true,
        cached: false,
        bullets: fallbackBullets,
        generatedAt: new Date().toISOString(),
      });
    }

    const bullets = await generateDashboardBriefing(summaryContext);
    const payload = {
      fallback: false,
      cached: false,
      bullets,
      generatedAt: new Date().toISOString(),
    };
    briefingCache = { data: payload, timestamp: now };
    return res.json(payload);
  } catch (err) {
    console.error('AI /dashboard-briefing error:', err.message);
    return res.status(200).json({
      fallback: true,
      cached: false,
      bullets: [
        'AI briefing is temporarily unavailable. Check your NVIDIA_API_KEY or network connection.',
      ],
      generatedAt: new Date().toISOString(),
    });
  }
});

// POST /api/ai/parse-period
router.post('/parse-period', async (req, res) => {
  try {
    const query = String(req.body?.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: 'Query text is required.' });
    }

    const itemRows = await dbQuery('SELECT DISTINCT item FROM current ORDER BY item ASC');
    const validItems = itemRows.map((r) => r.item).filter(Boolean);
    const todayDate = new Date().toISOString().slice(0, 10);

    if (!isApiKeyConfigured()) {
      return res.json({
        fallback: true,
        error: 'NVIDIA_API_KEY is not configured.',
        parsed: null,
      });
    }

    const parsed = await parsePeriodQuery(query, validItems, todayDate);
    return res.json({ fallback: false, parsed });
  } catch (err) {
    console.error('AI /parse-period error:', err.message);
    return res.status(200).json({
      fallback: true,
      error: 'Could not parse period query with AI right now.',
      parsed: null,
    });
  }
});

// POST /api/ai/summarize-comparison
router.post('/summarize-comparison', async (req, res) => {
  try {
    const summary = req.body?.summary;
    if (!summary || typeof summary !== 'object') {
      return res.status(400).json({ error: 'Comparison summary object is required.' });
    }

    if (!isApiKeyConfigured()) {
      return res.json({
        fallback: true,
        bullets: ['AI comparison insights are unavailable until NVIDIA_API_KEY is configured.'],
      });
    }

    const bullets = await summarizeComparison(summary);
    return res.json({ fallback: false, bullets });
  } catch (err) {
    console.error('AI /summarize-comparison error:', err.message);
    return res.status(200).json({
      fallback: true,
      bullets: ['AI comparison insights are temporarily unavailable.'],
    });
  }
});

module.exports = router;
