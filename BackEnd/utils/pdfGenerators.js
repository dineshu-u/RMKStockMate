const PDFDocument = require('pdfkit');
const {
  EVENT_MENU_SECTIONS,
  groupMealItemsBySection,
  formatEventMealTime,
  sortMealsByTypeOrder,
} = require('./eventMenuSections');
const {
  columnsForListType,
  parseOrderListType,
  parseQuantitiesJson,
  formatOrderNumber,
} = require('./orderLists');

const PDF_DEBUG = process.env.PDF_DEBUG === '1' || !!process.env.PDF_DEBUG_DIR;

const RMK_DARK = '#164863';
const RMK_LIGHT_BG = '#f1f5f9';
const RMK_TABLE_BORDER = '#cbd5e1';
const RMK_DIFF_BG = '#e2e8f0';
const RMK_POSITIVE = '#059669';
const RMK_NEGATIVE = '#dc2626';
const RMK_WHITE = '#ffffff';

function fmt(n) {
  return Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function createDoc(landscape = false, size = 'A4') {
  return new PDFDocument({ margin: 40, size, layout: landscape ? 'landscape' : 'portrait' });
}

function docToBuffer(doc) {
  return new Promise((resolve, reject) => {
    const buffers = [];
    doc.on('data', buffers.push.bind(buffers));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);
    doc.end();
  });
}

