import React, { useMemo, useState } from "react";
import styled from "styled-components";
import { Link } from "react-router-dom";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { formatINR, formatINRShort, groupSmallSlices } from "../utils/dashboardFormat";

export { formatINR, formatINRShort, groupSmallSlices } from "../utils/dashboardFormat";

const CustomTooltipWrapper = styled.div`
  color: white;
  display: flex;
  text-align: center;
  background-color: #1e293b;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-width: 140px;
  /* Cap the box at the smaller of 260px / 90% of the chart so a long slice
     name can never push the tooltip past the right edge of the card. The
     matching wrapperStyle on <Tooltip> carries the same cap for the
     absolutely-positioned wrapper recharts places it in. */
  max-width: min(260px, 90%);
  padding: 10px 14px;
  border-radius: 8px;
  overflow: hidden;
  position: relative;
  z-index: 40;
  pointer-events: none;
  /* The box itself may wrap (title/value are separate lines now); the value
     line below stays nowrap so a ₹ amount never breaks mid-number. */
  white-space: normal;
  font-variant-numeric: tabular-nums;
`;

// Category name line: single line, ellipsised when very long rather than
// stretching the tooltip (white-space: nowrap is scoped to this element).
const TooltipTitle = styled.p`
  margin: 0 0 2px;
  font-size: 0.8rem;
  font-weight: 700;
  color: #ffffff;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const TooltipValue = styled.p`
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
`;

const ChartWrap = styled.div`
  position: relative;
  width: 100%;
`;

const CenterTotal = styled.div`
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
  /* Below the hover tooltip (z-index: 40) but above the SVG canvas. While a
     slice is hovered this readout swaps to that slice (see below), so the
     floating tooltip no longer collides with a static TOTAL label. */
  z-index: 1;
  font-variant-numeric: tabular-nums;

  .center-total-value {
    font-size: 1.05rem;
    font-weight: 800;
    color: #0f4c5c;
    line-height: 1.15;
    white-space: nowrap;
  }

  .center-total-label {
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #64748b;
  }

  /* Hovered-slice readout: long category names wrap inside the donut hole
     (word-boundary only) instead of spilling over the ring. */
  .center-category {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #64748b;
    line-height: 1.2;
    max-width: 132px;
    margin: 0 auto;
    overflow-wrap: break-word;
  }

  .center-share {
    font-size: 0.75rem;
    font-weight: 600;
    color: #64748b;
    line-height: 1.15;
  }
`;

const LegendList = styled.ul`
  list-style: none;
  margin: 10px 4px 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 14px;
  max-height: 96px;
  overflow-y: auto;
  font-variant-numeric: tabular-nums;
`;

const LegendItem = styled.li`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  color: #334155;
  white-space: nowrap;

  .legend-dot {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex-shrink: 0;
  }

  .legend-value {
    color: #64748b;
  }
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 340px;
  text-align: center;
`;

const KpiValue = styled.div`
  font-size: 2.5rem;
  font-weight: 800;
  line-height: 1.1;
  color: #0f4c5c;
  font-variant-numeric: tabular-nums;
`;

const KpiLabel = styled.p`
  margin: 0;
  font-size: 0.95rem;
  color: #64748b;
`;

const KpiLink = styled(Link)`
  margin-top: 6px;
  font-size: 0.9rem;
  font-weight: 600;
  color: #164863;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;

const COLORS = [
  "#9999FF", // Light Purple
  "#FF6666", // Bright Red
  "#66FF99", // Light Lime Green
  "#FFB300", // Golden Yellow
  "#FF80AA", // Light Pink
  "#66B2FF", // Sky Blue
  "#B266FF", // Violet
  "#FF6646", // Red
  "#FFB366", // Orange
  "#FF9933", // Dark Orange
  "#66CCCC", // Cyan
  "#FF66FF", // Pink
  "#66FF66", // Green
  "#FFCC66", // Light Orange
  "#80E6B3",
];

const OTHER_COLOR = "#94a3b8";

const RADIAN = Math.PI / 180;
// Only label slices that are large enough to carry text without colliding
// (sub-4% slices, including a small "Other", stay in the legend only).
const renderCustomizedLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
  if (!percent || percent < 0.04) return null;

  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);

  return (
    <text
      x={x}
      y={y}
      fill="white"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize="13"
      fontWeight="700"
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
};

