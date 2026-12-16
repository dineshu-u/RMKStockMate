const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const {
  validateSelectQuery,
  isValidDateString,
  daysBetween,
  normalizeRoute,
  VALID_ROUTES,
} = require('../utils/agentValidation');
const {
  getItemMetrics,
  buildMonthlyComparison,
  buildDailyComparison,
} = require('./ItemWise');
const { generateItemComparisonPDF } = require('../utils/pdfGenerators');
const { sendEmail, generateReportFilename } = require('../utils/email');
const {
  loadConfig,
  fetchRecords,
  buildRange,
} = require('./Attendance');

const router = express.Router();

const NVIDIA_API_URL =
  process.env.NVIDIA_API_URL || 'https://integrate.api.nvidia.com/v1/chat/completions';
// Requested model. NOTE: meta/llama-3.3-70b-instruct (the original default)
// returned HTTP 410 "end of life" from NVIDIA, so this current model is used
// unless NVIDIA_MODEL overrides it in BackEnd/.env.
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const MAX_ITERATIONS = 6;
const MAX_TOOL_RESULT_CHARS = 6000;

function safeSerializeToolResult(result, maxChars = MAX_TOOL_RESULT_CHARS) {
  const full = JSON.stringify(result);
  if (full.length <= maxChars) return full;

  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const clone = { ...result, truncated: true };
    const arrayKey = ['items', 'rows', 'records', 'data'].find((k) => Array.isArray(clone[k]));
    if (arrayKey) {
      const original = clone[arrayKey];
      if (clone.totalCount === undefined) clone.totalCount = original.length;
      let len = original.length;
      while (len > 0) {
        len = Math.floor(len / 2);
        clone[arrayKey] = original.slice(0, len);
        clone.shownCount = len;
        const attempt = JSON.stringify(clone);
        if (attempt.length <= maxChars) return attempt;
      }
      clone[arrayKey] = [];
      clone.shownCount = 0;
      return JSON.stringify(clone).slice(0, maxChars);
    }
  }

  return JSON.stringify({
    truncated: true,
    note: 'Tool output exceeded size limit.',
    preview: full.slice(0, Math.max(0, maxChars - 120)),
  });
}
const CONFIRMATION_TTL_MS = 15 * 60 * 1000;
// One report period may span at most a year (keeps tool results/PDFs sane).
const MAX_PERIOD_DAYS = 366;

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

function todayString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function friendlyError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.friendlyMessage = message;
  return err;
}

