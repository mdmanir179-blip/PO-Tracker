import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Save,
  Truck,
  AlertCircle,
  Sparkles,
  Plus,
  Trash2,
  CreditCard,
  Printer,
  Upload,
  FileText,
  Loader2,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import {
  PurchaseOrder,
  TeamRole,
  ProductCatalogItem,
  PoLineItem,
} from '../types';
import { parsePoPdfInBrowser } from '../utils/clientPoParser';
import {
  DEFAULT_PRODUCT_CATALOG,
  lookupProductNameByItemId,
} from '../constants/productCatalog';
import {
  buildWarehouseDirectoryMap,
  lookupWarehouseAddress,
  saveWarehouseAddress,
} from '../constants/warehouseDirectory';
import {
  ALLOWED_PO_FILE_TYPES,
  MAX_PO_INLINE_DATA_URL_CHARS,
  MAX_PO_PARSE_BYTES,
  isSafePoCopyDataUrl,
} from '../utils/poFileUtils';

export interface PoFormValues {
  poNumber: string;
  orderDate: string;
  poExpiryDate: string;
  warehouseName: string;
  warehouseAddress: string;
  itemId: string;
  itemName: string;
  totalQty: number;
  lineItems: PoLineItem[];
  invoiceNo: string;
  shipDate: string;
  appointmentId: string;
  appointmentDate: string;
  so: string;
  status: string;
  noOfBoxes: number;
  boxDimensions: string;
  logisticsPortal: string;
  pickupTrackingId: string;
  puc: string;
  asn: string;
  clearBagNo: string;
  comment: string;
  pickupStatus: 'YES' | 'NO';
  totalAmount?: number;
  paidAmount?: number;
  paymentStatus?: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED';
  paymentDueDate?: string;
  paymentNotes?: string;
  logisticsStatus?: string;
  attemptFailed?: boolean;
  attemptFailReason?: string;
  attemptFailDate?: string;
  attemptCount?: number;
  attemptFailRemarks?: string;
  rescheduledApptDate?: string;
  targetStage?: 'PO_ENTRY' | 'PRINT_LOGISTICS' | 'WAREHOUSE' | 'IN_TRANSIT' | 'GRN' | 'RTO';
  isConfirmed?: boolean;
  poCopyFileName?: string;
  poCopyFileType?: string;
  poCopyFileSize?: number;
  poCopyFileDataUrl?: string;
}

interface PoFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (values: PoFormValues) => Promise<void>;
  initialPo: PurchaseOrder | null;
  darkMode: boolean;
  userRole: TeamRole;
  catalogItems: ProductCatalogItem[];
  existingPos: PurchaseOrder[];
}

const DEFAULT_VALUES: PoFormValues = {
  poNumber: '',
  orderDate: new Date().toISOString().slice(0, 10),
  poExpiryDate: '',
  warehouseName: '',
  warehouseAddress: '',
  itemId: '',
  itemName: '',
  totalQty: 0,
  lineItems: [{ itemId: '', itemName: '', qty: 1 }],
  invoiceNo: '',
  shipDate: '',
  appointmentId: '',
  appointmentDate: '',
  so: '',
  status: 'Scheduled',
  noOfBoxes: 0,
  boxDimensions: '',
  logisticsPortal: '',
  pickupTrackingId: '',
  puc: '',
  asn: '',
  clearBagNo: '',
  comment: '',
  pickupStatus: 'NO',
  totalAmount: 0,
  paidAmount: 0,
  paymentStatus: 'PENDING',
  paymentDueDate: '',
  paymentNotes: '',
  logisticsStatus: 'PENDING_PICKUP',
  attemptFailed: false,
  attemptFailReason: '',
  attemptFailDate: '',
  attemptCount: 0,
  attemptFailRemarks: '',
  rescheduledApptDate: '',
  poCopyFileName: '',
  poCopyFileType: '',
  poCopyFileSize: 0,
  poCopyFileDataUrl: '',
};