function drawHeader(doc, title, subtitle, dateInfo) {
  doc.fontSize(20).font('Helvetica-Bold').fillColor(RMK_DARK).text('R.M.K. GROUP OF INSTITUTIONS', { align: 'center' });
  doc.moveDown(0.4);
  doc.fontSize(14).font('Helvetica-Bold').text('FOOD MANAGEMENT SYSTEM', { align: 'center' });
  doc.moveDown(0.4);
  doc.fontSize(18).font('Helvetica-Bold').text(title, { align: 'center' });
  doc.moveDown(0.8);

  if (subtitle) {
    doc.fontSize(12).font('Helvetica').fillColor('#334155').text(subtitle, { align: 'center' });
    doc.moveDown(0.4);
  }

  if (dateInfo) {
    doc.fontSize(11).font('Helvetica').fillColor('#334155');
    if (dateInfo.period1) doc.text(`Period 1: ${dateInfo.period1}`);
    if (dateInfo.period2) doc.text(`Period 2: ${dateInfo.period2}`);
    if (dateInfo.single) doc.text(`Date Range: ${dateInfo.single}`);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`);
    doc.moveDown(1.5);
  }
}

function drawTable(doc, headers, rows, options = {}) {
  const {
    colWidths,
    rowHeight = 30,
    tableLeftX = 40,
    headerBgColor = RMK_DARK,
    headerFontColor = RMK_WHITE,
    rowBgColor = RMK_WHITE,
    altRowBgColor = RMK_LIGHT_BG,
    totalRowBgColor = RMK_DIFF_BG,
    fontSize = 10,
    headerFontSize = 10,
    numberFormat = fmt
  } = options;

  const pageWidth = doc.page.width - 80;
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);
  const scale = totalWidth > pageWidth ? pageWidth / totalWidth : 1;
  const scaledWidths = colWidths.map(w => w * scale);
  const leftX = tableLeftX;

  function ensureSpace(needed) {
    if (doc.y + needed > doc.page.height - 60) {
      doc.addPage();
      return true;
    }
    return false;
  }

  function drawRow(values, rowOptions = {}) {
    const { bold = false, bgColor: bgColorParam = rowBgColor, fontColor = '#000000', isHeader = false, isTotal = false, align = 'center' } = rowOptions;
    let bgColor = bgColorParam;
    const y = doc.y;

    if (PDF_DEBUG) {
      console.log(`[drawTable/drawRow] isHeader=${isHeader} isTotal=${isTotal} y=${y.toFixed(1)} rowHeight=${rowHeight} values=${JSON.stringify(values)}`);
    }

    if (isTotal) {
      bgColor = totalRowBgColor;
    }

    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(isHeader ? headerFontSize : fontSize);

    let x = leftX;
    values.forEach((val, idx) => {
      const cellWidth = scaledWidths[idx];
      doc.fillColor(bgColor).rect(x, y, cellWidth, rowHeight).fill();
      doc.strokeColor(RMK_TABLE_BORDER).lineWidth(0.5).rect(x, y, cellWidth, rowHeight).stroke();

      const baseColor = isHeader ? headerFontColor : fontColor;
      const textColor = typeof baseColor === 'function' ? baseColor(idx, val) : baseColor;
      doc.fillColor(textColor);

      const cellAlign = typeof align === 'function' ? align(idx, val) : align;
      const padding = cellAlign === 'left' ? 8 : 4;

      doc.text(val, x + padding, y + (rowHeight - (isHeader ? headerFontSize : fontSize)) / 2, {
        width: cellWidth - padding * 2,
        align: cellAlign
      });
      x += cellWidth;
    });
    doc.fillColor('#000000');
    doc.y = y + rowHeight;
  }

  ensureSpace((rows.length + 2) * rowHeight);
  drawRow(headers, { bold: true, bgColor: headerBgColor, fontColor: headerFontColor, isHeader: true });

  rows.forEach((row, i) => {
    ensureSpace(rowHeight + 10);
    const isTotalRow = row.isTotal === true;
    const bgColor = isTotalRow ? totalRowBgColor : (i % 2 === 0 ? rowBgColor : altRowBgColor);
    drawRow(row.values, { 
      bold: row.bold || isTotalRow, 
      bgColor, 
      fontColor: row.fontColor,
      isTotal: isTotalRow,
      align: row.align
    });
  });

  return doc;
}

async function generateCategoryComparisonPDF(reportData, period1Label, period2Label, residentialOnly = false) {
  if (residentialOnly) {
    // Residential (Schools only): per-category Schools qty/amount by period.
    const doc = createDoc(true);
    drawHeader(doc, 'CATEGORY COMPARISON REPORT', 'Residential (Schools) Report — Schools Qty & Amount only', {
      period1: period1Label,
      period2: period2Label,
    });
    const rows = reportData.map((r) => ({
      values: [
        r.category_name || '',
        fmt(r.period1_quantity),
        fmt(r.period1_amount),
        fmt(r.period2_quantity),
        fmt(r.period2_amount),
        fmt(Number(r.period2_quantity || 0) - Number(r.period1_quantity || 0)),
        fmt(Number(r.period2_amount || 0) - Number(r.period1_amount || 0)),
      ],
      align: (idx) => idx === 0 ? 'left' : 'center',
    }));
    const sum = (key) => reportData.reduce((a, r) => a + Number(r[key] || 0), 0);
    rows.push({
      values: [
        'Total',
        fmt(sum('period1_quantity')),
        fmt(sum('period1_amount')),
        fmt(sum('period2_quantity')),
        fmt(sum('period2_amount')),
        fmt(sum('period2_quantity') - sum('period1_quantity')),
        fmt(sum('period2_amount') - sum('period1_amount')),
      ],
      bold: true,
      isTotal: true,
      align: (idx) => idx === 0 ? 'left' : 'center',
    });
    drawTable(
      doc,
      ['Category', 'Schools Qty (P1)', 'Schools Amount (P1)', 'Schools Qty (P2)', 'Schools Amount (P2)', 'Difference Qty', 'Difference Amount'],
      rows,
      { colWidths: [170, 100, 110, 100, 110, 85, 85], rowHeight: 30, fontSize: 10, headerFontSize: 10 }
    );
    return await docToBuffer(doc);
  }

  const doc = createDoc(true);

  // Diagnostic page counter (doc.bufferedPageCount() is not a function in this PDFKit version)
  let pageCount = 1;
  doc.on('pageAdded', () => pageCount++);

  // ---- Design tokens extracted from the reference PDF's content stream ----
  const PAGE_W = 841.89;
  const MARGIN = 40;
  const TABLE_TOP = 188.6;          // table starts here on EVERY page (reference value)
  const ROW_H = 26;                  // compact uniform row height (reference value)
  const DATA_TOP = TABLE_TOP + 2 * ROW_H; // below the two-row grouped header
  const ROW_BOTTOM_LIMIT = 526.6;    // last row bottom (reference value)

  // Columns: Category | P1 Qty | P1 Amt | P2 Qty | P2 Amt | Diff Qty | Diff Amt
  const COLS = [180, 90, 102, 90, 102, 90, 102];
  const TABLE_W = COLS.reduce((a, b) => a + b, 0); // 756, fits 761.89 usable
  const TABLE_X = MARGIN + ((PAGE_W - 2 * MARGIN) - TABLE_W) / 2;
  const COL_X = [];
  { let acc = TABLE_X; COLS.forEach((w, i) => { COL_X[i] = acc; acc += w; }); }

  const C = {
    brand: '#164863',     // main dark blue (category cell, subheaders, titles)
    groupP1: '#1f5f86',   // Period 1 group header
    groupP2: '#2a7890',   // Period 2 group header
    groupDiff: '#134e4a', // Difference group header
    border: '#cbd5e1',
    rowA: '#ffffff',
    rowB: '#f8fafc',
    text: '#1e293b',
    sub: '#334155',
    muted: '#64748b',
    pos: '#059669',
    neg: '#dc2626',
    totalBg: '#e2e8f0',
    white: '#ffffff'
  };

  // Plain fixed(2) formatting — matches the reference PDF and the website report
  const num = (v) => Number(v || 0).toFixed(2);

  // Draw one cell: background first, then border, then text (explicit coordinates)
  function cell(x, y, w, h, fill) {
    doc.fillColor(fill).rect(x, y, w, h).fill();
    doc.strokeColor(C.border).lineWidth(1).rect(x, y, w, h).stroke();
  }

  function cellText(str, x, y, w, h, opts = {}) {
    const { size = 9, bold = false, color = C.text, align = 'center' } = opts;
    const s = String(str);
    if (!s) return; // blank cell (e.g., empty category name) — background already drawn
    const tx = align === 'left' ? x + 8 : x + 4;
    const tw = align === 'left' ? w - 16 : w - 8;

    // Safe width fallback: an unusually long name is shrunk, then ellipsized,
    // so it can never overlap the adjacent cell. Normal-width text is untouched.
    let fitSize = size;
    let outStr = s;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fitSize);
    if (doc.widthOfString(outStr) > tw) {
      while (fitSize > 7 && doc.widthOfString(outStr) > tw) {
        fitSize -= 0.5;
        doc.fontSize(fitSize);
      }
      if (doc.widthOfString(outStr) > tw) {
        while (outStr.length > 1 && doc.widthOfString(outStr + '...') > tw) {
          outStr = outStr.slice(0, -1);
        }
        outStr += '...';
      }
    }

    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fitSize).fillColor(color);
    const ty = y + (h - fitSize) / 2 + 1.2;
    doc.text(outStr, tx, ty, { width: tw, align, lineBreak: false });
    doc.fillColor('#000000');
  }

  // Full page chrome: header block + grouped table header (repeats on every page)
  function drawChrome() {
    const cw = PAGE_W - 2 * MARGIN;

    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.brand)
      .text('R.M.K. GROUP OF INSTITUTIONS', MARGIN, 42, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.brand)
      .text('FOOD MANAGEMENT SYSTEM', MARGIN, 72, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(16).fillColor(C.brand)
      .text('CATEGORY COMPARISON REPORT', MARGIN, 94, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(10).fillColor(C.sub)
      .text(`Period 1: ${period1Label}`, MARGIN, 122, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(10).fillColor(C.sub)
      .text(`Period 2: ${period2Label}`, MARGIN, 138, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(9).fillColor(C.muted)
      .text(`Generated: ${new Date().toLocaleDateString()}`, MARGIN, 156, { width: cw, align: 'center', lineBreak: false });
    doc.fillColor('#000000');

    // Grouped header row 1 (Category cell spans both header rows)
    cell(COL_X[0], TABLE_TOP, COLS[0], 2 * ROW_H, C.brand);
    cellText('Category Name', COL_X[0], TABLE_TOP, COLS[0], 2 * ROW_H, { size: 9, bold: true, color: C.white });

    const groups = [
      { x: COL_X[1], w: COLS[1] + COLS[2], fill: C.groupP1, label: period1Label },
      { x: COL_X[3], w: COLS[3] + COLS[4], fill: C.groupP2, label: period2Label },
      { x: COL_X[5], w: COLS[5] + COLS[6], fill: C.groupDiff, label: 'Difference (P2 - P1)' }
    ];
    const subTop = TABLE_TOP + ROW_H;
    groups.forEach(g => {
      cell(g.x, TABLE_TOP, g.w, ROW_H, g.fill);
      cellText(g.label, g.x, TABLE_TOP, g.w, ROW_H, { size: 9, bold: true, color: C.white });
      // Subheader cells: Qty | Amount
      cell(g.x, subTop, COLS[1], ROW_H, C.brand);
      cellText('Qty', g.x, subTop, COLS[1], ROW_H, { size: 8.5, bold: true, color: C.white });
      cell(g.x + COLS[1], subTop, COLS[2], ROW_H, C.brand);
      cellText('Amount', g.x + COLS[1], subTop, COLS[2], ROW_H, { size: 8.5, bold: true, color: C.white });
    });

    doc.y = DATA_TOP;
  }

  // Map report rows to display values (same data & calculations as the website report)
  const dataRows = reportData.map(r => ({
    name: r.category_name == null ? '' : String(r.category_name),
    values: [
      num(r.period1_quantity),
      num(r.period1_amount),
      num(r.period2_quantity),
      num(r.period2_amount),
      num(Number(r.period2_quantity || 0) - Number(r.period1_quantity || 0)),
      num(Number(r.period2_amount || 0) - Number(r.period1_amount || 0))
    ],
    p1q: Number(r.period1_quantity || 0), p1a: Number(r.period1_amount || 0),
    p2q: Number(r.period2_quantity || 0), p2a: Number(r.period2_amount || 0)
  }));

  const totals = dataRows.reduce((t, r) => ({
    p1q: t.p1q + r.p1q, p1a: t.p1a + r.p1a, p2q: t.p2q + r.p2q, p2a: t.p2a + r.p2a
  }), { p1q: 0, p1a: 0, p2q: 0, p2a: 0 });

  const totalValues = [
    num(totals.p1q), num(totals.p1a), num(totals.p2q), num(totals.p2a),
    num(totals.p2q - totals.p1q), num(totals.p2a - totals.p1a)
  ];

  if (PDF_DEBUG) {
    console.log(`[generateCategoryComparisonPDF] reportData rows=${reportData.length}`);
    console.log('[generateCategoryComparisonPDF] first two rows:',
      JSON.stringify(dataRows.slice(0, 2).map(r => [r.name, ...r.values])));
    console.log('[generateCategoryComparisonPDF] total row:', JSON.stringify(['Total', ...totalValues]));
  }

  drawChrome();
  let y = DATA_TOP;

  // Data rows — never split a row across pages
  dataRows.forEach((r, i) => {
    if (y + ROW_H > ROW_BOTTOM_LIMIT) {
      doc.addPage();
      drawChrome();
      y = DATA_TOP;
    }
    if (PDF_DEBUG) {
      console.log(`[generateCategoryComparisonPDF] row ${i} y=${y.toFixed(1)} name="${r.name}" vals=[${r.values.join(', ')}]`);
    }
    const bg = i % 2 === 0 ? C.rowA : C.rowB;
    cell(COL_X[0], y, COLS[0], ROW_H, bg);
    cellText(r.name, COL_X[0], y, COLS[0], ROW_H, { size: 9, align: 'left' });
    r.values.forEach((v, ci) => {
      const col = COL_X[ci + 1];
      cell(col, y, COLS[ci + 1], ROW_H, bg);
      const isDiff = ci >= 4;
      const diffColor = Number(v) >= 0 ? C.pos : C.neg;
      cellText(v, col, y, COLS[ci + 1], ROW_H, { size: 9, color: isDiff ? diffColor : C.text });
    });
    y += ROW_H;
  });

  // Total row — after ALL category rows, emphasized like the reference
  if (y + ROW_H > ROW_BOTTOM_LIMIT) {
    doc.addPage();
    drawChrome();
    y = DATA_TOP;
  }
  if (PDF_DEBUG) console.log(`[generateCategoryComparisonPDF] total row y=${y.toFixed(1)}`);
  cell(COL_X[0], y, COLS[0], ROW_H, C.totalBg);
  cellText('Total', COL_X[0], y, COLS[0], ROW_H, { size: 9, bold: true, align: 'left' });
  totalValues.forEach((v, ci) => {
    const col = COL_X[ci + 1];
    cell(col, y, COLS[ci + 1], ROW_H, C.totalBg);
    cellText(v, col, y, COLS[ci + 1], ROW_H, { size: 9, bold: true, color: C.text });
  });

  // Small unobtrusive footer — last page only, like the reference.
  // y=540 keeps the 8pt line inside the bottom margin (555.28), otherwise
  // PDFKit auto-adds a blank page to hold the footer alone.
  doc.font('Helvetica-Oblique').fontSize(8).fillColor(C.muted)
    .text('RMKStockMate Food Management System', MARGIN, 540, { width: PAGE_W - 2 * MARGIN, align: 'center', lineBreak: false });
  doc.fillColor('#000000');

  const buffer = await docToBuffer(doc);

  if (PDF_DEBUG) {
    console.log(`[generateCategoryComparisonPDF] final page count=${pageCount} buffer=${buffer.length} bytes`);
  }

  return buffer;
}

async function generateMonthlyMatrixComparisonPDF(reportData, months, periodInfo, residentialOnly = false) {
  if (residentialOnly) {
    // Residential (Schools only): same rows/months as the full report, but
    // the underlying data is Schools dispatch quantity x item rate and the
    // columns are labelled as Schools Qty/Amount (see utils/residentialData).
    const doc = createDoc(true);
    const isPeriods = periodInfo.type === 'periods';
    const isItemRows = reportData.length > 0 && Object.prototype.hasOwnProperty.call(reportData[0], 'item_name');
    const labelOf = (r) => (isItemRows ? r.item_name || '' : r.category_name || '');

    if (isPeriods) {
      drawHeader(doc, 'MONTHLY MATRIX COMPARISON REPORT', 'Residential (Schools) Report — Schools Qty & Amount only', {
        period1: periodInfo.period1,
        period2: periodInfo.period2,
      });
      const headers = isItemRows
        ? ['Item', 'Category', 'Schools Qty (P1)', 'Schools Amount (P1)', 'Schools Qty (P2)', 'Schools Amount (P2)', 'Difference Qty', 'Difference Amount']
        : ['Category', 'Schools Qty (P1)', 'Schools Amount (P1)', 'Schools Qty (P2)', 'Schools Amount (P2)', 'Difference Qty', 'Difference Amount'];
      const colWidths = isItemRows ? [150, 110, 95, 105, 95, 105, 50, 50] : [190, 110, 115, 110, 115, 60, 60];
      const rows = reportData.map((r) => {
        const base = isItemRows ? [labelOf(r), r.item_category || ''] : [labelOf(r)];
        return {
          values: [
            ...base,
            fmt(r.period1_quantity),
            fmt(r.period1_amount),
            fmt(r.period2_quantity),
            fmt(r.period2_amount),
            fmt(Number(r.period2_quantity || 0) - Number(r.period1_quantity || 0)),
            fmt(Number(r.period2_amount || 0) - Number(r.period1_amount || 0)),
          ],
          align: (idx) => idx === 0 ? 'left' : 'center',
        };
      });
      const sum = (key) => reportData.reduce((a, r) => a + Number(r[key] || 0), 0);
      rows.push({
        values: [
          ...(isItemRows ? ['Total', ''] : ['Total']),
          fmt(sum('period1_quantity')),
          fmt(sum('period1_amount')),
          fmt(sum('period2_quantity')),
          fmt(sum('period2_amount')),
          fmt(sum('period2_quantity') - sum('period1_quantity')),
          fmt(sum('period2_amount') - sum('period1_amount')),
        ],
        bold: true,
        isTotal: true,
        align: (idx) => idx === 0 ? 'left' : 'center',
      });
      drawTable(doc, headers, rows, { colWidths, rowHeight: 30, fontSize: 10, headerFontSize: 10 });
    } else {
      // Months mode: chunk months (4 per table/page) keeping columns readable.
      const allMonths = months || [];
      const chunks = [];
      for (let i = 0; i < allMonths.length || i === 0; i += 4) {
        chunks.push(allMonths.slice(i, i + 4));
        if (!allMonths.length) break;
      }
      chunks.forEach((chunk, chunkIdx) => {
        if (chunkIdx > 0) doc.addPage();
        const chunkNote = chunks.length > 1 ? ` (Months ${chunkIdx * 4 + 1}-${chunkIdx * 4 + chunk.length} of ${allMonths.length})` : '';
        drawHeader(doc, 'MONTH-WISE MATRIX REPORT', `Residential (Schools) Report — Schools Qty & Amount only${chunkNote}`, {
          single: `${periodInfo.from} to ${periodInfo.to}`,
        });
        const headers = [
          isItemRows ? 'Item' : 'Category Name',
          ...(isItemRows ? ['Category'] : []),
          ...chunk.flatMap((m) => [`${m} Qty`, `${m} Amt`]),
        ];
        const colWidths = [
          isItemRows ? 150 : 190,
          ...(isItemRows ? [110] : []),
          ...chunk.flatMap(() => [85, 100]),
        ];
        const rows = reportData.map((r) => ({
          values: [
            labelOf(r),
            ...(isItemRows ? [r.item_category || ''] : []),
            ...chunk.flatMap((m) => [fmt(r[`${m}_quantity`]), fmt(r[`${m}_amount`])]),
          ],
          align: (idx) => idx === 0 ? 'left' : 'center',
        }));
        rows.push({
          values: [
            'Total',
            ...(isItemRows ? [''] : []),
            ...chunk.flatMap((m) => [
              fmt(reportData.reduce((a, r) => a + Number(r[`${m}_quantity`] || 0), 0)),
              fmt(reportData.reduce((a, r) => a + Number(r[`${m}_amount`] || 0), 0)),
            ]),
          ],
          bold: true,
          isTotal: true,
          align: (idx) => idx === 0 ? 'left' : 'center',
        });
        drawTable(doc, headers, rows, { colWidths, rowHeight: 30, fontSize: 10, headerFontSize: 10 });
      });
    }
    doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748b')
      .text('RMKStockMate Food Management System', 40, 540, { width: 761.89, align: 'center', lineBreak: false });
    return await docToBuffer(doc);
  }

  const doc = createDoc(true);

  let pageCount = 1;
  doc.on('pageAdded', () => pageCount++);

  // ---- Same design tokens as the reference-matched Category Comparison PDF ----
  const PAGE_W = 841.89;
  const MARGIN = 40;
  const TABLE_TOP = 188.6;
  const ROW_H = 26;
  const DATA_TOP = TABLE_TOP + 2 * ROW_H;
  const ROW_BOTTOM_LIMIT = 526.6;
  const usableW = PAGE_W - 2 * MARGIN;

  const C = {
    brand: '#164863', groupP1: '#1f5f86', groupP2: '#2a7890', groupDiff: '#134e4a',
    border: '#cbd5e1', rowA: '#ffffff', rowB: '#f8fafc', text: '#1e293b',
    sub: '#334155', muted: '#64748b', pos: '#059669', neg: '#dc2626',
    totalBg: '#e2e8f0', white: '#ffffff'
  };

  const num = (v) => Number(v || 0).toFixed(2);
  const isPeriods = periodInfo.type === 'periods';
  const isItemRows = reportData.length > 0 && Object.prototype.hasOwnProperty.call(reportData[0], 'item_name');

  // Layout: periods mode has fixed 8 columns; months mode adapts to month count
  let colX, colW, groupDefs, dataFont, tableW, tableX;

  if (isPeriods) {
    colW = [160, 110, 74, 84, 74, 84, 74, 84]; // Item, Category, P1 Q/A, P2 Q/A, Diff Q/A
    tableW = colW.reduce((a, b) => a + b, 0);
    tableX = MARGIN + (usableW - tableW) / 2;
    colX = []; { let acc = tableX; colW.forEach((w) => { colX.push(acc); acc += w; }); }
    groupDefs = [
      { x: colX[2], w: colW[2] + colW[3], qw: colW[2], fill: C.groupP1, label: periodInfo.period1 },
      { x: colX[4], w: colW[4] + colW[5], qw: colW[4], fill: C.groupP2, label: periodInfo.period2 },
      { x: colX[6], w: colW[6] + colW[7], qw: colW[6], fill: C.groupDiff, label: 'Difference (P2 - P1)' }
    ];
    dataFont = 9;
  }

  // Months mode is chunked below (chunkMonths) because column count varies;
  // layout is computed per chunk in drawMonthsTable().

  function cellRect(x, y, w, h, fill) {
    doc.fillColor(fill).rect(x, y, w, h).fill();
    doc.strokeColor(C.border).lineWidth(1).rect(x, y, w, h).stroke();
  }

  // Fitting text: shrink font, then wrap up to 2 lines; returns used height
  function fitText(str, w, maxH, baseSize) {
    const s = String(str == null ? '' : str);
    if (!s) return { lines: [''], size: baseSize, h: ROW_H };
    let size = baseSize;
    doc.font('Helvetica').fontSize(size);
    if (doc.widthOfString(s) <= w && maxH >= ROW_H) return { lines: [s], size, h: ROW_H };
    if (size > 8) {
      size = 8;
      doc.font('Helvetica').fontSize(size);
      if (doc.widthOfString(s) <= w && maxH >= ROW_H) return { lines: [s], size, h: ROW_H };
    }
    if (maxH >= 36) {
      // wrap to 2 lines at size 8
      const words = s.split(' ');
      let l1 = '', l2 = '';
      for (const word of words) {
        if (!l1 || doc.widthOfString(l1 + ' ' + word) <= w) l1 = l1 ? l1 + ' ' + word : word;
        else l2 = l2 ? l2 + ' ' + word : word;
      }
      if (l2 && doc.widthOfString(l2) <= w) return { lines: [l1, l2], size: 8, h: 36 };
    }
    // last resort: truncate with ellipsis
    let t = s;
    doc.font('Helvetica').fontSize(size);
    while (t.length > 1 && doc.widthOfString(t + '...') > w) t = t.slice(0, -1);
    return { lines: [t + '...'], size, h: ROW_H };
  }

  function drawFitted(str, x, y, w, h, opts = {}) {
    const { bold = false, color = C.text, align = 'left' } = opts;
    const fit = fitText(str, w - 10, h, 9);
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fit.size).fillColor(color);
    const lineH = fit.size * 1.15;
    const startY = y + (h - lineH * fit.lines.length) / 2 + 1.2;
    fit.lines.forEach((line, i) => {
      doc.text(line, x + 6, startY + i * lineH, { width: w - 10, align, lineBreak: false });
    });
    doc.fillColor('#000000');
  }

  // Numbers never wrap; auto-shrink instead of overflowing the cell
  function drawNumber(str, x, y, w, h, opts = {}) {
    const { bold = false, color = C.text, baseSize = dataFont } = opts;
    const s = String(str == null ? '' : str);
    let size = baseSize;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    while (size > 6 && doc.widthOfString(s) > w - 8) {
      size -= 0.5;
      doc.fontSize(size);
    }
    const ty = y + (h - size) / 2 + 1.2;
    doc.fillColor(color);
    doc.text(s, x + 4, ty, { width: w - 8, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
  }

  function drawChrome(chunkNote) {
    const cw = usableW;
    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.brand)
      .text('R.M.K. GROUP OF INSTITUTIONS', MARGIN, 42, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.brand)
      .text('FOOD MANAGEMENT SYSTEM', MARGIN, 72, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(16).fillColor(C.brand)
      .text(isPeriods ? 'MONTHLY MATRIX COMPARISON REPORT' : 'MONTH-WISE MATRIX REPORT', MARGIN, 94, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(10).fillColor(C.sub);
    if (isPeriods) {
      doc.text(`Period 1: ${periodInfo.period1}`, MARGIN, 122, { width: cw, align: 'center', lineBreak: false });
      doc.text(`Period 2: ${periodInfo.period2}`, MARGIN, 138, { width: cw, align: 'center', lineBreak: false });
    } else {
      doc.text(`From: ${periodInfo.from}   To: ${periodInfo.to}`, MARGIN, 130, { width: cw, align: 'center', lineBreak: false });
    }
    doc.font('Helvetica').fontSize(9).fillColor(C.muted)
      .text(`Generated: ${new Date().toLocaleDateString()}${chunkNote || ''}`, MARGIN, 156, { width: cw, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
    doc.y = DATA_TOP;
  }

  function drawFooter() {
    // y=540 keeps the 8pt line inside the bottom margin (avoids PDFKit auto-adding a footer-only page)
    doc.font('Helvetica-Oblique').fontSize(8).fillColor(C.muted)
      .text('RMKStockMate Food Management System', MARGIN, 540, { width: usableW, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
  }

  // Grouped 2-row header. labelCols: [{x,w,label}] spanning both rows.
  function drawHeaderRow(labelCols, groups, font) {
    const subTop = TABLE_TOP + ROW_H;
    labelCols.forEach(lc => {
      cellRect(lc.x, TABLE_TOP, lc.w, 2 * ROW_H, C.brand);
      drawFitted(lc.label, lc.x, TABLE_TOP, lc.w, 2 * ROW_H, { size: font, bold: true, color: C.white, align: 'center' });
    });
    groups.forEach(g => {
      cellRect(g.x, TABLE_TOP, g.w, ROW_H, g.fill);
      doc.font('Helvetica-Bold').fontSize(Math.min(9, font)).fillColor(C.white);
      doc.text(g.label, g.x + 4, TABLE_TOP + (ROW_H - Math.min(9, font)) / 2 + 1.2, { width: g.w - 8, align: 'center', lineBreak: false });
      doc.fillColor('#000000');
      cellRect(g.x, subTop, g.qw, ROW_H, C.brand);
      drawSub('Qty', g.x, subTop, g.qw, font);
      cellRect(g.x + g.qw, subTop, g.w - g.qw, ROW_H, C.brand);
      drawSub('Amount', g.x + g.qw, subTop, g.w - g.qw, font);
    });
  }

  function drawSub(str, x, y, w, font) {
    const size = Math.min(8.5, font);
    doc.font('Helvetica-Bold').fontSize(size).fillColor(C.white);
    doc.text(str, x + 3, y + (ROW_H - size) / 2 + 1.2, { width: w - 6, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
  }

  if (PDF_DEBUG) {
    console.log(`[generateMonthlyMatrixComparisonPDF] type=${periodInfo.type} rows=${reportData.length} months=${months ? months.length : 0}`);
    if (reportData.length) console.log('[generateMonthlyMatrixComparisonPDF] keys:', Object.keys(reportData[0]).join(', '));
  }

  // ---------------- PERIODS MODE (8 columns) ----------------
  if (isPeriods) {
    const dataRows = reportData.map(r => ({
      item: r.item_name == null ? '' : String(r.item_name),
      category: r.item_category == null ? '' : String(r.item_category),
      values: [
        num(r.period1_quantity), num(r.period1_amount),
        num(r.period2_quantity), num(r.period2_amount),
        num(Number(r.period2_quantity || 0) - Number(r.period1_quantity || 0)),
        num(Number(r.period2_amount || 0) - Number(r.period1_amount || 0))
      ],
      p1q: Number(r.period1_quantity || 0), p1a: Number(r.period1_amount || 0),
      p2q: Number(r.period2_quantity || 0), p2a: Number(r.period2_amount || 0)
    }));

    const t = dataRows.reduce((a, r) => ({
      p1q: a.p1q + r.p1q, p1a: a.p1a + r.p1a, p2q: a.p2q + r.p2q, p2a: a.p2a + r.p2a
    }), { p1q: 0, p1a: 0, p2q: 0, p2a: 0 });
    const totalValues = [num(t.p1q), num(t.p1a), num(t.p2q), num(t.p2a), num(t.p2q - t.p1q), num(t.p2a - t.p1a)];

    if (PDF_DEBUG) {
      console.log('[generateMonthlyMatrixComparisonPDF] first two rows:',
        JSON.stringify(dataRows.slice(0, 2).map(r => [r.item, r.category, ...r.values])));
      console.log('[generateMonthlyMatrixComparisonPDF] total row:', JSON.stringify(['Total', '', ...totalValues]));
    }

    drawChrome();
    drawHeaderRow(
      [{ x: colX[0], w: colW[0], label: 'Item' }, { x: colX[1], w: colW[1], label: 'Category' }],
      groupDefs,
      9
    );
    let y = DATA_TOP;
    let rowIdx = 0;

    const nextRowY = () => {
      if (y + ROW_H > ROW_BOTTOM_LIMIT) {
        doc.addPage();
        drawChrome();
        drawHeaderRow(
          [{ x: colX[0], w: colW[0], label: 'Item' }, { x: colX[1], w: colW[1], label: 'Category' }],
          groupDefs,
          9
        );
        y = DATA_TOP;
      }
    };

    if (dataRows.length === 0) {
      cellRect(tableX, y, tableW, ROW_H, C.rowA);
      doc.font('Helvetica').fontSize(9).fillColor(C.text)
        .text('No purchase data available for selected period.', tableX + 6, y + (ROW_H - 9) / 2 + 1.2, { width: tableW - 12, align: 'center', lineBreak: false });
      doc.fillColor('#000000');
      y += ROW_H;
    }

    for (const r of dataRows) {
      nextRowY();
      const bg = rowIdx % 2 === 0 ? C.rowA : C.rowB;
      if (PDF_DEBUG && rowIdx < 2) console.log(`[generateMonthlyMatrixComparisonPDF] row ${rowIdx} y=${y.toFixed(1)} item="${r.item}"`);
      cellRect(colX[0], y, colW[0], ROW_H, bg);
      drawFitted(r.item, colX[0], y, colW[0], ROW_H);
      cellRect(colX[1], y, colW[1], ROW_H, bg);
      drawFitted(r.category, colX[1], y, colW[1], ROW_H);
      r.values.forEach((v, ci) => {
        const col = colX[ci + 2];
        cellRect(col, y, colW[ci + 2], ROW_H, bg);
        const isDiff = ci >= 4;
        drawNumber(v, col, y, colW[ci + 2], ROW_H, { color: isDiff ? (Number(v) >= 0 ? C.pos : C.neg) : C.text });
      });
      y += ROW_H;
      rowIdx++;
    }

    if (dataRows.length > 0) {
      nextRowY();
      if (PDF_DEBUG) console.log(`[generateMonthlyMatrixComparisonPDF] total row y=${y.toFixed(1)}`);
      cellRect(colX[0], y, colW[0], ROW_H, C.totalBg);
      drawFitted('Total', colX[0], y, colW[0], ROW_H, { bold: true });
      cellRect(colX[1], y, colW[1], ROW_H, C.totalBg);
      totalValues.forEach((v, ci) => {
        const col = colX[ci + 2];
        cellRect(col, y, colW[ci + 2], ROW_H, C.totalBg);
        drawNumber(v, col, y, colW[ci + 2], ROW_H, { bold: true, color: C.text });
      });
      y += ROW_H;
    }

    drawFooter();
  } else {
    // ---------------- MONTHS MODE (adaptive / chunked) ----------------
    const allMonths = months || [];
    const CHUNK = 5;
    const chunks = [];
    for (let i = 0; i < allMonths.length || i === 0; i += CHUNK) {
      chunks.push(allMonths.slice(i, i + CHUNK));
      if (allMonths.length === 0) break;
    }

    chunks.forEach((chunk, chunkIdx) => {
      const N = chunk.length;
      const font = N <= 3 ? 9 : 8;
      const labelW = isItemRows ? 140 : 170;
      const label2W = isItemRows ? 96 : 0;
      const avail = usableW - labelW - label2W;
      const numericW = N > 0 ? Math.min(90, Math.max(48, avail / (2 * N))) : 90;

      const widths = isItemRows
        ? [labelW, label2W, ...chunk.flatMap(() => [numericW * 0.45, numericW * 0.55])]
        : [labelW, ...chunk.flatMap(() => [numericW * 0.45, numericW * 0.55])];
      tableW = widths.reduce((a, b) => a + b, 0);
      tableX = MARGIN + (usableW - tableW) / 2;
      colX = []; { let acc = tableX; widths.forEach((w) => { colX.push(acc); acc += w; }); }

      const labelCols = isItemRows
        ? [{ x: colX[0], w: widths[0], label: 'Item' }, { x: colX[1], w: widths[1], label: 'Category' }]
        : [{ x: colX[0], w: widths[0], label: 'Category Name' }];

      const groups = chunk.map((m, i) => {
        const gx = colX[isItemRows ? 2 : 1] + i * numericW;
        return { x: gx, w: numericW, qw: numericW * 0.45, fill: i % 2 === 0 ? C.groupP1 : C.groupP2, label: m };
      });

      const chunkNote = chunks.length > 1 ? `   (Months ${chunkIdx * CHUNK + 1}-${chunkIdx * CHUNK + N} of ${allMonths.length})` : '';
      drawChrome(chunkNote);
      drawHeaderRow(labelCols, groups, font);

      let y = DATA_TOP;
      let rowIdx = 0;

      const nextRowY = () => {
        if (y + ROW_H > ROW_BOTTOM_LIMIT) {
          doc.addPage();
          drawChrome(chunkNote);
          drawHeaderRow(labelCols, groups, font);
          y = DATA_TOP;
        }
      };

      const labelKey = isItemRows ? 'item_name' : 'category_name';
      const label2Key = 'item_category';

      reportData.forEach(r => {
        nextRowY();
        const bg = rowIdx % 2 === 0 ? C.rowA : C.rowB;
        cellRect(colX[0], y, widths[0], ROW_H, bg);
        drawFitted(r[labelKey], colX[0], y, widths[0], ROW_H);
        if (isItemRows) {
          cellRect(colX[1], y, widths[1], ROW_H, bg);
          drawFitted(r[label2Key], colX[1], y, widths[1], ROW_H);
        }
        chunk.forEach((m, mi) => {
          const qx = colX[isItemRows ? 2 : 1] + mi * numericW;
          cellRect(qx, y, numericW * 0.45, ROW_H, bg);
          drawNumber(num(r[`${m}_quantity`]), qx, y, numericW * 0.45, ROW_H, { baseSize: font });
          cellRect(qx + numericW * 0.45, y, numericW * 0.55, ROW_H, bg);
          drawNumber(num(r[`${m}_amount`]), qx + numericW * 0.45, y, numericW * 0.55, ROW_H, { baseSize: font });
        });
        y += ROW_H;
        rowIdx++;
      });

      if (reportData.length > 0) {
        nextRowY();
        cellRect(colX[0], y, widths[0], ROW_H, C.totalBg);
        drawFitted('Total', colX[0], y, widths[0], ROW_H, { bold: true });
        if (isItemRows) {
          cellRect(colX[1], y, widths[1], ROW_H, C.totalBg);
        }
        chunk.forEach((m, mi) => {
          const totalQty = reportData.reduce((a, r) => a + Number(r[`${m}_quantity`] || 0), 0);
          const totalAmt = reportData.reduce((a, r) => a + Number(r[`${m}_amount`] || 0), 0);
          const qx = colX[isItemRows ? 2 : 1] + mi * numericW;
          cellRect(qx, y, numericW * 0.45, ROW_H, C.totalBg);
          drawNumber(num(totalQty), qx, y, numericW * 0.45, ROW_H, { bold: true, baseSize: font });
          cellRect(qx + numericW * 0.45, y, numericW * 0.55, ROW_H, C.totalBg);
          drawNumber(num(totalAmt), qx + numericW * 0.45, y, numericW * 0.55, ROW_H, { bold: true, baseSize: font });
        });
        y += ROW_H;
      }

      if (chunkIdx === chunks.length - 1) drawFooter();
      else doc.addPage();
    });
  }

  const buffer = await docToBuffer(doc);

  if (PDF_DEBUG) {
    console.log(`[generateMonthlyMatrixComparisonPDF] final page count=${pageCount} buffer=${buffer.length} bytes`);
  }

  return buffer;
}

async function generateMonthlyLedgerPDF(reportData, fromDate, toDate, residentialOnly = false) {
  if (residentialOnly) {
    // Residential (Schools only): Item | Schools Qty | Schools Amount.
    const doc = createDoc(true);
    drawHeader(doc, 'MONTHLY LEDGER REPORT', 'Residential (Schools) Report — Schools Qty & Amount only', { single: `${fromDate} to ${toDate}` });
    const rows = reportData.map((row) => {
      const qty = Number(row.RMKSCHOOL || 0);
      return {
        values: [row.item || '', fmt(qty), fmt(qty * Number(row.unitPrice || 0))],
        align: (idx) => idx === 0 ? 'left' : 'center',
      };
    });
    rows.push({
      values: [
        'Total',
        fmt(reportData.reduce((a, r) => a + Number(r.RMKSCHOOL || 0), 0)),
        fmt(reportData.reduce((a, r) => a + Number(r.RMKSCHOOL || 0) * Number(r.unitPrice || 0), 0)),
      ],
      bold: true,
      isTotal: true,
      align: (idx) => idx === 0 ? 'left' : 'center',
    });
    drawTable(doc, ['Item', 'Schools Qty', 'Schools Amount'], rows, { colWidths: [340, 200, 220], rowHeight: 30, fontSize: 10, headerFontSize: 10 });
    return await docToBuffer(doc);
  }

  // A3 landscape: 19 columns need genuine width; A4 landscape would force ~34pt
  // numeric columns and clip amounts. Item gets a wide column at readable 8pt.
  const doc = createDoc(true, 'A3');

  let pageCount = 1;
  doc.on('pageAdded', () => pageCount++);

  const PAGE_W = 1190.55;   // A3 landscape
  const PAGE_H = 841.89;
  const MARGIN = 40;
  const usableW = PAGE_W - 2 * MARGIN;
  const TABLE_TOP = 188.6;
  const ROW_H = 26;
  const DATA_TOP = TABLE_TOP + 2 * ROW_H;
  const ROW_BOTTOM_LIMIT = 770; // last row bottom; footer sits at 786
  const FOOTER_Y = 786;

  const C = {
    brand: '#164863', groupA: '#1f5f86', groupB: '#2a7890',
    border: '#cbd5e1', rowA: '#ffffff', rowB: '#f8fafc', text: '#1e293b',
    sub: '#334155', muted: '#64748b', totalBg: '#e2e8f0', white: '#ffffff'
  };

  const num = (v) => Number(v || 0).toFixed(2);

  // 9 logical groups, each Qty + Amount
  const GROUPS = [
    { label: 'Opening Stock' }, { label: 'Purchase' }, { label: 'Total Available' },
    { label: 'RMKEC' }, { label: 'RMDEC' }, { label: 'RMKCET' },
    { label: 'Schools' }, { label: 'Issued Total' }, { label: 'Closing Stock' }
  ];

  const ITEM_W = 200;
  const Q_W = 46, A_W = 55;
  const tableW = ITEM_W + GROUPS.length * (Q_W + A_W); // 1109
  const TABLE_X = MARGIN + (usableW - tableW) / 2;
  // Column x-positions: Item, then each group's Qty and Amount cells
  const COL_X = [];
  {
    let acc = TABLE_X;
    COL_X.push(acc);
    acc += ITEM_W;
    GROUPS.forEach(() => {
      COL_X.push(acc); acc += Q_W;
      COL_X.push(acc); acc += A_W;
    });
  }

  function cellRect(x, y, w, h, fill) {
    doc.fillColor(fill).rect(x, y, w, h).fill();
    doc.strokeColor(C.border).lineWidth(1).rect(x, y, w, h).stroke();
  }

  function fitText(str, w, h, baseSize) {
    const s = String(str == null ? '' : str);
    if (!s) return { lines: [''], size: baseSize, h: ROW_H };
    let size = baseSize;
    doc.font('Helvetica').fontSize(size);
    if (doc.widthOfString(s) <= w && h >= ROW_H) return { lines: [s], size, h: ROW_H };
    if (size > 8) {
      size = 8;
      doc.font('Helvetica').fontSize(size);
      if (doc.widthOfString(s) <= w && h >= ROW_H) return { lines: [s], size, h: ROW_H };
    }
    if (h >= 36) {
      const words = s.split(' ');
      let l1 = '', l2 = '';
      for (const word of words) {
        if (!l1 || doc.widthOfString(l1 + ' ' + word) <= w) l1 = l1 ? l1 + ' ' + word : word;
        else l2 = l2 ? l2 + ' ' + word : word;
      }
      if (l2 && doc.widthOfString(l2) <= w) return { lines: [l1, l2], size: 8, h: 36 };
    }
    let t = s;
    doc.font('Helvetica').fontSize(size);
    while (t.length > 1 && doc.widthOfString(t + '...') > w) t = t.slice(0, -1);
    return { lines: [t + '...'], size, h: ROW_H };
  }

  function drawItemCell(str, x, y, w, h, opts = {}) {
    const { bold = false, color = C.text } = opts;
    const fit = fitText(str, w - 12, h, 9);
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fit.size).fillColor(color);
    const lineH = fit.size * 1.15;
    const startY = y + (h - lineH * fit.lines.length) / 2 + 1.2;
    fit.lines.forEach((line, i) => {
      doc.text(line, x + 6, startY + i * lineH, { width: w - 12, align: 'left', lineBreak: false });
    });
    doc.fillColor('#000000');
  }

  function drawNumber(str, x, y, w, h, opts = {}) {
    const { bold = false, color = C.text, baseSize = 8 } = opts;
    const s = String(str == null ? '' : str);
    if (!s) return;
    let size = baseSize;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    while (size > 6 && doc.widthOfString(s) > w - 6) {
      size -= 0.5;
      doc.fontSize(size);
    }
    doc.fillColor(color);
    doc.text(s, x + 3, y + (h - size) / 2 + 1.2, { width: w - 6, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
  }

  let pageNo = 0;
  function drawChrome() {
    pageNo++;
    const cw = usableW;
    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.brand)
      .text('R.M.K. GROUP OF INSTITUTIONS', MARGIN, 42, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.brand)
      .text('FOOD MANAGEMENT SYSTEM', MARGIN, 72, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(16).fillColor(C.brand)
      .text('MONTHLY LEDGER REPORT', MARGIN, 94, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(10).fillColor(C.sub)
      .text(`From: ${fromDate}   To: ${toDate}`, MARGIN, 130, { width: cw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(9).fillColor(C.muted)
      .text(`Generated: ${new Date().toLocaleDateString()}`, MARGIN, 156, { width: cw, align: 'center', lineBreak: false });
    doc.fillColor('#000000');

    // Grouped header: Item spans both rows; group row + Qty/Amount subheader row
    const subTop = TABLE_TOP + ROW_H;
    cellRect(COL_X[0], TABLE_TOP, ITEM_W, 2 * ROW_H, C.brand);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.white);
    doc.text('Item', COL_X[0] + 3, TABLE_TOP + (2 * ROW_H - 9) / 2 + 1.2, { width: ITEM_W - 6, align: 'center', lineBreak: false });
    doc.fillColor('#000000');

    GROUPS.forEach((g, gi) => {
      const gx = COL_X[1 + gi * 2];
      const gw = Q_W + A_W;
      cellRect(gx, TABLE_TOP, gw, ROW_H, gi % 2 === 0 ? C.groupA : C.groupB);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.white);
      doc.text(g.label, gx + 3, TABLE_TOP + (ROW_H - 8) / 2 + 1.2, { width: gw - 6, align: 'center', lineBreak: false });
      cellRect(gx, subTop, Q_W, ROW_H, C.brand);
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.white);
      doc.text('Qty', gx + 2, subTop + (ROW_H - 7.5) / 2 + 1.2, { width: Q_W - 4, align: 'center', lineBreak: false });
      cellRect(gx + Q_W, subTop, A_W, ROW_H, C.brand);
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.white);
      doc.text('Amount', gx + Q_W + 2, subTop + (ROW_H - 7.5) / 2 + 1.2, { width: A_W - 4, align: 'center', lineBreak: false });
    });
    doc.fillColor('#000000');

    // Page number, bottom-right, every page
    doc.font('Helvetica').fontSize(8).fillColor(C.muted)
      .text(`Page ${pageNo}`, PAGE_W - MARGIN - 80, FOOTER_Y, { width: 80, align: 'right', lineBreak: false });
    doc.fillColor('#000000');
    doc.y = DATA_TOP;
  }

  function drawFooter() {
    doc.font('Helvetica-Oblique').fontSize(8).fillColor(C.muted)
      .text('RMKStockMate Food Management System', MARGIN, FOOTER_Y, { width: usableW - 100, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
  }

  // ---- Row data (same calculations as the website report) ----
  const dataRows = reportData.map(row => {
    const openingStock = Number(row.openingStock || 0);
    const adjustedOpeningStock = Number(row.adjustedOpeningStock || 0);
    const purchaseQuantity = Number(row.purchaseQuantity || 0);
    const purchaseAmount = Number(row.purchaseAmount || 0);
    const rmk = Number(row.RMK || 0);
    const rmd = Number(row.RMD || 0);
    const rmkcet = Number(row.RMKCET || 0);
    const school = Number(row.RMKSCHOOL || 0);
    const unitPrice = Number(row.unitPrice || 0);

    const totalQuantity = purchaseQuantity + openingStock;
    const totalAmount = purchaseAmount + adjustedOpeningStock;
    const issueQuantity = rmk + rmd + rmkcet + school;
    const issueAmount = issueQuantity * unitPrice;
    const closingQuantity = Math.max(0, totalQuantity - issueQuantity);
    const closingAmount = Math.max(0, totalAmount - issueAmount);

    return {
      item: row.item == null ? '' : String(row.item),
      values: [
        num(openingStock), num(adjustedOpeningStock),
        num(purchaseQuantity), num(purchaseAmount),
        num(totalQuantity), num(totalAmount),
        num(rmk), num(rmk * unitPrice),
        num(rmd), num(rmd * unitPrice),
        num(rmkcet), num(rmkcet * unitPrice),
        num(school), num(school * unitPrice),
        num(issueQuantity), num(issueAmount),
        num(closingQuantity), num(closingAmount)
      ]
    };
  });

  // ---- Totals row (same math as before: amounts only, qty cells blank) ----
  const purchaseTotal = reportData.reduce((a, r) => a + Number(r.purchaseAmount || 0), 0);
  const rmkTotal = reportData.reduce((a, r) => a + (Number(r.RMK || 0) * Number(r.unitPrice || 0)), 0);
  const rmdTotal = reportData.reduce((a, r) => a + (Number(r.RMD || 0) * Number(r.unitPrice || 0)), 0);
  const rmkcetTotal = reportData.reduce((a, r) => a + (Number(r.RMKCET || 0) * Number(r.unitPrice || 0)), 0);
  const schoolTotal = reportData.reduce((a, r) => a + (Number(r.RMKSCHOOL || 0) * Number(r.unitPrice || 0)), 0);
  const issueTotalAmount = reportData.reduce((a, r) => a + ((Number(r.RMK || 0) + Number(r.RMD || 0) + Number(r.RMKCET || 0) + Number(r.RMKSCHOOL || 0)) * Number(r.unitPrice || 0)), 0);
  const openingStockAmountTotal = reportData.reduce((a, r) => a + Number(r.adjustedOpeningStock || 0), 0);
  const totalAmountTotal = reportData.reduce((a, r) => a + (Number(r.purchaseAmount || 0) + Number(r.adjustedOpeningStock || 0)), 0);
  const totalValues = [
    num(openingStockAmountTotal), '', num(purchaseTotal), '', num(totalAmountTotal),
    '', num(rmkTotal), '', num(rmdTotal), '', num(rmkcetTotal), '', num(schoolTotal),
    '', num(issueTotalAmount), '', num(totalAmountTotal - issueTotalAmount)
  ];

  if (PDF_DEBUG) {
    console.log(`[generateMonthlyLedgerPDF] rows=${dataRows.length}`);
    console.log('[generateMonthlyLedgerPDF] first two rows:',
      JSON.stringify(dataRows.slice(0, 2).map(r => [r.item, ...r.values])));
    console.log('[generateMonthlyLedgerPDF] total row:', JSON.stringify(['Total', ...totalValues]));
  }

  drawChrome();
  let y = DATA_TOP;
  let rowIdx = 0;

  const nextRowY = () => {
    if (y + ROW_H > ROW_BOTTOM_LIMIT) {
      doc.addPage();
      drawChrome();
      y = DATA_TOP;
    }
  };

  if (dataRows.length === 0) {
    cellRect(TABLE_X, y, tableW, ROW_H, C.rowA);
    doc.font('Helvetica').fontSize(9).fillColor(C.text)
      .text('No data available', TABLE_X + 6, y + (ROW_H - 9) / 2 + 1.2, { width: tableW - 12, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
    y += ROW_H;
  }

  for (const r of dataRows) {
    nextRowY();
    const bg = rowIdx % 2 === 0 ? C.rowA : C.rowB;
    if (PDF_DEBUG && rowIdx < 2) console.log(`[generateMonthlyLedgerPDF] row ${rowIdx} y=${y.toFixed(1)} item="${r.item}"`);
    cellRect(COL_X[0], y, ITEM_W, ROW_H, bg);
    drawItemCell(r.item, COL_X[0], y, ITEM_W, ROW_H);
    r.values.forEach((v, ci) => {
      const col = COL_X[ci + 1];
      const w = ci % 2 === 0 ? Q_W : A_W;
      cellRect(col, y, w, ROW_H, bg);
      drawNumber(v, col, y, w, ROW_H);
    });
    y += ROW_H;
    rowIdx++;
  }

  if (dataRows.length > 0) {
    nextRowY();
    if (PDF_DEBUG) console.log(`[generateMonthlyLedgerPDF] total row y=${y.toFixed(1)}`);
    cellRect(COL_X[0], y, ITEM_W, ROW_H, C.totalBg);
    drawItemCell('Total', COL_X[0], y, ITEM_W, ROW_H, { bold: true });
    totalValues.forEach((v, ci) => {
      const col = COL_X[ci + 1];
      const w = ci % 2 === 0 ? Q_W : A_W;
      cellRect(col, y, w, ROW_H, C.totalBg);
      drawNumber(v, col, y, w, ROW_H, { bold: true });
    });
    y += ROW_H;
  }

  drawFooter();

  const buffer = await docToBuffer(doc);

  if (PDF_DEBUG) {
    console.log(`[generateMonthlyLedgerPDF] final page count=${pageCount} buffer=${buffer.length} bytes`);
  }

  return buffer;
}

async function generateCategorySummaryPDF(reportData, fromDate, toDate, residentialOnly = false) {
  const doc = createDoc(true);

  if (residentialOnly) {
    // Residential (Schools only): Category | Schools Amount.
    drawHeader(doc, 'CATEGORY-WISE SUMMARY REPORT', 'Residential (Schools) Report — Schools Amount only', { single: `${fromDate} to ${toDate}` });
    const rows = reportData.map((row) => ({
      values: [row.category, fmt(row.RMKSCHOOL_amount)],
      align: (idx) => idx === 0 ? 'left' : 'center',
    }));
    rows.push({
      values: ['Total', fmt(reportData.reduce((a, r) => a + Number(r.RMKSCHOOL_amount || 0), 0))],
      bold: true,
      isTotal: true,
      align: (idx) => idx === 0 ? 'left' : 'center',
    });
    drawTable(doc, ['Category', 'Schools Amount'], rows, { colWidths: [380, 380], rowHeight: 30, fontSize: 10, headerFontSize: 10 });
    return await docToBuffer(doc);
  }

  drawHeader(doc, 'CATEGORY-WISE SUMMARY REPORT', null, { single: `${fromDate} to ${toDate}` });

  const colWidths = [180, 100, 90, 90, 90, 90, 100];
  const headers = ['Category', 'Purchase', 'RMK', 'RMD', 'RMKCET', 'School', 'Total Issued'];

  const rows = reportData.map(row => ({
    values: [
      row.category,
      fmt(row.purchase_amount),
      fmt(row.RMK_amount),
      fmt(row.RMD_amount),
      fmt(row.RMKCET_amount),
      fmt(row.RMKSCHOOL_amount),
      fmt(row.total_amount)
    ],
    align: (idx) => idx === 0 ? 'left' : 'center'
  }));

  const totals = {
    purchase: reportData.reduce((a, r) => a + Number(r.purchase_amount || 0), 0),
    rmk: reportData.reduce((a, r) => a + Number(r.RMK_amount || 0), 0),
    rmd: reportData.reduce((a, r) => a + Number(r.RMD_amount || 0), 0),
    rmkcet: reportData.reduce((a, r) => a + Number(r.RMKCET_amount || 0), 0),
    school: reportData.reduce((a, r) => a + Number(r.RMKSCHOOL_amount || 0), 0),
    total: reportData.reduce((a, r) => a + Number(r.total_amount || 0), 0)
  };

  rows.push({
    values: [
      'Total',
      fmt(totals.purchase),
      fmt(totals.rmk),
      fmt(totals.rmd),
      fmt(totals.rmkcet),
      fmt(totals.school),
      fmt(totals.total)
    ],
    bold: true,
    isTotal: true,
    align: (idx) => idx === 0 ? 'left' : 'center'
  });

  drawTable(doc, headers, rows, { colWidths, rowHeight: 30, fontSize: 10, headerFontSize: 10 });

  return await docToBuffer(doc);
}

// ---------------------------------------------------------------------
// Attendance reports (headcount module). Consumes the exact structures
// returned by the /attendance/report endpoints so the emailed PDF, the
// printed report and the on-screen report always agree.
//   info: { reportType: 'daily' | 'range' | 'monthly', date, from, to,
//           institutionName, categoryName }
//   '—'    = applicable category, entry not recorded (incomplete)
//   'N/A'  = category does not apply to that institution
// ---------------------------------------------------------------------

function attNum(v) {
  return v === null || v === undefined ? '—' : Number(v).toLocaleString();
}

function attChange(v) {
  if (v === null || v === undefined) return '';
  return `${v > 0 ? '+' : ''}${Number(v).toLocaleString()}`;
}

function drawAttendanceNote(doc, reportData) {
  if (reportData && reportData.complete === false) {
    doc.moveDown(0.6);
    doc.fontSize(9).font('Helvetica').fillColor('#dc2626')
      .text('Note: "—" indicates an entry that has not been recorded. Totals that include unrecorded entries are not final.', { align: 'left' });
  }
  doc.moveDown(0.4);
  doc.fontSize(8).font('Helvetica').fillColor('#64748b')
    .text('"N/A" = category does not apply to this institution.', { align: 'left' });
}

async function generateAttendancePDF(reportData, info = {}) {
  const doc = createDoc(true);
  const type = info.reportType || 'daily';

  const subtitleMap = {
    daily: 'Daily Attendance Summary',
    range: 'Date-Range Attendance Report',
    monthly: 'Monthly Attendance Summary'
  };
  let subtitle = subtitleMap[type] || 'Attendance Report';
  const filterBits = [];
  if (info.institutionName) filterBits.push(`Institution: ${info.institutionName}`);
  if (info.categoryName) filterBits.push(`Category: ${info.categoryName}`);
  if (filterBits.length) subtitle += `  (${filterBits.join(', ')})`;
  if (info.residentialOnly) subtitle += ' — Residential (Schools only)';

  drawHeader(doc, 'ATTENDANCE REPORT', subtitle, {
    single: type === 'daily' ? info.date : `${info.from || ''} to ${info.to || ''}`
  });

  const rowAlign = (idx) => (idx === 0 ? 'left' : 'center');

  if (type === 'daily') {
    const catIds = [];
    const catNames = {};
    (reportData.institutions || []).forEach(inst => (inst.categories || []).forEach(cat => {
      if (catNames[cat.id] === undefined) { catNames[cat.id] = cat.name; catIds.push(cat.id); }
    }));

    const headers = ['Institution', ...catIds.map(id => catNames[id]), 'Institution Total'];
    const rows = (reportData.institutions || []).map(inst => ({
      values: [
        inst.name,
        ...catIds.map(id => {
          const cat = (inst.categories || []).find(c => c.id === id);
          return cat ? attNum(cat.headcount) : 'N/A';
        }),
        attNum(inst.total)
      ],
      align: rowAlign
    }));
    rows.push({
      values: [
        'ALL INSTITUTIONS TOTAL',
        ...catIds.map(id => {
          const t = (reportData.categoryTotals || []).find(c => c.id === id);
          return attNum(t ? t.total : null);
        }),
        attNum(reportData.grandTotal)
      ],
      isTotal: true,
      align: rowAlign
    });

    drawTable(doc, headers, rows, { colWidths: [160, ...catIds.map(() => 95), 120], rowHeight: 26 });
    drawAttendanceNote(doc, reportData);
  } else if (type === 'range') {
    const insts = reportData.institutions || [];
    const headers = ['Date', ...insts.map(i => i.name), info.categoryName ? `${info.categoryName} Total` : 'Day Total', 'Change'];
    const rows = (reportData.days || []).map(day => ({
      values: [day.date, ...day.values.map(v => attNum(v)), attNum(day.total), attChange(day.change)],
      align: rowAlign
    }));
    rows.push({
      values: ['RANGE TOTAL', ...(reportData.overall.byInstitution || []).map(i => attNum(i.total)), attNum(reportData.overall.grandTotal), ''],
      isTotal: true,
      align: rowAlign
    });

    drawTable(doc, headers, rows, { colWidths: [90, ...insts.map(() => 95), 110, 80], rowHeight: 26 });
    drawAttendanceNote(doc, { complete: reportData.overall && reportData.overall.complete });
  } else if (type === 'monthly') {
    for (const month of reportData.months || []) {
      if (doc.y > doc.page.height - 260) doc.addPage();

      doc.fontSize(13).font('Helvetica-Bold').fillColor(RMK_DARK).text(month.label || month.month, { align: 'left' });
      doc.moveDown(0.4);

      const insts = reportData.institutions || [];
      const dayHeaders = ['Date', ...insts.map(i => i.name), 'Day Total', 'Status'];
      const dayRows = (month.days || []).map(day => ({
        values: [day.date, ...day.values.map(v => attNum(v)), attNum(day.total), day.complete ? 'Complete' : 'Incomplete'],
        align: rowAlign
      }));
      drawTable(doc, dayHeaders, dayRows, { colWidths: [80, ...insts.map(() => 90), 100, 90], rowHeight: 24 });
      doc.moveDown(0.8);

      const sumHeaders = ['Institution', 'Total Headcount', 'Days Recorded'];
      const sumRows = (month.byInstitution || []).map(i => ({
        values: [i.name, attNum(i.total), String(i.daysRecorded)],
        align: rowAlign
      }));
      sumRows.push({
        values: ['ALL INSTITUTIONS TOTAL', attNum(month.grandTotal), `${month.daysRecorded} of ${month.daysExpected}`],
        isTotal: true,
        align: rowAlign
      });
      drawTable(doc, sumHeaders, sumRows, { colWidths: [220, 160, 160], rowHeight: 24 });
      doc.moveDown(0.8);

      const catHeaders = ['Category', 'Total'];
      const catRows = (month.byCategory || []).map(c => ({
        values: [c.name, attNum(c.total)],
        align: rowAlign
      }));
      drawTable(doc, catHeaders, catRows, { colWidths: [270, 270], rowHeight: 24 });
      doc.moveDown(1.2);
    }
    drawAttendanceNote(doc, { complete: (reportData.months || []).every(m => m.complete) });
  }

  return await docToBuffer(doc);
}

// ---------------------------------------------------------------------
// Item-wise comparison reports (summary | monthly | daily).
// Uses the same design tokens, page chrome, centered tables and footer
// placement as generateCategoryComparisonPDF above, so every emailed PDF
// has the same alignment: titles/periods centered, tables centered on the
// page, 26pt rows, repeated page chrome, footer on the last page only.
// reportData items: { item, period1, period2, monthly?, daily? } where each
// period exposes RMK_quantity, RMD_quantity, RMKCET_quantity,
// RMKSCHOOL_quantity, Issued_quantity (same as GET /item/report).
// ---------------------------------------------------------------------

async function generateItemComparisonPDF(reportData, fdate1, tdate1, fdate2, tdate2, isMonthly = false, isDaily = false, residentialOnly = false) {
  // residentialOnly may be a boolean or an options object { residentialOnly: true }.
  residentialOnly =
    residentialOnly === true ||
    residentialOnly === 'true' ||
    (residentialOnly && typeof residentialOnly === 'object' &&
      (residentialOnly.residentialOnly === true || residentialOnly.reportScope === 'residential'));
  // Day-Wise tables (25 cols full / 9 cols residential) use A3 landscape
  // with compact 24pt margins so dates/rates/amounts never truncate; all
  // other views stay on A4 landscape with the shared chrome positions.
  const wideDaily = isDaily;
  const doc = wideDaily
    ? new PDFDocument({ margin: 24, size: 'A3', layout: 'landscape' })
    : createDoc(true);

  // Helvetica (WinAnsi) has no ₹ glyph (it rendered as a superscript ¹), so
  // PDF headers use "Rs." instead of the ₹ symbol.
  const rupeeLabel = 'Rs.';

  const PAGE_W = wideDaily ? 1190.55 : 841.89; // A3 / A4 landscape
  const MARGIN = wideDaily ? 24 : 40;
  const TABLE_TOP = 188.6;
  const ROW_H = 26;
  const ROW_BOTTOM_LIMIT = wideDaily ? 770 : 526.6;
  const FOOTER_Y = wideDaily ? 786 : 540;
  const usableW = PAGE_W - 2 * MARGIN;

  const C = {
    brand: '#164863',
    groupP1: '#1f5f86',
    groupP2: '#2a7890',
    border: '#cbd5e1',
    rowA: '#ffffff',
    rowB: '#f8fafc',
    labelBg: '#f1f5f9',
    text: '#1e293b',
    sub: '#334155',
    muted: '#64748b',
    pos: '#059669',
    neg: '#dc2626',
    totalBg: '#e2e8f0',
    white: '#ffffff',
  };

  const num = (v) => Number(v || 0).toFixed(2);
  const p1Label = `Period 1 (${fdate1} to ${tdate1})`;
  const p2Label = `Period 2 (${fdate2} to ${tdate2})`;

  // --- Table geometry (centered, like the other comparison reports) ---
  const SUMMARY_COLS = residentialOnly
    ? [380, 380] // Period + Schools = 760
    : [201, 112, 112, 112, 112, 111]; // Period + 5 quantity cols = 760
  const DAILY_COLS = residentialOnly
    ? [56, 120, 110, 110, 150, 120, 110, 110, 150] // Day + P1(Date/Rate/Qty/Rs.) + P2(...) = 1036 (A3)
    : [44, 70, 62, 36, 47, 36, 47, 36, 47, 36, 47, 36, 47, 70, 62, 36, 47, 36, 47, 36, 47, 36, 47, 36, 47]; // Day + P1(Date/Rate + 5×(Qty/Rs.)) + P2(...) = 1138 (A3)
  const dailyPerPeriod = residentialOnly ? 4 : 12; // Date + Rate + (Qty, Rs.) per college, per period
  let COLS = isDaily ? DAILY_COLS : SUMMARY_COLS;
  let TABLE_W = COLS.reduce((a, b) => a + b, 0);
  let TABLE_X = MARGIN + (usableW - TABLE_W) / 2;
  let COL_X = [];
  const layoutTable = () => {
    TABLE_W = COLS.reduce((a, b) => a + b, 0);
    TABLE_X = MARGIN + (usableW - TABLE_W) / 2;
    COL_X = [];
    let acc = TABLE_X;
    COLS.forEach((w) => { COL_X.push(acc); acc += w; });
  };
  layoutTable();

  function cell(x, y, w, h, fill) {
    doc.fillColor(fill).rect(x, y, w, h).fill();
    doc.strokeColor(C.border).lineWidth(1).rect(x, y, w, h).stroke();
  }

  function cellText(str, x, y, w, h, opts = {}) {
    const { size = 9, bold = false, color = C.text, align = 'center' } = opts;
    const s = String(str == null ? '' : str);
    if (!s) return;
    const tx = align === 'left' ? x + 8 : x + 4;
    const tw = align === 'left' ? w - 16 : w - 8;

    // Shrink, then ellipsize, so long values can never overlap the next cell.
    let fitSize = size;
    let outStr = s;
    const fontName = opts.fontName || (bold ? 'Helvetica-Bold' : 'Helvetica');
    doc.font(fontName).fontSize(fitSize);
    if (doc.widthOfString(outStr) > tw) {
      // Day-Wise cells pass noEllipsis: shrink to 6.5pt and draw in full
      // (column widths are sized so this never actually overflows) rather
      // than truncating with "...".
      const minSize = opts.noEllipsis ? 6.5 : 7;
      while (fitSize > minSize && doc.widthOfString(outStr) > tw) {
        fitSize -= 0.5;
        doc.fontSize(fitSize);
      }
      if (!opts.noEllipsis && doc.widthOfString(outStr) > tw) {
        while (outStr.length > 1 && doc.widthOfString(outStr + '...') > tw) {
          outStr = outStr.slice(0, -1);
        }
        outStr += '...';
      }
    }

    doc.font(fontName).fontSize(fitSize).fillColor(color);
    const ty = y + (h - fitSize) / 2 + 1.2;
    doc.text(outStr, tx, ty, { width: tw, align, lineBreak: false });
    doc.fillColor('#000000');
  }

  // Page chrome only (titles + periods); table headers are drawn per section.
  function drawChrome() {
    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.brand)
      .text('R.M.K. GROUP OF INSTITUTIONS', MARGIN, 42, { width: usableW, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.brand)
      .text('FOOD MANAGEMENT SYSTEM', MARGIN, 72, { width: usableW, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(16).fillColor(C.brand)
      .text(
        residentialOnly ? 'ITEM-WISE COMPARISON REPORT — Residential (Schools) Report' : 'ITEM-WISE COMPARISON REPORT',
        MARGIN,
        94,
        { width: usableW, align: 'center', lineBreak: false }
      );
    doc.font('Helvetica').fontSize(10).fillColor(C.sub)
      .text(`Period 1: ${fdate1} to ${tdate1}`, MARGIN, 122, { width: usableW, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(10).fillColor(C.sub)
      .text(`Period 2: ${fdate2} to ${tdate2}`, MARGIN, 138, { width: usableW, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(9).fillColor(C.muted)
      .text(`Generated: ${new Date().toLocaleDateString()}`, MARGIN, 156, { width: usableW, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
    y = TABLE_TOP;
  }

  function newPage() {
    doc.addPage();
    drawChrome();
  }

  function ensureSpace(needed) {
    if (y + needed > ROW_BOTTOM_LIMIT) newPage();
  }

  function drawSummaryHeader() {
    const headers = residentialOnly
      ? ['Period', 'Schools']
      : ['Period', 'RMKEC', 'RMDEC', 'RMKCET', 'Schools', 'Total Issued'];
    headers.forEach((h, i) => {
      cell(COL_X[i], y, COLS[i], ROW_H, C.brand);
      cellText(h, COL_X[i], y, COLS[i], ROW_H, { size: 9, bold: true, color: C.white, align: i === 0 ? 'left' : 'center' });
    });
    y += ROW_H;
  }

  function drawDailyHeader() {
    // Three header rows: Day (spans 3) + grouped periods; Date and Rate
    // (each spans 2) + college names (each spanning Qty/Rs.); then Qty/Rs.
    const colleges = residentialOnly
      ? ['Schools']
      : ['RMKEC', 'RMDEC', 'RMKCET', 'Schools', 'Total'];
    const perPeriod = 2 + colleges.length * 2; // Date + Rate + (Qty, Rs.) per college
    const p2Start = 1 + perPeriod;
    const midTop = y + ROW_H;
    const subTop = y + 2 * ROW_H;
    const H = { size: 7, bold: true, color: C.white, noEllipsis: true };

    cell(COL_X[0], y, COLS[0], 3 * ROW_H, C.brand);
    cellText('Day', COL_X[0], y, COLS[0], 3 * ROW_H, { ...H, align: 'left' });

    const p1W = COLS.slice(1, p2Start).reduce((a, b) => a + b, 0);
    const p2W = COLS.slice(p2Start, p2Start + perPeriod).reduce((a, b) => a + b, 0);
    cell(COL_X[1], y, p1W, ROW_H, C.groupP1);
    cellText(p1Label, COL_X[1], y, p1W, ROW_H, H);
    cell(COL_X[p2Start], y, p2W, ROW_H, C.groupP2);
    cellText(p2Label, COL_X[p2Start], y, p2W, ROW_H, H);

    // Date and Rate cells span the college + Qty/Rs. rows.
    cell(COL_X[1], midTop, COLS[1], 2 * ROW_H, C.brand);
    cellText('Date', COL_X[1], midTop, COLS[1], 2 * ROW_H, { ...H, align: 'left' });
    cell(COL_X[2], midTop, COLS[2], 2 * ROW_H, C.brand);
    cellText('Rate (Rs./kg)', COL_X[2], midTop, COLS[2], 2 * ROW_H, { ...H, size: 6.5 });
    cell(COL_X[p2Start], midTop, COLS[p2Start], 2 * ROW_H, C.brand);
    cellText('Date', COL_X[p2Start], midTop, COLS[p2Start], 2 * ROW_H, { ...H, align: 'left' });
    cell(COL_X[p2Start + 1], midTop, COLS[p2Start + 1], 2 * ROW_H, C.brand);
    cellText('Rate (Rs./kg)', COL_X[p2Start + 1], midTop, COLS[p2Start + 1], 2 * ROW_H, { ...H, size: 6.5 });

    colleges.forEach((label, ci) => {
      const p1CollegeX = COL_X[3 + ci * 2];
      const p1CollegeW = COLS[3 + ci * 2] + COLS[4 + ci * 2];
      const p2CollegeX = COL_X[p2Start + 2 + ci * 2];
      const p2CollegeW = COLS[p2Start + 2 + ci * 2] + COLS[p2Start + 3 + ci * 2];
      cell(p1CollegeX, midTop, p1CollegeW, ROW_H, C.brand);
      cellText(label, p1CollegeX, midTop, p1CollegeW, ROW_H, H);
      cell(p2CollegeX, midTop, p2CollegeW, ROW_H, C.brand);
      cellText(label, p2CollegeX, midTop, p2CollegeW, ROW_H, H);

      cell(p1CollegeX, subTop, COLS[3 + ci * 2], ROW_H, C.brand);
      cellText('Qty', p1CollegeX, subTop, COLS[3 + ci * 2], ROW_H, { ...H, size: 6.5 });
      cell(p1CollegeX + COLS[3 + ci * 2], subTop, COLS[4 + ci * 2], ROW_H, C.brand);
      cellText(rupeeLabel, p1CollegeX + COLS[3 + ci * 2], subTop, COLS[4 + ci * 2], ROW_H, { ...H, size: 6.5 });
      cell(p2CollegeX, subTop, COLS[p2Start + 2 + ci * 2], ROW_H, C.brand);
      cellText('Qty', p2CollegeX, subTop, COLS[p2Start + 2 + ci * 2], ROW_H, { ...H, size: 6.5 });
      cell(p2CollegeX + COLS[p2Start + 2 + ci * 2], subTop, COLS[p2Start + 3 + ci * 2], ROW_H, C.brand);
      cellText(rupeeLabel, p2CollegeX + COLS[p2Start + 2 + ci * 2], subTop, COLS[p2Start + 3 + ci * 2], ROW_H, { ...H, size: 6.5 });
    });
    y += 3 * ROW_H;
  }

  function drawRow(values, opts = {}) {
    const { bg = C.rowA, bold = false } = opts;
    values.forEach((v, i) => {
      cell(COL_X[i], y, COLS[i], ROW_H, bg);
      const isDiffValue = opts.diffFrom !== undefined && i >= opts.diffFrom;
      const color = isDiffValue ? (Number(v) >= 0 ? C.pos : C.neg) : C.text;
      cellText(v, COL_X[i], y, COLS[i], ROW_H, {
        size: 9,
        bold,
        color,
        align: i === 0 ? 'left' : 'center',
      });
    });
    y += ROW_H;
  }

  function drawHeading(text) {
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.brand)
      .text(text, TABLE_X, y, { width: TABLE_W, align: 'left', lineBreak: false });
    doc.fillColor('#000000');
    y += 22;
  }

  let y = TABLE_TOP;
  drawChrome();

  for (const data of reportData) {
    const p1 = data.period1 || {};
    const p2 = data.period2 || {};
    const p1Vals = (residentialOnly
      ? [p1.RMKSCHOOL_quantity]
      : [p1.RMK_quantity, p1.RMD_quantity, p1.RMKCET_quantity, p1.RMKSCHOOL_quantity, p1.Issued_quantity]
    ).map(Number);
    const p2Vals = (residentialOnly
      ? [p2.RMKSCHOOL_quantity]
      : [p2.RMK_quantity, p2.RMD_quantity, p2.RMKCET_quantity, p2.RMKSCHOOL_quantity, p2.Issued_quantity]
    ).map(Number);
    const diffVals = p2Vals.map((v, i) => v - (p1Vals[i] || 0));

    if (isMonthly && Array.isArray(data.monthly) && data.monthly.length) {
      ensureSpace(30 + 3 * ROW_H);
      drawHeading(`Item: ${data.item}`);

      data.monthly.forEach((month, mIdx) => {
        const unmatched = month.unmatched !== undefined;
        const dataRows = unmatched ? 3 : 4; // header + period rows (+ difference)
        ensureSpace(52 + dataRows * ROW_H + ROW_H);

        const p1MonthStr = month.period1 ? `${month.period1.monthName} ${month.period1.year}` : 'No corresponding month in Period 1';
        const p2MonthStr = month.period2 ? `${month.period2.monthName} ${month.period2.year}` : 'No corresponding month in Period 2';
        doc.font('Helvetica-Bold').fontSize(12).fillColor(C.brand)
          .text(`MONTH ${month.comparisonIndex || mIdx + 1}`, TABLE_X, y, { width: TABLE_W, align: 'left', lineBreak: false });
        y += 18;
        doc.font('Helvetica').fontSize(9.5).fillColor(C.sub)
          .text(`Period 1: ${p1MonthStr}`, TABLE_X, y, { width: TABLE_W, align: 'left', lineBreak: false });
        y += 14;
        doc.font('Helvetica').fontSize(9.5).fillColor(C.sub)
          .text(`Period 2: ${p2MonthStr}`, TABLE_X, y, { width: TABLE_W, align: 'left', lineBreak: false });
        doc.fillColor('#000000');
        y += 20;

        drawSummaryHeader();
        const rowVals = (p) => {
          if (!p) return null;
          const cols = residentialOnly
            ? ['Period', p.RMKSCHOOL_quantity]
            : ['Period', p.RMK_quantity, p.RMD_quantity, p.RMKCET_quantity, p.RMKSCHOOL_quantity, p.Issued_quantity];
          return cols.map((v, i) => (i === 0 ? v : num(v)));
        };
        const emptyCols = residentialOnly ? ['-'] : ['-', '-', '-', '-', '-'];
        if (month.period1) drawRow(['Period 1', ...rowVals(month.period1).slice(1)], { bg: C.labelBg, bold: true });
        else drawRow(['Period 1', ...emptyCols], { bg: C.labelBg, bold: true });
        if (month.period2) drawRow(['Period 2', ...rowVals(month.period2).slice(1)], { bg: C.labelBg, bold: true });
        else drawRow(['Period 2', ...emptyCols], { bg: C.labelBg, bold: true });

        if (!unmatched && month.difference) {
          const d = month.difference;
          drawRow(
            residentialOnly
              ? ['Difference', num(d.RMKSCHOOL_quantity)]
              : ['Difference', num(d.RMK_quantity), num(d.RMD_quantity), num(d.RMKCET_quantity), num(d.RMKSCHOOL_quantity), num(d.Issued_quantity)],
            { bg: C.totalBg, bold: true, diffFrom: 1 }
          );
        } else if (unmatched) {
          const label = month.unmatched === 'period1'
            ? 'No corresponding month in Period 1'
            : 'No corresponding month in Period 2';
          cell(TABLE_X, y, TABLE_W, ROW_H, C.totalBg);
          cellText(label, TABLE_X, y, TABLE_W, ROW_H, { size: 9, bold: true, color: C.neg, align: 'left' });
          y += ROW_H;
        }
        y += 14; // gap between months
      });
    } else if (isDaily && data.daily) {
      // [legacyQty, shortQty, legacyAmount, shortAmount] per college.
      const dailyColleges = residentialOnly
        ? [['RMKSCHOOL_quantity', 'schools', 'RMKSCHOOL_amount', 'schoolsAmount']]
        : [
            ['RMK_quantity', 'rmkec', 'RMK_amount', 'rmkecAmount'],
            ['RMD_quantity', 'rmdec', 'RMD_amount', 'rmdecAmount'],
            ['RMKCET_quantity', 'rmkcet', 'RMKCET_amount', 'rmkcetAmount'],
            ['RMKSCHOOL_quantity', 'schools', 'RMKSCHOOL_amount', 'schoolsAmount'],
            ['Issued_quantity', 'total', 'Issued_amount', 'totalAmount'],
          ];
      const qtyOf = (d, legacy, short) => (d ? Number(d[legacy] ?? d[short] ?? 0) : null);
      const amtOf = (d, legacyA, shortA, legacyQ, shortQ) => {
        if (!d) return null;
        const amt = d[legacyA] ?? d[shortA];
        if (amt !== undefined && amt !== null) return Number(amt);
        const q = qtyOf(d, legacyQ, shortQ);
        return d.rate ? q * Number(d.rate) : null;
      };
      const rateOf = (d) => {
        if (!d) return '-';
        const ur = Number(d.unitRate);
        if (ur > 0) return num(ur);
        if (d.unitRate !== undefined) return '-';
        const tq = qtyOf(d, 'Issued_quantity', 'total');
        const ta = amtOf(d, 'Issued_amount', 'totalAmount', 'Issued_quantity', 'total');
        return tq > 0 && ta !== null ? num(ta / tq) : '-';
      };
      const dailyPeriodCells = (d) => [
        d ? d.date : '-',
        rateOf(d),
        ...dailyColleges.flatMap(([legacyQ, shortQ, legacyA, shortA]) => {
          const q = qtyOf(d, legacyQ, shortQ);
          const a = amtOf(d, legacyA, shortA, legacyQ, shortQ);
          return [q === null ? '-' : num(q), a === null ? '-' : num(a)];
        }),
      ];
      // Rate is per-day only; the Total row always shows '-'.
      const dailyTotalRate = () => '-';
      const dailyTotalCells = (days) =>
        dailyColleges.flatMap(([legacyQ, shortQ, legacyA, shortA]) => [
          num(days.reduce((acc, d) => acc + (qtyOf(d, legacyQ, shortQ) || 0), 0)),
          num(days.reduce((acc, d) => acc + (amtOf(d, legacyA, shortA, legacyQ, shortQ) || 0), 0)),
        ]);

      ensureSpace(30 + 3 * ROW_H + ROW_H);
      drawHeading(`Item: ${data.item}`);
      drawDailyHeader();

      const p1Days = data.daily.period1 || [];
      const p2Days = data.daily.period2 || [];
      const maxDays = Math.max(p1Days.length, p2Days.length);
      for (let d = 0; d < maxDays; d++) {
        if (y + ROW_H > ROW_BOTTOM_LIMIT) {
          newPage();
          drawDailyHeader();
        }
        const d1 = p1Days[d];
        const d2 = p2Days[d];
        const bg = d % 2 === 0 ? C.rowA : C.rowB;
        const cells = [
          `Day ${d + 1}`,
          ...dailyPeriodCells(d1),
          ...dailyPeriodCells(d2),
        ];
        const p2DateIdx = 1 + dailyPerPeriod;
        cells.forEach((v, i) => {
          cell(COL_X[i], y, COLS[i], ROW_H, bg);
          cellText(v, COL_X[i], y, COLS[i], ROW_H, { size: residentialOnly ? 7 : 6.5, noEllipsis: true, align: i === 0 || i === 1 || i === p2DateIdx ? 'left' : 'center' });
        });
        y += ROW_H;
      }
      if (maxDays > 0) {
        // Total footer row: sums of every Qty and ₹ column, per period.
        if (y + ROW_H > ROW_BOTTOM_LIMIT) {
          newPage();
          drawDailyHeader();
        }
        const totalCells = [
          'Total',
          '-',
          dailyTotalRate(p1Days),
          ...dailyTotalCells(p1Days),
          '-',
          dailyTotalRate(p2Days),
          ...dailyTotalCells(p2Days),
        ];
        totalCells.forEach((v, i) => {
          cell(COL_X[i], y, COLS[i], ROW_H, C.totalBg);
          cellText(v, COL_X[i], y, COLS[i], ROW_H, { size: residentialOnly ? 7 : 6.5, bold: true, noEllipsis: true, align: i === 0 || i === 1 || i === 1 + dailyPerPeriod ? 'left' : 'center' });
        });
        y += ROW_H;
      }
      if (maxDays === 0) {
        cell(TABLE_X, y, TABLE_W, ROW_H, C.rowA);
        cellText('No data for these dates.', TABLE_X, y, TABLE_W, ROW_H, { size: 9, color: C.sub, align: 'center' });
        y += ROW_H;
      }
    } else {
      // Summary view.
      ensureSpace(30 + 4 * ROW_H);
      drawHeading(`Item: ${data.item}`);
      drawSummaryHeader();
      drawRow([p1Label, ...p1Vals.map(num)], { bg: C.labelBg, bold: true });
      drawRow([p2Label, ...p2Vals.map(num)], { bg: C.labelBg, bold: true });
      drawRow(['Difference (Period 2 - Period 1)', ...diffVals.map(num)], { bg: C.totalBg, bold: true, diffFrom: 1 });
    }

    y += 18; // gap between items
  }

  // Footer on the last page only, at the same position as the other reports.
  doc.font('Helvetica-Oblique').fontSize(8).fillColor(C.muted)
    .text('RMKStockMate Food Management System', MARGIN, FOOTER_Y, { width: usableW, align: 'center', lineBreak: false });
  doc.fillColor('#000000');

  return docToBuffer(doc);
}

/**
 * Generate an Event Menu PDF matching RMKStockMate report branding,
 * showing only non-empty meals and non-empty Non-Veg / Common / Veg columns.
 */
async function generateEventMenuPDF(ev) {
  const doc = createDoc(false); // A4 portrait
  const PAGE_W = 595.28;
  const MARGIN = 40;
  const usableW = PAGE_W - 2 * MARGIN;
  const FOOTER_Y = 790;
  const ROW_H = 22;

  const eventDate = String(ev.event_date || '').slice(0, 10);
  drawHeader(doc, 'EVENT MENU REPORT', [
    `Event: ${ev.event_name || '-'}`,
    `Institution: ${ev.institution || '-'}   |   Date: ${eventDate}${ev.day ? ` (${ev.day})` : ''}   |   People: ${ev.no_of_people || '-'}`,
  ]);
  let y = (Number.isFinite(doc.y) ? doc.y : 160) + 10;

  let meals = [];
  try {
    meals = typeof ev.meal_details === 'string' ? JSON.parse(ev.meal_details) : ev.meal_details || [];
  } catch {
    meals = [];
  }

  // Standard meal types in their usual order; custom types after them.
  const nonEmptyMeals = sortMealsByTypeOrder(
    (Array.isArray(meals) ? meals : []).filter(
      (m) => Array.isArray(m?.items) && m.items.length > 0
    )
  );

  // Sections per meal, in canonical order (see utils/eventMenuSections.js):
  // Sweets centered on top, Non-Veg | Veg side by side, Common Items
  // centered, Desserts centered at the bottom. Empty sections are skipped;
  // a lone Non-Veg/Veg stays on its own side of the middle row.
  const centeredW = Math.round(usableW * 0.62);
  const centeredX = MARGIN + Math.round((usableW - centeredW) / 2);
  const halfGap = 12;
  const halfW = (usableW - halfGap) / 2;

  const drawItemRow = (item, x, w, bg) => {
    doc.rect(x, y, w, ROW_H).fillAndStroke(bg, '#cbd5e1');
    if (item) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b')
        .text(item.name || '', x + 8, y + 6, { width: w - 64, lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a')
        .text(String(item.quantity || ''), x + w - 56, y + 6, { width: 48, align: 'right', lineBreak: false });
    }
  };

  for (const meal of nonEmptyMeals) {
    const groups = groupMealItemsBySection(meal.items);
    const sectionByKey = Object.fromEntries(EVENT_MENU_SECTIONS.map((s) => [s.key, s]));
    const has = (key) => groups[key].length > 0;
    if (!EVENT_MENU_SECTIONS.some((s) => groups[s.key].length)) continue;

    const ensureSpace = (needed) => {
      if (y + needed > FOOTER_Y - 10) {
        doc.addPage();
        y = MARGIN;
      }
    };

    // Full-width centered section (Sweets / Common Items / Desserts).
    const drawCenteredSection = (section) => {
      const items = groups[section.key];
      ensureSpace(ROW_H + items.length * ROW_H);
      doc.rect(centeredX, y, centeredW, ROW_H).fillAndStroke(section.color, '#cbd5e1');
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff')
        .text(section.label, centeredX + 6, y + 6, { width: centeredW - 12, align: 'center', lineBreak: false });
      y += ROW_H;
      items.forEach((item, r) => {
        drawItemRow(item, centeredX, centeredW, r % 2 === 0 ? '#ffffff' : section.bg);
        y += ROW_H;
      });
      y += 16;
    };

    ensureSpace(24 + ROW_H * 2);

    // Meal banner
    const formattedMealTime = formatEventMealTime(meal.meal_time);
    const mealHeading = formattedMealTime ? `${meal.mealType || 'Meal'}  |  ${formattedMealTime}` : (meal.mealType || 'Meal');
    doc.rect(MARGIN, y, usableW, 24).fill('#164863');
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff')
      .text(mealHeading, MARGIN + 10, y + 6, { width: usableW - 20, lineBreak: false });
    y += 24;

    if (has('sweets')) drawCenteredSection(sectionByKey.sweets);

    if (has('non_veg') || has('veg')) {
      const left = has('non_veg') ? groups.non_veg : [];
      const right = has('veg') ? groups.veg : [];
      const rows = Math.max(left.length, right.length, 1);
      ensureSpace(ROW_H + rows * ROW_H);
      // Headers (each side keeps its own column position)
      if (has('non_veg')) {
        doc.rect(MARGIN, y, halfW, ROW_H).fillAndStroke(sectionByKey.non_veg.color, '#cbd5e1');
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff')
          .text(sectionByKey.non_veg.label, MARGIN + 6, y + 6, { width: halfW - 12, align: 'center', lineBreak: false });
      }
      if (has('veg')) {
        const vx = MARGIN + halfW + halfGap;
        doc.rect(vx, y, halfW, ROW_H).fillAndStroke(sectionByKey.veg.color, '#cbd5e1');
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff')
          .text(sectionByKey.veg.label, vx + 6, y + 6, { width: halfW - 12, align: 'center', lineBreak: false });
      }
      y += ROW_H;
      // Shared rows (absent side draws an empty tinted cell)
      for (let r = 0; r < rows; r++) {
        if (has('non_veg')) {
          drawItemRow(left[r], MARGIN, halfW, r % 2 === 0 ? '#ffffff' : sectionByKey.non_veg.bg);
        }
        if (has('veg')) {
          drawItemRow(right[r], MARGIN + halfW + halfGap, halfW, r % 2 === 0 ? '#ffffff' : sectionByKey.veg.bg);
        }
        y += ROW_H;
      }
      y += 16;
    }

    if (has('common')) drawCenteredSection(sectionByKey.common);
    if (has('desserts')) drawCenteredSection(sectionByKey.desserts);
  }

  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748b')
    .text('RMKStockMate Food Management System', MARGIN, FOOTER_Y, { width: usableW, align: 'center', lineBreak: false });
  doc.fillColor('#000000');

  return docToBuffer(doc);
}

/**
 * Generate a Vendor List PDF matching RMKStockMate report branding.
 * Safely handles empty vendor lists and guards all coordinates as finite numbers.
 */
async function generateVendorListPDF(vendors = [], subtitle = 'All Vendors') {
  const doc = createDoc(true); // A4 landscape
  const PAGE_W = 841.89;
  const MARGIN = 40;
  const usableW = PAGE_W - 2 * MARGIN;
  const FOOTER_Y = 540;
  const ROW_H = 22;

  drawHeader(doc, 'VENDOR DETAILS REPORT', [
    subtitle,
    `Total Vendors: ${Array.isArray(vendors) ? vendors.length : 0}`,
  ]);
  let y = (Number.isFinite(doc.y) ? doc.y : 160) + 10;

  const cols = [
    { label: 'S.No', width: 50, align: 'center' },
    { label: 'Vendor Name', width: 190, align: 'left' },
    { label: 'Address', width: 250, align: 'left' },
    { label: 'License No', width: 145, align: 'center' },
    { label: 'Validity', width: usableW - 635, align: 'center' },
  ];

  const drawTableHeader = () => {
    let cx = MARGIN;
    cols.forEach((c) => {
      doc.rect(cx, y, c.width, ROW_H).fillAndStroke('#164863', '#cbd5e1');
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff')
        .text(c.label, cx + 6, y + 6, { width: c.width - 12, align: c.align, lineBreak: false });
      cx += c.width;
    });
    y += ROW_H;
  };

  drawTableHeader();

  const list = Array.isArray(vendors) ? vendors : [];
  if (list.length === 0) {
    doc.rect(MARGIN, y, usableW, ROW_H).fillAndStroke('#ffffff', '#cbd5e1');
    doc.font('Helvetica').fontSize(9.5).fillColor('#64748b')
      .text('No vendors found.', MARGIN, y + 6, { width: usableW, align: 'center', lineBreak: false });
    y += ROW_H;
  } else {
    list.forEach((v, idx) => {
      if (y + ROW_H > FOOTER_Y - 10) {
        doc.addPage();
        y = MARGIN;
        drawTableHeader();
      }
      const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
      const values = [
        String(idx + 1),
        String(v?.name || '-'),
        String(v?.address || '-'),
        String(v?.license_no || '-'),
        String(v?.validity || '-'),
      ];
      let cx = MARGIN;
      cols.forEach((c, i) => {
        doc.rect(cx, y, c.width, ROW_H).fillAndStroke(bg, '#cbd5e1');
        doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b')
          .text(values[i], cx + 6, y + 6, { width: c.width - 12, align: c.align, lineBreak: false, ellipsis: true });
        cx += c.width;
      });
      y += ROW_H;
    });
  }

  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748b')
    .text('RMKStockMate Food Management System', MARGIN, FOOTER_Y, { width: usableW, align: 'center', lineBreak: false });
  doc.fillColor('#000000');

  return docToBuffer(doc);
}

// ---------------------------------------------------------------------
// Dashboard expense PDFs (emailed from the Dashboard toolbar).
//
// These mirror the printed Dashboard layouts ("Print All Expenses" /
// "Print Weekly Expense" in Dashboard.jsx) as crisp vector drawings on a
// single A4 landscape page each. Helvetica (WinAnsi) has no ₹ glyph (see
// generateItemComparisonPDF), so amounts are drawn with the "Rs." label
// used by every other PDF in this file; the ₹0 empty states therefore
// read "Rs. 0.00".
//
// Data shapes (all optional / tolerant):
//   generateAllExpensesPDF({
//     today:   [{ name, value }],          // aliases: todayData, barGraphData
//     monthly: [{ name, value }],          // aliases: monthlyData, pieChartData
//     weekly:  [{ date, count|value }],    // aliases: lineChartData, last7Days
//   })
//   generateWeeklyExpensePDF({
//     weekly:           [{ date, count|value }],
//     weeklyCategories: [{ name, value }], // aliases: weeklyCategoryData
//   })
// Every coordinate is finite-checked before it reaches PDFKit, and zero /
// empty datasets render the same clean empty states as the dashboard.
// ---------------------------------------------------------------------

const EXPENSE_DONUT_COLORS = [
  '#0f4c6c', '#15803d', '#b91c1c', '#b45309', '#6d28d9',
  '#0e7490', '#be123c', '#4338ca', '#4d7c0f', '#374151',
];
const EXPENSE_OTHER_COLOR = '#374151';

function expNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function expFinite(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function expInr(v) {
  return expNum(v).toLocaleString('en-IN');
}

function expMoney(v) {
  return `Rs. ${expInr(v)}`;
}

const expTrim2 = (n) => parseFloat(Number(n).toFixed(2)).toString();

// Compact axis label (mirrors the dashboard's formatINRShort, with Rs.).
function expShort(v) {
  const n = expNum(v);
  const abs = Math.abs(n);
  if (abs >= 1e7) return `Rs. ${expTrim2(n / 1e7)} Cr`;
  if (abs >= 1e5) return `Rs. ${expTrim2(n / 1e5)} L`;
  if (abs >= 1e3) return `Rs. ${expTrim2(n / 1e3)}k`;
  return `Rs. ${expInr(n)}`;
}

function normalizeExpenseCategories(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({
      name: String(r?.name ?? r?.category ?? r?.category_name ?? '').trim() || 'Uncategorized',
      value: expNum(r?.value ?? r?.amount ?? r?.totalAmount ?? r?.total_amount ?? 0),
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
}

function expenseRowDate(row) {
  const raw = row?.date ?? row?.day ?? '';
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${raw.getFullYear()}-${m}-${d}`;
  }
  return String(raw ?? '').trim();
}

function normalizeWeeklyExpenseRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const date = expenseRowDate(row);
    const isFullDate = /^\d{4}-\d{2}-\d{2}/.test(date);
    return {
      date: date || '-',
      xLabel: isFullDate ? date.slice(8, 10) : date || '-',
      value: Math.max(0, expNum(row?.count ?? row?.value ?? row?.amount ?? row?.totalAmount ?? row?.total_amount ?? 0)),
    };
  });
}

function pickExpenseArray(data, keys) {
  if (!data || typeof data !== 'object') return [];
  for (const key of keys) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}

const EXPENSE_TODAY_KEYS = ['today', 'todayData', 'todayExpense', 'todaysExpense', 'todayCategories', 'barGraphData'];
const EXPENSE_MONTHLY_KEYS = ['monthly', 'monthlyData', 'monthlyExpense', 'currentMonth', 'monthData', 'pieChartData'];
const EXPENSE_WEEKLY_KEYS = ['weekly', 'weeklyData', 'weekData', 'weeklyExpense', 'week', 'last7Days', 'lineChartData'];
const EXPENSE_WEEKLY_CATEGORY_KEYS = [
  'weeklyCategories', 'weeklyCategoryData', 'weeklyByCategory', 'weekByCategory',
  'categories', 'byCategory', 'weeklyCategory',
];

