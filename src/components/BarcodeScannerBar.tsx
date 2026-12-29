import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ScanBarcode, CheckCircle2, AlertCircle, Volume2, VolumeX, Printer, Eye } from 'lucide-react';
import { PurchaseOrder } from '../types';

export interface ScanResultFeedback {
  status: 'success' | 'warning' | 'error';
  code: string;
  message: string;
  matchedPo?: PurchaseOrder;
}

interface BarcodeScannerBarProps {
  mode: 'PRINT' | 'WAREHOUSE';
  purchaseOrders: PurchaseOrder[];
  onScanMatch: (po: PurchaseOrder, scannedCode: string) => void | Promise<void>;
  onPrintPoCopy?: (po: PurchaseOrder) => void;
  onViewPo?: (po: PurchaseOrder) => void;
  darkMode: boolean;
  isGrey?: boolean;
}

function playScanBeep(kind: 'success' | 'error') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'success' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(kind === 'success' ? 920 : 240, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (kind === 'success' ? 0.14 : 0.25));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'success' ? 0.15 : 0.26));
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // AudioContext blocked or unavailable
  }
}

export function matchPoByScannedCode(
  code: string,
  purchaseOrders: PurchaseOrder[]
): PurchaseOrder | undefined {
  const raw = code.trim().toUpperCase();
  if (!raw) return undefined;

  // Exact match across PO number, tracking ID, ASN, PUC, Clear Bag No, or Invoice No
  const exact = purchaseOrders.find((po) => {
    const candidates = [
      po.poNumber,
      po.pickupTrackingId,
      po.asn,
      po.puc,
      po.clearBagNo,
      po.invoiceNo,
      po.so,
    ];
    return candidates.some((c) => c && c.trim().toUpperCase() === raw);
  });
  if (exact) return exact;

  // Check if a box code embeds the PO number (e.g. "MBIPO413011-BOX1" or "PO:MBIPO413011")
  const byEmbeddedPo = purchaseOrders.find((po) => {
    const poNum = (po.poNumber || '').trim().toUpperCase();
    return poNum.length >= 4 && raw.includes(poNum);
  });
  if (byEmbeddedPo) return byEmbeddedPo;

  // Check previously scanned box codes
  const byHistory = purchaseOrders.find(
    (po) =>
      Array.isArray(po.scannedBoxCodes) &&
      po.scannedBoxCodes.some((sc) => sc.trim().toUpperCase() === raw)
  );
  if (byHistory) return byHistory;

  return undefined;
}

export const BarcodeScannerBar: React.FC<BarcodeScannerBarProps> = ({
  mode,
  purchaseOrders,
  onScanMatch,
  onPrintPoCopy,
  onViewPo,
  darkMode,
  isGrey = false,
}) => {
  const [scanInput, setScanInput] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoListen, setAutoListen] = useState(true);
  const [feedback, setFeedback] = useState<ScanResultFeedback | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Buffer for global USB/Bluetooth keyboard-wedge scanning gun detection
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);

  const processScanCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      const matched = matchPoByScannedCode(code, purchaseOrders);
      if (!matched) {
        if (soundEnabled) playScanBeep('error');
        setFeedback({
          status: 'error',
          code,
          message: `No PO found matching "${code}". Check PO Number, Tracking ID, ASN, PUC, or Clear Bag No.`,
        });
        setScanInput('');
        return;
      }

      if (soundEnabled) playScanBeep('success');
      await onScanMatch(matched, code);

      const expectedBoxes = Math.max(0, Number(matched.noOfBoxes) || 0);
      const existingCodes = Array.isArray(matched.scannedBoxCodes) ? matched.scannedBoxCodes : [];
      const alreadyScanned = existingCodes.some((c) => c.trim().toUpperCase() === code.toUpperCase());
      const nextCount = alreadyScanned
        ? Number(matched.scannedBoxes) || existingCodes.length
        : (Number(matched.scannedBoxes) || existingCodes.length) + 1;

      setFeedback({
        status: alreadyScanned ? 'warning' : 'success',
        code,
        matchedPo: matched,
        message: alreadyScanned
          ? `Already scanned for ${matched.poNumber} (${nextCount}${expectedBoxes > 0 ? `/${expectedBoxes}` : ''} boxes recorded).`
          : mode === 'PRINT'
          ? `Matched ${matched.poNumber} (${matched.warehouseName}) — Box scan recorded (${nextCount}${expectedBoxes > 0 ? `/${expectedBoxes}` : ''}).`
          : `Box scanned for ${matched.poNumber} (${matched.warehouseName}) — ${nextCount}${expectedBoxes > 0 ? ` / ${expectedBoxes}` : ''} boxes scanned.`,
      });
      setScanInput('');
    },
    [purchaseOrders, onScanMatch, soundEnabled, mode]
  );

  // Listen for rapid keyboard-wedge scanner bursts when focus isn't inside an editable field
  useEffect(() => {
    if (!autoListen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      if (now - lastKeyTimeRef.current > 120) {
        bufferRef.current = '';
      }
      lastKeyTimeRef.current = now;

      if (e.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        if (scanned.length >= 3) {
          e.preventDefault();
          void processScanCode(scanned);
        }
        return;
      }

      if (e.key.length === 1) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [autoListen, processScanCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void processScanCode(scanInput);
  };

  return (
    <div
      className={`p-3 rounded-lg border space-y-2.5 ${
        darkMode
          ? 'bg-slate-900 border-slate-800'
          : isGrey
          ? 'bg-zinc-100 border-zinc-300'
          : 'bg-white border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-orange-600 dark:text-orange-400 shrink-0">
          <ScanBarcode className="w-4 h-4" />
          <span>{mode === 'PRINT' ? 'Print Box Scanner' : 'Warehouse Box Scanner'}</span>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-w-[220px] flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            placeholder="Scan barcode with gun or type PO / Tracking / ASN / Box code + Enter..."
            className={`flex-1 px-3 py-1.5 rounded-lg border text-xs font-mono outline-none focus:ring-2 focus:ring-orange-500 ${
              darkMode
                ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder-slate-500'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
            }`}
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
          >
            Scan
          </button>
        </form>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAutoListen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              autoListen
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : darkMode
                ? 'border-slate-700 text-slate-400 hover:bg-slate-800'
                : 'border-slate-300 text-slate-600 hover:bg-slate-100'
            }`}
            title="Auto-detect rapid input from USB or Bluetooth barcode scanning guns"
          >
            Gun Auto-Scan: {autoListen ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
              darkMode
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-300 text-slate-600 hover:bg-slate-100'
            }`}
            title={soundEnabled ? 'Mute scan beep' : 'Enable scan beep'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
            feedback.status === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : feedback.status === 'warning'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
              : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.status === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium break-words">{feedback.message}</span>
          </div>

          {feedback.matchedPo && (
            <div className="flex items-center gap-1.5 shrink-0">
              {onViewPo && (
                <button
                  type="button"
                  onClick={() => onViewPo(feedback.matchedPo!)}
                  className="px-2 py-1 rounded border border-current/25 hover:bg-black/5 dark:hover:bg-white/10 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View PO</span>
                </button>
              )}
              {onPrintPoCopy && (
                <button
                  type="button"
                  onClick={() => onPrintPoCopy(feedback.matchedPo!)}
                  className="px-2 py-1 rounded bg-orange-600 hover:bg-orange-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{feedback.matchedPo.poCopyFileDataUrl ? 'Print Uploaded PO' : 'Print PO Copy'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
