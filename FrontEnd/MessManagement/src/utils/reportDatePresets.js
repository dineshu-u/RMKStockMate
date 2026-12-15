import dayjs from 'dayjs';

/**
 * One-click date presets for comparison reports.
 *
 * Period 1 is always the older period and Period 2 the newer one, so the
 * report's "Period 2 - Period 1" difference reads naturally.
 *
 * @param {dayjs.Dayjs} [now] reference date (defaults to today)
 * @returns {{fromDate1: object, toDate1: object, fromDate2: object, toDate2: object}}
 */
export const thisMonthVsLastMonth = (now = dayjs()) => {
  const reference = dayjs(now);
  const lastMonth = reference.subtract(1, 'month');
  return {
    // Period 1: the whole of last month.
    fromDate1: lastMonth.startOf('month'),
    toDate1: lastMonth.endOf('month'),
    // Period 2: this month, up to today.
    fromDate2: reference.startOf('month'),
    toDate2: reference,
  };
};

export const last7DaysVsPrevious7Days = (now = dayjs()) => {
  const reference = dayjs(now).startOf('day');
  return {
    // Period 1: the 7 days before the most recent 7 days.
    fromDate1: reference.subtract(13, 'day'),
    toDate1: reference.subtract(7, 'day'),
    // Period 2: the most recent 7 days, including today.
    fromDate2: reference.subtract(6, 'day'),
    toDate2: reference,
  };
};
