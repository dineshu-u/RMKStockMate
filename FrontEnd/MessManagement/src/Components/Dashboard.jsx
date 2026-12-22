import React, { useState, useEffect, useRef } from 'react';
import ReactToPrint from 'react-to-print';
import './Dashboard.css';
import DashboardLineChart from './DashboardLineChart';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import { formatINRShort, sortWeeklyData } from '../utils/dashboardFormat';
import DashboardPieChart from './DashboardPieChart';
import dayjs from 'dayjs';
import { authFetchHeaders } from '../utils/auth';
import VendorExpiryModal from './VendorExpiryModal';
function DashBoard() {
    const [barGraphData, setBarGraphData] = useState([]);
    const [pieChartData, setPieChartData] = useState([]);
    const [lineChartData, setLineChartData] = useState([]);
    const [attendanceData, setAttendanceData] = useState(null);
    const allExpensesRef = useRef(null);
    const weeklyExpenseRef = useRef(null);

    const weeklyTotal = Array.isArray(lineChartData)
        ? lineChartData.reduce((sum, row) => sum + Number(row?.count ?? 0), 0)
        : 0;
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
                    pageStyle="@page { size: landscape; margin: 10mm; }"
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
            <div ref={allExpensesRef} className="grid-container dashboard-print-area">
                <div className="dashboard-print-only" style={{ textAlign: 'center', marginBottom: 16 }}>
                    <h2 style={{ margin: 0, color: '#0f4c6c' }}>R.M.K. Group of Institutions</h2>
                    <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
                        Food Management System — Expense Dashboard Summary
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Generated: {printTimestamp}</div>
                </div>
                <div className='home-grid-db'>
                    <GridItem title="Today's Expense">
                        <DashboardPieChart data={barGraphData} emptyLabel="No expenses recorded today" showPurchaseLink />
                    </GridItem>
                    <GridItem title="Monthly Expense">
                        <DashboardPieChart data={pieChartData} emptyLabel="No expenses recorded this month" showPurchaseLink />
                    </GridItem>
                    <GridItem title="Week's Expense">
                        <div ref={weeklyExpenseRef} className="weekly-print-area" style={{ width: '100%' }}>
                            <div className="dashboard-print-only weekly-only-header" style={{ textAlign: 'center', marginBottom: 10 }}>
                                <h2 style={{ margin: 0, color: '#0f4c6c' }}>R.M.K. Group of Institutions</h2>
                                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#334155' }}>
                                    Food Management System — Weekly Expense Report
                                </div>
                                <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Generated: {printTimestamp}</div>
                            </div>
                            <div className="weekly-screen-chart">
                                <DashboardLineChart data={lineChartData} />
                            </div>
                            <div className="dashboard-print-only weekly-print-chart">
                                <LineChart
                                    width={980}
                                    height={240}
                                    data={sortWeeklyData(lineChartData)}
                                    margin={{ top: 10, right: 20, left: 12, bottom: 4 }}
                                >
                                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                                    <XAxis dataKey="date" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
                                    <YAxis width={64} tick={{ fontSize: 12 }} tickFormatter={(v) => formatINRShort(v)} />
                                    <Legend wrapperStyle={{ fontSize: '12px' }} />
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
                            <div className="dashboard-print-only weekly-summary-table" style={{ marginTop: 10 }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                                    <thead>
                                        <tr style={{ background: '#0f4c6c', color: '#ffffff' }}>
                                            <th style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'left' }}>Date</th>
                                            <th style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount (INR)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(Array.isArray(lineChartData) ? lineChartData : []).map((row, idx) => (
                                            <tr key={idx}>
                                                <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1' }}>{row.date || '-'}</td>
                                                <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                                                    ₹{Number(row?.count ?? 0).toLocaleString('en-IN')}
                                                </td>
                                            </tr>
                                        ))}
                                        <tr style={{ background: '#f1f5f9', fontWeight: 700 }}>
                                            <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1' }}>7-Day Total</td>
                                            <td style={{ padding: '4px 8px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                                                ₹{weeklyTotal.toLocaleString('en-IN')}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </GridItem>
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

function GridItem({ title, action, children }) {
    return (
        <div className="grid-item-db">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, width: '100%', flexWrap: 'wrap' }}>
                <h3 className="grid-item-db-title">{title}</h3>
                {action}
            </div>
            {children}
        </div>
    );
}

export default DashBoard;
