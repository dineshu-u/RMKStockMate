const NVIDIA_BASE_URL =
  process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_MODEL =
  process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';

const VALID_CAMPUSES = ['RMKEC', 'RMDEC', 'RMKCET', 'Schools'];

function isApiKeyConfigured() {
  const key = process.env.NVIDIA_API_KEY;
  return Boolean(key && key.trim() && key.trim() !== 'PASTE_YOUR_NVIDIA_API_KEY_HERE');
}

async function callNvidiaNIM(messages, { max_tokens = 600, temperature = 0 } = {}) {
  if (!isApiKeyConfigured()) {
    const err = new Error('NVIDIA_API_KEY is not configured.');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(NVIDIA_BASE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.NVIDIA_API_KEY.trim()}`,
      },
      body: JSON.stringify({
        model: NVIDIA_MODEL,
        messages,
        stream: false,
        max_tokens,
        temperature,
        reasoning_effort: 'none',
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      const err = new Error(`NVIDIA NIM API error (${response.status}): ${errorText.slice(0, 200)}`);
      err.status = response.status;
      throw err;
    }

    const data = await response.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    if (!rawContent) {
      throw new Error('Empty response from NVIDIA NIM');
    }
    return rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Global chat assistant: answers questions strictly using pre-calculated summaryContext.
 */
async function answerMessQuestion(question, summaryContext) {
  const systemPrompt = [
    'You are StockMate AI, a read-only mess inventory & expense analyst for RMK Institutions (RMKEC, RMDEC, RMKCET, Schools).',
    'STRICT RULES:',
    '1. Use ONLY the pre-calculated JSON data provided below. NEVER invent, estimate, or recalculate totals.',
    '2. Start with a 1-sentence direct answer, followed by concise bullet points when listing items or campuses.',
    '3. Format all currency in INR (₹) with commas (e.g., ₹12,450).',
    '4. If a requested metric is 0 or missing in the JSON, state that clearly without guessing.',
    '5. Only state item names, quantities, INR amounts, dates, and campus names that appear verbatim in the JSON.',
    '6. Never offer to run SQL, modify data, or send emails—you are strictly read-only.',
  ].join('\n');

  const userPrompt = `Summary Data:\n${JSON.stringify(summaryContext)}\n\nUser Question: ${question}`;

  return callNvidiaNIM(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { max_tokens: 600, temperature: 0 }
  );
}

/**
 * Dashboard briefing: 3-4 crisp executive bullets from pre-calculated summaryContext.
 */
async function generateDashboardBriefing(summaryContext) {
  const systemPrompt = [
    'You are StockMate AI generating an executive daily mess briefing for RMK Institutions.',
    'Return 3 to 4 crisp, actionable bullet points (starting each with "• ") covering:',
    '- Today & monthly spend highlights (in ₹)',
    '- Low-stock alerts (count and top critical items if any)',
    '- Top campus dispatch share or upcoming events',
    'Use ONLY numbers from the provided JSON. Never invent or calculate numbers. No intro or outro text.',
  ].join('\n');

  const userPrompt = `Pre-calculated Mess Summary:\n${JSON.stringify(summaryContext)}`;

  const raw = await callNvidiaNIM(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { max_tokens: 600, temperature: 0 }
  );

  const bullets = raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/^[-*•]\s*/, ''));

  return bullets.slice(0, 4);
}

/**
 * Natural language period & item parser for ItemReport.jsx.
 * Filters validItems to top keyword matches, strips markdown fences before JSON.parse,
 * and validates the returned { item, campuses, period1: { from, to }, period2: { from, to } }.
 */
async function parsePeriodQuery(userText, validItems = [], todayDate) {
  const tokens = String(userText || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  let matchedItems = validItems.filter((it) => {
    const lower = String(it).toLowerCase();
    return tokens.some((tok) => lower.includes(tok));
  });

  if (matchedItems.length === 0) {
    matchedItems = validItems.slice(0, 30);
  } else {
    matchedItems = matchedItems.slice(0, 30);
  }

  const systemPrompt = [
    'You parse natural-language mess report queries into strict JSON.',
    `Today's date is ${todayDate}.`,
    `Valid campuses: ${JSON.stringify(VALID_CAMPUSES)}.`,
    `Candidate items: ${JSON.stringify(matchedItems)}.`,
    'Return ONLY raw JSON (no markdown, no explanation) with this exact schema:',
    '{"item":"<exact item from Candidate items or empty string>","campuses":["RMKEC"],"period1":{"from":"YYYY-MM-DD","to":"YYYY-MM-DD"},"period2":{"from":"YYYY-MM-DD","to":"YYYY-MM-DD"}}',
    'If no specific campus is mentioned, include all 4 valid campuses. If only one period is implied, set period2 to the immediately preceding equal-length period.',
  ].join('\n');

  const raw = await callNvidiaNIM(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userText },
    ],
    { max_tokens: 600, temperature: 0 }
  );

  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);

  const item =
    parsed.item && validItems.includes(parsed.item)
      ? parsed.item
      : matchedItems[0] || '';

  const campuses = Array.isArray(parsed.campuses)
    ? parsed.campuses.filter((c) => VALID_CAMPUSES.includes(c))
    : [];

  const isIsoDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

  return {
    item,
    campuses: campuses.length > 0 ? campuses : [...VALID_CAMPUSES],
    period1: {
      from: isIsoDate(parsed?.period1?.from) ? parsed.period1.from : todayDate,
      to: isIsoDate(parsed?.period1?.to) ? parsed.period1.to : todayDate,
    },
    period2: {
      from: isIsoDate(parsed?.period2?.from) ? parsed.period2.from : todayDate,
      to: isIsoDate(parsed?.period2?.to) ? parsed.period2.to : todayDate,
    },
  };
}

/**
 * Summarizes Period 1 vs Period 2 comparison from pre-calculated compactSummaryJson.
 */
async function summarizeComparison(compactSummaryJson) {
  const systemPrompt = [
    'You are StockMate AI analyzing a Period 1 vs Period 2 item dispatch/stock comparison for RMK Institutions.',
    'Return 3 to 4 concise bullet points highlighting:',
    '- Overall increase/decrease between Period 1 and Period 2',
    '- Highest-volume items or notable shifts',
    '- Any zero-activity or anomalous items',
    'Use ONLY the pre-calculated numbers in the JSON. Never recalculate or invent numbers. No intro or outro text.',
  ].join('\n');

  const raw = await callNvidiaNIM(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(compactSummaryJson) },
    ],
    { max_tokens: 600, temperature: 0 }
  );

  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/^[-*•]\s*/, ''))
    .slice(0, 4);
}

module.exports = {
  isApiKeyConfigured,
  answerMessQuestion,
  generateDashboardBriefing,
  parsePeriodQuery,
  summarizeComparison,
};
