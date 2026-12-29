import React, { useMemo, useEffect } from 'react';
import { X, Printer, Download, FileText, AlertCircle } from 'lucide-react';
import { PurchaseOrder } from '../types';
import {
  isSafePoCopyDataUrl,
  getPoCopyMimeFromDataUrl,
  dataUrlToBlobUrl,
  sanitizeDownloadFilename,
  printPoCopyDataUrl,
} from '../utils/poFileUtils';

interface PoCopyPreviewModalProps {
  isOpen: boolean;
  po: PurchaseOrder | null;
  onClose: () => void;
  darkMode: boolean;
}

export const PoCopyPreviewModal: React.FC<PoCopyPreviewModalProps> = ({
  isOpen,
  po,
  onClose,
  darkMode,
}) => {
  const dataUrl = po?.poCopyFileDataUrl || '';
  const isSafe = isSafePoCopyDataUrl(dataUrl);
  const mime = isSafe ? getPoCopyMimeFromDataUrl(dataUrl) : '';
  const isPdf = mime === 'application/pdf';

  const blobUrl = useMemo(() => {
    if (!isOpen || !isSafe || !isPdf) return null;
    return dataUrlToBlobUrl(dataUrl);
  }, [isOpen, isSafe, isPdf, dataUrl]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  if (!isOpen || !po) return null;

  const downloadName = sanitizeDownloadFilename(
    po.poCopyFileName,
    `${po.poNumber || 'PO'}-Copy.${isPdf ? 'pdf' : 'png'}`
  );

  const handlePrint = () => {
    if (!isSafe) return;
    printPoCopyDataUrl(dataUrl, `PO ${po.poNumber}`);
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-4xl h-[88vh] flex flex-col rounded-lg border overflow-hidden ${
          darkMode
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
            darkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-orange-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                PO Copy — {po.poNumber}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {po.poCopyFileName || 'Uploaded PO Document'}
                {po.poCopyFileSize
                  ? ` (${Math.max(1, Math.round(po.poCopyFileSize / 1024))} KB)`
                  : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSafe && (
              <>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <a
                  href={blobUrl || dataUrl}
                  download={downloadName}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
                    darkMode
                      ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              title="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-2">
          {!isSafe ? (
            <div className="max-w-md text-center p-6 space-y-2 text-xs text-slate-500">
              <AlertCircle className="w-8 h-8 mx-auto text-amber-500" />
              <div className="font-semibold text-slate-700 dark:text-slate-200">
                No printable PO file stored directly for this order
              </div>
              <p>
                {po.poCopyFileName
                  ? `"${po.poCopyFileName}" was too large to store directly (over 550 KB). Re-upload a compressed copy under 550 KB or use the generated PO Copy PDF.`
                  : 'Upload a PDF or image PO copy from PO Entry to view and print it directly here.'}
              </p>
            </div>
          ) : isPdf && blobUrl ? (
            <iframe
              src={blobUrl}
              title={`PO ${po.poNumber} Copy`}
              className="w-full h-full rounded border border-slate-300 dark:border-slate-800 bg-white"
            />
          ) : (
            <img
              src={dataUrl}
              alt={`PO ${po.poNumber} Copy`}
              className="max-w-full max-h-full object-contain rounded border border-slate-300 dark:border-slate-800 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
};