export const PoFormModal: React.FC<PoFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialPo,
  darkMode,
  userRole,
  catalogItems = [],
  existingPos = [],
}) => {
  const [values, setValues] = useState<PoFormValues>(DEFAULT_VALUES);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoMatchedRows, setAutoMatchedRows] = useState<Record<number, boolean>>({});
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [parseNotice, setParseNotice] = useState<{ type: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [addressAutoFilled, setAddressAutoFilled] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Build suggestions list for Warehouse Name / Pod datalist
  const warehouseSuggestions = React.useMemo(() => {
    const map = buildWarehouseDirectoryMap(existingPos || []);
    return Array.from(map.values());
  }, [existingPos]);

  // Build suggestions list for Item ID datalist (called unconditionally before early return)
  const allCatalogSuggestions = React.useMemo(() => {
    const map = new Map<string, string>();
    DEFAULT_PRODUCT_CATALOG.forEach((d) => map.set(d.itemId, d.itemName));
    (existingPos || []).forEach((p) => {
      if (Array.isArray(p.lineItems)) {
        p.lineItems.forEach((li) => {
          if (li.itemId && li.itemName) {
            map.set(li.itemId.toUpperCase(), li.itemName);
          }
        });
      } else if (p.itemId && p.itemName) {
        map.set(p.itemId.toUpperCase(), p.itemName);
      }
    });
    (catalogItems || []).forEach((c) => {
      if (c.itemId && c.itemName) {
        map.set(c.itemId.toUpperCase(), c.itemName);
      }
    });
    return Array.from(map.entries()).map(([itemId, itemName]) => ({
      itemId,
      itemName,
    }));
  }, [catalogItems, existingPos]);

  useEffect(() => {
    if (initialPo) {
      const existingLines: PoLineItem[] =
        Array.isArray(initialPo.lineItems) && initialPo.lineItems.length > 0
          ? initialPo.lineItems.map((li) => ({
              itemId: li.itemId || '',
              itemName: li.itemName || '',
              qty: Number(li.qty) || 0,
            }))
          : [
              {
                itemId: initialPo.itemId || '',
                itemName: initialPo.itemName || '',
                qty: Number(initialPo.totalQty) || 0,
              },
            ];

      setValues({
        poNumber: initialPo.poNumber,
        orderDate: initialPo.orderDate,
        poExpiryDate: initialPo.poExpiryDate || '',
        warehouseName: initialPo.warehouseName,
        warehouseAddress:
          initialPo.warehouseAddress ||
          lookupWarehouseAddress(initialPo.warehouseName, existingPos) ||
          '',
        itemId: initialPo.itemId,
        itemName: initialPo.itemName,
        totalQty: initialPo.totalQty,
        lineItems: existingLines,
        invoiceNo: initialPo.invoiceNo,
        shipDate: initialPo.shipDate,
        appointmentId: initialPo.appointmentId,
        appointmentDate: initialPo.appointmentDate,
        so: initialPo.so,
        status: initialPo.status,
        noOfBoxes: initialPo.noOfBoxes,
        boxDimensions: initialPo.boxDimensions,
        logisticsPortal: initialPo.logisticsPortal,
        pickupTrackingId: initialPo.pickupTrackingId,
        puc: initialPo.puc,
        asn: initialPo.asn,
        clearBagNo: initialPo.clearBagNo,
        comment: initialPo.comment,
        pickupStatus: initialPo.pickupStatus,
        totalAmount: typeof initialPo.totalAmount === 'number' ? initialPo.totalAmount : undefined,
        paidAmount: initialPo.paidAmount || 0,
        paymentStatus: initialPo.paymentStatus || 'PENDING',
        paymentDueDate: initialPo.paymentDueDate || '',
        paymentNotes: initialPo.paymentNotes || '',
        logisticsStatus: initialPo.logisticsStatus || (initialPo.pickupStatus === 'YES' ? 'IN_TRANSIT' : 'PENDING_PICKUP'),
        attemptFailed: Boolean(initialPo.attemptFailed),
        attemptFailReason: initialPo.attemptFailReason || '',
        attemptFailDate: initialPo.attemptFailDate || '',
        attemptCount: initialPo.attemptCount || 0,
        attemptFailRemarks: initialPo.attemptFailRemarks || '',
        rescheduledApptDate: initialPo.rescheduledApptDate || '',
        poCopyFileName: initialPo.poCopyFileName || '',
        poCopyFileType: initialPo.poCopyFileType || '',
        poCopyFileSize: initialPo.poCopyFileSize || 0,
        poCopyFileDataUrl: initialPo.poCopyFileDataUrl || '',
      });
    } else {
      const today = new Date().toISOString().slice(0, 10);
      const defaultDue = new Date();
      defaultDue.setDate(defaultDue.getDate() + 30);
      setValues({
        ...DEFAULT_VALUES,
        orderDate: today,
        paymentDueDate: defaultDue.toISOString().slice(0, 10),
        lineItems: [{ itemId: '', itemName: '', qty: 1 }],
      });
    }
    setAutoMatchedRows({});
    setParseNotice(null);
    setAddressAutoFilled(false);
    setIsParsingFile(false);
    setError(null);
  }, [initialPo, isOpen]);

  if (!isOpen) return null;

  const isLockedInTransit = false;

  const recomputeSummary = (lines: PoLineItem[]) => {
    const valid = lines.filter((l) => l.itemId.trim() || l.itemName.trim());
    const sumQty = lines.reduce((acc, l) => acc + (Number(l.qty) || 0), 0);
    const summaryItemId =
      valid.length <= 1
        ? (valid[0]?.itemId || '').trim()
        : `${valid[0].itemId.trim()} (+${valid.length - 1} more)`.slice(0, 60);
    const summaryItemName =
      valid.length <= 1
        ? (valid[0]?.itemName || '').trim()
        : valid
            .map((v) => `${v.itemName.trim()} (${v.qty})`)
            .join(', ')
            .slice(0, 200);

    return {
      itemId: summaryItemId,
      itemName: summaryItemName,
      totalQty: sumQty,
    };
  };

  const handleChange = <K extends keyof PoFormValues>(
    field: K,
    val: PoFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: val }));
    if (field === 'warehouseAddress') {
      setAddressAutoFilled(false);
    }
  };

  const handleWarehouseNameChange = (newName: string) => {
    const matchedAddress = lookupWarehouseAddress(newName, existingPos);
    setValues((prev) => ({
      ...prev,
      warehouseName: newName,
      warehouseAddress: matchedAddress ? matchedAddress : prev.warehouseAddress,
    }));
    setAddressAutoFilled(Boolean(matchedAddress));
  };

  const handlePoCopyUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const rawMime = (file.type || '').toLowerCase();
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const inferredMime =
      rawMime ||
      (ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
        ? 'image/png'
        : ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'webp'
        ? 'image/webp'
        : '');
    const mimeType = inferredMime === 'image/jpg' ? 'image/jpeg' : inferredMime;
    const isAllowed = (ALLOWED_PO_FILE_TYPES as readonly string[]).includes(mimeType);
    if (!isAllowed) {
      setParseNotice({
        type: 'error',
        message: 'Unsupported file format. Please upload a PDF, PNG, JPG, or WEBP PO copy.',
      });
      return;
    }

    if (file.size > MAX_PO_PARSE_BYTES) {
      setParseNotice({
        type: 'error',
        message: 'File size exceeds 10 MB limit. Please upload a smaller PO file.',
      });
      return;
    }

    setError(null);
    setIsParsingFile(true);
    setParseNotice(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });

      const canStoreInline =
        isSafePoCopyDataUrl(dataUrl) && dataUrl.length <= MAX_PO_INLINE_DATA_URL_CHARS;

      // Always attach file metadata immediately (and full dataUrl when within Firestore size limit)
      setValues((prev) => ({
        ...prev,
        poCopyFileName: file.name.slice(0, 200),
        poCopyFileType: mimeType.slice(0, 100),
        poCopyFileSize: file.size,
        poCopyFileDataUrl: canStoreInline ? dataUrl : '',
      }));

      let extracted: {
        poNumber?: string;
        orderDate?: string;
        expectedDeliveryDate?: string;
        poExpiryDate?: string;
        paymentTerms?: string;
        warehouseName?: string;
        warehouseAddress?: string;
        vendorName?: string;
        invoiceNo?: string;
        grandTotal?: number;
        lineItems?: Array<{
          itemId?: string;
          itemName?: string;
          qty?: number;
        }>;
      } | null = null;

      // 1. Parse digital PDFs directly in the browser (works on Vercel, Netlify, offline & local dev)
      if (mimeType === 'application/pdf') {
        try {
          extracted = await parsePoPdfInBrowser(file);
        } catch (pdfErr) {
          console.warn('Browser PDF text parse notice:', pdfErr);
        }
      }

      // 2. Fallback to backend API for scanned PDFs or images (if available on host)
      let fallbackError = '';
      if (!extracted) {
        try {
          const res = await fetch('/api/parse-po', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mimeType,
              fileName: file.name,
              dataBase64: dataUrl,
            }),
          });
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('application/json')) {
            const payload = (await res.json().catch(() => ({}))) as {
              error?: string;
              extracted?: typeof extracted;
            };
            if (res.ok && payload.extracted) {
              extracted = payload.extracted;
            } else {
              fallbackError = payload.error || '';
            }
          } else {
            fallbackError =
              mimeType === 'application/pdf'
                ? 'This PDF looks like a scanned image with no selectable text. Please upload a digital PDF or enter details manually.'
                : 'Image auto-fill needs a server OCR API endpoint. You can upload a digital PDF or enter details manually.';
          }
        } catch {
          fallbackError =
            mimeType === 'application/pdf'
              ? 'Could not auto-read this PDF. Please check if it is a digital PDF or enter details manually.'
              : 'Image auto-fill is unavailable right now. Please enter details manually.';
        }
      }

      if (!extracted) {
        setParseNotice({
          type: 'warning',
          message:
            fallbackError ||
            'PO copy attached, but auto-fill could not read the fields. You can enter them manually.',
        });
        return;
      }

      const ex = extracted;
      const extractedLines: PoLineItem[] =
        Array.isArray(ex.lineItems) && ex.lineItems.length > 0
          ? ex.lineItems.map((li) => ({
              itemId: (li.itemId || '').trim(),
              itemName: (li.itemName || '').trim(),
              qty: Math.max(1, Number(li.qty) || 1),
            }))
          : [];

      const resolvedWhName = (ex.warehouseName || '').trim();
      const resolvedWhAddr =
        (ex.warehouseAddress || '').trim() ||
        lookupWarehouseAddress(resolvedWhName, existingPos);

      if (resolvedWhName && resolvedWhAddr) {
        saveWarehouseAddress(resolvedWhName, resolvedWhAddr);
      }

      setValues((prev) => {
        const nextLines = extractedLines.length > 0 ? extractedLines : prev.lineItems;
        const summary = recomputeSummary(nextLines);

        // Compute payment due date if payment terms contains day count
        let nextDueDate = prev.paymentDueDate;
        if (ex.orderDate && ex.paymentTerms) {
          const daysMatch = ex.paymentTerms.match(/(\d+)/);
          if (daysMatch) {
            const parsedDate = new Date(`${ex.orderDate}T00:00:00`);
            if (!Number.isNaN(parsedDate.getTime())) {
              parsedDate.setDate(parsedDate.getDate() + Number(daysMatch[1]));
              nextDueDate = parsedDate.toISOString().slice(0, 10);
            }
          }
        }

        return {
          ...prev,
          poNumber: ex.poNumber || prev.poNumber,
          orderDate: ex.orderDate || prev.orderDate,
          poExpiryDate: ex.poExpiryDate || prev.poExpiryDate,
          appointmentDate: prev.appointmentDate || ex.expectedDeliveryDate || '',
          warehouseName: resolvedWhName || prev.warehouseName,
          warehouseAddress: resolvedWhAddr || prev.warehouseAddress,
          invoiceNo: ex.invoiceNo || prev.invoiceNo,
          totalAmount:
            typeof ex.grandTotal === 'number' && ex.grandTotal > 0
              ? ex.grandTotal
              : prev.totalAmount,
          paymentDueDate: nextDueDate,
          lineItems: nextLines,
          ...summary,
        };
      });

      if (resolvedWhAddr) {
        setAddressAutoFilled(true);
      }

      const itemCountMsg =
        extractedLines.length > 0 ? ` (${extractedLines.length} item${extractedLines.length > 1 ? 's' : ''})` : '';
      const storageWarn = canStoreInline
        ? ' Attached for Print Team.'
        : ' File is over 550 KB so extracted fields were filled, but please compress under 550 KB to attach for direct Print Team printing.';

      setParseNotice({
        type: canStoreInline ? 'success' : 'warning',
        message: `Auto-filled from ${file.name}${ex.poNumber ? ` — PO ${ex.poNumber}` : ''}${itemCountMsg}.${storageWarn}`,
      });
    } catch (err) {
      setParseNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to process uploaded PO copy. Please enter details manually.',
      });
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleRemoveAttachedPoCopy = () => {
    setValues((prev) => ({
      ...prev,
      poCopyFileName: '',
      poCopyFileType: '',
      poCopyFileSize: 0,
      poCopyFileDataUrl: '',
    }));
    setParseNotice(null);
  };

  const handleLineItemIdChange = (index: number, newItemId: string) => {
    const matchedName = lookupProductNameByItemId(
      newItemId,
      catalogItems,
      existingPos
    );

    setValues((prev) => {
      const updatedLines = prev.lineItems.map((line, i) => {
        if (i !== index) return line;
        return {
          ...line,
          itemId: newItemId,
          itemName: matchedName ? matchedName : line.itemName,
        };
      });
      const summary = recomputeSummary(updatedLines);
      return {
        ...prev,
        lineItems: updatedLines,
        ...summary,
      };
    });

    setAutoMatchedRows((prev) => ({
      ...prev,
      [index]: Boolean(matchedName),
    }));
  };

  const handleLineItemFieldChange = (
    index: number,
    field: 'itemName' | 'qty',
    val: string | number
  ) => {
    setValues((prev) => {
      const updatedLines = prev.lineItems.map((line, i) => {
        if (i !== index) return line;
        return {
          ...line,
          [field]: field === 'qty' ? Number(val) || 0 : String(val),
        };
      });
      const summary = recomputeSummary(updatedLines);
      return {
        ...prev,
        lineItems: updatedLines,
        ...summary,
      };
    });
    if (field === 'itemName') {
      setAutoMatchedRows((prev) => ({ ...prev, [index]: false }));
    }
  };

  const handleAddLineItem = () => {
    setValues((prev) => {
      const updatedLines = [
        ...prev.lineItems,
        { itemId: '', itemName: '', qty: 1 },
      ];
      return {
        ...prev,
        lineItems: updatedLines,
        ...recomputeSummary(updatedLines),
      };
    });
  };

  const handleRemoveLineItem = (index: number) => {
    if (values.lineItems.length <= 1) return;
    setValues((prev) => {
      const updatedLines = prev.lineItems.filter((_, i) => i !== index);
      return {
        ...prev,
        lineItems: updatedLines,
        ...recomputeSummary(updatedLines),
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedInTransit) {
      setError('In-Transit records are locked for standard employees. Only Admin can edit.');
      return;
    }

    const cleanedLines = values.lineItems
      .map((l) => ({
        itemId: l.itemId.trim(),
        itemName: l.itemName.trim(),
        qty: Number(l.qty) || 0,
      }))
      .filter((l) => l.itemId && l.itemName);

    if (!values.poNumber.trim() || !values.warehouseName.trim()) {
      setError('PO Number and Warehouse Name are required.');
      return;
    }

    if (cleanedLines.length === 0) {
      setError('Please enter at least 1 valid Product Item ID and Item Name.');
      return;
    }

    const summary = recomputeSummary(cleanedLines);

    if (values.warehouseName.trim() && values.warehouseAddress.trim()) {
      saveWarehouseAddress(values.warehouseName, values.warehouseAddress);
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSave({
        ...values,
        warehouseAddress: values.warehouseAddress.trim().slice(0, 400),
        lineItems: cleanedLines,
        itemId: summary.itemId,
        itemName: summary.itemName,
        totalQty: summary.totalQty,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save PO record.');
    } finally {
      setIsSaving(false);
    }
  };

  const submitWithTargetStage = async (stage: 'PO_ENTRY' | 'PRINT_LOGISTICS' | 'WAREHOUSE' | 'IN_TRANSIT') => {
    if (isLockedInTransit) {
      setError('In-Transit records are locked for standard employees. Only Admin can edit.');
      return;
    }

    const cleanedLines = values.lineItems
      .map((l) => ({
        itemId: l.itemId.trim(),
        itemName: l.itemName.trim(),
        qty: Number(l.qty) || 0,
      }))
      .filter((l) => l.itemId && l.itemName);

    if (!values.poNumber.trim() || !values.warehouseName.trim()) {
      setError('PO Number and Warehouse Name are required.');
      return;
    }

    if (cleanedLines.length === 0) {
      setError('Please enter at least 1 valid Product Item ID and Item Name.');
      return;
    }

    const summary = recomputeSummary(cleanedLines);

    if (values.warehouseName.trim() && values.warehouseAddress.trim()) {
      saveWarehouseAddress(values.warehouseName, values.warehouseAddress);
    }

    setIsSaving(true);
    setError(null);
    try {
      const isConfirmed =
        stage === 'PRINT_LOGISTICS' ||
        stage === 'WAREHOUSE' ||
        stage === 'IN_TRANSIT' ||
        values.pickupStatus === 'YES';
      const isDelivered =
        (values.status || '').toUpperCase().includes('DELIVERED') ||
        (values.status || '').toUpperCase().includes('GRN');
      const isRto = (values.status || '').toUpperCase().includes('RTO');

      const finalStatus =
        isDelivered
          ? 'Delivered / GRN Complete'
          : isRto
          ? 'RTO'
          : values.pickupStatus === 'YES' || stage === 'IN_TRANSIT'
          ? 'In Transit'
          : stage === 'PRINT_LOGISTICS'
          ? 'Sent to Print Team'
          : stage === 'WAREHOUSE'
          ? 'Confirmed - Sent to WH'
          : values.status || 'Draft';

      await onSave({
        ...values,
        warehouseAddress: values.warehouseAddress.trim().slice(0, 400),
        targetStage: isDelivered ? 'GRN' : isRto ? 'RTO' : values.pickupStatus === 'YES' ? 'IN_TRANSIT' : stage,
        isConfirmed,
        status: finalStatus,
        lineItems: cleanedLines,
        itemId: summary.itemId,
        itemName: summary.itemName,
        totalQty: summary.totalQty,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save PO record.');
    } finally {
      setIsSaving(false);
    }
  };

  const inputClass = `w-full px-3 py-2 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-orange-500 ${
    darkMode
      ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder-slate-500'
      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
  }`;

  const labelClass = `block text-xs font-semibold mb-1 ${
    darkMode ? 'text-slate-300' : 'text-slate-700'
  }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div
        className={`w-full max-w-5xl rounded-lg border overflow-hidden my-8 ${
          darkMode
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div
          className={`flex items-center justify-between px-6 py-4 border-b ${
            darkMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div>
            <h3 className="text-base font-bold">
              {initialPo
                ? `Edit Purchase Order — ${initialPo.poNumber}`
                : 'New Instamart PO Entry'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {values.pickupStatus === 'YES' && (
            <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2.5">
              <Truck className="w-4 h-4 shrink-0" />
              <span>
                <strong>Pickup Status is set to YES:</strong> Saving will immediately shift this PO record to the <strong>In Transit</strong> tab and automatically sync its product items into the <strong>DN Tracker</strong>. Backoffice, Logistics, and Admin retain full control to manage it.
              </span>
            </div>
          )}

          <datalist id="instamart-sku-catalog">
            {allCatalogSuggestions.map((s) => (
              <option key={s.itemId} value={s.itemId}>
                {s.itemName}
              </option>
            ))}
          </datalist>

          <datalist id="instamart-warehouse-directory">
            {warehouseSuggestions.map((w) => (
              <option key={w.warehouseName} value={w.warehouseName}>
                {w.address}
              </option>
            ))}
          </datalist>

          {/* PO Copy Upload & Auto-Fill Panel */}
          <div
            className={`p-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              darkMode
                ? 'bg-slate-950/60 border-slate-700'
                : 'bg-orange-50/60 border-orange-200'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 rounded-lg bg-orange-600/15 text-orange-600 dark:text-orange-400 shrink-0">
                {isParsingFile ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Upload PO Copy (PDF / Image) — Auto-Fill &amp; Send to Print Team
                </div>
                {values.poCopyFileName ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1 font-medium truncate max-w-[260px]">
                      <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      {values.poCopyFileName}
                    </span>
                    <span className="text-slate-400">
                      ({Math.max(1, Math.round((values.poCopyFileSize || 0) / 1024))} KB)
                    </span>
                    <button
                      type="button"
                      onClick={handleRemoveAttachedPoCopy}
                      className="text-red-500 hover:underline font-medium cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Attach a PO copy to fill form automatically or continue with manual entry below.
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={handlePoCopyUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isParsingFile}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isParsingFile ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Reading PO...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>{values.poCopyFileName ? 'Replace PO Copy' : 'Upload PO Copy'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {parseNotice && (
            <div
              className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                parseNotice.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : parseNotice.type === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
              }`}
            >
              {parseNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{parseNotice.message}</span>
            </div>
          )}

          {/* PO Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. PO Number */}
            <div>
              <label className={labelClass}>1. PO Number *</label>
              <input
                type="text"
                required
                disabled={isLockedInTransit}
                value={values.poNumber}
                onChange={(e) => handleChange('poNumber', e.target.value)}
                placeholder="e.g. MBIPO413011"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 2. Order Date */}
            <div>
              <label className={labelClass}>2. Order Date *</label>
              <input
                type="date"
                required
                disabled={isLockedInTransit}
                value={values.orderDate}
                onChange={(e) => handleChange('orderDate', e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 2B. PO Expiry Date */}
            <div>
              <label className={labelClass}>PO Expiry Date</label>
              <input
                type="date"
                disabled={isLockedInTransit}
                value={values.poExpiryDate}
                onChange={(e) => handleChange('poExpiryDate', e.target.value)}
                className={`${inputClass} font-mono border-orange-500/40`}
              />
            </div>

            {/* 3. Warehouse Name */}
            <div>
              <label className={labelClass}>3. Warehouse Name / Pod *</label>
              <input
                type="text"
                list="instamart-warehouse-directory"
                required
                disabled={isLockedInTransit}
                value={values.warehouseName}
                onChange={(e) => handleWarehouseNameChange(e.target.value)}
                placeholder="e.g. BLR IM1"
                className={inputClass}
              />
            </div>

            {/* 3B. Warehouse Shipping Address (auto-fills from Warehouse Name or PO Copy) */}
            <div className="sm:col-span-2 lg:col-span-4">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-orange-500" />
                  <span>Warehouse Shipping Address</span>
                </label>
                {addressAutoFilled && (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Auto-filled
                  </span>
                )}
              </div>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.warehouseAddress}
                onChange={(e) => handleChange('warehouseAddress', e.target.value)}
                placeholder="Select a warehouse above to auto-fill address, or enter full shipping address..."
                className={inputClass}
              />
            </div>
          </div>

          {/* 4, 5, 6: Multi-Item Product Section */}
          <div
            className={`p-4 rounded-lg border space-y-3 ${
              darkMode
                ? 'bg-slate-950/60 border-slate-800'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                  4, 5 & 6. PO Product Items ({values.lineItems.length}{' '}
                  {values.lineItems.length === 1 ? 'Item' : 'Items'} · Total Qty:{' '}
                  <span className="font-mono">{values.totalQty}</span>)
                </h4>
              </div>
              {!isLockedInTransit && (
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Another Item to PO</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {values.lineItems.map((line, idx) => (
                <div
                  key={idx}
                  className={`grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-3 rounded-lg border ${
                    darkMode
                      ? 'bg-slate-900 border-slate-800'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="sm:col-span-3">
                    <label className={labelClass}>
                      Item #{idx + 1} — Item ID *
                    </label>
                    <input
                      type="text"
                      list="instamart-sku-catalog"
                      required
                      disabled={isLockedInTransit}
                      value={line.itemId}
                      onChange={(e) => handleLineItemIdChange(idx, e.target.value)}
                      placeholder="e.g. SKU-1001"
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div className="sm:col-span-6">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold">
                        Item Name (Auto-fills from Item ID) *
                      </label>
                      {autoMatchedRows[idx] && (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Auto-filled
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      disabled={isLockedInTransit}
                      value={line.itemName}
                      onChange={(e) =>
                        handleLineItemFieldChange(idx, 'itemName', e.target.value)
                      }
                      placeholder="Product Name auto-fills or enter new product"
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={labelClass}>Item Qty *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      disabled={isLockedInTransit}
                      value={line.qty}
                      onChange={(e) =>
                        handleLineItemFieldChange(idx, 'qty', Number(e.target.value))
                      }
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={isLockedInTransit || values.lineItems.length <= 1}
                      onClick={() => handleRemoveLineItem(idx)}
                      title="Remove Item Row"
                      className={`p-2 rounded-lg border transition-colors ${
                        values.lineItems.length <= 1 || isLockedInTransit
                          ? 'opacity-30 cursor-not-allowed border-slate-300 dark:border-slate-800 text-slate-400'
                          : 'border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PO Billing & Financial Tracking Card */}
          <div
            className={`p-4 rounded-lg border ${
              darkMode ? 'bg-slate-900/80 border-slate-800' : 'bg-orange-50/50 border-orange-200/80'
            } space-y-3.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 dark:border-slate-800 border-orange-200/60">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-orange-500/20 text-orange-600 dark:text-orange-400">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    PO Billing & Payment Tracking
                  </h4>
                </div>
              </div>

              {/* Quick Auto-Estimate Button */}
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const est = (values.totalQty || 1) * 350;
                    handleChange('totalAmount', est);
                  }}
                  className="px-2 py-1 rounded border border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-semibold hover:bg-orange-500/20 cursor-pointer"
                >
                  ⚡ Auto-Estimate (Qty × ₹350)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Total PO Amount (₹) */}
              <div>
                <label className={labelClass}>Total PO Amount (₹) *</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={values.totalAmount !== undefined && values.totalAmount !== null ? values.totalAmount : ''}
                    onChange={(e) => handleChange('totalAmount', e.target.value === '' ? 0 : Number(e.target.value))}
                    placeholder="e.g. 75000"
                    className={`${inputClass} pl-7 font-mono font-bold text-emerald-600 dark:text-emerald-400`}
                  />
                </div>
              </div>

              {/* Payment Status */}
              <div>
                <label className={labelClass}>Payment Status</label>
                <select
                  value={values.paymentStatus || 'PENDING'}
                  onChange={(e) => {
                    const st = e.target.value as 'PENDING' | 'PARTIAL' | 'PAID' | 'CANCELLED';
                    handleChange('paymentStatus', st);
                    if (st === 'PAID' && values.totalAmount) {
                      handleChange('paidAmount', values.totalAmount);
                    }
                  }}
                  className={`${inputClass} font-semibold`}
                >
                  <option value="PENDING">Pending (Unpaid)</option>
                  <option value="PARTIAL">Partial Paid (Partition Pay)</option>
                  <option value="PAID">Fully Paid</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>

              {/* Paid Amount (₹) */}
              <div>
                <label className={labelClass}>Paid Amount (₹)</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={values.paidAmount ?? 0}
                    onChange={(e) => {
                      const paid = Number(e.target.value) || 0;
                      handleChange('paidAmount', paid);
                      if (values.totalAmount && paid >= values.totalAmount && values.totalAmount > 0) {
                        handleChange('paymentStatus', 'PAID');
                      } else if (paid > 0) {
                        handleChange('paymentStatus', 'PARTIAL');
                      }
                    }}
                    placeholder="0"
                    className={`${inputClass} pl-7 font-mono`}
                  />
                </div>
              </div>

              {/* Payment Due Date */}
              <div>
                <label className={labelClass}>Payment Due Date (30-Day Term)</label>
                <input
                  type="date"
                  value={values.paymentDueDate || ''}
                  onChange={(e) => handleChange('paymentDueDate', e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            {/* Live Financial Breakdown Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 px-3 py-2 rounded-lg bg-white/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-3">
                <span className="text-slate-500">
                  Total Value: <strong>₹{(values.totalAmount || 0).toLocaleString('en-IN')}</strong>
                </span>
                <span>·</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  Paid: <strong>₹{(values.paidAmount || 0).toLocaleString('en-IN')}</strong>
                </span>
                <span>·</span>
                <span className="text-red-600 dark:text-red-400">
                  Remaining Due: <strong>₹{Math.max(0, (values.totalAmount || 0) - (values.paidAmount || 0)).toLocaleString('en-IN')}</strong>
                </span>
              </div>
              <div className="text-xs text-slate-400">
                {values.totalAmount && values.paidAmount
                  ? `${Math.min(100, Math.round(((values.paidAmount || 0) / (values.totalAmount || 1)) * 100))}% Paid`
                  : 'Awaiting Payment'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 6. Total Qty (Auto-calculated from items) */}
            <div>
              <label className={labelClass}>6. Total PO Qty (Auto-Sum) *</label>
              <input
                type="number"
                readOnly
                value={values.totalQty}
                className={`${inputClass} font-mono font-bold bg-slate-100 dark:bg-slate-950`}
              />
            </div>

            {/* 7. Invoice No. */}
            <div>
              <label className={labelClass}>7. Invoice No.</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.invoiceNo}
                onChange={(e) => handleChange('invoiceNo', e.target.value)}
                placeholder="e.g. INV/26-27/1094"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 8. Ship Date */}
            <div>
              <label className={labelClass}>8. Ship Date</label>
              <input
                type="date"
                disabled={isLockedInTransit}
                value={values.shipDate}
                onChange={(e) => handleChange('shipDate', e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 9. Appointment ID */}
            <div>
              <label className={labelClass}>9. Appointment ID</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.appointmentId}
                onChange={(e) => handleChange('appointmentId', e.target.value)}
                placeholder="e.g. APT-77410"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 10. Appointment Date */}
            <div>
              <label className={labelClass}>10. Appointment Date</label>
              <input
                type="date"
                disabled={isLockedInTransit}
                value={values.appointmentDate}
                onChange={(e) => handleChange('appointmentDate', e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 11. SO */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-semibold">11. SO (Sales Order)</label>
                <label className={`inline-flex items-center gap-1.5 text-xs font-semibold select-none ${isLockedInTransit ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    disabled={isLockedInTransit}
                    checked={Boolean(values.so.trim())}
                    onChange={(e) => {
                      if (e.target.checked) {
                        handleChange('so', values.so.trim() || 'YES');
                      } else {
                        handleChange('so', '');
                      }
                    }}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                  />
                  <span className={values.so.trim() ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}>
                    {values.so.trim() ? 'Marked' : 'Mark'}
                  </span>
                </label>
              </div>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.so === 'YES' ? '' : values.so}
                onChange={(e) => handleChange('so', e.target.value)}
                placeholder={values.so === 'YES' ? 'SO Marked (or type SO no.)' : 'Optional SO no. (e.g. SO-55192)'}
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 12. Status */}
            <div>
              <label className={labelClass}>12. Status</label>
              <select
                disabled={isLockedInTransit}
                value={values.status}
                onChange={(e) => handleChange('status', e.target.value)}
                className={inputClass}
              >
                <option value="Scheduled">Scheduled</option>
                <option value="Packed">Packed</option>
                <option value="Ready for Dispatch">Ready for Dispatch</option>
                <option value="Dispatched">Dispatched</option>
                <option value="In Transit">In Transit</option>
                <option value="Out for Delivered">Out for Delivered</option>
                <option value="Delivered">Delivered (Move to GRN)</option>
                <option value="Delivered / GRN Complete">Delivered / GRN Complete (Move to GRN)</option>
                <option value="WFA">WFA (Waiting for Appointment)</option>
                <option value="RTO">RTO (Return to Origin)</option>
                <option value="Re-Attempt Scheduled">Re-Attempt Scheduled</option>
                <option value="On Hold">On Hold</option>
              </select>
            </div>

            {/* 13. No. of Boxes */}
            <div>
              <label className={labelClass}>13. No. of Boxes</label>
              <input
                type="number"
                min={0}
                disabled={isLockedInTransit}
                value={values.noOfBoxes}
                onChange={(e) => handleChange('noOfBoxes', Number(e.target.value))}
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 14. Box Dimensions */}
            <div>
              <label className={labelClass}>14. Box Dimensions</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.boxDimensions}
                onChange={(e) => handleChange('boxDimensions', e.target.value)}
                placeholder="e.g. 45x30x30 cm"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 15. Logistics Portal */}
            <div>
              <label className={labelClass}>15. Logistics Partner / Portal</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.logisticsPortal}
                onChange={(e) => handleChange('logisticsPortal', e.target.value)}
                placeholder="e.g. Delhivery B2B / BlueDart"
                className={inputClass}
              />
            </div>

            {/* 16. Pickup Tracking ID */}
            <div>
              <label className={labelClass}>16. Pickup Tracking ID</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.pickupTrackingId}
                onChange={(e) => handleChange('pickupTrackingId', e.target.value)}
                placeholder="e.g. TRK-88291044"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 17. PUC */}
            <div>
              <label className={labelClass}>17. PUC</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.puc}
                onChange={(e) => handleChange('puc', e.target.value)}
                placeholder="e.g. PUC-4091"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 18. ASN */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-semibold">18. ASN</label>
                <label className={`inline-flex items-center gap-1.5 text-xs font-semibold select-none ${isLockedInTransit ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    disabled={isLockedInTransit}
                    checked={Boolean(values.asn.trim())}
                    onChange={(e) => {
                      if (e.target.checked) {
                        handleChange('asn', values.asn.trim() || 'YES');
                      } else {
                        handleChange('asn', '');
                      }
                    }}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                  />
                  <span className={values.asn.trim() ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}>
                    {values.asn.trim() ? 'Marked' : 'Mark'}
                  </span>
                </label>
              </div>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.asn === 'YES' ? '' : values.asn}
                onChange={(e) => handleChange('asn', e.target.value)}
                placeholder={values.asn === 'YES' ? 'ASN Marked (or type ASN no.)' : 'Optional ASN no. (e.g. ASN-900231)'}
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 19. Clear Bag No. */}
            <div>
              <label className={labelClass}>19. Clear Bag No.</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.clearBagNo}
                onChange={(e) => handleChange('clearBagNo', e.target.value)}
                placeholder="e.g. CB-7721"
                className={`${inputClass} font-mono`}
              />
            </div>

            {/* 21. Pickup Status : YES / NO */}
            <div>
              <label className={labelClass}>21. Pickup Status (YES / NO) *</label>
              <select
                disabled={isLockedInTransit}
                value={values.pickupStatus}
                onChange={(e) => {
                  const newPickup = e.target.value as 'YES' | 'NO';
                  handleChange('pickupStatus', newPickup);
                  if (newPickup === 'YES' && (!values.logisticsStatus || values.logisticsStatus === 'PENDING_PICKUP')) {
                    handleChange('logisticsStatus', 'IN_TRANSIT');
                  }
                }}
                className={`${inputClass} font-bold ${
                  values.pickupStatus === 'YES'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                <option value="NO">NO (Keep in PO Entry)</option>
                <option value="YES">YES (Shift to In Transit)</option>
              </select>
            </div>

            {/* Logistics Operational Status */}
            <div>
              <label className={labelClass}>22. Logistics Status</label>
              <select
                value={values.logisticsStatus || 'PENDING_PICKUP'}
                onChange={(e) => {
                  const s = e.target.value;
                  handleChange('logisticsStatus', s);
                  if (s === 'ATTEMPT_FAILED' || s === 'APPOINTMENT_MISSED') {
                    handleChange('attemptFailed', true);
                    if (!values.attemptFailDate) {
                      handleChange('attemptFailDate', values.appointmentDate || new Date().toISOString().slice(0, 10));
                    }
                    if (!values.attemptCount) {
                      handleChange('attemptCount', 1);
                    }
                  } else if (s === 'IN_TRANSIT' || s === 'OUT_FOR_DELIVERY') {
                    handleChange('attemptFailed', false);
                  }
                }}
                className={`${inputClass} font-semibold`}
              >
                <option value="PENDING_PICKUP">Ready for Pickup / Pending</option>
                <option value="IN_TRANSIT">In Transit (Normal)</option>
                <option value="OUT_FOR_DELIVERY">Out for Delivery / At Hub Gate</option>
                <option value="APPOINTMENT_MISSED">⚠️ Appointment Missed</option>
                <option value="ATTEMPT_FAILED">🚨 Delivery Attempt Failed</option>
                <option value="RESCHEDULED">🗓️ Re-Attempt Scheduled</option>
              </select>
            </div>

            {/* 20. Comment */}
            <div className="sm:col-span-2">
              <label className={labelClass}>20. Dispatch / Vehicle Comment</label>
              <input
                type="text"
                disabled={isLockedInTransit}
                value={values.comment}
                onChange={(e) => handleChange('comment', e.target.value)}
                placeholder="Enter dispatch remarks, vehicle details, or special instructions..."
                className={inputClass}
              />
            </div>

            {/* Delivery Attempt / Missed Appt Detailed Tracking Box */}
            <div className="sm:col-span-2 lg:col-span-4 p-4 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(values.attemptFailed)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      handleChange('attemptFailed', checked);
                      if (checked) {
                        if (!values.logisticsStatus || values.logisticsStatus === 'IN_TRANSIT' || values.logisticsStatus === 'PENDING_PICKUP') {
                          handleChange('logisticsStatus', 'ATTEMPT_FAILED');
                        }
                        if (!values.attemptFailDate) {
                          handleChange('attemptFailDate', values.appointmentDate || new Date().toISOString().slice(0, 10));
                        }
                        if (!values.attemptCount) {
                          handleChange('attemptCount', 1);
                        }
                        if (!values.attemptFailReason) {
                          handleChange('attemptFailReason', 'Warehouse Gate Closed / Entry Denied');
                        }
                      } else {
                        if (values.logisticsStatus === 'ATTEMPT_FAILED' || values.logisticsStatus === 'APPOINTMENT_MISSED') {
                          handleChange('logisticsStatus', values.pickupStatus === 'YES' ? 'IN_TRANSIT' : 'PENDING_PICKUP');
                        }
                      }
                    }}
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500"
                  />
                  <span className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" />
                    <span>Mark Appointment Date Missed or Delivery Attempt Failed</span>
                  </span>
                </label>
                {values.attemptFailed && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-600 dark:text-red-400">
                    Active Attempt Failure Alert
                  </span>
                )}
              </div>

              {values.attemptFailed && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                  <div>
                    <label className={labelClass}>Failure Reason *</label>
                    <input
                      type="text"
                      value={values.attemptFailReason || ''}
                      onChange={(e) => handleChange('attemptFailReason', e.target.value)}
                      placeholder="e.g. Warehouse Gate Closed / Entry Denied"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Failure Date *</label>
                    <input
                      type="date"
                      value={values.attemptFailDate || ''}
                      onChange={(e) => handleChange('attemptFailDate', e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Attempt Count</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={values.attemptCount || 1}
                      onChange={(e) => handleChange('attemptCount', Math.max(1, parseInt(e.target.value) || 1))}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Rescheduled Appt Date</label>
                    <input
                      type="date"
                      value={values.rescheduledApptDate || ''}
                      onChange={(e) => handleChange('rescheduledApptDate', e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className={labelClass}>Transporter / Driver Remarks</label>
                    <input
                      type="text"
                      value={values.attemptFailRemarks || ''}
                      onChange={(e) => handleChange('attemptFailRemarks', e.target.value)}
                      placeholder="e.g. Driver reached 15:30, slot missed. Re-attempt booked for tomorrow."
                      className={inputClass}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-end gap-2 sm:gap-3 pt-4 border-t ${
              darkMode ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                darkMode
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Cancel
            </button>

            {values.pickupStatus === 'YES' ? (
              <button
                type="button"
                disabled={isSaving || isLockedInTransit}
                onClick={() => submitWithTargetStage('IN_TRANSIT')}
                className="px-5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <Truck className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'Save & Shift to In Transit'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSaving || isLockedInTransit}
                  onClick={() => submitWithTargetStage('PO_ENTRY')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-amber-500/40 text-amber-400 hover:bg-amber-500/10'
                      : 'border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100'
                  }`}
                  title="Save as Draft in PO Entry without sending to Warehouse yet"
                >
                  <Save className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isSaving ? 'Saving...' : 'Save as Draft (PO Entry)'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSaving || isLockedInTransit}
                  onClick={() => submitWithTargetStage('PRINT_LOGISTICS')}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
                  title="Confirm PO and automatically send to Print Team for document printing & verification"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isSaving ? 'Processing...' : '✓ Confirm & Send to Print Team'}</span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