// Donut slices + legend rows, mirroring Dashboard.jsx renderPrintDonut:
// with groupSmall, only the top categories (first 5, each >= 4%) keep their
// own slice and everything else rolls into a single "Other" slice, while
// the legend still lists every category separately (rolled-up ones get an
// "(Other)" suffix). Without groupSmall every category is its own slice.
function buildExpenseDonut(list, { groupSmall = false } = {}) {
  const total = list.reduce((sum, r) => sum + r.value, 0);
  if (!list.length || !(total > 0)) {
    return { total: 0, slices: [], legend: [], groupedIndices: new Set() };
  }
  const groupedIndices = new Set();
  let slices;
  if (groupSmall && list.length > 5) {
    const top = [];
    let otherSum = 0;
    list.forEach((item, idx) => {
      if (idx < 5 && item.value / total >= 0.04) {
        top.push({ name: item.name, value: item.value, color: EXPENSE_DONUT_COLORS[idx % EXPENSE_DONUT_COLORS.length], isOther: false });
      } else {
        otherSum += item.value;
        groupedIndices.add(idx);
      }
    });
    slices = otherSum > 0
      ? [...top, { name: 'Other', value: otherSum, color: EXPENSE_OTHER_COLOR, isOther: true }]
      : top;
  } else {
    slices = list.map((item, idx) => ({
      name: item.name,
      value: item.value,
      color: EXPENSE_DONUT_COLORS[idx % EXPENSE_DONUT_COLORS.length],
      isOther: false,
    }));
  }
  const legend = list.map((item, idx) => {
    const grouped = groupedIndices.has(idx);
    return {
      name: item.name,
      value: item.value,
      pct: (item.value / total) * 100,
      color: grouped ? EXPENSE_OTHER_COLOR : EXPENSE_DONUT_COLORS[idx % EXPENSE_DONUT_COLORS.length],
      grouped,
    };
  });
  return { total, slices, legend, groupedIndices };
}

