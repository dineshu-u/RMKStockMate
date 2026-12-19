// Shared formatting / shaping helpers for the Dashboard expense charts.
// Kept pure (no React) so both charts and unit tests use the same logic.

/** ₹ amount with Indian digit grouping and exactly 2 decimals: ₹2,41,62,265.00 */
export function formatINR(val) {
  const n = Number(val || 0);
  return `₹${(Number.isFinite(n) ? n : 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const trim2 = (n) => parseFloat(Number(n).toFixed(2)).toString();

/** Compact ₹ label for axes / donut centre: ₹45.5k-style values in Lakh/Crore. */
export function formatINRShort(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return formatINR(0);
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${trim2(n / 1e7)} Cr`;
  if (abs >= 1e5) return `₹${trim2(n / 1e5)} L`;
  return formatINR(n).replace(/\.00$/, '');
}

/** Slices below this share of the total are merged into a single "Other". */
export const OTHER_THRESHOLD = 0.04;

/**
 * Clean + sort chart rows descending, then fold every slice under
 * `threshold` (default 4%) into one trailing { name: 'Other', isOther: true }
 * slice so tiny 2–3% labels never have to be drawn on the chart.
 * If every slice is small (degenerate), rows are returned ungrouped.
 */
export function groupSmallSlices(data = [], threshold = OTHER_THRESHOLD) {
  const clean = (data || [])
    .map((d) => ({ name: d?.name ?? '', value: Number(d?.value || 0) }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  const total = clean.reduce((acc, d) => acc + d.value, 0);
  if (!total) return clean;

  const big = clean.filter((d) => d.value / total >= threshold);
  const small = clean.filter((d) => d.value / total < threshold);
  if (!small.length || !big.length) return clean;

  const otherValue = Number(small.reduce((acc, d) => acc + d.value, 0).toFixed(2));
  return [...big, { name: 'Other', value: otherValue, isOther: true }];
}

/**
 * Order Week's Expense points oldest → newest (left → right).
 * Full YYYY-MM-DD dates sort lexically. Day-of-month-only rows (the
 * /graph/last-7-days shape) are a consecutive 7-day window: if the majority
 * of adjacent pairs descend, the window arrives reversed (newest first) and
 * is flipped — which also handles the month-boundary wrap (31 → 1) correctly.
 */
export function sortWeeklyData(data = []) {
  const arr = [...(data || [])];
  if (arr.length < 2) return arr;

  const hasFullDate = arr.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d?.date || '')));
  if (hasFullDate) return arr.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const dayOf = (d) => parseInt(String(d?.date || ''), 10);
  let descents = 0;
  let ascents = 0;
  for (let i = 1; i < arr.length; i += 1) {
    if (dayOf(arr[i]) < dayOf(arr[i - 1])) descents += 1;
    else if (dayOf(arr[i]) > dayOf(arr[i - 1])) ascents += 1;
  }
  return descents > ascents ? arr.reverse() : arr;
}
