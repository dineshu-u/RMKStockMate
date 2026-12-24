import { API_BASE_URL } from '../utils/apiBase';
import React, { useEffect, useState, useRef } from 'react';
import styled, { createGlobalStyle } from 'styled-components';
import Axios from 'axios';
import Logo from '../assets/Logo.png';
import { HashLoader } from 'react-spinners';

// Monthly-ledger numbers arrive from MySQL / JS arithmetic carrying
// floating-point artifacts (e.g. 12.949999999999996). Quantities render at
// most 2 decimal places (9 -> "9", 0.5 -> "0.5"); amounts always exactly 2.
export function formatQty(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

export function formatAmt(val) {
  const n = Number(val);
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

// Numeric 2dp rounding for derived sums/products before they feed further
// math, so artifacts never compound (12.95 + 2 renders as 14.95, not 14.9499...).
const round2 = (val) => formatQty(val);

const Container = styled.div`
  height: 100%;

  h1 {
    color: #164863;
    text-align: center;
  }

  @media print {
    page: monthly;
    margin: 0;
    padding: 0;
    width: 100%;
    overflow: visible !important;

    h1 {
      font-size: 20px;
    }
  }
`;

// Named page (not a global unnamed @page) so this landscape sizing can
// never override other reports' portrait prints (e.g. View Event Menu).
const PrintPageStyle = createGlobalStyle`
  @page monthly { size: A4 landscape; margin: 6mm; }
`;

const TableContainer = styled.div`
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;

  @media print {
    overflow: visible !important;
    width: 100%;
  }
`;

const ItemTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-family: Arial, sans-serif;

  th, td {
    border: 1px solid #ddd;
    padding: 8px 10px;
    text-align: center;
    font-size: 14px;
  }

  th {
    background-color: #164863;
    color: white;
    font-size: 13px;
    font-weight: bold;
  }

  /* Item Name: left-aligned; wraps at word boundaries only, never mid-word. */
  .item-name {
    text-align: left;
    min-width: 140px;
    max-width: 220px;
    word-break: normal;
    overflow-wrap: break-word;
  }

  /* Qty / Amt headers and cells: never wrap mid-number, tabular digits,
     right-aligned so columns scan cleanly. */
  th.num, td.num {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  tbody tr {
    background-color: #f9f9f9;
  }

  tbody tr:nth-child(even) {
    background-color: #f1f1f1;
  }

  tbody tr:hover {
    background-color: #e0f7fa;
    color: #000;
  }

  td input {
    border: 1px solid #ccc;
    border-radius: 4px;
    padding: 4px;
    font-size: 14px;
    width: 90%;
  }

  td select {
    border: 1px solid #ccc;
    border-radius: 4px;
    padding: 4px;
    font-size: 12px;
    min-width: 180px;
  }

  .sno {
    min-width: 50px;
  }

  @media print {
    font-size: 9px;
    line-height: 1.2;

    th, td {
      font-size: 9px;
      line-height: 1.2;
      padding: 3px 4px;
    }

    th.num, td.num {
      white-space: nowrap;
    }

    thead {
      display: table-header-group;
    }

    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
  }
`;

const DateRange = styled.div`
  display: flex;
  justify-content: space-between;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 8px;
  h3 {
    margin: 0;
    font-size: 17px;
  }

  @media (max-width: 768px) {
    flex-direction: column;
  }
`;

const Footer = styled.footer`
  text-align: center;
  padding: 10px;
  background-color: #164863;
  color: white;

  display: none;

  @media print {
    display: block;
  }
`;

const PrintHeader = styled.div`
  display: none;
  margin-bottom: 20px;

  .content {
    margin-left: 180px;
  }

  img {
    width: 150px;
    height: auto;
    margin-bottom: 10px;
  }

  h1 {
    font-size: 30px;
  }

  @media print {
    display: block;
  }
`;

const PageNumber = styled.div`
  
  position: fixed;
  bottom: 0;
  width: 100%;
  text-align: center;
  font-size: 12px;
  color: #333;

  @media print {
    position: fixed;
    bottom: 10px;
    right: 0;
    left: 0;
    color: black;
    font-size: 12px;


    
  }
`;

export const MonthlyReport = React.forwardRef(({ fromDate, toDate }, ref) => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const pageRef = useRef(null);

  useEffect(() => {
    Axios.get(`${API_BASE_URL}/monthly/report`, {
      params: {
        fdate: fromDate,
        tdate: toDate
      }
    })
    .then(res => {
      setData(res.data || []); 
      setLoading(false);
    })
    .catch(err => {
      console.error("Error fetching report data:", err);
      setLoading(false);
    });
  }, [fromDate, toDate]);

  useEffect(() => {
    const handleBeforePrint = () => {
      const pages = document.querySelectorAll(".pageNumber");

      pages.forEach((page, index) => {
        page.textContent = `Page ${index + 1}`;
        
      });
    };

    window.addEventListener("beforeprint", handleBeforePrint);

    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
    };
  }, []);

  if (loading) {
    return (
      <div style={{
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100%',
        height: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.7)',
      }}>
        <HashLoader color="#164863" loading={loading} size={90} />
      </div>
    );
  }

    const purchaseTotal = round2(data.reduce((acc, row) => acc + Number(row.purchaseAmount || 0), 0));
  const rmkTotal = round2(data.reduce((acc, row) => acc + (Number(row.RMK || 0) * Number(row.unitPrice || 0)), 0));
  const rmdTotal = round2(data.reduce((acc, row) => acc + (Number(row.RMD || 0) * Number(row.unitPrice || 0)), 0));
  const rmkcetTotal = round2(data.reduce((acc, row) => acc + (Number(row.RMKCET || 0) * Number(row.unitPrice || 0)), 0));
  const schoolTotal = round2(data.reduce((acc, row) => acc + (Number(row.RMKSCHOOL || 0) * Number(row.unitPrice || 0)), 0));
  const issueTotalAmount = round2(data.reduce((acc, row) => acc + ((Number(row.RMK || 0) + Number(row.RMD || 0) + Number(row.RMKCET || 0) + Number(row.RMKSCHOOL || 0)) * Number(row.unitPrice || 0)), 0));
  const openingStockAmountTotal = round2(data.reduce((acc, row) => acc + Number(row.adjustedOpeningStock || 0), 0));
  const totalAmountTotal = round2(data.reduce((acc, row) => acc + (Number(row.purchaseAmount || 0) + Number(row.adjustedOpeningStock || 0)), 0));

  return (
    <Container ref={ref} className="print-container">
      <PrintPageStyle />
      <PrintHeader>
        <div style={{ display: 'flex' }}>
          <img src={Logo} alt="Logo" />
          <div className="content">
            <h1>FOOD MANAGEMENT SYSTEM</h1>
            <h1>Monthly Report</h1>
          </div>
        </div>
      </PrintHeader>

      <DateRange>
        <h3>From: {fromDate}</h3>
        <h3>To: {toDate}</h3>
      </DateRange>
      
      <TableContainer>
      <ItemTable>
        {/* Table headers */}
        <thead>
          <tr>
            <th className="item-name">Item Name</th>
            <th colSpan="2">Opening Stock</th>
            <th colSpan="2">Purchase</th>
            <th colSpan="2">Total</th>
            <th colSpan="2">RMK</th>
            <th colSpan="2">RMD</th>
            <th colSpan="2">RMKCET</th>
            <th colSpan="2">School</th>
            <th colSpan="2">Issue Total</th>
            <th colSpan="2">Closing Stock</th>
          </tr>
          <tr>
            <th className="item-name"></th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
            <th className="num">Qty</th>
            <th className="num">Amt</th>
          </tr>
        </thead>

                {/* Table body */}
        <tbody>
          {data.length > 0 ? (
            data.map((row, index) => {
              const openingStock = Number(row.openingStock || 0);
              const adjustedOpeningStock = Number(row.adjustedOpeningStock || 0);
              const purchaseQuantity = Number(row.purchaseQuantity || 0);
              const purchaseAmount = Number(row.purchaseAmount || 0);
              const rmk = Number(row.RMK || 0);
              const rmd = Number(row.RMD || 0);
              const rmkcet = Number(row.RMKCET || 0);
              const school = Number(row.RMKSCHOOL || 0);
              const unitPrice = Number(row.unitPrice || 0);

              const totalQuantity = round2(purchaseQuantity + openingStock);
              const totalAmount = round2(purchaseAmount + adjustedOpeningStock);
              const issueQuantity = round2(rmk + rmd + rmkcet + school);
              const issueAmount = round2((rmk + rmd + rmkcet + school) * unitPrice);
              const closingQuantity = round2(Math.max(0, totalQuantity - issueQuantity));
              const closingAmount = round2(Math.max(0, totalAmount - issueAmount));

              return (
                <tr key={index}>
                  <td className="item-name">{row.item}</td>
                  <td className="num">{formatQty(openingStock)}</td>
                  <td className="num">{formatAmt(adjustedOpeningStock)}</td>
                  <td className="num">{formatQty(purchaseQuantity)}</td>
                  <td className="num">{formatAmt(purchaseAmount)}</td>
                  <td className="num">{formatQty(totalQuantity)}</td>
                  <td className="num">{formatAmt(totalAmount)}</td>
                  <td className="num">{formatQty(rmk)}</td>
                  <td className="num">{formatAmt(rmk * unitPrice)}</td>
                  <td className="num">{formatQty(rmd)}</td>
                  <td className="num">{formatAmt(rmd * unitPrice)}</td>
                  <td className="num">{formatQty(rmkcet)}</td>
                  <td className="num">{formatAmt(rmkcet * unitPrice)}</td>
                  <td className="num">{formatQty(school)}</td>
                  <td className="num">{formatAmt(school * unitPrice)}</td>
                  <td className="num">{formatQty(issueQuantity)}</td>
                  <td className="num">{formatAmt(issueAmount)}</td>
                  <td className="num">{formatQty(closingQuantity)}</td>
                  <td className="num">{formatAmt(closingAmount)}</td>
                </tr>
              );
            })
          ) : (
            <tr><td colSpan="19" className="item-name">No data available</td></tr>
          )}

          {/* Totals Row */}
          <tr>
            <td className="item-name"><strong>Total</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(openingStockAmountTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(purchaseTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(totalAmountTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(rmkTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(rmdTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(rmkcetTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(schoolTotal)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(issueTotalAmount)}</strong></td>
            <td className="num"></td>
            <td className="num"><strong>{formatAmt(Number(totalAmountTotal) - Number(issueTotalAmount))}</strong></td>
          </tr>
        </tbody>
      </ItemTable>
      </TableContainer>

      


        <Footer>
          Copyright © 2024. All rights reserved to DEPARTMENT of INFORMATION TECHNOLOGY - RMKEC
        </Footer>
      
    </Container>
  );
});
