const db = require('../db');
const { getRateForRange } = require('../Routes/ItemWise');

/**
 * Schools-only (residential) data for the aggregate comparison reports,
 * whose normal send-report queries are purchase-only and have no campus
 * split. Quantities come from dispatch1.SCHOOL; amounts are
 * quantity x the item's purchase rate for the period (the same
 * getRateForRange pricing used by ItemWise getItemMetrics).
 */

async function getSchoolsByItemPeriods(fdate1, tdate1, fdate2, tdate2) {
  const [rows] = await db.promise().query(
    `
    SELECT
      d.item AS item_name,
      c.category AS item_category,
      c.category AS category_name,
      COALESCE(SUM(CASE WHEN d.date BETWEEN ? AND ? THEN d.RMKSCHOOL ELSE 0 END), 0) AS period1_quantity,
      COALESCE(SUM(CASE WHEN d.date BETWEEN ? AND ? THEN d.RMKSCHOOL ELSE 0 END), 0) AS period2_quantity
    FROM dispatch1 d
    JOIN category c ON c.item = d.item
    WHERE ((d.date BETWEEN ? AND ?) OR (d.date BETWEEN ? AND ?)) AND d.deleted_at IS NULL
    GROUP BY d.item, c.category
    ORDER BY c.category, d.item
    `,
    [fdate1, tdate1, fdate2, tdate2, fdate1, tdate1, fdate2, tdate2]
  );

  return Promise.all(
    rows.map(async (row) => {
      const [rate1, rate2] = await Promise.all([
        getRateForRange(row.item_name, fdate1, tdate1),
        getRateForRange(row.item_name, fdate2, tdate2),
      ]);
      const q1 = Number(row.period1_quantity || 0);
      const q2 = Number(row.period2_quantity || 0);
      return {
        ...row,
        period1_quantity: q1,
        period1_amount: q1 * rate1,
        period2_quantity: q2,
        period2_amount: q2 * rate2,
        total_amount: q1 * rate1 + q2 * rate2,
      };
    })
  );
}

async function getSchoolsByItemMonths(from, to, months) {
  const [rows] = await db.promise().query(
    `
    SELECT
      d.item AS item_name,
      c.category AS item_category,
      c.category AS category_name,
      MONTH(d.date) AS month_num,
      COALESCE(SUM(d.RMKSCHOOL), 0) AS qty
    FROM dispatch1 d
    JOIN category c ON c.item = d.item
    WHERE d.date BETWEEN ? AND ? AND d.deleted_at IS NULL
    GROUP BY d.item, c.category, MONTH(d.date)
    ORDER BY c.category, d.item
    `,
    [from, to]
  );

  // One rate per item over the whole range, applied to every month.
  const items = [...new Set(rows.map((r) => r.item_name))];
  const rateByItem = new Map();
  await Promise.all(
    items.map(async (item) => {
      rateByItem.set(item, await getRateForRange(item, from, to));
    })
  );

  const monthNameByNum = (n) =>
    new Date(2000, n - 1, 1).toLocaleString('default', { month: 'long' });

  const byItem = new Map();
  for (const row of rows) {
    const key = `${row.item_category}||${row.item_name}`;
    if (!byItem.has(key)) {
      const base = {
        item_name: row.item_name,
        item_category: row.item_category,
        category_name: row.category_name,
      };
      for (const m of months) {
        base[`${m}_quantity`] = 0;
        base[`${m}_amount`] = 0;
      }
      byItem.set(key, base);
    }
    const monthName = monthNameByNum(Number(row.month_num));
    const qty = Number(row.qty || 0);
    const entry = byItem.get(key);
    if (monthName in entry) {
      entry[`${monthName}_quantity`] += qty;
      entry[`${monthName}_amount`] += qty * (rateByItem.get(row.item_name) || 0);
    }
  }
  return [...byItem.values()];
}

function rollupSchoolsByCategoryPeriods(itemRows) {
  const byCategory = new Map();
  for (const row of itemRows) {
    const category = row.category_name || row.item_category;
    if (!byCategory.has(category)) {
      byCategory.set(category, {
        category_name: category,
        period1_quantity: 0,
        period1_amount: 0,
        period2_quantity: 0,
        period2_amount: 0,
        total_amount: 0,
      });
    }
    const entry = byCategory.get(category);
    entry.period1_quantity += Number(row.period1_quantity || 0);
    entry.period1_amount += Number(row.period1_amount || 0);
    entry.period2_quantity += Number(row.period2_quantity || 0);
    entry.period2_amount += Number(row.period2_amount || 0);
    entry.total_amount += Number(row.total_amount || 0);
  }
  return [...byCategory.values()];
}

function rollupSchoolsByCategoryMonths(itemRows, months) {
  const byCategory = new Map();
  for (const row of itemRows) {
    const category = row.category_name || row.item_category;
    if (!byCategory.has(category)) {
      const base = { category_name: category };
      for (const m of months) {
        base[`${m}_quantity`] = 0;
        base[`${m}_amount`] = 0;
      }
      byCategory.set(category, base);
    }
    const entry = byCategory.get(category);
    for (const m of months) {
      entry[`${m}_quantity`] += Number(row[`${m}_quantity`] || 0);
      entry[`${m}_amount`] += Number(row[`${m}_amount`] || 0);
    }
  }
  return [...byCategory.values()];
}

module.exports = {
  getSchoolsByItemPeriods,
  getSchoolsByItemMonths,
  rollupSchoolsByCategoryPeriods,
  rollupSchoolsByCategoryMonths,
};
