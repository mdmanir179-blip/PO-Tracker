export interface PdfTextToken {
  str: string;
  x: number;
  y: number;
  page: number;
}

export interface ExtractedPoLineItem {
  itemId: string;
  itemName: string;
  hsnCode: string;
  qty: number;
  mrp: number;
  unitCost: number;
  taxRate: number;
  total: number;
}

export interface ExtractedPoData {
  poNumber: string;
  orderDate: string;
  expectedDeliveryDate: string;
  poExpiryDate: string;
  paymentTerms: string;
  warehouseName: string;
  warehouseAddress: string;
  vendorName: string;
  invoiceNo: string;
  grandTotal: number;
  lineItems: ExtractedPoLineItem[];
}

interface TextRow {
  page: number;
  y: number;
  tokens: PdfTextToken[];
}

function normalizeDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const iso = trimmed.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = trimmed.match(/(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return '';
}

function parseNumber(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function groupTokensIntoRows(tokens: PdfTextToken[]): TextRow[] {
  const byPage = new Map<number, PdfTextToken[]>();
  for (const t of tokens) {
    if (!t.str || !t.str.trim()) continue;
    const list = byPage.get(t.page) || [];
    list.push({ ...t, str: t.str.trim() });
    byPage.set(t.page, list);
  }

  const allRows: TextRow[] = [];
  const pages = Array.from(byPage.keys()).sort((a, b) => a - b);

  for (const page of pages) {
    const pageTokens = byPage.get(page)!;
    // Sort top-to-bottom (higher y first in PDF coordinate space)
    pageTokens.sort((a, b) => b.y - a.y || a.x - b.x);
    const pageRows: TextRow[] = [];

    for (const tok of pageTokens) {
      let matchedRow: TextRow | undefined;
      for (let i = pageRows.length - 1; i >= Math.max(0, pageRows.length - 8); i--) {
        if (Math.abs(pageRows[i].y - tok.y) <= 4.5) {
          matchedRow = pageRows[i];
          break;
        }
      }
      if (!matchedRow) {
        matchedRow = { page, y: tok.y, tokens: [] };
        pageRows.push(matchedRow);
      }
      matchedRow.tokens.push(tok);
    }

    for (const row of pageRows) {
      row.tokens.sort((a, b) => a.x - b.x);
    }
    pageRows.sort((a, b) => b.y - a.y);
    allRows.push(...pageRows);
  }

  return allRows;
}

function joinRow(tokens: PdfTextToken[]): string {
  return tokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
}

function findTokenX(row: TextRow, pattern: RegExp): number | null {
  for (const t of row.tokens) {
    if (pattern.test(t.str)) return t.x;
  }
  return null;
}

/**
 * Deterministic parser for digitally generated Purchase Order PDFs
 * (including Scootsy Logistics / Instamart / Swiggy PO format).
 */
export function parsePoFromTextTokens(tokens: PdfTextToken[]): ExtractedPoData | null {
  if (!tokens || tokens.length === 0) return null;

  const rows = groupTokensIntoRows(tokens);
  const fullLines = rows.map((r) => joinRow(r.tokens));
  const fullText = fullLines.join('\n');

  // 1. PO Number
  let poNumber = '';
  const poMatch =
    fullText.match(/\bPO\s*(?:No|Number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,})/i) ||
    fullText.match(/\bPurchase\s+Order\s*(?:No|Number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,})/i);
  if (poMatch) {
    poNumber = poMatch[1].trim().slice(0, 60);
  }

  // 2. Dates & Payment Terms
  let orderDate = '';
  const poDateMatch = fullText.match(/\bPO\s*Date\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/i)
    || fullText.match(/\bOrder\s*Date\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/i);
  if (poDateMatch) orderDate = normalizeDate(poDateMatch[1]);

  let expectedDeliveryDate = '';
  const expDelMatch = fullText.match(/\bExpected\s+Delivery\s+Date\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/i);
  if (expDelMatch) expectedDeliveryDate = normalizeDate(expDelMatch[1]);

  let poExpiryDate = '';
  const expiryMatch = fullText.match(/\b(?:PO\s*)?Expiry\s+Date\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/i);
  if (expiryMatch) poExpiryDate = normalizeDate(expiryMatch[1]);

  let paymentTerms = '';
  const termsMatch = fullText.match(/\bPayment\s+Terms\s*[:\-]?\s*([0-9]+\s*Days?|[A-Za-z0-9\s]{1,25}?)(?=\s+(?:Expected|PO\s*Expiry|Delivery|$)|\n)/i);
  if (termsMatch) paymentTerms = termsMatch[1].trim().slice(0, 60);

  // 3. Invoice No (if present)
  let invoiceNo = '';
  const invMatch = fullText.match(/\bInvoice\s*(?:No|Number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/i);
  if (invMatch) invoiceNo = invMatch[1].trim().slice(0, 80);

  // 4. Grand Total
  let grandTotal = 0;
  const grandTotalMatch =
    fullText.match(/\bGrand\s*Total\s*(?:\([^)]*\))?\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+(?:\.\d{1,2})?)/i) ||
    fullText.match(/\bTotal\s+PO\s+Value\s*(?:\([^)]*\))?\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+(?:\.\d{1,2})?)/i) ||
    fullText.match(/\bNet\s+Total\s*(?:\([^)]*\))?\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([0-9,]+(?:\.\d{1,2})?)/i);
  if (grandTotalMatch) {
    grandTotal = parseNumber(grandTotalMatch[1]);
  }

  // 5. Vendor Name
  let vendorName = '';
  const vendorHeaderIdx = rows.findIndex((r) => /Vendor\s*Name\s*:/i.test(joinRow(r.tokens)));
  if (vendorHeaderIdx !== -1 && vendorHeaderIdx + 1 < rows.length) {
    const vendorRow = rows[vendorHeaderIdx + 1];
    const leftTokens = vendorRow.tokens.filter((t) => t.x < 350);
    vendorName = joinRow(leftTokens).slice(0, 160);
  }

  // 6. Shipping Address & Pod Name (column-aware so Billing & Shipping don't mix)
  let warehouseName = '';
  let warehouseAddress = '';

  const shipHeaderRow = rows.find((r) => /Shipping\s*Address/i.test(joinRow(r.tokens)));
  if (shipHeaderRow) {
    const shipX = findTokenX(shipHeaderRow, /Shipping/i) ?? 350;
    const colStart = Math.max(0, shipX - 20);
    const headerIdx = rows.indexOf(shipHeaderRow);
    const addressLines: string[] = [];

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (r.page !== shipHeaderRow.page) break;
      const colTokens = r.tokens.filter((t) => t.x >= colStart);
      if (colTokens.length === 0) continue;
      const line = joinRow(colTokens);
      if (!line) continue;

      if (/^Pod\s*Name\s*:/i.test(line)) {
        const podVal = line.replace(/^Pod\s*Name\s*:\s*/i, '').trim();
        if (podVal) warehouseName = podVal.slice(0, 120);
        break;
      }
      if (/^(?:GSTIN|PAN|Contact|Item\s*Code|#\s*Item)\b/i.test(line)) {
        break;
      }
      addressLines.push(line);
    }

    if (addressLines.length > 0) {
      warehouseAddress = addressLines.join(', ').replace(/\s+/g, ' ').replace(/,\s*,/g, ',').trim().slice(0, 400);
    }
  }

  // Fallback Pod Name regex if column search missed it
  if (!warehouseName) {
    const podMatch = fullText.match(/\bPod\s*Name\s*[:\-]?\s*([A-Z0-9][A-Z0-9\s\-_]{1,40}?)(?=\s+(?:GSTIN|PAN|Contact|PO\s|Shipping|Billing)|$|\n)/i);
    if (podMatch) warehouseName = podMatch[1].trim().slice(0, 120);
  }

  // 7. Line Items Table Extraction (token-coordinate aware, handles multi-line headers & wrapped descriptions)
  const lineItems: ExtractedPoLineItem[] = [];
  const headerDescTok = tokens.find((t) => /^(Description|Item\s*Name|Product\s*Name)$/i.test((t.str || '').trim()));

  if (headerDescTok) {
    const headerPage = headerDescTok.page;
    const headerY = headerDescTok.y;
    const hdrTokens = tokens
      .filter((t) => t.page === headerPage && Math.abs(t.y - headerY) <= 18 && t.str && t.str.trim())
      .map((t) => ({ ...t, str: t.str.trim() }));
    const findHdrX = (pattern: RegExp): number | null => {
      for (const t of hdrTokens) {
        if (pattern.test(t.str)) return t.x;
      }
      return null;
    };

    const itemCodeX = findHdrX(/^(Item|SKU|Code)$/i) ?? 30;
    const descX = headerDescTok.x;
    const hsnX = findHdrX(/^HSN$/i) ?? 200;
    const qtyX = findHdrX(/^(Qty|Quantity)$/i) ?? 250;
    const mrpX = findHdrX(/^MRP$/i) ?? 280;
    const unitCostX = findHdrX(/^(Base|Cost|Unit|Rate)$/i) ?? 315;
    const taxableX = findHdrX(/^(Taxabl|Taxable|Value)$/i) ?? 355;
    const igstX = findHdrX(/^IGST$/i) ?? 560;
    const totalX = findHdrX(/^Total(\s*\(INR\))?$/i) ?? 760;

    // Collect tokens strictly inside the table body (below header, above totals/terms)
    const tableStartY = headerY - 22;
    const tableEndRow = rows.find((r) => {
      if (r.page < headerPage) return false;
      if (r.page === headerPage && r.y >= headerY - 20) return false;
      const lineStr = joinRow(r.tokens);
      return (
        /^Total\s+Amount\s*\(INR\)/i.test(lineStr) ||
        /^Grand\s+Total/i.test(lineStr) ||
        /^Amount\s+in\s+Words/i.test(lineStr) ||
        /^Prepared\s+By/i.test(lineStr) ||
        /^Terms\s+and\s+Conditions/i.test(lineStr)
      );
    });
    const tableEndY = tableEndRow ? tableEndRow.y + 4 : -Infinity;

    const bodyTokens = tokens
      .filter((t) => {
        if (!t.str || !t.str.trim()) return false;
        if (t.page < headerPage) return false;
        if (t.page === headerPage && (t.y > tableStartY || t.y < tableEndY)) return false;
        if (tableEndRow && t.page > tableEndRow.page) return false;
        if (tableEndRow && t.page === tableEndRow.page && t.y < tableEndY) return false;
        return true;
      })
      .map((t) => ({ ...t, str: t.str.trim() }));

    // Skip sub-header tokens right below the table header
    const subHeaderRe = /^(Rate|Amt|\(INR\)|Cess|Code|Additi|onal|Taxabl|e|Value|Unit|Base|Cost)$/i;
    const cleanBody = bodyTokens.filter((t) => !subHeaderRe.test(t.str));

    // Anchor each item row by its Item Code / SKU token
    const itemAnchors = cleanBody
      .filter(
        (t) =>
          t.x >= itemCodeX - 8 &&
          t.x < descX - 5 &&
          /^[A-Z0-9][A-Z0-9\-_]{2,}$/i.test(t.str)
      )
      .sort((a, b) => a.page - b.page || b.y - a.y);

    for (let i = 0; i < itemAnchors.length; i++) {
      const anchor = itemAnchors[i];
      const prevAnchor = i > 0 ? itemAnchors[i - 1] : null;
      const nextAnchor = i < itemAnchors.length - 1 ? itemAnchors[i + 1] : null;

      // Vertical band belonging exclusively to this item row (handles wrapped descriptions cleanly)
      const upperY =
        prevAnchor && prevAnchor.page === anchor.page
          ? (prevAnchor.y + anchor.y) / 2
          : anchor.y + 12;
      const lowerY =
        nextAnchor && nextAnchor.page === anchor.page
          ? (anchor.y + nextAnchor.y) / 2
          : anchor.y - 24;

      const rowTokens = cleanBody.filter(
        (t) => t.page === anchor.page && t.y <= upperY && t.y >= lowerY
      );

      const descTokens = rowTokens
        .filter((t) => t.x >= descX - 8 && t.x < hsnX - 6)
        .sort((a, b) => b.y - a.y || a.x - b.x);
      const hsnTok = rowTokens.find((t) => t.x >= hsnX - 8 && t.x < qtyX - 6 && /^\d{4,10}$/.test(t.str));
      const qtyTok = rowTokens.find((t) => t.x >= qtyX - 8 && t.x < mrpX - 6 && /\d/.test(t.str));
      const mrpTok = rowTokens.find((t) => t.x >= mrpX - 8 && t.x < unitCostX - 6 && /\d/.test(t.str));
      const unitTok = rowTokens.find((t) => t.x >= unitCostX - 8 && t.x < taxableX - 6 && /\d/.test(t.str));
      const igstRateTok = rowTokens.find(
        (t) => t.x >= igstX - 10 && t.x < igstX + 35 && /%/.test(t.str)
      );
      const totalTok = rowTokens.find((t) => t.x >= totalX - 15 && /\d/.test(t.str));

      lineItems.push({
        itemId: anchor.str.slice(0, 60),
        itemName: descTokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim().slice(0, 200),
        hsnCode: (hsnTok?.str || '').slice(0, 30),
        qty: Math.max(0, Math.round(parseNumber(qtyTok?.str || '0'))),
        mrp: parseNumber(mrpTok?.str || '0'),
        unitCost: parseNumber(unitTok?.str || '0'),
        taxRate: parseNumber(igstRateTok?.str || '0'),
        total: parseNumber(totalTok?.str || '0'),
      });
    }
  }

  // Filter out empty items
  const validItems = lineItems.filter((it) => it.itemId || it.itemName);

  // If grandTotal was missing, sum line item totals
  if (grandTotal <= 0 && validItems.length > 0) {
    const summed = validItems.reduce((acc, it) => acc + (it.total || 0), 0);
    if (summed > 0) grandTotal = Number(summed.toFixed(2));
  }

  // Require at least a PO number or line items to consider text parsing successful
  if (!poNumber && validItems.length === 0) {
    return null;
  }

  return {
    poNumber,
    orderDate,
    expectedDeliveryDate,
    poExpiryDate,
    paymentTerms,
    warehouseName,
    warehouseAddress,
    vendorName,
    invoiceNo,
    grandTotal,
    lineItems: validItems,
  };
}
