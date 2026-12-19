import React, { useMemo } from "react";
import styled from "styled-components";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { formatINR, formatINRShort, sortWeeklyData } from "../utils/dashboardFormat";

export { sortWeeklyData } from "../utils/dashboardFormat";

const CustomTooltipWrapper = styled.div`
  color: #ffffff;
  display: flex;
  text-align: center;
  background-color: #1e293b;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-width: 120px;
  padding: 10px 14px;
  border-radius: 8px;
  overflow: hidden;
  pointer-events: none;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`;

// Date/day heading above the value: light slate so it stays readable on
// the dark tooltip background.
const TooltipLabel = styled.p`
  margin: 0 0 2px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #cbd5e1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`;

// Crisp white semibold value. Deliberately NOT entry.color — that is the
// line stroke (#164863 dark teal), which was nearly invisible on #1e293b.
const TooltipValue = styled.p`
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: #ffffff;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`;

export const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <CustomTooltipWrapper>
        {label != null && label !== '' && <TooltipLabel>{label}</TooltipLabel>}
        {payload.map((entry, index) => (
          <TooltipValue key={`item-${index}`}>
            {formatINR(entry.value)}
          </TooltipValue>
        ))}
      </CustomTooltipWrapper>
    );
  }
  return null;
};

export default function DashboardLineChart({ data = [] }) {
  // Oldest → newest, left → right (backend formerly sent newest first).
  const sortedData = useMemo(() => sortWeeklyData(data), [data]);

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart
        data={sortedData}
        // Positive left margin + explicit axis width: Y labels are never clipped.
        margin={{ top: 16, right: 16, left: 12, bottom: 4 }}
      >
        <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 13, fontVariantNumeric: "tabular-nums" }}
          interval="preserveStartEnd"
        />
        <YAxis
          width={64}
          tick={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}
          tickFormatter={(v) => formatINRShort(v)}
        />
        <Tooltip content={<CustomTooltip />} />
        <Legend wrapperStyle={{ fontSize: "13px" }} />
        <Line
          type="monotone"
          name="Expense"
          dataKey="count"
          stroke="#164863"
          strokeWidth={2}
          activeDot={{ r: 8 }}
          animationBegin={0}
          animationDuration={1400}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