function parseItemsInput(value) {
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function normalizeMode(mode) {
  const m = String(mode || 'summary').trim().toLowerCase();
  if (m === 'monthly' || m === 'month' || m === 'month-wise' || m === 'monthwise') return 'monthly';
  if (m === 'daily' || m === 'day' || m === 'day-wise' || m === 'daywise' || m === 'day wise') return 'daily';
  return 'summary';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePeriod(label, from, to) {
  if (!isValidDateString(from) || !isValidDateString(to)) {
    return `${label} dates must be valid dates in YYYY-MM-DD format (got From=${from}, To=${to}).`;
  }
  if (from > to) return `${label}: From date must be on or before the To date.`;
  if (daysBetween(from, to) > MAX_PERIOD_DAYS) {
    return `${label} range is too long. Please choose a period of at most ${MAX_PERIOD_DAYS} days.`;
  }
  return null;
}

// Resolve item names the model/user typed (any case, partial) to the exact
// item names stored in the `category` table, so metrics queries match.
async function resolveItemNames(items) {
  try {
    const [rows] = await db.promise().query('SELECT item FROM category');
    const byLower = new Map(rows.map((r) => [String(r.item).toLowerCase(), r.item]));
    return items.map((item) => {
      const key = item.toLowerCase();
      if (byLower.has(key)) return byLower.get(key);
      const partial = rows.find((r) => String(r.item).toLowerCase().includes(key));
      return partial ? partial.item : item;
    });
  } catch (_) {
    return items;
  }
}

// Item comparison built with the same logic as GET /item/report in
// Routes/ItemWise.js (summary | monthly | daily).
async function buildItemComparison({ items, fdate1, tdate1, fdate2, tdate2, mode }) {
  const normalizedMode = normalizeMode(mode);
  const itemList = await resolveItemNames(parseItemsInput(items));

  const results = await Promise.all(
    itemList.map(async (itemName) => {
      const period1 = await getItemMetrics(itemName, fdate1, tdate1);
      const period2 = await getItemMetrics(itemName, fdate2, tdate2);

      const baseResult = {
        item: itemName,
        period1: { ...period1, label: `Period 1 (${fdate1} to ${tdate1})` },
        period2: { ...period2, label: `Period 2 (${fdate2} to ${tdate2})` },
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
          schoolQtyDiff: period2.RMKSCHOOL_quantity - period1.RMKSCHOOL_quantity,
        },
      };

      if (normalizedMode === 'monthly') {
        baseResult.monthly = await buildMonthlyComparison(itemName, fdate1, tdate1, fdate2, tdate2);
      }
      if (normalizedMode === 'daily') {
        baseResult.daily = await buildDailyComparison(itemName, fdate1, tdate1, fdate2, tdate2);
      }
      return baseResult;
    })
  );

  return {
    type: 'comparison',
    mode: normalizedMode,
    period1: { from: fdate1, to: tdate1 },
    period2: { from: fdate2, to: tdate2 },
    items: results,
  };
}

// ---------------------------------------------------------------------
// Read tools (executed automatically)
// ---------------------------------------------------------------------

async function toolGetAvailableStock(args = {}) {
  const conditions = [];
  const params = [];

  const search = typeof args.search === 'string' ? args.search.trim() : '';
  if (search) {
    conditions.push('(item LIKE ? OR category LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const category = typeof args.category === 'string' ? args.category.trim() : '';
  if (category) {
    conditions.push('category = ?');
    params.push(category);
  }

  const lowStockOnly = Boolean(
    args.low_stock_only ?? args.lowStockOnly ?? args.only_low_stock ?? args.lowOnly ?? false
  );
  let threshold = parseFloat(args.threshold ?? args.lowStockThreshold ?? 10);
  if (Number.isNaN(threshold) || threshold < 0) threshold = 10;
  if (lowStockOnly) {
    conditions.push('quantity <= ?');
    params.push(threshold);
  }

  let limit = parseInt(args.limit ?? 200, 10);
  if (Number.isNaN(limit) || limit < 1) limit = 200;
  limit = Math.min(limit, 500);

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const order = lowStockOnly ? 'quantity ASC, item ASC' : 'item ASC';
  const [[{ total }]] = await db.promise().query(
    `SELECT COUNT(*) AS total FROM current ${where}`,
    params
  );
  const [rows] = await db.promise().query(
    `SELECT item AS itemName, quantity, category FROM current ${where} ORDER BY ${order} LIMIT ?`,
    [...params, limit]
  );

  return {
    count: Number(total),
    returned: rows.length,
    truncated: rows.length < Number(total),
    lowStockOnly,
    threshold: lowStockOnly ? threshold : undefined,
    items: rows,
  };
}

async function toolGetItemComparison(args = {}) {
  const items = parseItemsInput(args.items ?? args.itemNames ?? args.item);
  const { fdate1, tdate1, fdate2, tdate2 } = args;
  const mode = normalizeMode(args.mode);

  if (!items.length) return { error: 'get_item_comparison needs at least one item name.' };
  const p1Error = validatePeriod('Period 1', fdate1, tdate1);
  if (p1Error) return { error: p1Error };
  const p2Error = validatePeriod('Period 2', fdate2, tdate2);
  if (p2Error) return { error: p2Error };

  return buildItemComparison({ items, fdate1, tdate1, fdate2, tdate2, mode });
}

async function toolGetAttendanceReport(args = {}) {
  const fromDate = args.fromDate ?? args.from ?? args.startDate;
  const toDate = args.toDate ?? args.to ?? args.endDate;

  if (!isValidDateString(fromDate) || !isValidDateString(toDate)) {
    return { error: 'get_attendance_report needs valid fromDate and toDate in YYYY-MM-DD format.' };
  }
  if (fromDate > toDate) return { error: 'fromDate must be on or before toDate.' };
  if (daysBetween(fromDate, toDate) > MAX_PERIOD_DAYS) {
    return { error: `Please choose a shorter date range (at most ${MAX_PERIOD_DAYS} days).` };
  }

  const config = await loadConfig();
  if (!config.length) {
    return { error: 'Attendance is not configured yet. Run migrations/001_attendance_schema.sql.' };
  }

  const records = await fetchRecords(fromDate, toDate);
  const range = buildRange(config, records, fromDate, toDate);

  return {
    fromDate,
    toDate,
    overall: range.overall,
    institutions: range.institutions,
    daysRecorded: range.days.length,
    // Keep the tool result compact for the model: most recent 31 days.
    days: range.days.slice(-31),
    truncated: range.days.length > 31,
  };
}

async function toolQueryDatabase(args = {}) {
  const { ok, sql, error } = validateSelectQuery(args.sql ?? args.query);
  if (!ok) return { error };

  const [rows] = await db.promise().query(sql);
  if (!Array.isArray(rows)) return { error: 'The query did not return any rows.' };

  const capped = rows.slice(0, 200);
  return {
    rowCount: rows.length,
    returned: capped.length,
    truncated: rows.length > capped.length,
    rows: capped,
  };
}

function toolNavigateTo(args = {}) {
  const route = normalizeRoute(args.route ?? args.path ?? args.destination);
  if (!route) {
    return {
      error: `Unknown route "${args.route}". Use one of: ${VALID_ROUTES.join(', ')}.`,
    };
  }
  const filters = args.filters && typeof args.filters === 'object' ? args.filters : null;
  return { route, navigateTo: route, filters };
}

// ---------------------------------------------------------------------
// Action tool: send_report_email (confirmation required, never automatic)
// ---------------------------------------------------------------------

const pendingActions = new Map();

function pruneExpiredActions() {
  const now = Date.now();
  for (const [id, entry] of pendingActions) {
    if (now - entry.createdAt > CONFIRMATION_TTL_MS) pendingActions.delete(id);
  }
}

function validateSendPayload(args = {}) {
  const to = typeof args.to === 'string' ? args.to.trim() : '';
  const items = parseItemsInput(args.items ?? args.itemNames ?? args.item);
  const { fdate1, tdate1, fdate2, tdate2 } = args;
  const mode = normalizeMode(args.mode);

  if (!EMAIL_RE.test(to)) return { error: 'A valid recipient email address is needed before sending.' };
  if (!items.length) return { error: 'At least one item is needed before sending the report.' };
  const p1Error = validatePeriod('Period 1', fdate1, tdate1);
  if (p1Error) return { error: p1Error };
  const p2Error = validatePeriod('Period 2', fdate2, tdate2);
  if (p2Error) return { error: p2Error };

  return {
    payload: {
      to,
      items,
      fdate1,
      tdate1,
      fdate2,
      tdate2,
      mode,
      subject:
        typeof args.subject === 'string' && args.subject.trim()
          ? args.subject.trim()
          : 'RMKStockMate - Item-Wise Period Comparison Report',
      message:
        typeof args.message === 'string' && args.message.trim()
          ? args.message.trim()
          : 'Please find attached the Item-Wise Period Comparison Report.',
    },
  };
}

function summarizeSendPayload(payload) {
  const modeText =
    payload.mode === 'monthly'
      ? 'Monthly Breakdown'
      : payload.mode === 'daily'
        ? 'Day Wise Comparison'
        : 'Summary';
  return (
    `Send the Item-Wise Comparison Report (${modeText}) for ${payload.items.join(', ')} ` +
    `— Period 1: ${payload.fdate1} to ${payload.tdate1}, Period 2: ${payload.fdate2} to ${payload.tdate2} ` +
    `— as a PDF email to ${payload.to}.`
  );
}

async function executeSendReportEmail(payload) {
  const comparison = await buildItemComparison(payload);
  // Same shared PDF generator + sendEmail pattern as the report pages.
  const pdfBuffer = await generateItemComparisonPDF(
    comparison.items,
    payload.fdate1,
    payload.tdate1,
    payload.fdate2,
    payload.tdate2,
    payload.mode === 'monthly',
    payload.mode === 'daily'
  );
  const filename = generateReportFilename(
    'Item Wise Comparison',
    `${payload.fdate1}_to_${payload.tdate2}`
  );
  await sendEmail({
    to: payload.to,
    subject: payload.subject,
    text: payload.message,
    attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
  });
}

// ---------------------------------------------------------------------
// NVIDIA NIM (OpenAI-compatible) tool definitions + calling loop
// ---------------------------------------------------------------------

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_available_stock',
      description:
        'Get current available stock levels from the current-stock table. Use for "what is in stock", "how much X is left", or "show low stock".',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Optional item/category name to search for.' },
          category: { type: 'string', description: 'Optional exact category filter.' },
          low_stock_only: { type: 'boolean', description: 'When true, only items at or below threshold are returned.' },
          threshold: { type: 'number', description: 'Low-stock threshold quantity (default 10).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_item_comparison',
      description:
        'Compare purchased/issued quantities for item(s) between Period 1 and Period 2. mode is summary, monthly or daily.',
      parameters: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { type: 'string' }, description: 'Item names, e.g. ["Chicken"].' },
          fdate1: { type: 'string', description: 'Period 1 From date, YYYY-MM-DD.' },
          tdate1: { type: 'string', description: 'Period 1 To date, YYYY-MM-DD.' },
          fdate2: { type: 'string', description: 'Period 2 From date, YYYY-MM-DD.' },
          tdate2: { type: 'string', description: 'Period 2 To date, YYYY-MM-DD.' },
          mode: { type: 'string', enum: ['summary', 'monthly', 'daily'] },
        },
        required: ['items', 'fdate1', 'tdate1', 'fdate2', 'tdate2'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_attendance_report',
      description: 'Get attendance totals for a date range (fromDate to toDate, YYYY-MM-DD).',
      parameters: {
        type: 'object',
        properties: {
          fromDate: { type: 'string', description: 'Start date, YYYY-MM-DD.' },
          toDate: { type: 'string', description: 'End date, YYYY-MM-DD.' },
        },
        required: ['fromDate', 'toDate'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_database',
      description:
        'Fallback: run a single read-only SELECT query against the MySQL database when the specific tools cannot answer. Only SELECT is allowed.',
      parameters: {
        type: 'object',
        properties: {
          sql: { type: 'string', description: 'A single SELECT statement.' },
        },
        required: ['sql'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_report_email',
      description:
        'Prepare an Item-Wise Comparison Report PDF to email. This never sends immediately — the user must press Approve in the app first. Only call this when the user clearly asks to email/send a report and you know the recipient, items and both date periods.',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'Recipient email address.' },
          items: { type: 'array', items: { type: 'string' }, description: 'Item names to include.' },
          fdate1: { type: 'string', description: 'Period 1 From date, YYYY-MM-DD.' },
          tdate1: { type: 'string', description: 'Period 1 To date, YYYY-MM-DD.' },
          fdate2: { type: 'string', description: 'Period 2 From date, YYYY-MM-DD.' },
          tdate2: { type: 'string', description: 'Period 2 To date, YYYY-MM-DD.' },
          mode: { type: 'string', enum: ['summary', 'monthly', 'daily'] },
        },
        required: ['to', 'items', 'fdate1', 'tdate1', 'fdate2', 'tdate2'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigate_to',
      description:
        'Open a page in the app for the user, e.g. /dashboard/reports/item-wise, /dashboard/stocks or /dashboard/attendance. Call this when the user asks to open/show/go to a page.',
      parameters: {
        type: 'object',
        properties: {
          route: { type: 'string', description: `One of: ${VALID_ROUTES.join(', ')}.` },
          filters: {
            type: 'object',
            description: 'Optional report filters to auto-apply on the destination page.',
            properties: {
              items: { type: 'array', items: { type: 'string' } },
              fdate1: { type: 'string', description: 'Period 1 start date (YYYY-MM-DD)' },
              tdate1: { type: 'string', description: 'Period 1 end date (YYYY-MM-DD)' },
              fdate2: { type: 'string', description: 'Period 2 start date (YYYY-MM-DD)' },
              tdate2: { type: 'string', description: 'Period 2 end date (YYYY-MM-DD)' },
              mode: { type: 'string', enum: ['summary', 'monthly', 'daily'] },
              month: { type: 'string' },
              year: { type: 'string' },
            },
          },
        },
        required: ['route'],
      },
    },
  },
];

function buildSystemPrompt() {
  return [
    'You are the StockMate Assistant for RMKStockMate, a mess/food stock management app used by non-technical staff.',
    `Today's date is ${todayString()}. All dates you pass to tools must be in YYYY-MM-DD format.`,
    'Answer in simple, plain English. Keep replies short and clear. Use numbers returned by tools; never invent stock, dates or totals.',
    'STRICT GROUNDING: Only state item names, quantities, INR amounts, dates, and campus names that appear verbatim in tool results from this request. Never estimate, extrapolate, or guess missing values. If a tool returns an error or no matching records, state clearly that the data could not be retrieved or no records matched. When truncated is true, explicitly state that only the shown subset is listed alongside the exact totalCount.',
    'Use tools whenever the user asks about stock, comparisons, attendance, opening a page, or sending a report.',
    'FORMAT every reply for quick scanning by an older user, in this exact structure:',
    '1. Start with ONE short plain-English takeaway sentence (no tool jargon, no numbering), e.g. "Chicken stock had no purchases or issues in either period."',
    '2. For comparisons or any multi-row data, ALWAYS use a compact Markdown table with side-by-side columns (e.g. "| Metric | Nov 2026 | Dec 2026 | Change |") instead of stacked bullet lists. Keep only the rows that matter. Use a simple list only for a single short answer or a genuine step-by-step instruction.',
    '3. Format money with the ₹ symbol and Indian digit grouping (e.g. ₹2,41,62,265; ₹45,500) — ₹ ONLY for amount/rupee values, never for quantities or stock counts. Include the unit when the tool result gives one (e.g. kg, units, nos.); if no unit is given, show the plain number without inventing one.',
    '4. Keep it concise: no repetitive explanations, no filler, no repeating the same numbers in prose after the table. End with at most one short helpful line (e.g. offering the filtered view or the email) only if it adds value.',
    'For "this month vs last month": Period 1 is all of last month, Period 2 is this month from the 1st to today. For "last 7 days vs previous 7 days": Period 1 is the 7 days before the last 7 days, Period 2 is today and the 6 days before it.',
    'Pages you can open with navigate_to: ' +
      '/dashboard (home), /dashboard/available or /dashboard/stocks (available stock), /dashboard/reports (reports list), ' +
      '/dashboard/reports/item-wise (item-wise report), /dashboard/reports/monthly, /dashboard/reports/category-wise, ' +
      '/dashboard/reports/comparison, /dashboard/reports/categorycomparison, /dashboard/attendance (mark attendance), ' +
      '/dashboard/attendance-report, /dashboard/purchase, /dashboard/dispatch, /dashboard/vendors, /dashboard/eventlist.',
    'Whenever the user asks to open a report with a time period (e.g., "this month", "last month", "last 7 days") or specific items/mode, always compute the exact YYYY-MM-DD dates from today\'s date and pass them in navigate_to.filters.',
    'send_report_email never sends by itself: the app shows the user an Approve button first. Only call it when the user clearly asks to email/send a report and the recipient, items and both periods are known; otherwise ask for the missing detail first.',
    'If a tool returns an error, explain it simply and ask the user for the missing or corrected detail.',
  ].join('\n');
}

async function callNvidia(messages, useTools = true) {
  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  if (!apiKey) {
    throw friendlyError(
      503,
      'The AI Assistant is not set up yet (missing NVIDIA_API_KEY on the server). Please ask the administrator to add it, or use the usual pages on the left.'
    );
  }

  const model = (process.env.NVIDIA_MODEL || '').trim() || DEFAULT_MODEL;
  const controller = new AbortController();
  // Reasoning models can be slow to emit a tool call; 30s was occasionally
  // aborting valid requests, so allow up to 90s per model call.
  const timeout = setTimeout(() => controller.abort(), 90000);

  let response;
  try {
    response = await fetch(NVIDIA_API_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0,
        ...(useTools ? { tools: TOOLS, tool_choice: 'auto' } : {}),
        reasoning_effort: 'none',
        chat_template_kwargs: { enable_thinking: false },
        max_tokens: 1024,
      }),
    });
  } catch (err) {
    console.error('AI Agent: NVIDIA request failed:', err.message);
    throw friendlyError(
      502,
      'Sorry, I could not reach the AI service just now. Please check your internet connection and try again in a moment.'
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`AI Agent: NVIDIA API responded ${response.status}:`, detail.slice(0, 500));
    if (response.status === 429) {
      throw friendlyError(
        429,
        'The AI Assistant is busy right now (too many requests). Please wait a moment and try again.'
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw friendlyError(
        503,
        'The AI Assistant is not configured correctly on the server. Please ask the administrator to check the NVIDIA API key.'
      );
    }
    throw friendlyError(
      502,
      'Sorry, the AI service had a problem. Please try again in a moment.'
    );
  }

  const data = await response.json().catch(() => null);
  const message = data?.choices?.[0]?.message;
  if (!message) {
    throw friendlyError(502, 'Sorry, the AI service sent back an unexpected reply. Please try again.');
  }
  return message;
}

function sanitizeHistory(body) {
  let raw = [];
  if (Array.isArray(body?.messages)) raw = body.messages;
  else if (Array.isArray(body?.history)) raw = body.history;
  else if (typeof body?.message === 'string') raw = [{ role: 'user', content: body.message }];
  else if (typeof body?.input === 'string') raw = [{ role: 'user', content: body.input }];

  return raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 4000) }))
    .filter((m) => m.content.length > 0)
    .slice(-8);
}

