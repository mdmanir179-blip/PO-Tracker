export const ALLOWED_PO_FILE_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_PO_PARSE_BYTES = 10 * 1024 * 1024; // 10 MB for AI auto-fill parsing
export const MAX_PO_INLINE_DATA_URL_CHARS = 740000; // Fits safely inside Firestore 1 MB document limit

export function isSafePoCopyDataUrl(dataUrl?: string): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  return /^data:(application\/pdf|image\/(png|jpeg|webp));base64,[A-Za-z0-9+/=\s]+$/.test(
    dataUrl.trim()
  );
}

export function getPoCopyMimeFromDataUrl(dataUrl?: string): string {
  if (!isSafePoCopyDataUrl(dataUrl)) return '';
  const match = dataUrl!.match(/^data:([^;]+);base64,/);
  return match ? match[1] : '';
}

export function dataUrlToBlobUrl(dataUrl: string): string | null {
  if (!isSafePoCopyDataUrl(dataUrl)) return null;
  try {
    const parts = dataUrl.split(',');
    const meta = parts[0] || '';
    const base64 = parts[1] || '';
    const mimeMatch = meta.match(/^data:([^;]+);base64$/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function sanitizeDownloadFilename(name?: string, fallback = 'PO-Copy.pdf'): string {
  const cleaned = (name || fallback).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || fallback;
}

/**
 * Triggers browser print dialog for an uploaded PDF or image without using window.open.
 */
export function printPoCopyDataUrl(dataUrl: string, title = 'PO Copy'): boolean {
  if (!isSafePoCopyDataUrl(dataUrl)) return false;
  const mime = getPoCopyMimeFromDataUrl(dataUrl);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      try {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      } catch {
        // Ignore cleanup errors
      }
    }, 60000);
  };

  if (mime === 'application/pdf') {
    const blobUrl = dataUrlToBlobUrl(dataUrl);
    if (!blobUrl) {
      iframe.remove();
      return false;
    }
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Browser PDF viewers inside iframes may restrict scripted print; fallback handled by inline viewer
      } finally {
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
        cleanup();
      }
    };
    iframe.src = blobUrl;
    return true;
  }

  // Image printing via safe DOM construction (no HTML string interpolation of untrusted data)
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return false;
  }
  doc.open();
  doc.write('<!doctype html><html><head><title></title><style>body{margin:0;display:flex;justify-content:center;align-items:flex-start;background:#fff}img{max-width:100%;height:auto}</style></head><body></body></html>');
  doc.close();
  doc.title = title;
  const img = doc.createElement('img');
  img.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  img.src = dataUrl;
  doc.body.appendChild(img);
  return true;
}
