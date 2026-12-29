import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  parsePoFromTextTokens,
  type ExtractedPoData,
  type PdfTextToken,
} from './poTextParser';

// Ensure the PDF.js worker resolves cleanly from the Vite/Vercel static bundle
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

/**
 * Extracts text tokens with coordinates directly in the browser and parses
 * Purchase Order fields without needing any backend API route.
 * Works on Vercel static deployments, PWA offline mode, and local dev.
 */
export async function parsePoPdfInBrowser(file: File): Promise<ExtractedPoData | null> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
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
          const transform = Array.isArray(item.transform)
            ? item.transform
            : [1, 0, 0, 1, 0, 0];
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

  return parsePoFromTextTokens(tokens);
}