function parseToolArgs(call) {
  const raw = call?.function?.arguments;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return {};
  }
}

async function executeReadTool(name, args) {
  switch (name) {
    case 'get_available_stock':
      return toolGetAvailableStock(args);
    case 'get_item_comparison':
      return toolGetItemComparison(args);
    case 'get_attendance_report':
      return toolGetAttendanceReport(args);
    case 'query_database':
      return toolQueryDatabase(args);
    case 'navigate_to':
      return toolNavigateTo(args);
    default:
      return { error: `Unknown tool "${name}".` };
  }
}

// ---------------------------------------------------------------------
// Routes: POST /ai/agent and POST /ai/confirm (mounted at /ai)
// ---------------------------------------------------------------------

router.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    aiConfigured: Boolean((process.env.NVIDIA_API_KEY || '').trim()),
    model: (process.env.NVIDIA_MODEL || '').trim() || DEFAULT_MODEL,
  });
});

router.post('/agent', async (req, res) => {
  try {
    const history = sanitizeHistory(req.body || {});
    if (!history.length || history[history.length - 1].role !== 'user') {
      return res.status(400).json({
        status: 'error',
        reply: 'Please type a question first, then press Send.',
        message: 'Please type a question first, then press Send.',
      });
    }

    const messages = [{ role: 'system', content: buildSystemPrompt() }, ...history];
    let navigateRoute = null;
    let navigateFilters = null;
    let finalReply = '';

    const debug = process.env.AI_AGENT_DEBUG === 'true';

    let lastToolKey = null;
    let calledAnyTool = false;

    for (let step = 0; step < MAX_ITERATIONS; step++) {
      const assistantMessage = await callNvidia(messages, true);
      messages.push(assistantMessage);

      if (debug) {
        const names = (assistantMessage.tool_calls || []).map((c) => c?.function?.name);
        console.log(
          `[ai-agent] step ${step + 1}: finish=${assistantMessage.role || ''} tools=[${names.join(', ')}] ` +
            `contentChars=${(assistantMessage.content || '').length}`
        );
      }

      const toolCalls = Array.isArray(assistantMessage.tool_calls)
        ? assistantMessage.tool_calls
        : [];

      if (!toolCalls.length) {
        finalReply = typeof assistantMessage.content === 'string' ? assistantMessage.content.trim() : '';
        break;
      }

      for (const call of toolCalls) {
        const name = call?.function?.name || '';
        const args = parseToolArgs(call);

        if (name === 'send_report_email') {
          const { payload, error } = validateSendPayload(args);
          if (error) {
            messages.push({
              role: 'tool',
              tool_call_id: call.id,
              name,
              content: JSON.stringify({ error }),
            });
            continue;
          }

          pruneExpiredActions();
          const actionId = crypto.randomUUID();
          pendingActions.set(actionId, { payload, createdAt: Date.now() });
          const summary = summarizeSendPayload(payload);

          return res.status(200).json({
            status: 'confirmation_required',
            actionId,
            summary,
            payload,
            reply: `I can send that report email. ${summary} Please press Approve below if this looks correct.`,
          });
        }

        const toolKey = `${name}:${JSON.stringify(args)}`;
        if (toolKey === lastToolKey) {
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            name,
            content: JSON.stringify({
              warning: 'Already fetched this exact data above. Summarize it for the user now.',
            }),
          });
          continue;
        }
        lastToolKey = toolKey;
        calledAnyTool = true;

        let result;
        try {
          result = await executeReadTool(name, args);
        } catch (toolErr) {
          console.error(`AI Agent tool ${name} failed:`, toolErr);
          result = { error: `The ${name} tool could not finish. Please try again or check the details.` };
        }

        if (debug) {
          console.log(
            `[ai-agent]   -> ${name}(${JSON.stringify(args).slice(0, 220)}) = ${JSON.stringify(result).slice(0, 220)}`
          );
        }

        if (name === 'navigate_to' && result && result.navigateTo) {
          navigateRoute = result.navigateTo;
          if (result.filters) navigateFilters = result.filters;
        }

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          name,
          content: safeSerializeToolResult(result, MAX_TOOL_RESULT_CHARS),
        });
      }
    }

    if (!finalReply && calledAnyTool && !navigateRoute) {
      const summaryMsg = await callNvidia(messages, false);
      finalReply = typeof summaryMsg.content === 'string' ? summaryMsg.content.trim() : '';
    }

    if (!finalReply) {
      finalReply = navigateRoute
        ? 'Opening that page for you now.'
        : 'Sorry, I took too many steps and could not finish. Please ask again with a simpler question.';
    }

    return res.status(200).json({
      status: 'ok',
      reply: finalReply,
      navigateTo: navigateRoute,
      route: navigateRoute,
      filters: navigateFilters,
    });
  } catch (error) {
    console.error('AI Agent error:', error);
    const statusCode = error.statusCode || 502;
    const rawMsg = String(error.message || '').toLowerCase();
    const isContextLimit =
      statusCode === 413 ||
      rawMsg.includes('context') ||
      rawMsg.includes('too large') ||
      rawMsg.includes('token');
    const friendly = isContextLimit
      ? 'This chat has grown too long. Please click "New Chat" in the top-right to start a fresh session.'
      : error.friendlyMessage || 'Sorry, something went wrong in the AI Assistant. Please try again.';
    return res.status(statusCode).json({ status: 'error', reply: friendly, message: friendly });
  }
});

