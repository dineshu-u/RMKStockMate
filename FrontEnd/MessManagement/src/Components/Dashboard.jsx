import React, { useState, useEffect, useRef } from 'react';
import ReactToPrint from 'react-to-print';
import './Dashboard.css';
import DashboardLineChart from './DashboardLineChart';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, PieChart, Pie, Cell } from 'recharts';
import { formatINRShort, sortWeeklyData } from '../utils/dashboardFormat';
import DashboardPieChart from './DashboardPieChart';
import dayjs from 'dayjs';
import { authFetchHeaders } from '../utils/auth';
import VendorExpiryModal from './VendorExpiryModal';
function DashBoard() {
    const [barGraphData, setBarGraphData] = useState([]);
    const [pieChartData, setPieChartData] = useState([]);
    const [lineChartData, setLineChartData] = useState([]);
    const [weeklyCategoryData, setWeeklyCategoryData] = useState([]);
    const [attendanceData, setAttendanceData] = useState(null);
    const allExpensesRef = useRef(null);
    const weeklyExpenseRef = useRef(null);
    // Weekly print charts only: Recharts' SVG surface defaults to
    // preserveAspectRatio="xMidYMid meet"; set it explicitly so CSS
    // scaling in print letterboxes proportionally (never stretched).
    const preserveMeetAspect = (node) => {
        node?.querySelectorAll('svg.recharts-surface')?.forEach((svg) => {
            svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        });
    };

    const weeklyTotal = Array.isArray(lineChartData)
        ? lineChartData.reduce((sum, row) => sum + Number(row?.count ?? 0), 0)
        : 0;
    // Print All Expenses only: headline total for the Total Expense card
    // (this month — the same dataset as the by-category donut below).
    const monthlyTotal = Array.isArray(pieChartData)
        ? pieChartData.reduce((sum, d) => sum + Number(d?.value ?? 0), 0)
        : 0;
    const DONUT_COLORS = [
        '#0f4c6c', // Deep Navy
        '#15803d', // Dark Forest Green
        '#b91c1c', // Deep Crimson
        '#b45309', // Dark Amber / Ochre
        '#6d28d9', // Deep Royal Purple
        '#0e7490', // Dark Teal
        '#be123c', // Deep Rose
        '#4338ca', // Deep Indigo
        '#4d7c0f', // Dark Olive
        '#374151', // Charcoal Slate (good for "Other")
    ];
    const renderPrintDonut = (data, emptyLabel, { groupSmall = false } = {}) => {
        const list = Array.isArray(data)
            ? data.filter((d) => Number(d?.value) > 0).sort((a, b) => Number(b.value) - Number(a.value))
            : [];
        const total = list.reduce((sum, d) => sum + Number(d?.value || 0), 0);
        if (list.length === 0 || total === 0) {
            return (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: '2rem', fontWeight: 800, color: '#164863', lineHeight: 1.1 }}>₹0.00</div>
                    <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: 8 }}>{emptyLabel}</div>
                </div>
            );
        }
        const OTHER_COLOR = '#374151';
        let pieData = list;
        const groupedNames = new Set();
        if (groupSmall && list.length > 5) {
            const top = [];
            let otherSum = 0;
            list.forEach((item, idx) => {
                const pct = Number(item.value) / total;
                if (idx < 5 && pct >= 0.04) {
                    top.push(item);
                } else {
                    otherSum += Number(item.value);
                    groupedNames.add(item.name);
                }
            });
            if (otherSum > 0) {
                pieData = [...top, { name: 'Other', value: otherSum, isOther: true }];
            }
        }
        return (
            <>
                <div style={{ position: 'relative', width: 200, height: 200, margin: '0 auto' }}>
                    <PieChart width={200} height={200}>
                        <Pie
                            data={pieData}
                            dataKey="value"
                            nameKey="name"
                            cx={100}
                            cy={100}
                            innerRadius={52}
                            outerRadius={86}
                            paddingAngle={2}
                            isAnimationActive={false}
                            labelLine={false}
                            label={({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
                                if (!percent || percent < 0.04) return null;
                                const RADIAN = Math.PI / 180;
                                const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                                const x = cx + radius * Math.cos(-midAngle * RADIAN);
                                const y = cy + radius * Math.sin(-midAngle * RADIAN);
                                return (
                                    <text x={x} y={y} fill="#ffffff" textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={700}>
                                        {`${Math.round(percent * 100)}%`}
                                    </text>
                                );
                            }}
                        >
                            {pieData.map((entry, i) => (
                                <Cell key={i} fill={entry.isOther ? OTHER_COLOR : DONUT_COLORS[i % DONUT_COLORS.length]} />
                            ))}
                        </Pie>
                    </PieChart>
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                        <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>TOTAL</span>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: '#164863' }}>₹{total.toLocaleString('en-IN')}</span>
                    </div>
                </div>
                <div style={{ width: '100%', fontSize: groupSmall ? '9.5px' : '10.5px', lineHeight: 1.35, marginTop: 4 }}>
                    {list.map((c, i) => {
                        const isGrouped = groupedNames.has(c.name);
                        const swatch = isGrouped ? OTHER_COLOR : DONUT_COLORS[i % DONUT_COLORS.length];
                        const pct = ((Number(c.value) / total) * 100).toFixed(1);
                        return (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, color: isGrouped ? '#475569' : '#0f172a' }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                                    <span style={{ width: 8, height: 8, borderRadius: 2, background: swatch, display: 'inline-block', flexShrink: 0 }} />
                                    <span>{c.name}{isGrouped ? ' (Other)' : ''}</span>
                                </span>
                                <strong style={{ whiteSpace: 'nowrap' }}>₹{Number(c.value).toLocaleString('en-IN')} ({pct}%)</strong>
                            </div>
                        );
                    })}
                </div>
            </>
        );
    };

    const printTimestamp = dayjs().format('DD-MM-YYYY hh:mm A');




    useEffect(() => {

        fetch(`${import.meta.env.VITE_RMK_MESS_URL}/graph/category-amount-today`, { headers: authFetchHeaders() })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json();
            })
            .then(data => setBarGraphData(data))
            .catch(error => console.error('Error fetching line chart data:', error));
    }, []);

    useEffect(() => {
        fetch(`${import.meta.env.VITE_RMK_MESS_URL}/graph/category-amount-current-month`, { headers: authFetchHeaders() })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json();
            })
            .then(data => setPieChartData(data))
            .catch(error => console.error('Error fetching line chart data:', error));
    }, []);

    useEffect(() => {
        fetch(`${import.meta.env.VITE_RMK_MESS_URL}/graph/last-7-days`, { headers: authFetchHeaders() })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json();
            })
            .then(data => setLineChartData(data))
            .catch(error => console.error('Error fetching line chart data:', error));
    }, []);

    useEffect(() => {
        fetch(`${import.meta.env.VITE_RMK_MESS_URL}/graph/category-amount-last-7-days`, { headers: authFetchHeaders() })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json();
            })
            .then(data => setWeeklyCategoryData(data))
            .catch(error => console.error('Error fetching weekly category data:', error));
    }, []);


    useEffect(() => {
        fetch(`${import.meta.env.VITE_RMK_MESS_URL}/attendance/report/daily?date=${dayjs().format('YYYY-MM-DD')}`, { headers: authFetchHeaders() })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json();
            })
            .then(data => setAttendanceData(data))
            .catch(error => console.error('Error fetching attendance summary:', error));
    }, []);

    return (
        <div>
            <VendorExpiryModal />
            <div className="no-print" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                <ReactToPrint
                    trigger={() => (
                        <button type="button" className="dashboard-print-btn">
                            Print All Expenses
                        </button>
                    )}
                    content={() => allExpensesRef.current}
                    pageStyle="@page { size: landscape; margin: 8mm; }"
                />
                <ReactToPrint
                    trigger={() => (
                        <button type="button" className="dashboard-print-btn dashboard-print-btn-weekly">
                            Print Weekly Expense
                        </button>
                    )}
                    content={() => weeklyExpenseRef.current}
                    pageStyle="@page { size: landscape; margin: 8mm; }"
                />
            </div>
            <div ref={allExpensesRef} className="grid-container dashboard-print-area print-all-expenses-report">
                <div className="dashboard-print-only all-exp-header" style={{ textAlign: 'center', marginBottom: 16 }}>
                    <h2 style={{ margin: 0, color: '#0f4c6c' }}>R.M.K. Group of Institutions</h2>
                    <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
                        Food Management System — All Expenses Report
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Generated: {printTimestamp}</div>
                </div>
                <div className='home-grid-db'>
                    {/* Print-only Total Expense quadrant (hidden on screen) */}
                    <GridItem title="Total Expense" className="dashboard-print-only all-exp-card-total">
                        <div className="dashboard-print-only" style={{ width: '100%', textAlign: 'center' }}>
                            <div className="dashboard-print-only all-exp-print-heading">Total Expense</div>
                            <div className="all-exp-total-amount">₹{monthlyTotal.toLocaleString('en-IN')}</div>
                            <div className="all-exp-total-subtitle">
                                {monthlyTotal === 0 ? 'No expenses recorded this month' : 'This Month Total'}
                            </div>
                        </div>
                    </GridItem>
                    <GridItem title="Today's Expense" className="no-print">
                        <div className="no-print" style={{ width: '100%' }}>
                            <DashboardPieChart data={barGraphData} emptyLabel="No expenses recorded today" showPurchaseLink />
                        </div>
                        <div className="dashboard-print-only" style={{ width: '100%' }}>
                            {renderPrintDonut(barGraphData, 'No expenses recorded today')}
                        </div>
                    </GridItem>
                    <GridItem title="Monthly Expense" className="all-exp-card-category">
                        <div className="no-print" style={{ width: '100%' }}>
                            <DashboardPieChart data={pieChartData} emptyLabel="No expenses recorded this month" showPurchaseLink />
                        </div>
                        <div className="dashboard-print-only all-exp-category-body" style={{ width: '100%' }}>
                            <div className="dashboard-print-only all-exp-print-heading">Expense by Category</div>
                            <div ref={preserveMeetAspect} className="all-exp-donut-wrap">
                                {renderPrintDonut(pieChartData, 'No expenses recorded this month', { groupSmall: true })}
                            </div>
                        </div>
                    </GridItem>
                    <GridItem title="Week's Expense" className="all-exp-card-week">
                        <div ref={preserveMeetAspect} className="all-exp-trend-wrap" style={{ width: '100%' }}>
                            <div className="dashboard-print-only all-exp-print-heading">Expense Trend</div>
                            <DashboardLineChart data={lineChartData} />
                        </div>
                            <div className="dashboard-print-only weekly-summary-table all-exp-table-wrap" style={{ marginTop: 10 }}>
                                <div className="dashboard-print-only all-exp-print-heading">Expense Table</div>
                                <table className="all-exp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
                                    <thead>
                                        <tr style={{ background: '#0f4c6c', color: '#ffffff' }}>
                                            <th style={{ padding: '3px 6px', border: '1px solid #cbd5e1', textAlign: 'left' }}>Date</th>
                                            <th style={{ padding: '3px 6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount (INR)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(Array.isArray(lineChartData) ? lineChartData : []).map((row, idx) => (
                                            <tr key={idx}>
                                                <td style={{ padding: '3px 6px', border: '1px solid #cbd5e1' }}>{row.date || '-'}</td>
                                                <td style={{ padding: '3px 6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                                                    ₹{Number(row?.count ?? 0).toLocaleString('en-IN')}
                                                </td>
                                            </tr>
                                        ))}
                                        <tr style={{ background: '#f1f5f9', fontWeight: 700 }}>
                                            <td style={{ padding: '3px 6px', border: '1px solid #cbd5e1' }}>7-Day Total</td>
                                            <td style={{ padding: '3px 6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                                                ₹{weeklyTotal.toLocaleString('en-IN')}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                    </GridItem>
                </div>
            </div>

            {/* Dedicated standalone Print Weekly Expense container (never nested inside Print All Expenses) */}
            <div style={{ display: 'none' }}>
                <div ref={weeklyExpenseRef} className="weekly-print-area print-weekly-report" style={{ width: '100%', padding: '12px' }}>
                    <div className="weekly-print-header" style={{ textAlign: 'center', marginBottom: 12 }}>
                        <h2 style={{ margin: 0, color: '#0f4c6c' }}>R.M.K. Group of Institutions</h2>
                        <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
                            Food Management System — Weekly Expense Report
                        </div>
                        <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Generated: {printTimestamp}</div>
                    </div>
                    <div className="weekly-print-grid">
                        <div className="weekly-print-card weekly-print-card-total" style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start' }}>
                            <div style={{ fontWeight: 700, color: '#0f4c6c', fontSize: '1rem', marginBottom: 6 }}>Weekly Total</div>
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                                <div className="weekly-print-total-amount" style={{ fontSize: '2rem', fontWeight: 800, color: '#164863' }}>
                                    ₹{weeklyTotal.toLocaleString('en-IN')}
                                </div>
                                <div className="weekly-print-total-subtitle" style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 6 }}>
                                    {weeklyTotal === 0 ? 'No expenses recorded in the last 7 days' : 'Last 7 Days Total'}
                                </div>
                            </div>
                        </div>
                        <div ref={preserveMeetAspect} className="weekly-print-card weekly-print-card-category" style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start' }}>
                            <div style={{ fontWeight: 700, color: '#0f4c6c', fontSize: '1rem', marginBottom: 6 }}>Weekly Expense by Category</div>
                            {weeklyCategoryData.length === 0 ? (
                                <div style={{ color: '#64748b', fontSize: '0.85rem', marginTop: 40 }}>No expenses recorded in the last 7 days</div>
                            ) : (
                                <>
                                    <div className="weekly-print-pie" style={{ position: 'relative', width: 200, height: 200 }}>
                                        <PieChart width={200} height={200}>
                                            <Pie
                                                data={weeklyCategoryData}
                                                dataKey="value"
                                                nameKey="name"
                                                cx={100}
                                                cy={100}
                                                innerRadius={52}
                                                outerRadius={86}
                                                paddingAngle={2}
                                                isAnimationActive={false}
                                                labelLine={false}
                                                label={({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
                                                    if (!percent || percent < 0.04) return null;
                                                    const RADIAN = Math.PI / 180;
                                                    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                                                    const x = cx + radius * Math.cos(-midAngle * RADIAN);
                                                    const y = cy + radius * Math.sin(-midAngle * RADIAN);
                                                    return (
                                                        <text
                                                            x={x}
                                                            y={y}
                                                            fill="#ffffff"
                                                            textAnchor="middle"
                                                            dominantBaseline="central"
                                                            fontSize={10}
                                                            fontWeight={700}
                                                        >
                                                            {`${Math.round(percent * 100)}%`}
                                                        </text>
                                                    );
                                                }}
                                            >
                                                {weeklyCategoryData.map((_, i) => (
                                                    <Cell
                                                        key={i}
                                                        fill={DONUT_COLORS[i % DONUT_COLORS.length]}
                                                    />
                                                ))}
                                            </Pie>
                                        </PieChart>
                                        <div className="weekly-print-pie-center" style={{
                                            position: 'absolute',
                                            inset: 0,
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            pointerEvents: 'none',
                                        }}>
                                            <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>TOTAL</span>
                                            <span style={{ fontSize: '13px', fontWeight: 800, color: '#164863' }}>₹{weeklyTotal.toLocaleString('en-IN')}</span>
                                        </div>
                                    </div>
                                    <div className="weekly-print-legend" style={{ width: '100%', fontSize: '10.5px', lineHeight: 1.45, marginTop: 4 }}>
                                        {weeklyCategoryData.map((c, i) => {
                                            const pct = weeklyTotal > 0 ? ((Number(c.value) / weeklyTotal) * 100).toFixed(1) : '0.0';
                                            return (
                                                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                                    <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                        <span style={{ width: 8, height: 8, borderRadius: 2, background: DONUT_COLORS[i % DONUT_COLORS.length], display: 'inline-block' }} />
                                                        {c.name}
                                                    </span>
                                                    <strong style={{ whiteSpace: 'nowrap' }}>₹{Number(c.value).toLocaleString('en-IN')} ({pct}%)</strong>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </>
                            )}
                        </div>
                        <div ref={preserveMeetAspect} className="weekly-print-card weekly-print-card-line" style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start' }}>
                            <div style={{ fontWeight: 700, color: '#0f4c6c', fontSize: '1rem', marginBottom: 6 }}>Week's Expense</div>
                            <LineChart
                                width={300}
                                height={200}
                                data={sortWeeklyData(lineChartData)}
                                margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                            >
                                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                                <YAxis width={50} tick={{ fontSize: 10 }} tickFormatter={(v) => formatINRShort(v)} />
                                {/* No <Legend>: single-series chart (card title
                                    already says "Week's Expense") and the cloned
                                    legend icon renders giant in print. */}
                                <Line
                                    type="monotone"
                                    name="Expense"
                                    dataKey="count"
                                    stroke="#164863"
                                    strokeWidth={2}
                                    isAnimationActive={false}
                                />
                            </LineChart>
                        </div>
                        <div className="weekly-print-card weekly-print-card-table" style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start' }}>
                            <div style={{ fontWeight: 700, color: '#0f4c6c', fontSize: '1rem', marginBottom: 6 }}>7-Day Expense Table</div>
                            <div className="weekly-print-table-wrap">
                    <table className="weekly-print-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                        <thead>
                            <tr style={{ background: '#0f4c6c', color: '#ffffff' }}>
                                <th style={{ padding: '5px 10px', border: '1px solid #cbd5e1', textAlign: 'left' }}>Date</th>
                                <th style={{ padding: '5px 10px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount (INR)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(Array.isArray(lineChartData) ? lineChartData : []).map((row, idx) => (
                                <tr key={idx}>
                                    <td style={{ padding: '4px 10px', border: '1px solid #cbd5e1' }}>{row.date || '-'}</td>
                                    <td style={{ padding: '4px 10px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                                        ₹{Number(row?.count ?? 0).toLocaleString('en-IN')}
                                    </td>
                                </tr>
                            ))}
                            <tr style={{ background: '#f1f5f9', fontWeight: 700 }}>
                                <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1' }}>7-Day Total</td>
                                <td style={{ padding: '5px 10px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                                    ₹{weeklyTotal.toLocaleString('en-IN')}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            {attendanceData && (
                <div style={{
                    background: '#ffffff',
                    border: `1px solid #e2e8f0`,
                    borderLeft: `6px solid ${attendanceData.complete ? '#059669' : '#f59e0b'}`,
                    borderRadius: 10,
                    padding: '14px 22px',
                    marginTop: 18,
                    boxShadow: '0 3px 10px rgba(0, 0, 0, 0.06)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <h3 style={{ margin: 0, color: '#164863' }}>
                            Today's Attendance ({attendanceData.date})
                        </h3>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#164863', fontVariantNumeric: 'tabular-nums' }}>
                                {attendanceData.grandTotal.toLocaleString('en-IN')}
                            </div>
                            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: attendanceData.complete ? '#059669' : '#b45309' }}>
                                {attendanceData.recordedPairs === 0
                                    ? 'Not recorded yet'
                                    : attendanceData.complete
                                        ? 'Total headcount across all institutions'
                                        : `Incomplete - ${attendanceData.recordedPairs} of ${attendanceData.institutions.reduce((a, i) => a + i.categories.length, 0)} entries recorded (not final)`}
                            </div>
                        </div>
                    </div>
                    {attendanceData.recordedPairs > 0 && (
                        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 10 }}>
                            {attendanceData.categoryTotals.map(cat => (
                                <div key={cat.id} style={{
                                    background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8,
                                    padding: '6px 14px', minWidth: 100, textAlign: 'center'
                                }}>
                                    <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                                        {cat.name}
                                    </div>
                                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#164863', fontVariantNumeric: 'tabular-nums' }}>
                                        {cat.total.toLocaleString('en-IN')}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function GridItem({ title, action, children, className = '' }) {
    return (
        <div className={className ? `grid-item-db ${className}` : 'grid-item-db'}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, width: '100%', flexWrap: 'wrap' }}>
                <h3 className="grid-item-db-title">{title}</h3>
                {action}
            </div>
            {children}
        </div>
    );
}

export default DashBoard;