export const CustomTooltip = ({ active, payload, total = 0 }) => {
  if (active && payload && payload.length) {
    return (
      <CustomTooltipWrapper>
        {payload.map((entry, index) => {
          const pct = total > 0 ? ((entry.value / total) * 100).toFixed(1) : '0.0';
          return (
            <React.Fragment key={`item-${index}`}>
              <TooltipTitle title={entry.name}>{entry.name}</TooltipTitle>
              <TooltipValue style={{ color: entry.payload?.fill || entry.fill || '#fff' }}>
                {`${formatINR(entry.value)} · ${pct}%`}
              </TooltipValue>
            </React.Fragment>
          );
        })}
      </CustomTooltipWrapper>
    );
  }
  return null;
};

const DashboardPieChart = ({ data = [], emptyLabel = 'No expenses recorded yet', showPurchaseLink = false }) => {
  const grouped = useMemo(() => groupSmallSlices(data), [data]);
  const total = useMemo(
    () => (data || []).reduce((acc, d) => acc + Number(d?.value || 0), 0),
    [data]
  );
  // Slice currently hovered (chart sector or legend row), if any. While set,
  // the donut centre shows that slice instead of the grand total, so the
  // floating tooltip never collides with a static TOTAL readout.
  const [activeIndex, setActiveIndex] = useState(null);
  const activeEntry = activeIndex != null ? grouped[activeIndex] || null : null;
  const activePct = activeEntry && total > 0 ? ((activeEntry.value / total) * 100).toFixed(1) : null;

  if (!grouped.length || total <= 0) {
    return (
      <EmptyState>
        <KpiValue>{formatINR(0)}</KpiValue>
        <KpiLabel>{emptyLabel}</KpiLabel>
        {showPurchaseLink && <KpiLink to="/dashboard/purchase">Record a purchase →</KpiLink>}
      </EmptyState>
    );
  }

  return (
    <>
      <ChartWrap>
        <ResponsiveContainer width="100%" height={270}>
          <PieChart onMouseLeave={() => setActiveIndex(null)}>
            <Pie
              data={grouped}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="58%"
              outerRadius="85%"
              paddingAngle={1}
              stroke="#ffffff"
              strokeWidth={1}
              labelLine={false}
              label={renderCustomizedLabel}
              animationBegin={0}
              animationDuration={200}
              onMouseEnter={(_, index) => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              {grouped.map((entry, index) => (
                <Cell
                  key={`cell-${entry.name}-${index}`}
                  fill={entry.isOther ? OTHER_COLOR : COLORS[index % COLORS.length]}
                  fillOpacity={activeIndex == null || activeIndex === index ? 1 : 0.45}
                />
              ))}
            </Pie>
            <Tooltip
              content={<CustomTooltip total={total} />}
              // Push the tooltip away from the hovered point so it clears the
              // donut hole / centre readout and the on-slice % labels.
              // allowEscapeViewBox=false is recharts' confinement: instead of
              // spilling past the chart/card edge (the old right-edge clip),
              // recharts flips/clamps the tooltip back inside the chart
              // bounds — the v2 equivalent of a Chart.js confine/outside
              // positioner. The 260px/90% max-width cap above bounds it too.
              offset={24}
              allowEscapeViewBox={false}
              isAnimationActive={false}
              wrapperStyle={{
                zIndex: 40,
                pointerEvents: 'none',
                maxWidth: 'min(260px, 90%)',
                whiteSpace: 'normal',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <CenterTotal aria-live="polite">
          {activeEntry ? (
            <>
              <div className="center-category">{activeEntry.name}</div>
              <div className="center-total-value">{formatINRShort(activeEntry.value)}</div>
              <div className="center-share">{activePct}%</div>
            </>
          ) : (
            <>
              <div className="center-total-value">{formatINRShort(total)}</div>
              <div className="center-total-label">Total</div>
            </>
          )}
        </CenterTotal>
      </ChartWrap>

      <LegendList>
        {grouped.map((entry, index) => {
          const pct = total > 0 ? ((entry.value / total) * 100).toFixed(1) : '0.0';
          return (
            <LegendItem
              key={`legend-${entry.name}-${index}`}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(null)}
              style={{
                opacity: activeIndex == null || activeIndex === index ? 1 : 0.45,
                fontWeight: activeIndex === index ? 700 : 400,
              }}
            >
              <span
                className="legend-dot"
                style={{ backgroundColor: entry.isOther ? OTHER_COLOR : COLORS[index % COLORS.length] }}
              />
              <span>{entry.name}</span>
              <span className="legend-value">
                {formatINR(entry.value)} ({pct}%)
              </span>
            </LegendItem>
          );
        })}
      </LegendList>
    </>
  );
};

export default DashboardPieChart;