router.post('/confirm', async (req, res) => {
  const actionId = req.body?.actionId || req.body?.id || '';
  const approved = req.body?.approved === true || req.body?.confirmed === true || req.body?.approved === 'true';

  pruneExpiredActions();
  const pending = pendingActions.get(actionId);

  if (!pending) {
    return res.status(404).json({
      status: 'error',
      reply: 'That confirmation is no longer valid (it may have expired). Please ask me again to send the report.',
      message: 'That confirmation is no longer valid (it may have expired). Please ask me again to send the report.',
    });
  }

  // One-time use: remove before executing so it can never be sent twice.
  pendingActions.delete(actionId);

  if (!approved) {
    return res.status(200).json({
      status: 'cancelled',
      reply: "Okay, I won't send that email.",
      message: "Okay, I won't send that email.",
    });
  }

  try {
    await executeSendReportEmail(pending.payload);
    const reply = `Done — the report email was sent to ${pending.payload.to}.`;
    return res.status(200).json({ status: 'sent', reply, message: reply });
  } catch (error) {
    console.error('AI Agent: failed to send confirmed report email:', error);
    const code = error.code ? ` (${error.code})` : '';
    const reply = `Sorry, the report email could not be sent${code}. Please check the email address and try again.`;
    return res.status(502).json({ status: 'error', reply, message: reply });
  }
});

module.exports = router;
// Exported for unit tests / reuse without a database or NVIDIA call.
module.exports.validateSelectQuery = validateSelectQuery;
module.exports.normalizeRoute = normalizeRoute;
module.exports.pendingActions = pendingActions;
module.exports.safeSerializeToolResult = safeSerializeToolResult;
