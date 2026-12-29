import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parsePoFromTextTokens, type PdfTextToken } from './src/utils/poTextParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const MAX_BASE64_LENGTH = 14 * 1024 * 1024; // ~10 MB decoded binary

const PO_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    poNumber: { type: 'string' },
    orderDate: { type: 'string' },
    expectedDeliveryDate: { type: 'string' },
    poExpiryDate: { type: 'string' },
    paymentTerms: { type: 'string' },
    warehouseName: { type: 'string' },
    warehouseAddress: { type: 'string' },
    vendorName: { type: 'string' },
    invoiceNo: { type: 'string' },
    grandTotal: { type: 'number' },
    lineItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          itemId: { type: 'string' },
          itemName: { type: 'string' },
          hsnCode: { type: 'string' },
          qty: { type: 'number' },
          mrp: { type: 'number' },
          unitCost: { type: 'number' },
          taxRate: { type: 'number' },
          total: { type: 'number' },
        },
        required: ['itemId', 'itemName', 'qty'],
      },
    },
  },
  required: ['poNumber', 'warehouseName', 'lineItems'],
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function normalizeDateToIso(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const isoMatch = trimmed.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = trimmed.match(/(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  return trimmed.slice(0, 30);
}

function cleanBase64(input: string): string {
  const trimmed = input.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

async function extractPdfTokens(base64Data: string): Promise<PdfTextToken[]> {
  const bytes = new Uint8Array(Buffer.from(base64Data, 'base64'));
  const loadingTask = pdfjsLib.getDocument({ data: bytes, verbosity: 0 });
  const tokens: PdfTextToken[] = [];

  try {
    const pdfDoc = await loadingTask.promise;
    const maxPages = Math.min(pdfDoc.numPages, 5);

    for (let p = 1; p <= maxPages; p++) {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      for (const item of textContent.items) {
        if ('str' in item && item.str && item.str.trim()) {
          const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
          tokens.push({
            str: item.str,
            x: Number(transform[4]) || 0,
            y: Number(transform[5]) || 0,
            page: p,
          });
        }
      }
    }
  } finally {
    await loadingTask.destroy();
  }

  return tokens;
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post(
    '/api/parse-po',
    express.json({ limit: '16mb' }),
    async (req, res) => {
      try {
        const body = req.body as {
          mimeType?: string;
          dataBase64?: string;
          fileName?: string;
        };

        const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          res.status(400).json({
            error: 'Unsupported file type. Upload a PDF, PNG, JPG, or WEBP PO copy.',
          });
          return;
        }

        const rawBase64 = typeof body?.dataBase64 === 'string' ? cleanBase64(body.dataBase64) : '';
        if (!rawBase64) {
          res.status(400).json({ error: 'Uploaded file data is empty.' });
          return;
        }
        if (rawBase64.length > MAX_BASE64_LENGTH) {
          res.status(413).json({
            error: 'File is too large for automatic parsing. Maximum supported size is 10 MB.',
          });
          return;
        }

        const isPdf = mimeType === 'application/pdf';

        // 1. For digital PDFs, parse real text coordinates directly (instant, zero API key required)
        if (isPdf) {
          try {
            const tokens = await extractPdfTokens(rawBase64);
            const parsedPdf = parsePoFromTextTokens(tokens);
            if (parsedPdf && (parsedPdf.poNumber || parsedPdf.lineItems.length > 0)) {
              res.json({ extracted: parsedPdf, parser: 'pdf-text' });
              return;
            }
          } catch (pdfErr) {
            console.warn('Direct PDF text parse skipped:', pdfErr instanceof Error ? pdfErr.message : pdfErr);
          }
        }

        // 2. Fallback to server-side Gemini for scanned PDFs and image uploads
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({
            error: isPdf
              ? 'This PDF appears to be scanned/image-only and needs GEMINI_API_KEY configured in Settings > Secrets for auto-fill.'
              : 'Image PO auto-fill requires GEMINI_API_KEY configured in Settings > Secrets. You can upload a digital PDF or enter details manually.',
          });
          return;
        }

        const promptText = [
          'Extract all Purchase Order details from this document into JSON matching the schema.',
          'Rules:',
          '- poNumber: Exact PO No (e.g. MBIPO413011).',
          '- orderDate: PO Date formatted as YYYY-MM-DD.',
          '- expectedDeliveryDate: Expected Delivery Date formatted as YYYY-MM-DD (empty string if missing).',
          '- poExpiryDate: PO Expiry Date formatted as YYYY-MM-DD (empty string if missing).',
          '- paymentTerms: Payment terms text (e.g. "0 Days" or "30 Days").',
          '- warehouseName: Pod Name / Hub Name / Destination Warehouse short code (e.g. "BLR IM1"). If no Pod Name exists, use the city/hub name.',
          '- warehouseAddress: Complete Shipping Address (company name, street/survey no, village/area, city, state, pincode) combined into a single clean line without GSTIN/PAN/Contact.',
          '- vendorName: Vendor Name.',
          '- invoiceNo: Invoice number if shown, else empty string.',
          '- grandTotal: Final Grand Total amount in INR as a number (e.g. 6965).',
          '- lineItems: Every product row in the table with itemId (Item Code / SKU), itemName (full Description), hsnCode, qty (numeric), mrp (numeric), unitCost (Unit Base Cost numeric), taxRate (total tax % numeric), and total (row Total INR numeric).',
          '- Never fabricate values. Use empty string or 0 when a field is absent.',
        ].join('\n');

        const contentBlock = isPdf
          ? {
              type: 'document' as const,
              mime_type: 'application/pdf',
              data: rawBase64,
            }
          : {
              type: 'image' as const,
              mime_type: mimeType,
              data: rawBase64,
            };

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            contentBlock,
            {
              type: 'text',
              text: promptText,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: PO_EXTRACTION_SCHEMA,
          },
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        });

        const outputText = interaction.output_text;
        if (!outputText) {
          res.status(502).json({
            error: 'Could not extract text from the uploaded PO document. Please try a clearer file or enter details manually.',
          });
          return;
        }

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(outputText) as Record<string, unknown>;
        } catch {
          res.status(502).json({
            error: 'Automatic PO parser returned an invalid format. Please try again or enter fields manually.',
          });
          return;
        }

        const rawItems = Array.isArray(parsed.lineItems) ? parsed.lineItems : [];
        const lineItems = rawItems
          .map((item) => {
            const row = (item || {}) as Record<string, unknown>;
            return {
              itemId: String(row.itemId || '').trim().slice(0, 60),
              itemName: String(row.itemName || '').trim().slice(0, 200),
              hsnCode: String(row.hsnCode || '').trim().slice(0, 30),
              qty: Math.max(0, Number(row.qty) || 0),
              mrp: Math.max(0, Number(row.mrp) || 0),
              unitCost: Math.max(0, Number(row.unitCost) || 0),
              taxRate: Math.max(0, Number(row.taxRate) || 0),
              total: Math.max(0, Number(row.total) || 0),
            };
          })
          .filter((item) => item.itemId || item.itemName);

        const extracted = {
          poNumber: String(parsed.poNumber || '').trim().slice(0, 60),
          orderDate: normalizeDateToIso(parsed.orderDate),
          expectedDeliveryDate: normalizeDateToIso(parsed.expectedDeliveryDate),
          poExpiryDate: normalizeDateToIso(parsed.poExpiryDate),
          paymentTerms: String(parsed.paymentTerms || '').trim().slice(0, 60),
          warehouseName: String(parsed.warehouseName || '').trim().slice(0, 120),
          warehouseAddress: String(parsed.warehouseAddress || '').replace(/\s+/g, ' ').trim().slice(0, 400),
          vendorName: String(parsed.vendorName || '').trim().slice(0, 160),
          invoiceNo: String(parsed.invoiceNo || '').trim().slice(0, 80),
          grandTotal: Math.max(0, Number(parsed.grandTotal) || 0),
          lineItems,
        };

        res.json({ extracted });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unexpected server error while parsing PO document.';
        console.error('PO parse error:', message);
        res.status(500).json({
          error: `Failed to parse PO document: ${message}`,
        });
      }
    }
  );

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