// Shrink-to-fit (then ellipsise) so a long label can never spill its cell.
// Fits against maxWidth-2: a string measured at exactly the box width can
// still wrap its last word in PDFKit, which would overlap the next row.
function fitExpenseText(doc, str, maxWidth, baseSize, bold = false) {
  const s = String(str == null ? '' : str);
  const fontName = bold ? 'Helvetica-Bold' : 'Helvetica';
  const limit = Math.max(10, expFinite(maxWidth, 10) - 2);
  let size = Math.max(6.5, expFinite(baseSize, 9));
  let out = s;
  doc.font(fontName).fontSize(size);
  while (size > 6.5 && doc.widthOfString(out) > limit) {
    size -= 0.5;
    doc.fontSize(size);
  }
  if (doc.widthOfString(out) > limit) {
    while (out.length > 1 && doc.widthOfString(`${out}...`) > limit) out = out.slice(0, -1);
    out += '...';
  }
  return { text: out, size, fontName };
}

function drawExpenseHeader(doc, title) {
  const PAGE_W = 841.89;
  const MARGIN = 40;
  const cw = PAGE_W - 2 * MARGIN;
  const muted = '#64748b';
  doc.font('Helvetica-Bold').fontSize(20).fillColor(RMK_DARK)
    .text('R.M.K. GROUP OF INSTITUTIONS', MARGIN, 36, { width: cw, align: 'center', lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(13).fillColor(RMK_DARK)
    .text('FOOD MANAGEMENT SYSTEM', MARGIN, 64, { width: cw, align: 'center', lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(16).fillColor(RMK_DARK)
    .text(title, MARGIN, 86, { width: cw, align: 'center', lineBreak: false });
  doc.font('Helvetica').fontSize(9).fillColor(muted)
    .text(`Generated: ${new Date().toLocaleDateString()}`, MARGIN, 108, { width: cw, align: 'center', lineBreak: false });
  doc.fillColor('#000000');
}

function drawExpenseFooter(doc) {
  doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748b')
    .text('RMKStockMate Food Management System', 40, 540, { width: 761.89, align: 'center', lineBreak: false });
  doc.fillColor('#000000');
}

function drawExpenseCard(doc, x, y, w, h, title) {
  const cx = expFinite(x);
  const cy = expFinite(y);
  const cw = expFinite(w);
  const ch = expFinite(h);
  if (!(cw > 0 && ch > 0)) return;
  const radius = Math.max(0, Math.min(10, cw / 2, ch / 2));
  doc.roundedRect(cx, cy, cw, ch, radius).fillAndStroke('#ffffff', '#cbd5e1');
  const label = fitExpenseText(doc, title, cw - 16, 13, true);
  doc.font(label.fontName).fontSize(label.size).fillColor('#0f4c6c')
    .text(label.text, cx + 8, cy + 10, { width: cw - 16, align: 'center', lineBreak: false });
  doc.fillColor('#000000');
}

function drawEmptyExpense(doc, cx, cy, message) {
  const ccx = expFinite(cx);
  const ccy = expFinite(cy);
  if (!Number.isFinite(ccx) || !Number.isFinite(ccy)) return;
  doc.font('Helvetica-Bold').fontSize(20).fillColor(RMK_DARK)
    .text('Rs. 0.00', ccx - 100, ccy - 14, { width: 200, align: 'center', lineBreak: false });
  doc.font('Helvetica').fontSize(9).fillColor('#64748b')
    .text(message, ccx - 110, ccy + 12, { width: 220, align: 'center', lineBreak: false });
  doc.fillColor('#000000');
}

// Vector donut: each slice is an arc path (outer arc, then the inner arc
// back) filled with its category colour, with a white % label on the ring
// for slices of at least 4% and the total in the middle.
function drawExpenseDonut(doc, cxRaw, cyRaw, outerRRaw, innerRRaw, slices, totalRaw) {
  const cx = expFinite(cxRaw);
  const cy = expFinite(cyRaw);
  const outerR = expFinite(outerRRaw);
  const innerR = expFinite(innerRRaw);
  const total = expNum(totalRaw);
  if (!(outerR > 0) || !(innerR >= 0) || innerR >= outerR || !(total > 0) || !Array.isArray(slices) || !slices.length) {
    return;
  }
  const point = (r, deg) => {
    const rad = (deg * Math.PI) / 180;
    const px = cx + r * Math.cos(rad);
    const py = cy + r * Math.sin(rad);
    return Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
  };

  if (slices.length === 1) {
    doc.fillColor(slices[0].color).circle(cx, cy, outerR).fill();
    if (innerR > 0) doc.fillColor('#ffffff').circle(cx, cy, innerR).fill();
  } else {
    let cumulative = -90; // start at the top, sweep clockwise like Recharts
    for (const slice of slices) {
      const span = (expNum(slice.value) / total) * 360;
      const pad = span > 2 ? 1 : 0; // half of Recharts' 2deg padding per side
      const start = cumulative + pad;
      const end = cumulative + span - pad;
      cumulative += span;
      if (!(end > start) || !Number.isFinite(start) || !Number.isFinite(end)) continue;
      const steps = Math.max(2, Math.ceil((end - start) / 3));
      const outerPts = [];
      const innerPts = [];
      let ok = true;
      for (let i = 0; i <= steps; i++) {
        const a = start + ((end - start) * i) / steps;
        const op = point(outerR, a);
        const ip = point(innerR, a);
        if (!op || !ip) { ok = false; break; }
        outerPts.push(op);
        innerPts.push(ip);
      }
      if (!ok || innerR <= 0) continue;
      doc.fillColor(slice.color || '#374151').moveTo(outerPts[0].x, outerPts[0].y);
      outerPts.slice(1).forEach((p) => doc.lineTo(p.x, p.y));
      for (let i = innerPts.length - 1; i >= 0; i--) doc.lineTo(innerPts[i].x, innerPts[i].y);
      doc.closePath().fill();
    }
    if (innerR > 0) {
      // Re-cover any hairline gaps at the centre with the card background.
      doc.fillColor('#ffffff').circle(cx, cy, innerR).fill();
    }
  }

  // White percentage labels inside the ring (>= 4% only, like the print donut).
  let cumulative = -90;
  for (const slice of slices) {
    const span = (expNum(slice.value) / total) * 360;
    const midAngle = cumulative + span / 2;
    cumulative += span;
    const pct = expNum(slice.value) / total;
    if (!(pct >= 0.04) || slices.length === 1) continue;
    const midR = (outerR + innerR) / 2;
    const p = point(midR, midAngle);
    if (!p) continue;
    const label = `${Math.round(pct * 100)}%`;
    doc.font('Helvetica-Bold').fontSize(8);
    const w = doc.widthOfString(label);
    if (!Number.isFinite(w) || !(w > 0)) continue;
    doc.fillColor('#ffffff').text(label, p.x - w / 2, p.y - 4, { width: w, align: 'center', lineBreak: false });
  }

  // Centre readout: TOTAL + amount, shrunk to fit inside the hole.
  const centreW = Math.max(40, innerR * 2 + 24);
  const totalFit = fitExpenseText(doc, expMoney(total), centreW, 12, true);
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748b')
    .text('TOTAL', cx - centreW / 2, cy - 13, { width: centreW, align: 'center', lineBreak: false });
  doc.font(totalFit.fontName).fontSize(totalFit.size).fillColor(RMK_DARK)
    .text(totalFit.text, cx - centreW / 2, cy - 2, { width: centreW, align: 'center', lineBreak: false });
  doc.fillColor('#000000');
}

function expenseLegendMetrics(count, maxH) {
  let fontSize = count <= 8 ? 9 : count <= 12 ? 8.5 : 7.5;
  let rowH = fontSize + 4.5;
  if (rowH * count > maxH) {
    rowH = maxH / count;
    fontSize = Math.max(6.5, Math.min(fontSize, rowH - 2.5));
  }
  return { fontSize, rowH, height: rowH * count };
}

function drawExpenseLegend(doc, xRaw, yRaw, wRaw, maxHRaw, legend) {
  const x = expFinite(xRaw);
  const startY = expFinite(yRaw);
  const w = expFinite(wRaw);
  const maxH = expFinite(maxHRaw);
  if (!(w > 0) || !(maxH > 0) || !Array.isArray(legend) || !legend.length) return;
  const { fontSize, rowH } = expenseLegendMetrics(legend.length, maxH);
  let y = startY;
  for (const row of legend) {
    if (y + rowH > startY + maxH) break; // never draw outside the card
    const valueLabel = `${expMoney(row.value)} (${expNum(row.pct).toFixed(1)}%)`;
    doc.font('Helvetica-Bold').fontSize(fontSize);
    const valueW = doc.widthOfString(valueLabel);
    if (Number.isFinite(valueW) && valueW > 0) {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        doc.fillColor(row.color || '#374151').rect(x, y + Math.max(0, (rowH - 8) / 2), 8, 8).fill();
      }
      const nameMaxW = Math.max(20, w - valueW - 18);
      const nameLabel = `${row.name}${row.grouped ? ' (Other)' : ''}`;
      const nameFit = fitExpenseText(doc, nameLabel, nameMaxW, fontSize, false);
      doc.font(nameFit.fontName).fontSize(nameFit.size).fillColor(row.grouped ? '#475569' : '#0f172a')
        .text(nameFit.text, x + 13, y + Math.max(0, (rowH - nameFit.size) / 2), { width: nameMaxW, align: 'left', lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(fontSize).fillColor(row.grouped ? '#475569' : '#0f172a')
        .text(valueLabel, x + w - valueW - 2, y + Math.max(0, (rowH - fontSize) / 2), { width: valueW + 2, align: 'right', lineBreak: false });
    }
    y += rowH;
  }
  doc.fillColor('#000000');
}

// Donut with its legend directly below it, the pair vertically centred in
// the space under the card title (long legends fill the card; short ones
// stay balanced instead of leaving a half-empty card).
function drawExpenseDonutCard(doc, cardX, cardY, cardW, cardH, donut, outerR, innerR) {
  const contentTop = expFinite(cardY) + 34;
  const contentH = Math.max(0, expFinite(cardH) - 34 - 8);
  const legendMaxH = Math.max(0, contentH - outerR * 2 - 14);
  const { height: legendH } = expenseLegendMetrics(donut.legend.length, legendMaxH);
  const blockH = outerR * 2 + 14 + legendH;
  const donutCy = contentTop + Math.max(0, (contentH - blockH) / 2) + outerR;
  drawExpenseDonut(doc, expFinite(cardX) + expFinite(cardW) / 2, donutCy, outerR, innerR, donut.slices, donut.total);
  drawExpenseLegend(
    doc,
    expFinite(cardX) + 14,
    donutCy + outerR + 14,
    expFinite(cardW) - 28,
    legendMaxH,
    donut.legend
  );
}

function expenseNiceMax(v) {
  const max = expNum(v);
  if (!(max > 0)) return 1;
  const exp = Math.floor(Math.log10(max));
  const base = Math.pow(10, exp);
  const f = max / base;
  const nf = f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 4 ? 4 : f <= 5 ? 5 : f <= 7.5 ? 7.5 : 10;
  return nf * base;
}

// Vector line chart: dashed gridlines with short INR Y labels, the series
// polyline with dots, and day labels on the X axis. All-zero data draws a
// flat baseline (never a divide-by-zero).
function drawExpenseLineChart(doc, xRaw, yRaw, wRaw, hRaw, rows) {
  const x = expFinite(xRaw);
  const y = expFinite(yRaw);
  const w = expFinite(wRaw);
  const h = expFinite(hRaw);
  if (!(w > 40) || !(h > 30)) return;
  const data = Array.isArray(rows) ? rows : [];
  const plotX = x + 40;
  const plotY = y + 6;
  const plotW = w - 48;
  const plotH = h - 24;
  const plotRight = plotX + plotW;
  const plotBottom = plotY + plotH;
  if (!(plotW > 0) || !(plotH > 0)) return;

  const maxValue = data.reduce((m, r) => Math.max(m, expNum(r.value)), 0);
  const niceMax = expenseNiceMax(maxValue);

  for (let i = 0; i <= 3; i++) {
    const tickValue = (niceMax * i) / 3;
    const ty = plotBottom - (i / 3) * plotH;
    if (!Number.isFinite(ty)) continue;
    doc.strokeColor('#e2e8f0').lineWidth(0.7).moveTo(plotX, ty).lineTo(plotRight, ty).stroke();
    doc.font('Helvetica').fontSize(6.5).fillColor('#64748b')
      .text(maxValue > 0 ? expShort(tickValue) : 'Rs. 0', x + 2, ty - 3.5, { width: 36, align: 'right', lineBreak: false });
  }
  doc.strokeColor('#cbd5e1').lineWidth(1).moveTo(plotX, plotBottom).lineTo(plotRight, plotBottom).stroke();

  if (!data.length) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#64748b')
      .text('No data available', plotX, plotY + plotH / 2, { width: plotW, align: 'center', lineBreak: false });
    doc.fillColor('#000000');
    return;
  }

  const points = data.map((row, i) => {
    const px = data.length === 1 ? plotX + plotW / 2 : plotX + (i * plotW) / (data.length - 1);
    const py = plotBottom - (Math.min(expNum(row.value), niceMax) / niceMax) * plotH;
    return Number.isFinite(px) && Number.isFinite(py) ? { x: expFinite(px), y: expFinite(py), label: row.xLabel || row.date || '-' } : null;
  }).filter(Boolean);
  if (!points.length) return;

  if (points.length > 1) {
    doc.strokeColor(RMK_DARK).lineWidth(2).moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((p) => doc.lineTo(p.x, p.y));
    doc.stroke();
  }
  points.forEach((p) => {
    doc.fillColor(RMK_DARK).circle(p.x, p.y, 3).fill();
    doc.font('Helvetica').fontSize(7).fillColor('#64748b')
      .text(String(p.label), p.x - 11, plotBottom + 5, { width: 22, align: 'center', lineBreak: false });
  });
  doc.fillColor('#000000');
}

// Date | Amount (INR) table with a navy header and a bold total row.
function drawExpenseTable(doc, xRaw, yRaw, wRaw, rows, totalRaw, rowHRaw = 15) {
  const x = expFinite(xRaw);
  const w = expFinite(wRaw);
  const rowH = Math.max(10, expFinite(rowHRaw, 15));
  if (!(w > 40)) return;
  let y = expFinite(yRaw);
  const dateW = w * 0.45;
  const amountW = w - dateW;
  const headerH = rowH + 3;
  const cell = (cx, cw, bg, text, opts = {}) => {
    if (!(cw > 0) || !Number.isFinite(cx) || !Number.isFinite(y)) return;
    doc.rect(cx, y, cw, opts.h || rowH).fillAndStroke(bg, '#cbd5e1');
    const msg = fitExpenseText(doc, text, cw - 14, opts.size || 8.5, opts.bold);
    doc.font(msg.fontName).fontSize(msg.size).fillColor(opts.color || '#1e293b')
      .text(msg.text, cx + 7, y + Math.max(0, ((opts.h || rowH) - msg.size) / 2) + 0.5, {
        width: cw - 14,
        align: opts.align || 'left',
        lineBreak: false,
      });
  };

  cell(x, dateW, '#0f4c6c', 'Date', { h: headerH, bold: true, color: '#ffffff', size: 8.5 });
  cell(x + dateW, amountW, '#0f4c6c', 'Amount (INR)', { h: headerH, bold: true, color: '#ffffff', size: 8.5, align: 'right' });
  y += headerH;

  (Array.isArray(rows) ? rows : []).forEach((row, i) => {
    const bg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
    cell(x, dateW, bg, row.date || '-');
    cell(x + dateW, amountW, bg, expMoney(row.value), { align: 'right' });
    y += rowH;
  });

  cell(x, dateW, '#f1f5f9', '7-Day Total', { bold: true });
  cell(x + dateW, amountW, '#f1f5f9', expMoney(totalRaw), { bold: true, align: 'right' });
  doc.fillColor('#000000');
}

async function generateAllExpensesPDF(data = {}, options = {}) {
  void options;
  const source = data && typeof data === 'object' ? data : {};
  const todayList = normalizeExpenseCategories(pickExpenseArray(source, EXPENSE_TODAY_KEYS));
  const monthlyList = normalizeExpenseCategories(pickExpenseArray(source, EXPENSE_MONTHLY_KEYS));
  const weeklyRows = normalizeWeeklyExpenseRows(pickExpenseArray(source, EXPENSE_WEEKLY_KEYS));
  const weeklyTotal = weeklyRows.reduce((sum, r) => sum + r.value, 0);

  const doc = createDoc(true); // A4 landscape
  const MARGIN = 40;
  const usableW = 841.89 - 2 * MARGIN;
  drawExpenseHeader(doc, 'ALL EXPENSES REPORT');

  const cardsY = 118;
  const cardsH = 414;
  const gap = 12;
  const cardW = (usableW - gap * 2) / 3;
  const cardXs = [MARGIN, MARGIN + cardW + gap, MARGIN + 2 * (cardW + gap)];

  // Card 1: Today's Expense — donut + legend, or the Rs. 0.00 empty state.
  drawExpenseCard(doc, cardXs[0], cardsY, cardW, cardsH, "Today's Expense");
  const todayDonut = buildExpenseDonut(todayList, { groupSmall: false });
  if (todayDonut.total > 0) {
    drawExpenseDonutCard(doc, cardXs[0], cardsY, cardW, cardsH, todayDonut, 70, 44);
  } else {
    drawEmptyExpense(doc, cardXs[0] + cardW / 2, cardsY + cardsH / 2, 'No expenses recorded today');
  }

  // Card 2: Monthly Expense — grouped top categories + Other slice, while
  // the legend below still lists every category with "(Other)" roll-ups.
  drawExpenseCard(doc, cardXs[1], cardsY, cardW, cardsH, 'Monthly Expense');
  const monthlyDonut = buildExpenseDonut(monthlyList, { groupSmall: true });
  if (monthlyDonut.total > 0) {
    drawExpenseDonutCard(doc, cardXs[1], cardsY, cardW, cardsH, monthlyDonut, 70, 44);
  } else {
    drawEmptyExpense(doc, cardXs[1] + cardW / 2, cardsY + cardsH / 2, 'No expenses recorded this month');
  }

  // Card 3: Week's Expense — line chart over the exact 7-day rows + table.
  drawExpenseCard(doc, cardXs[2], cardsY, cardW, cardsH, "Week's Expense");
  drawExpenseLineChart(doc, cardXs[2] + 10, cardsY + 36, cardW - 20, 132, weeklyRows);
  drawExpenseTable(doc, cardXs[2] + 14, cardsY + 188, cardW - 28, weeklyRows, weeklyTotal, 17);

  drawExpenseFooter(doc);
  return await docToBuffer(doc);
}

async function generateWeeklyExpensePDF(data = {}, options = {}) {
  void options;
  const source = data && typeof data === 'object' ? data : {};
  const weeklyRows = normalizeWeeklyExpenseRows(pickExpenseArray(source, EXPENSE_WEEKLY_KEYS));
  const weeklyCategories = normalizeExpenseCategories(pickExpenseArray(source, EXPENSE_WEEKLY_CATEGORY_KEYS));
  const weeklyTotal = weeklyRows.reduce((sum, r) => sum + r.value, 0);

  const doc = createDoc(true); // A4 landscape
  const MARGIN = 40;
  const usableW = 841.89 - 2 * MARGIN;
  drawExpenseHeader(doc, 'WEEKLY EXPENSE REPORT');

  const cardsY = 118;
  const cardsH = 272;
  const gap = 12;
  const cardW = (usableW - gap * 2) / 3;
  const cardXs = [MARGIN, MARGIN + cardW + gap, MARGIN + 2 * (cardW + gap)];

  // Card 1: Weekly Total — title at the top, amount + range centred.
  drawExpenseCard(doc, cardXs[0], cardsY, cardW, cardsH, 'Weekly Total');
  const rangeLabel = weeklyRows.length
    ? `${weeklyRows[0].date} to ${weeklyRows[weeklyRows.length - 1].date}`
    : 'Last 7 Days';
  const amountFit = fitExpenseText(doc, weeklyTotal === 0 ? 'Rs. 0.00' : expMoney(weeklyTotal), cardW - 24, 22, true);
  const centreY = cardsY + cardsH / 2;
  doc.font(amountFit.fontName).fontSize(amountFit.size).fillColor(RMK_DARK)
    .text(amountFit.text, cardXs[0] + 12, centreY - amountFit.size, { width: cardW - 24, align: 'center', lineBreak: false });
  const rangeFit = fitExpenseText(doc, rangeLabel, cardW - 24, 9, false);
  doc.font(rangeFit.fontName).fontSize(rangeFit.size).fillColor('#64748b')
    .text(rangeFit.text, cardXs[0] + 12, centreY + 10, { width: cardW - 24, align: 'center', lineBreak: false });
  doc.fillColor('#000000');

  // Card 2: Weekly Expense by Category — every category its own slice (no
  // "Other" grouping), white % labels, centre total, full legend below.
  drawExpenseCard(doc, cardXs[1], cardsY, cardW, cardsH, 'Weekly Expense by Category');
  const weeklyDonut = buildExpenseDonut(weeklyCategories, { groupSmall: false });
  if (weeklyDonut.total > 0) {
    drawExpenseDonutCard(doc, cardXs[1], cardsY, cardW, cardsH, weeklyDonut, 56, 35);
  } else {
    drawEmptyExpense(doc, cardXs[1] + cardW / 2, cardsY + cardsH / 2, 'No expenses recorded in the last 7 days');
  }

  // Card 3: Week's Expense — line chart for the last 7 days.
  drawExpenseCard(doc, cardXs[2], cardsY, cardW, cardsH, "Week's Expense");
  drawExpenseLineChart(doc, cardXs[2] + 10, cardsY + 40, cardW - 20, 200, weeklyRows);

  // Full-width bottom table: Date | Amount (INR) + the 7-Day Total row.
  drawExpenseTable(doc, MARGIN, cardsY + cardsH + 12, usableW, weeklyRows, weeklyTotal, 13);

  drawExpenseFooter(doc);
  return await docToBuffer(doc);
}

// Order Lists PDF (Purchase Order / Soap List): A4 landscape with the
// RMK header, Order/Required dates, category subheader rows, every
// institution column, unit (purchase only), row totals, column totals
// and the grand total. Quantities/totals are recomputed here from the
// entry quantities (a stored row_total is only a fallback when the
// quantities sum to zero), and every rect/position is finite-guarded
// so malformed rows (NaN, missing fields) can never crash the draw.
// ---------------------------------------------------------------------
// Other Orders PDF: stateless, zero-DB "Other Orders" order sheet.
// Accepts { order_date, required_date, items: [{ item_name, quantity, unit }] }.
// A4 landscape, RMK header, Order/Required dates, a bordered table
// (S.No | ITEM NAME | QUANTITY | UNIT), per-row quantities, a Total Items /
// Total Quantity footer row, and the same RMK footer. Every coordinate is
// finite-guarded so malformed rows (NaN, missing fields) can never crash.
// ---------------------------------------------------------------------
async function generateOtherOrderPDF(data = {}) {
  const itemsRaw = Array.isArray(data?.items) ? data.items : [];
  const orderDate = String(data?.order_date || data?.orderDate || '-').slice(0, 10);

  const entries = itemsRaw.map((raw, idx) => {
    const entry = raw && typeof raw === 'object' ? raw : {};
    const quantity = expNum(entry.quantity ?? entry.qty);
    const itemName = String(entry.item_name || entry.itemName || entry.item || '-');
    const unit = String(entry.unit || entry.units || '');
    return {
      serial: idx + 1,
      itemName,
      unit,
      quantity,
    };
  });

  const totalItems = entries.reduce((sum, e) => sum + (e.itemName !== '-' && e.quantity > 0 ? 1 : 0), 0);
  const totalQuantity = entries.reduce((sum, e) => sum + e.quantity, 0);

  const doc = createDoc(true); // A4 landscape
  const MARGIN = 40;
  const PAGE_W = 841.89;
  const PAGE_H = 595.28;
  const usableW = expFinite(PAGE_W - 2 * MARGIN, 761.89);

  drawExpenseHeader(doc, 'OTHER ORDERS');

  let y = 126;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(RMK_DARK);
  doc.text(`Date: ${orderDate}`, MARGIN, y, {
    width: usableW,
    align: 'left',
    lineBreak: false,
  });
  y += 22;

  // Column geometry: S.NO | ITEM NAME | QUANTITY | UNIT
  const snoW = 46;
  const itemW = 320;
  const qtyW = 110;
  const unitW = 110;
  const colWidths = [snoW, itemW, qtyW, unitW];
  const colXs = [];
  {
    let cx = MARGIN;
    colWidths.forEach((w) => {
      colXs.push(expFinite(cx, MARGIN));
      cx += expFinite(w, 0);
    });
  }

  const cell = (colIndex, cyRaw, hRaw, bg, text, opts = {}) => {
    const cx = colXs[colIndex];
    const cw = expFinite(colWidths[colIndex], 0);
    const cy = expFinite(cyRaw, -1);
    const ch = expFinite(hRaw, 0);
    if (!(cx >= 0) || !(cy >= 0) || !(cw > 0) || !(ch > 0)) return;
    doc.rect(cx, cy, cw, ch).fillAndStroke(bg, RMK_TABLE_BORDER);
    const msg = fitExpenseText(doc, text ?? '', Math.max(10, cw - 8), opts.size || 8.5, opts.bold);
    doc.font(msg.fontName)
      .fontSize(msg.size)
      .fillColor(opts.color || '#1e293b')
      .text(msg.text, cx + 4, cy + Math.max(0, (ch - msg.size) / 2) + 0.5, {
        width: Math.max(1, cw - 8),
        align: opts.align || 'left',
        lineBreak: false,
      });
  };

  const HEADER_H = 22;
  const drawHeaderRow = () => {
    const labels = ['S.NO', 'ITEM NAME', 'QUANTITY', 'UNIT'];
    labels.forEach((label, i) => {
      cell(i, y, HEADER_H, RMK_DARK, label, {
        bold: true,
        color: '#ffffff',
        size: 8,
        align: i === 0 ? 'center' : i === 2 ? 'right' : 'left',
      });
    });
    y += HEADER_H;
  };

  const ensureSpace = (h) => {
    if (expFinite(y, 0) + h > PAGE_H - MARGIN) {
      doc.addPage();
      y = MARGIN + 4;
      drawHeaderRow();
    }
  };

  drawHeaderRow();

  if (!entries.length) {
    ensureSpace(16);
    const spanW = colWidths.reduce((s, w) => s + expFinite(w, 0), 0);
    if (spanW > 0) {
      doc.rect(MARGIN, y, spanW, 16).fillAndStroke('#ffffff', RMK_TABLE_BORDER);
      doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text('No items in this order.', MARGIN + 6, y + 4, { width: spanW - 12, lineBreak: false });
    }
    y += 16;
  }

  entries.forEach((entry) => {
    ensureSpace(15);
    const bg = entry.serial % 2 === 0 ? '#ffffff' : '#f8fafc';
    cell(0, y, 15, bg, String(entry.serial), { align: 'center' });
    cell(1, y, 15, bg, entry.itemName, { align: 'left' });
    cell(2, y, 15, bg, entry.quantity > 0 ? formatOrderNumber(entry.quantity) : '', { align: 'right' });
    cell(3, y, 15, bg, entry.unit || '-', { align: 'center' });
    y += 15;
  });

  doc.fillColor('#000000');
  return await docToBuffer(doc);
}

async function generateOrderSheetPDF(reportData = {}, info = {}) {
  const data = reportData && typeof reportData === 'object' ? reportData : {};
  const sheet =
    data.sheet && typeof data.sheet === 'object' && !Array.isArray(data.sheet) ? data.sheet : data;
  const entriesRaw = Array.isArray(data.entries)
    ? data.entries
    : Array.isArray(sheet.entries)
      ? sheet.entries
      : [];
  const listType =
    parseOrderListType(info.listType || sheet.list_type || sheet.listType) || 'purchase';
  const columnsInput = info.columns || data.columns || sheet.columns || columnsForListType(listType);
  const columns = (Array.isArray(columnsInput) ? columnsInput : [])
    .filter((c) => c && c.key && c.label)
    .map((c) => ({ key: String(c.key), label: String(c.label) }));
  const cols = columns.length ? columns : columnsForListType(listType);
  const showUnit = typeof info.showUnit === 'boolean' ? info.showUnit : listType === 'purchase';
  const showTotals = listType !== 'purchase';
  const title = info.title || (listType === 'soap' ? 'SOAP LIST' : 'PURCHASE ORDER LIST');

  const entries = entriesRaw.map((raw) => {
    const entry = raw && typeof raw === 'object' ? raw : {};
    const quantities = parseQuantitiesJson(entry.quantities);
    let computed = 0;
    cols.forEach((col) => {
      computed += expNum(quantities[col.key]);
    });
    const stored = expNum(entry.row_total ?? entry.rowTotal);
    return {
      itemName: String(entry.item_name || entry.itemName || entry.item || '-'),
      category: entry.category ? String(entry.category) : null,
      unit: String(entry.unit || entry.catalog_default_unit || entry.default_unit || ''),
      quantities,
      rowTotal: computed > 0 ? computed : stored,
    };
  });
  const columnTotals = cols.map((col) =>
    entries.reduce((sum, e) => sum + expNum(e.quantities[col.key]), 0)
  );
  const grandTotal = columnTotals.reduce((sum, v) => sum + v, 0);

  const doc = createDoc(true); // A4 landscape
  const MARGIN = 40;
  const PAGE_W = 841.89;
  const PAGE_H = 595.28;
  const usableW = expFinite(PAGE_W - 2 * MARGIN, 761.89);

  drawExpenseHeader(doc, title);

  let y = 126;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(RMK_DARK);
  doc.text(`Order Date: ${sheet.order_date || sheet.orderDate || '-'}`, MARGIN, y, {
    width: usableW / 2,
    align: 'left',
    lineBreak: false,
  });
  doc.text(`Required Date: ${sheet.required_date || sheet.requiredDate || '-'}`, MARGIN + usableW / 2, y, {
    width: usableW / 2,
    align: 'right',
    lineBreak: false,
  });
  y += 16;
  if (sheet.notes) {
    doc.font('Helvetica').fontSize(9).fillColor('#334155').text(`Notes: ${String(sheet.notes)}`, MARGIN, y, {
      width: usableW,
      align: 'left',
      lineBreak: false,
    });
    y += 14;
  }
  y += 6;

  // Column geometry, finite-guarded: S.NO | ITEMS | UNIT? | institutions | ROW TOTAL?
  const snoW = 36;
  const unitW = showUnit ? 52 : 0;
  const totalW = showTotals ? 68 : 0;
  let instW = (usableW - snoW - unitW - totalW - 220) / Math.max(1, cols.length);
  if (!(instW > 0) || !Number.isFinite(instW)) instW = 52;
  instW = Math.max(30, Math.min(64, instW));
  const itemsW = usableW - snoW - unitW - totalW - instW * cols.length;
  const colWidths = [snoW, itemsW, ...(showUnit ? [unitW] : []), ...cols.map(() => instW), ...(showTotals ? [totalW] : [])];
  const colXs = [];
  {
    let cx = MARGIN;
    colWidths.forEach((w) => {
      colXs.push(expFinite(cx, MARGIN));
      cx += expFinite(w, 0);
    });
  }

  const cell = (colIndex, cyRaw, hRaw, bg, text, opts = {}) => {
    const cx = colXs[colIndex];
    const cw = expFinite(colWidths[colIndex], 0);
    const cy = expFinite(cyRaw, -1);
    const ch = expFinite(hRaw, 0);
    if (!(cx >= 0) || !(cy >= 0) || !(cw > 0) || !(ch > 0)) return;
    doc.rect(cx, cy, cw, ch).fillAndStroke(bg, RMK_TABLE_BORDER);
    const msg = fitExpenseText(doc, text ?? '', Math.max(10, cw - 8), opts.size || 8.5, opts.bold);
    doc.font(msg.fontName)
      .fontSize(msg.size)
      .fillColor(opts.color || '#1e293b')
      .text(msg.text, cx + 4, cy + Math.max(0, (ch - msg.size) / 2) + 0.5, {
        width: Math.max(1, cw - 8),
        align: opts.align || 'left',
        lineBreak: false,
      });
  };

  const HEADER_H = 22;
  const drawHeaderRow = () => {
    const labels = ['S.NO', 'ITEMS', ...(showUnit ? ['UNIT'] : []), ...cols.map((c) => c.label), ...(showTotals ? ['ROW TOTAL'] : [])];
    labels.forEach((label, i) => {
      cell(i, y, HEADER_H, RMK_DARK, label, {
        bold: true,
        color: '#ffffff',
        size: 8,
        align: i >= 2 ? 'center' : 'left',
      });
    });
    y += HEADER_H;
  };

  const ensureSpace = (h) => {
    if (expFinite(y, 0) + h > PAGE_H - MARGIN) {
      doc.addPage();
      y = MARGIN + 4;
      drawHeaderRow();
    }
  };

  drawHeaderRow();

  if (!entries.length) {
    ensureSpace(16);
    const spanW = colWidths.reduce((s, w) => s + expFinite(w, 0), 0);
    if (spanW > 0) {
      doc.rect(MARGIN, y, spanW, 16).fillAndStroke('#ffffff', RMK_TABLE_BORDER);
      doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text('No items in this order list.', MARGIN + 6, y + 4, { width: spanW - 12, lineBreak: false });
    }
    y += 16;
  }

  let lastCategory = undefined;
  entries.forEach((entry, idx) => {
    if (entry.category && entry.category !== lastCategory) {
      ensureSpace(18);
      const spanW = colWidths.reduce((s, w) => s + expFinite(w, 0), 0);
      if (spanW > 0 && expFinite(y, -1) >= 0) {
        doc.rect(MARGIN, y, spanW, 18).fillAndStroke('#e2e8f0', RMK_TABLE_BORDER);
        const msg = fitExpenseText(doc, entry.category, spanW - 12, 9, true);
        doc.font(msg.fontName).fontSize(msg.size).fillColor(RMK_DARK)
          .text(msg.text, MARGIN + 6, y + Math.max(0, (18 - msg.size) / 2) + 0.5, {
            width: Math.max(1, spanW - 12),
            align: 'left',
            lineBreak: false,
          });
      }
      y += 18;
    }
    lastCategory = entry.category || lastCategory;

    ensureSpace(15);
    const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    let ci = 0;
    cell(ci++, y, 15, bg, String(idx + 1), { align: 'center' });
    cell(ci++, y, 15, bg, entry.itemName, { align: 'left' });
    if (showUnit) cell(ci++, y, 15, bg, entry.unit, { align: 'center' });
    cols.forEach((col) => {
      const q = expNum(entry.quantities[col.key]);
      cell(ci++, y, 15, bg, q > 0 ? formatOrderNumber(q) : '', { align: 'right' });
    });
    if (showTotals) {
      cell(ci++, y, 15, bg, formatOrderNumber(entry.rowTotal), { align: 'right', bold: true });
    }
    y += 15;
  });

  if (showTotals) {
    // Totals row: label spans S.NO..UNIT, then column totals + grand total.
    ensureSpace(18);
    y += 2;
    const labelSpanCount = 2 + (showUnit ? 1 : 0);
    const labelSpanW = colWidths.slice(0, labelSpanCount).reduce((s, w) => s + expFinite(w, 0), 0);
    if (labelSpanW > 0 && expFinite(y, -1) >= 0) {
      doc.rect(MARGIN, y, labelSpanW, 18).fillAndStroke('#f1f5f9', RMK_TABLE_BORDER);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(RMK_DARK)
        .text('TOTAL', MARGIN + 6, y + Math.max(0, (18 - 9) / 2) + 0.5, {
          width: Math.max(1, labelSpanW - 12),
          align: 'right',
          lineBreak: false,
        });
    }
    let ci = labelSpanCount;
    columnTotals.forEach((total) => {
      cell(ci++, y, 18, '#f1f5f9', formatOrderNumber(total), { align: 'right', bold: true, size: 9 });
    });
    cell(ci++, y, 18, '#e2e8f0', formatOrderNumber(grandTotal), { align: 'right', bold: true, size: 9.5 });
    y += 18;

    if (listType === 'soap') {
      const campusCols = cols.filter((c) => c.key !== 'directOther').slice(0, 8);
      const campusTotal = entries.reduce(
        (sum, e) => sum + campusCols.reduce((s, c) => s + expNum(e.quantities[c.key]), 0),
        0
      );
      const findEntry = (target) =>
        entries.find((e) => String(e.itemName || '').trim().toLowerCase() === target.toLowerCase());
      const siteWorkRow = findEntry('SITE WORK DRIVERS');
      const petrolBunkRow = findEntry('PETROL BUNK');
      const stpRow = findEntry('STP');
      const markerRow = findEntry('MARKER');
      const canalWorkersRow = findEntry('Canal Workers');
      const knownSet = new Set(['site work drivers', 'petrol bunk', 'stp', 'marker', 'canal workers']);
      const extraDirectOther = entries.reduce((sum, e) => {
        const name = String(e.itemName || '').trim().toLowerCase();
        if (knownSet.has(name)) return sum;
        const n = expNum(e.quantities.directOther);
        return sum + (n > 0 ? n : 0);
      }, 0);

      const siteWorkDrivers = siteWorkRow ? expNum(siteWorkRow.rowTotal) : 0;
      const petrolBunk = petrolBunkRow ? expNum(petrolBunkRow.rowTotal) : 0;
      const stp = stpRow ? expNum(stpRow.rowTotal) : 0;
      const marker = markerRow ? expNum(markerRow.rowTotal) : 0;
      const canalWorkers = canalWorkersRow ? expNum(canalWorkersRow.rowTotal) : 0;
      const canalWorkersLabel = canalWorkersRow?.itemName || 'Canal Workers';
      const subtotal = campusTotal + siteWorkDrivers + petrolBunk + stp + marker;
      const summaryGrand = subtotal + canalWorkers + extraDirectOther;

      const summaryRows = [
        { label: 'TOTAL', value: campusTotal, bold: true },
        { label: 'SITE WORK DRIVERS', value: siteWorkDrivers },
        { label: 'PETROL BUNK', value: petrolBunk },
        { label: 'STP', value: stp },
        { label: 'MARKER', value: marker },
        { label: '', value: subtotal, bold: true, topThick: true, bg: '#f8fafc' },
        { label: canalWorkersLabel, value: canalWorkers },
        { label: '', value: summaryGrand, bold: true, topThick: true, bottomThick: true, bg: '#e2e8f0' },
      ];

      const rowH = 15;
      const boxH = summaryRows.length * rowH;
      if (expFinite(y, 0) + 12 + boxH > PAGE_H - MARGIN) {
        doc.addPage();
        y = MARGIN + 4;
      } else {
        y += 12;
      }

      const labelW = 155;
      const valW = 65;
      const boxX = MARGIN + usableW - (labelW + valW);

      summaryRows.forEach((sr) => {
        const bg = sr.bg || '#ffffff';
        doc.rect(boxX, y, labelW, rowH).fillAndStroke(bg, '#000000');
        doc.rect(boxX + labelW, y, valW, rowH).fillAndStroke(bg, '#000000');
        if (sr.topThick) {
          doc.lineWidth(1.5).moveTo(boxX, y).lineTo(boxX + labelW + valW, y).stroke('#000000').lineWidth(0.5);
        }
        if (sr.bottomThick) {
          doc.lineWidth(1.5).moveTo(boxX, y + rowH).lineTo(boxX + labelW + valW, y + rowH).stroke('#000000').lineWidth(0.5);
        }
        if (sr.label) {
          doc.font(sr.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor('#0f172a')
            .text(sr.label, boxX + 6, y + 3.5, { width: labelW - 12, align: 'left', lineBreak: false });
        }
        doc.font(sr.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor('#0f172a')
          .text(formatOrderNumber(sr.value), boxX + labelW + 4, y + 3.5, {
            width: valW - 10,
            align: 'right',
            lineBreak: false,
          });
        y += rowH;
      });
    } else {
      doc.font('Helvetica-Bold').fontSize(10).fillColor(RMK_DARK)
        .text(`Grand Total: ${formatOrderNumber(grandTotal)}`, MARGIN, y + 10, {
          width: usableW,
          align: 'right',
          lineBreak: false,
        });
    }
  }
  doc.fillColor('#000000');
  return await docToBuffer(doc);
}

module.exports = {
  generateOtherOrderPDF,
  generateOrderSheetPDF,
  generateAllExpensesPDF,
  generateWeeklyExpensePDF,
  generateCategoryComparisonPDF,
  generateMonthlyMatrixComparisonPDF,
  generateMonthlyLedgerPDF,
  generateCategorySummaryPDF,
  generateAttendancePDF,
  generateItemComparisonPDF,
  generateEventMenuPDF,
  generateVendorListPDF,
  drawHeader,
  drawTable,
  createDoc,
  docToBuffer
};