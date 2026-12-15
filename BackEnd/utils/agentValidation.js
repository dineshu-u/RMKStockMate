// Validation helpers for the AI Agent route (Routes/Agent.js).
// Kept dependency-free so they can be unit-tested without a database.

const FORBIDDEN_SQL_WORDS = [
  'INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'TRUNCATE', 'REPLACE',
  'CREATE', 'GRANT', 'REVOKE', 'MERGE', 'CALL', 'EXEC', 'EXECUTE',
  'LOAD', 'OUTFILE', 'DUMPFILE', 'HANDLER', 'RENAME',
];

/**
 * Strictly validate a fallback SQL query from the AI model.
 * Only a single SELECT statement is allowed:
 *  - must start with SELECT (rejects INSERT/UPDATE/DELETE/DROP/...)
 *  - no multiple statements (any remaining ';' is rejected)
 *  - no forbidden keywords anywhere, no SQL comments
 * Returns { ok: true, sql } with a cleaned single trailing ';' removed,
 * or { ok: false, error } with a user/model-friendly reason.
 */
function validateSelectQuery(sql) {
  if (typeof sql !== 'string' || !sql.trim()) {
    return { ok: false, error: 'query_database requires a non-empty SQL query.' };
  }

  let cleaned = sql.trim();

  // Allow one trailing semicolon, then reject any other statement separator.
  if (cleaned.endsWith(';')) cleaned = cleaned.slice(0, -1).trim();
  if (cleaned.includes(';')) {
    return { ok: false, error: 'Only a single SELECT statement is allowed; multiple statements were rejected.' };
  }

  if (!/^SELECT\b/i.test(cleaned)) {
    return { ok: false, error: 'Only SELECT queries are allowed. INSERT, UPDATE, DELETE, DROP, ALTER and TRUNCATE are rejected.' };
  }

  if (cleaned.includes('--') || cleaned.includes('/*') || cleaned.includes('#')) {
    return { ok: false, error: 'SQL comments are not allowed in query_database.' };
  }

  const upper = cleaned.toUpperCase();
  for (const word of FORBIDDEN_SQL_WORDS) {
    if (new RegExp(`\\b${word}\\b`).test(upper)) {
      return { ok: false, error: `The keyword ${word} is not allowed; only plain SELECT queries are accepted.` };
    }
  }

  // INTO ... OUTFILE/DUMPFILE style exfiltration is covered above via
  // OUTFILE/DUMPFILE; also reject SELECT ... INTO (variable/file writes).
  if (/\bINTO\b/.test(upper)) {
    return { ok: false, error: 'SELECT ... INTO is not allowed; only plain SELECT queries are accepted.' };
  }

  return { ok: true, sql: cleaned };
}

function isValidDateString(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function daysBetween(from, to) {
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000) + 1;
}

// Frontend routes the assistant is allowed to open. Aliases used in
// conversation ("stocks", "stock", ...) map onto real dashboard routes.
const ROUTE_ALIASES = {
  '/dashboard/stocks': '/dashboard/stocks',
  '/dashboard/stock': '/dashboard/stocks',
  'stocks': '/dashboard/stocks',
  'stock': '/dashboard/stocks',
  '/dashboard/available': '/dashboard/available',
  '/dashboard/available-stock': '/dashboard/available',
  '/dashboard/availablestock': '/dashboard/available',
  '/dashboard': '/dashboard',
  '/dashboard/home': '/dashboard',
  '/dashboard/reports': '/dashboard/reports',
  '/dashboard/report': '/dashboard/reports',
  '/dashboard/reports/item-wise': '/dashboard/reports/item-wise',
  '/dashboard/reports/itemwise': '/dashboard/reports/item-wise',
  '/dashboard/reports/monthly': '/dashboard/reports/monthly',
  '/dashboard/reports/category-wise': '/dashboard/reports/category-wise',
  '/dashboard/reports/comparison': '/dashboard/reports/comparison',
  '/dashboard/reports/categorycomparison': '/dashboard/reports/categorycomparison',
  '/dashboard/attendance': '/dashboard/attendance',
  '/dashboard/attendance-report': '/dashboard/attendance-report',
  '/dashboard/purchase': '/dashboard/purchase',
  '/dashboard/dispatch': '/dashboard/dispatch',
  '/dashboard/add': '/dashboard/add',
  '/dashboard/vendors': '/dashboard/vendors',
  '/dashboard/addevents': '/dashboard/addevents',
  '/dashboard/eventlist': '/dashboard/eventlist',
  '/dashboard/events': '/dashboard/eventlist',
};

/**
 * Normalise a model-supplied navigation target to an allow-listed
 * frontend route, or return null when the route is not recognised.
 */
function normalizeRoute(input) {
  if (typeof input !== 'string' || !input.trim()) return null;
  let route = input.trim().toLowerCase();
  // Drop any query/hash the model may have appended.
  route = route.split(/[?#]/)[0];
  if (route.length > 1 && route.endsWith('/')) route = route.slice(0, -1);
  if (route && !route.startsWith('/') && !route.startsWith('dashboard')) {
    route = `/${route}`;
  }
  if (ROUTE_ALIASES[route]) return ROUTE_ALIASES[route];
  if (!route.startsWith('/')) {
    const withSlash = `/${route}`;
    if (ROUTE_ALIASES[withSlash]) return ROUTE_ALIASES[withSlash];
  }
  return null;
}

const VALID_ROUTES = [...new Set(Object.values(ROUTE_ALIASES))];

module.exports = {
  validateSelectQuery,
  isValidDateString,
  daysBetween,
  normalizeRoute,
  VALID_ROUTES,
};
