import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Plus,
  Search,
  FileSpreadsheet,
  FileText,
  Download,
  Sun,
  Moon,
  Monitor,
  LogOut,
  Truck,
  PackageCheck,
  Edit3,
  Lock,
  Trash2,
  Printer,
  CheckCircle2,
  XCircle,
  UserPlus,
  Users,
  Package,
  ShieldCheck,
  ShieldAlert,
  Clock,
  AlertTriangle,
  MessageCircle,
  Mail,
  Building2,
  RotateCcw,
  Bell,
  BellRing,
  Calendar,
  WifiOff,
  Smartphone,
  CreditCard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutDashboard,
  Archive,
  KeyRound,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import {
  db,
  initAuth,
  emailSignUp,
  emailSignIn,
  logout,
  adminCreateEmployeeAuthAccount,
  sendEmployeePasswordReset,
  handleFirestoreError,
  OperationType,
  AppUser,
} from './firebase';
import {
  ThemeMode,
  TeamRole,
  EmployeeProfile,
  ProductCatalogItem,
  PocContact,
  PurchaseOrder,
  DnRecord,
  ActivityLog,
  ActiveTab,
  WorkflowStage,
  WarehouseStatus,
  AppNotification,
  PaymentStatus,
  PaymentTransaction,
  compareLastAddedFirst,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { PoFormModal, PoFormValues } from './components/PoFormModal';
import { DnFormModal, DnFormValues } from './components/DnFormModal';
import { GrnUpdateModal, GrnUpdateSubmitData } from './components/GrnUpdateModal';
import { LogisticsAttemptModal, LogisticsAttemptSubmitData } from './components/LogisticsAttemptModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PerformanceDashboard } from './components/PerformanceDashboard';
import { PaymentTrackerTab } from './components/PaymentTrackerTab';
import {
  EmployeeModal,
  EmployeeFormValues,
  getDefaultPermissionsForRole,
} from './components/EmployeeModal';
import { ProductCatalogModal } from './components/ProductCatalogModal';
import { NotificationCenter } from './components/NotificationCenter';
import { BrandLogo } from './components/BrandLogo';
import { RtoModal } from './components/RtoModal';
import { RtoTrackerTab } from './components/RtoTrackerTab';
import { WarehouseTab, WarehouseBoxUpdatePayload, WarehousePickupPayload } from './components/WarehouseTab';
import { PoDetailsModal } from './components/PoDetailsModal';
import { PoCopyPreviewModal } from './components/PoCopyPreviewModal';
import { BarcodeScannerBar } from './components/BarcodeScannerBar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Pagination } from './components/Pagination';
import { PWAInstallButton, FloatingInstallBanner } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  isSafePoCopyDataUrl,
  printPoCopyDataUrl,
  dataUrlToBlobUrl,
  sanitizeDownloadFilename,
} from './utils/poFileUtils';
import { saveWarehouseAddress } from './constants/warehouseDirectory';
import { calculatePaymentDetails, computePaymentLedgerMetrics, formatINR } from './utils/paymentUtils';
import {
  exportMasterWorkbookToExcel,
  exportPoListToExcel,
  exportPoListToCsv,
  exportPoListToPdf,
  exportSinglePoToExcel,
  exportSinglePoToPdf,
  exportDeliveryChallanPdf,
  exportInvoicePdf,
  exportPoCopyPdf,
  exportDnListToExcel,
  exportDnListToCsv,
  exportDnListToPdf,
  exportAuditLogsToExcel,
  exportAuditLogsToPdf,
} from './services/exportService';
import {
  playNotificationChime,
  requestBrowserNotificationPermission,
  triggerBrowserNotification,
  computeNotifications,
  getAppointmentStatus,
  getPoExpiryStatus,
  getShipmentDateStatus,
} from './services/notificationService';

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export { getPoExpiryStatus, getAppointmentStatus, getShipmentDateStatus };

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('instamart_theme');
    if (saved === 'dark' || saved === 'grey' || saved === 'light') {
      return saved;
    }
    return 'light';
  });

  const darkMode = themeMode === 'dark';
  const isGrey = themeMode === 'grey';
  const isOnline = useOnlineStatus();

  const setDarkMode = (val: boolean | ((prev: boolean) => boolean)) => {
    const nextDark = typeof val === 'function' ? val(darkMode) : val;
    setThemeMode(nextDark ? 'dark' : 'light');
  };

  // Live Clock with Date & Time (updates every 1 second)
  const [nowTime, setNowTime] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem('instamart_theme', themeMode);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', themeMode === 'dark');
    }
  }, [themeMode]);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<AppUser | null>(null);
  const [employeeProfile, setEmployeeProfile] = useState<EmployeeProfile | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('PO_ENTRY');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [printTeamFilter, setPrintTeamFilter] = useState<'PENDING' | 'VERIFIED' | 'ALL'>('PENDING');
  const [archiveFilter, setArchiveFilter] = useState<'ALL' | 'CLEAN' | 'WITH_DN'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 10;

  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [dnRecords, setDnRecords] = useState<DnRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [employeesList, setEmployeesList] = useState<EmployeeProfile[]>([]);
  const [catalogItems, setCatalogItems] = useState<ProductCatalogItem[]>([]);
  const [pocContacts, setPocContacts] = useState<PocContact[]>([]);

  // Modals state
  const [isPoModalOpen, setIsPoModalOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrder | null>(null);

  const [isDnModalOpen, setIsDnModalOpen] = useState(false);
  const [editingDn, setEditingDn] = useState<DnRecord | null>(null);
  const [prefillDnFromPo, setPrefillDnFromPo] = useState<PurchaseOrder | null>(null);

  const [isGrnModalOpen, setIsGrnModalOpen] = useState(false);
  const [grnTargetPo, setGrnTargetPo] = useState<PurchaseOrder | null>(null);
  const [grnModalMode, setGrnModalMode] = useState<'INWARD_TO_GRN' | 'UPDATE_GRN_DN'>('INWARD_TO_GRN');

  // Logistics Attempt Modal & Filter State
  const [isAttemptModalOpen, setIsAttemptModalOpen] = useState(false);
  const [attemptTargetPo, setAttemptTargetPo] = useState<PurchaseOrder | null>(null);
  const [logisticsFailedFilterOnly, setLogisticsFailedFilterOnly] = useState(false);

  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeProfile | null>(null);
  const [adminPasswordNotice, setAdminPasswordNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [selectedPoForDetails, setSelectedPoForDetails] = useState<PurchaseOrder | null>(null);

  // RTO Management Modal State (RTO Picked Status, Tracking ID, Courier, Pick Date, Reason, WH Received)
  const [isRtoModalOpen, setIsRtoModalOpen] = useState(false);
  const [rtoTargetPo, setRtoTargetPo] = useState<PurchaseOrder | null>(null);
  const [rtoForm, setRtoForm] = useState<{
    rtoPickedStatus: 'YES' | 'NO' | 'PENDING';
    rtoTrackingId: string;
    rtoCourierPartner: string;
    rtoPickDate: string;
    rtoReceivedAtWh: 'YES' | 'NO';
    rtoReason: string;
    rtoRemarks: string;
  }>({
    rtoPickedStatus: 'PENDING',
    rtoTrackingId: '',
    rtoCourierPartner: '',
    rtoPickDate: new Date().toISOString().slice(0, 10),
    rtoReceivedAtWh: 'NO',
    rtoReason: 'Appointment Rejected / WFA Expired',
    rtoRemarks: '',
  });

  // POC Contact Form Modal State
  const [isPocModalOpen, setIsPocModalOpen] = useState(false);
  const [editingPoc, setEditingPoc] = useState<PocContact | null>(null);
  const [pocForm, setPocForm] = useState({
    facilityName: '',
    pocName: '',
    designation: 'Warehouse / Facility POC',
    contactNumber: '',
    emailId: '',
    cityOrHub: '',
  });

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    onConfirm: async () => {},
  });
  const [previewPoCopy, setPreviewPoCopy] = useState<PurchaseOrder | null>(null);
  const [lastPrintScannedPoId, setLastPrintScannedPoId] = useState<string | null>(null);

  // Ops Notifications & Alert Center State
  const [logisticsFilterMode, setLogisticsFilterMode] = useState<'ACTIVE' | 'DELIVERED' | 'ALL'>('ACTIVE');
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem('instamart_sound_alerts') !== 'false';
  });
  const [dismissedNotifications, setDismissedNotifications] = useState<string[]>([]);
  const [hasBrowserNotificationPermission, setHasBrowserNotificationPermission] =
    useState<boolean>(() => {
      return (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      );
    });

  // Derived Notifications from current Purchase Orders
  const activeNotifications = useMemo(
    () => computeNotifications(purchaseOrders),
    [purchaseOrders]
  );

  // Alerts bell & Notification Center show PO status alerts only (payment alerts stay inside Payments tab)
  const visibleNotifications = useMemo(
    () =>
      activeNotifications.filter(
        (n) =>
          !dismissedNotifications.includes(n.id) &&
          n.type !== 'PAYMENT_OVERDUE' &&
          n.type !== 'PAYMENT_PARTIAL_DUE'
      ),
    [activeNotifications, dismissedNotifications]
  );

  const todayAppointmentNotifications = useMemo(
    () => visibleNotifications.filter((n) => n.type === 'APPOINTMENT_TODAY'),
    [visibleNotifications]
  );

  const expiredNotifications = useMemo(
    () =>
      visibleNotifications.filter(
        (n) => n.type === 'EXPIRED' || n.type === 'EXPIRING_TODAY'
      ),
    [visibleNotifications]
  );

  const paymentLedgerMetrics = useMemo(
    () => computePaymentLedgerMetrics(purchaseOrders),
    [purchaseOrders]
  );

  // Play gentle sound alert & optional desktop notification for PO status alerts only
  const prevAlertCountRef = useRef<number>(0);
  useEffect(() => {
    const urgentCount =
      todayAppointmentNotifications.length +
      expiredNotifications.length;

    if (urgentCount > 0 && urgentCount > prevAlertCountRef.current) {
      if (soundEnabled) {
        playNotificationChime();
      }
      if (hasBrowserNotificationPermission) {
        if (todayAppointmentNotifications.length > 0) {
          triggerBrowserNotification(
            `📅 Instamart Alert: ${todayAppointmentNotifications.length} Appointment(s) Today!`,
            `PO #${todayAppointmentNotifications[0].poNumber} has appointment scheduled for TODAY at ${todayAppointmentNotifications[0].warehouseName}.`,
            'apt-today'
          );
        } else if (expiredNotifications.length > 0) {
          triggerBrowserNotification(
            `🚨 Instamart Alert: ${expiredNotifications.length} PO(s) Expired!`,
            `PO #${expiredNotifications[0].poNumber} has expired. Please review warehouse dispatch status.`,
            'po-expired'
          );
        }
      }
    }
    prevAlertCountRef.current = urgentCount;
  }, [
    todayAppointmentNotifications,
    expiredNotifications,
    soundEnabled,
    hasBrowserNotificationPermission,
  ]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('instamart_sound_alerts', String(next));
      if (next) playNotificationChime();
      return next;
    });
  };

  const handleRequestBrowserNotification = async () => {
    const granted = await requestBrowserNotificationPermission();
    setHasBrowserNotificationPermission(granted);
    if (granted) {
      triggerBrowserNotification(
        '🔔 Instamart Operations Alerts Enabled',
        'You will receive instant alerts when POs expire or on warehouse appointment days.'
      );
    }
  };

  const handleSelectPoFromNotification = (poNumber: string, stage: WorkflowStage) => {
    setActiveTab(stage === 'GRN' ? 'GRN' : stage === 'IN_TRANSIT' ? 'IN_TRANSIT' : 'PO_ENTRY');
    setSearchQuery(poNumber);
  };

  const handleDismissNotification = (id: string) => {
    setDismissedNotifications((prev) => [...prev, id]);
  };

  const handleDismissAllNotifications = () => {
    setDismissedNotifications(activeNotifications.map((n) => n.id));
  };

  // Reset table pagination when tab, filter, or search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, archiveFilter]);

  // Listen to Firebase Auth state
  useEffect(() => {
    // Safety watchdog: ensure authReady is ALWAYS true within 2.5 seconds
    const fallbackTimer = setTimeout(() => {
      setAuthReady((prev) => {
        if (!prev) {
          console.warn('Auth state resolution timed out, displaying interface');
          return true;
        }
        return prev;
      });
      setIsLoadingProfile(false);
    }, 2500);

    const unsubscribe = initAuth(async (user) => {
      setFirebaseUser(user);
      if (user) {
        setIsLoadingProfile(true);
        try {
          if (db) {
            const docRef = doc(db, 'employees', user.uid);
            const timeoutPromise = new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 2000)
            );
            const snap: any = await Promise.race([getDoc(docRef), timeoutPromise]);
            if (snap && snap.exists && snap.exists()) {
              const prof = snap.data() as EmployeeProfile;
              setEmployeeProfile({ ...prof, uid: user.uid });
              if (!prof.orgScope) {
                updateDoc(docRef, {
                  orgScope: 'instamart_ops',
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
            } else {
              setEmployeeProfile(null);
            }
          } else {
            setEmployeeProfile(null);
          }
        } catch (err) {
          console.warn('Notice loading profile:', err);
          setEmployeeProfile(null);
        } finally {
          setIsLoadingProfile(false);
          setAuthReady(true);
        }
      } else {
        setEmployeeProfile(null);
        setAuthReady(true);
      }
    });

    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  // Subscribe to Firestore collections when authenticated & profile registered
  useEffect(() => {
    if (!authReady || !firebaseUser || !employeeProfile) return;

    const poQuery = query(
      collection(db, 'purchase_orders'),
      where('orgScope', '==', 'instamart_ops')
    );
    const unsubPo = onSnapshot(
      poQuery,
      (snap) => {
        const list: PurchaseOrder[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PurchaseOrder, 'id'>),
        }));
        setPurchaseOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'purchase_orders')
    );

    const dnQuery = query(
      collection(db, 'dn_records'),
      where('orgScope', '==', 'instamart_ops')
    );
    const unsubDn = onSnapshot(
      dnQuery,
      (snap) => {
        const list: DnRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DnRecord, 'id'>),
        }));
        setDnRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'dn_records')
    );

    const logQuery = query(
      collection(db, 'activity_logs'),
      where('orgScope', '==', 'instamart_ops')
    );
    const unsubLogs = onSnapshot(
      logQuery,
      (snap) => {
        const list: ActivityLog[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ActivityLog, 'id'>),
        }));
        setActivityLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'activity_logs')
    );

    const empQuery = query(
      collection(db, 'employees'),
      where('orgScope', '==', 'instamart_ops')
    );
    const unsubEmp = onSnapshot(
      empQuery,
      (snap) => {
        const list: EmployeeProfile[] = snap.docs.map((d) => ({
          ...(d.data() as EmployeeProfile),
          uid: d.id,
        }));
        setEmployeesList(list);

        // Sync active employee profile & permissions from Admin updates (match by UID, or fallback by Email / Employee ID if Admin pre-created a record)
        const byUid = list.find((e) => e.uid === firebaseUser.uid);
        const byEmailOrEmpId = list.find(
          (e) =>
            e.uid !== firebaseUser.uid &&
            ((firebaseUser.email &&
              e.email &&
              e.email.trim().toLowerCase() === firebaseUser.email.trim().toLowerCase()) ||
              (employeeProfile?.employeeId &&
                e.employeeId &&
                e.employeeId.trim().toLowerCase() ===
                  employeeProfile.employeeId.trim().toLowerCase()))
        );

        // Prefer Admin-modified profile permissions if an admin pre-created entry exists with newer permissions
        const matchedSource = byEmailOrEmpId || byUid;
        if (matchedSource) {
          const mergedProfile: EmployeeProfile = {
            ...(byUid || matchedSource),
            uid: firebaseUser.uid,
            role: matchedSource.role,
            accessStatus: matchedSource.accessStatus || 'APPROVED',
            permissions: {
              ...getDefaultPermissionsForRole(matchedSource.role),
              ...(byUid?.permissions || {}),
              ...(matchedSource.permissions || {}),
            },
          };
          setEmployeeProfile(mergedProfile);

          // If Admin updated a pre-created record (emp_...), automatically sync those permissions onto the user's real UID doc
          if (byEmailOrEmpId && byEmailOrEmpId.uid.startsWith('emp_')) {
            setDoc(
              doc(db, 'employees', firebaseUser.uid),
              {
                uid: firebaseUser.uid,
                employeeName: mergedProfile.employeeName.slice(0, 100),
                employeeId: mergedProfile.employeeId.slice(0, 50),
                email: (mergedProfile.email || firebaseUser.email || '').slice(0, 120),
                role: mergedProfile.role,
                accessStatus: mergedProfile.accessStatus || 'APPROVED',
                permissions: mergedProfile.permissions,
                spreadsheetId: mergedProfile.spreadsheetId || '',
                orgScope: 'instamart_ops',
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            ).catch(() => {});
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
    );

    const catQuery = query(
      collection(db, 'product_catalog'),
      where('orgScope', '==', 'instamart_ops')
    );
    const unsubCat = onSnapshot(
      catQuery,
      (snap) => {
        const list: ProductCatalogItem[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProductCatalogItem, 'id'>),
        }));
        setCatalogItems(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'product_catalog')
    );

    const pocQuery = query(
      collection(db, 'poc_contacts'),
      where('orgScope', '==', 'instamart_ops')
    );
    const unsubPoc = onSnapshot(
      pocQuery,
      (snap) => {
        const list: PocContact[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PocContact, 'id'>),
        }));
        setPocContacts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'poc_contacts')
    );

    return () => {
      unsubPo();
      unsubDn();
      unsubLogs();
      unsubEmp();
      unsubCat();
      unsubPoc();
    };
  }, [authReady, firebaseUser, employeeProfile?.uid]);

  // Helper to log employee activity for Admin visibility
  const recordActivity = async (
    action: string,
    module: ActivityLog['module'],
    referenceNo: string,
    details: string
  ) => {
    if (!firebaseUser || !employeeProfile) return;
    const logId = generateSafeId('log');
    try {
      await setDoc(doc(db, 'activity_logs', logId), {
        action: action.slice(0, 120),
        module,
        referenceNo: referenceNo.slice(0, 100),
        details: details.slice(0, 400),
        employeeUid: firebaseUser.uid,
        employeeName: employeeProfile.employeeName.slice(0, 100),
        employeeId: employeeProfile.employeeId.slice(0, 50),
        employeeRole: employeeProfile.role,
        orgScope: 'instamart_ops',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `activity_logs/${logId}`);
    }
  };

  // Sign Up with Email, Password, Employee Name, Employee ID, and Role (preserves any Admin pre-assigned permissions)
  const handleEmailSignUp = async (data: {
    employeeName: string;
    employeeId: string;
    email: string;
    password: string;
    role: TeamRole;
  }) => {
    setIsSubmittingAuth(true);
    setAuthError(null);
    try {
      const user = await emailSignUp(data.email, data.password, data.employeeName);
      setFirebaseUser(user);
      const docRef = doc(db, 'employees', user.uid);
      const preAssigned = employeesList.find(
        (e) =>
          (e.email && e.email.trim().toLowerCase() === data.email.trim().toLowerCase()) ||
          (e.employeeId &&
            e.employeeId.trim().toLowerCase() === data.employeeId.trim().toLowerCase())
      );
      const effectiveRole = preAssigned?.role || data.role;
      const perms = {
        ...getDefaultPermissionsForRole(effectiveRole),
        ...(preAssigned?.permissions || {}),
      };
      const status = preAssigned?.accessStatus || 'APPROVED';

      await setDoc(docRef, {
        uid: user.uid,
        employeeName: data.employeeName.slice(0, 100),
        employeeId: data.employeeId.slice(0, 50),
        email: data.email.slice(0, 120),
        role: effectiveRole,
        accessStatus: status,
        permissions: perms,
        spreadsheetId: '',
        orgScope: 'instamart_ops',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setEmployeeProfile({
        uid: user.uid,
        employeeName: data.employeeName.slice(0, 100),
        employeeId: data.employeeId.slice(0, 50),
        email: data.email.slice(0, 120),
        role: effectiveRole,
        accessStatus: status,
        permissions: perms,
        spreadsheetId: '',
        orgScope: 'instamart_ops',
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Sign Up failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  // Sign In with Email and Password
  const handleEmailSignIn = async (data: {
    email: string;
    password: string;
  }) => {
    setIsSubmittingAuth(true);
    setAuthError(null);
    try {
      const user = await emailSignIn(data.email, data.password);
      setFirebaseUser(user);
      const docRef = doc(db, 'employees', user.uid);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        setEmployeeProfile({ ...(snap.data() as EmployeeProfile), uid: user.uid });
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Login failed. Please check your Email ID and Password.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleCompleteProfile = async (data: {
    employeeName: string;
    employeeId: string;
    role: TeamRole;
  }) => {
    if (!firebaseUser) return;
    setIsSubmittingAuth(true);
    setAuthError(null);
    const docRef = doc(db, 'employees', firebaseUser.uid);
    const preAssigned = employeesList.find(
      (e) =>
        (firebaseUser.email &&
          e.email &&
          e.email.trim().toLowerCase() === firebaseUser.email.trim().toLowerCase()) ||
        (e.employeeId &&
          e.employeeId.trim().toLowerCase() === data.employeeId.trim().toLowerCase())
    );
    const effectiveRole = preAssigned?.role || data.role;
    const perms = {
      ...getDefaultPermissionsForRole(effectiveRole),
      ...(preAssigned?.permissions || {}),
    };
    const status = preAssigned?.accessStatus || 'APPROVED';

    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as EmployeeProfile;
        await updateDoc(docRef, {
          employeeName: data.employeeName.slice(0, 100),
          employeeId: data.employeeId.slice(0, 50),
          role: existingData.role || effectiveRole,
          accessStatus: existingData.accessStatus || status,
          permissions: {
            ...perms,
            ...(existingData.permissions || {}),
          },
          spreadsheetId: '',
          orgScope: 'instamart_ops',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          uid: firebaseUser.uid,
          employeeName: data.employeeName.slice(0, 100),
          employeeId: data.employeeId.slice(0, 50),
          email: (firebaseUser.email || '').slice(0, 120),
          role: effectiveRole,
          accessStatus: status,
          permissions: perms,
          spreadsheetId: '',
          orgScope: 'instamart_ops',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setEmployeeProfile({
        uid: firebaseUser.uid,
        employeeName: data.employeeName.slice(0, 100),
        employeeId: data.employeeId.slice(0, 50),
        email: (firebaseUser.email || '').slice(0, 120),
        role: effectiveRole,
        accessStatus: status,
        permissions: perms,
        spreadsheetId: '',
        orgScope: 'instamart_ops',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `employees/${firebaseUser.uid}`);
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  // Check if current user can manage Item ID & Product Name Master Catalog
  const canManageCatalog = Boolean(
    employeeProfile &&
      (employeeProfile.role === 'admin' ||
        employeeProfile.role === 'backoffice' ||
        employeeProfile.permissions?.canManageCatalog === true)
  );

  // Add or update Item ID & Product Name in product_catalog
  const handleAddCatalogItem = async (itemId: string, itemName: string) => {
    if (!firebaseUser || !employeeProfile || !canManageCatalog) return;
    const cleanId = itemId
      .trim()
      .toUpperCase()
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 60);
    if (!cleanId) return;

    const runFirestoreWrite = (
      promise: Promise<unknown>,
      op: OperationType,
      path: string
    ) => {
      promise.catch((err) => {
        try {
          handleFirestoreError(err, op, path);
        } catch (wrapped) {
          console.error(`Background write notice (${path}):`, wrapped);
        }
      });
    };

    runFirestoreWrite(
      setDoc(doc(db, 'product_catalog', cleanId), {
        itemId: itemId.trim().toUpperCase().slice(0, 60),
        itemName: itemName.trim().slice(0, 200),
        orgScope: 'instamart_ops',
        updatedByName: `${employeeProfile.employeeName} (${employeeProfile.employeeId})`.slice(
          0,
          100
        ),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      `product_catalog/${cleanId}`
    );

    void recordActivity(
      'Added / Updated Item ID in Master Catalog',
      'PO_ENTRY',
      itemId.trim().toUpperCase(),
      `${employeeProfile.employeeName} (${employeeProfile.employeeId}) saved Item ID ${itemId
        .trim()
        .toUpperCase()} → "${itemName.trim()}".`
    );
  };

  // Delete Item ID from product_catalog (Admin or Permitted Backoffice)
  const handleDeleteCatalogItem = async (item: ProductCatalogItem) => {
    if (!firebaseUser || !employeeProfile || !canManageCatalog) return;
    try {
      await deleteDoc(doc(db, 'product_catalog', item.id));
      void recordActivity(
        'Deleted Item ID from Master Catalog',
        'PO_ENTRY',
        item.itemId,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) deleted Item ID ${item.itemId} (${item.itemName}) from catalog.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `product_catalog/${item.id}`);
    }
  };

  // Save or Update Instamart POC Team Contact
  const handleSavePocContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !employeeProfile) return;
    if (!pocForm.facilityName.trim() || !pocForm.pocName.trim() || !pocForm.contactNumber.trim()) {
      return;
    }

    const pocId = editingPoc ? editingPoc.id : generateSafeId('poc');
    const isUpdate = Boolean(editingPoc);
    const savedFacility = pocForm.facilityName.trim().slice(0, 120);
    const savedPocName = pocForm.pocName.trim().slice(0, 120);
    const savedDesignation = (pocForm.designation || 'Warehouse / Facility POC').trim().slice(0, 100);
    const savedContact = pocForm.contactNumber.trim().slice(0, 60);
    const savedEmail = pocForm.emailId.trim().slice(0, 120);
    const savedCity = pocForm.cityOrHub.trim().slice(0, 100);

    // Close open modal immediately after instant local cache write
    setIsPocModalOpen(false);
    setEditingPoc(null);

    setDoc(doc(db, 'poc_contacts', pocId), {
      facilityName: savedFacility,
      pocName: savedPocName,
      designation: savedDesignation,
      contactNumber: savedContact,
      emailId: savedEmail,
      cityOrHub: savedCity,
      orgScope: 'instamart_ops',
      updatedByName: `${employeeProfile.employeeName} (${employeeProfile.employeeId})`.slice(
        0,
        100
      ),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.error('POC save notice:', err);
    });

    void recordActivity(
      isUpdate ? 'Updated Instamart POC Contact' : 'Added Instamart POC Contact',
      'POC_DIRECTORY',
      savedFacility,
      `${employeeProfile.employeeName} saved POC ${savedPocName} (${savedContact}, ${savedEmail}) for ${savedFacility}.`
    );
  };

  const handleDeletePocContact = async (poc: PocContact) => {
    if (!firebaseUser || !employeeProfile) return;
    try {
      await deleteDoc(doc(db, 'poc_contacts', poc.id));
      await recordActivity(
        'Removed Instamart POC Contact',
        'POC_DIRECTORY',
        poc.facilityName,
        `${employeeProfile.employeeName} removed POC ${poc.pocName} (${poc.facilityName}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `poc_contacts/${poc.id}`);
    }
  };

  // Helper: Automatically create or update a corresponding DN record whenever a PO is in IN_TRANSIT
  const autoSyncPoProductsToDn = async (poData: {
    id: string;
    poNumber: string;
    orderDate: string;
    warehouseName: string;
    itemId: string;
    itemName: string;
    totalQty: number;
    invoiceNo: string;
    pickupTrackingId: string;
    asn: string;
    [key: string]: any;
  }) => {
    if (!firebaseUser || !employeeProfile) return;
    const autoDnId = `dn_auto_${poData.id.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 100);
    const existingAutoDn = dnRecords.find(
      (d) =>
        d.id === autoDnId ||
        d.parentPoDetails.toLowerCase().includes(poData.poNumber.trim().toLowerCase())
    );
    const matchedPoc = pocContacts.find(
      (c) =>
        c.facilityName.trim().toLowerCase() ===
        poData.warehouseName.trim().toLowerCase()
    );
    const pocStr = matchedPoc
      ? `${matchedPoc.pocName} · ${matchedPoc.contactNumber} · ${matchedPoc.emailId}`.slice(0, 200)
      : existingAutoDn?.whPocDetails || 'Instamart Facility POC';

    try {
      if (existingAutoDn) {
        await updateDoc(doc(db, 'dn_records', existingAutoDn.id), {
          facilityName: poData.warehouseName.trim().slice(0, 120),
          parentPoDetails: `${poData.poNumber.trim()} | Inv: ${poData.invoiceNo.trim() || 'N/A'} | In-Transit`.slice(0, 200),
          dnSkuIdItemName: `${poData.itemId.trim()} | ${poData.itemName.trim()}`.slice(0, 250),
          lrNo: (poData.pickupTrackingId.trim() || poData.asn.trim() || existingAutoDn.lrNo || 'IN-TRANSIT').slice(0, 80),
          whPocDetails: pocStr,
          updatedByUid: firebaseUser.uid,
          updatedByName: employeeProfile.employeeName.slice(0, 100),
          updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'dn_records', autoDnId), {
          dnDate: poData.orderDate.trim().slice(0, 30) || new Date().toISOString().slice(0, 10),
          dnNumber: `DN-${poData.poNumber.trim().replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 80),
          facilityName: poData.warehouseName.trim().slice(0, 120),
          parentPoDetails: `${poData.poNumber.trim()} | Inv: ${poData.invoiceNo.trim() || 'N/A'} | In-Transit`.slice(0, 200),
          dnSkuIdItemName: `${poData.itemId.trim()} | ${poData.itemName.trim()}`.slice(0, 250),
          dnQty: poData.hasDn && typeof poData.dnQty === 'number' && poData.dnQty > 0 ? poData.dnQty : 2,
          whPocDetails: pocStr,
          lrNo: (poData.pickupTrackingId.trim() || poData.asn.trim() || 'IN-TRANSIT').slice(0, 80),
          reportFileName: '',
          reportFileType: '',
          reportFileSize: 0,
          reportFileDataUrl: '',
          orgScope: 'instamart_ops',
          createdByUid: firebaseUser.uid,
          createdByName: employeeProfile.employeeName.slice(0, 100),
          createdByEmpId: employeeProfile.employeeId.slice(0, 50),
          updatedByUid: firebaseUser.uid,
          updatedByName: employeeProfile.employeeName.slice(0, 100),
          updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error('Auto-sync In-Transit product to DN error:', err);
    }
  };

  // Admin: Send secure password reset link to a staff member's email
  const handleSendEmployeePasswordReset = async (email: string, employeeName: string) => {
    if (!firebaseUser || !employeeProfile || employeeProfile.role !== 'admin') return;
    setAdminPasswordNotice(null);
    await sendEmployeePasswordReset(email);
    setAdminPasswordNotice({
      type: 'success',
      message: `Password reset email sent to ${employeeName} (${email}).`,
    });
    void recordActivity(
      'Admin Sent Password Reset Link',
      'ADMIN_IAM',
      email,
      `Admin ${employeeProfile.employeeName} sent a password reset link to ${employeeName} (${email}).`
    );
  };

  // Admin: Create or Edit Employee & Permissions (updates all matching UID/email/employeeId records)
  const handleSaveEmployee = async (values: EmployeeFormValues) => {
    if (!firebaseUser || !employeeProfile || employeeProfile.role !== 'admin') return;
    setAdminPasswordNotice(null);

    let createdAuthUid: string | null = null;
    if (!values.uid && values.email.trim() && values.initialPassword) {
      // Create real Firebase Auth login account using secondary app so Admin stays signed in
      const created = await adminCreateEmployeeAuthAccount(
        values.email,
        values.initialPassword,
        values.employeeName
      );
      createdAuthUid = created.uid;
      setAdminPasswordNotice({
        type: 'success',
        message: `Login account created for ${values.employeeName} (${values.email}). Please share the password you set with the employee.`,
      });
    }

    const allMatched = employeesList.filter(
      (e) =>
        (values.uid && e.uid === values.uid) ||
        (values.email.trim() &&
          e.email &&
          e.email.trim().toLowerCase() === values.email.trim().toLowerCase()) ||
        (values.employeeId.trim() &&
          e.employeeId &&
          e.employeeId.trim().toLowerCase() === values.employeeId.trim().toLowerCase())
    );

    // Prefer updating the real authenticated user UID (one that doesn't start with emp_) if present
    const realAuthDoc = allMatched.find((e) => !e.uid.startsWith('emp_')) || allMatched[0];

    const targetUid =
      createdAuthUid ||
      realAuthDoc?.uid ||
      values.uid ||
      `emp_${values.employeeId.replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}`;
    const empRef = doc(db, 'employees', targetUid);

    setIsEmployeeModalOpen(false);
    setEditingEmployee(null);

    void (async () => {
      try {
        const existingSnap = await getDoc(empRef);
        if (existingSnap.exists()) {
          await updateDoc(empRef, {
            employeeName: values.employeeName.slice(0, 100),
            employeeId: values.employeeId.slice(0, 50),
            email: values.email.slice(0, 120),
            role: values.role,
            accessStatus: values.accessStatus,
            permissions: values.permissions,
            orgScope: 'instamart_ops',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(empRef, {
            uid: targetUid,
            employeeName: values.employeeName.slice(0, 100),
            employeeId: values.employeeId.slice(0, 50),
            email: values.email.slice(0, 120),
            role: values.role,
            accessStatus: values.accessStatus,
            permissions: values.permissions,
            spreadsheetId: '',
            orgScope: 'instamart_ops',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Also sync any duplicate pre-created records for the same employeeId/email
        for (const dup of allMatched) {
          if (dup.uid !== targetUid) {
            updateDoc(doc(db, 'employees', dup.uid), {
              role: values.role,
              accessStatus: values.accessStatus,
              permissions: values.permissions,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }

        void recordActivity(
          values.uid
            ? 'Admin Updated Employee Role & Permissions'
            : 'Admin Created New Employee Profile',
          'ADMIN_IAM',
          values.employeeId,
          `Admin ${employeeProfile.employeeName} updated ${values.employeeName} (${values.employeeId}) → Dept: ${values.role.toUpperCase()}, Status: ${values.accessStatus}.`
        );
      } catch (err) {
        console.error('Employee save notice:', err);
      }
    })();
  };

  // Print Team: Verify PO Document YES / NO (Moving to Warehouse on YES)
  const handleTogglePrintVerify = async (po: PurchaseOrder, verified: 'YES' | 'NO') => {
    if (!firebaseUser || !employeeProfile) return;
    if (verified === 'NO' && (isOrderGrn(po) || isOrderRto(po))) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    const isYes = verified === 'YES';
    try {
      const updateData: any = {
        printVerified: verified,
        printVerifiedBy: `${employeeProfile.employeeName} (${employeeProfile.employeeId})`.slice(
          0,
          100
        ),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      if (isYes) {
        if (
          !po.workflowStage ||
          po.workflowStage === 'PO_ENTRY' ||
          po.workflowStage === 'PRINT_LOGISTICS'
        ) {
          updateData.workflowStage = 'WAREHOUSE';
          updateData.warehouseStatus = 'PENDING';
          updateData.packagingStatus = 'PENDING';
          updateData.status = 'Print Verified - Sent to WH';
        }
        updateData.dcVerified = true;
        updateData.invoiceVerified = true;
        updateData.poCopyVerified = true;
      } else {
        if (po.workflowStage === 'WAREHOUSE' || po.workflowStage === 'PRINT_LOGISTICS') {
          updateData.workflowStage = 'PRINT_LOGISTICS';
          updateData.warehouseStatus = 'PENDING';
          updateData.packagingStatus = 'PENDING';
          updateData.status = 'Sent to Print Team';
        }
        updateData.dcVerified = false;
        updateData.invoiceVerified = false;
        updateData.poCopyVerified = false;
      }

      await updateDoc(poRef, updateData);

      await recordActivity(
        isYes ? 'Print Verified → Moved to Warehouse' : 'Print Verification Reset',
        isYes ? 'WAREHOUSE' : 'PRINT_TEAM',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked Print Verification as ${verified} for PO ${po.poNumber}${
          isYes ? ' and moved order to Warehouse.' : '.'
        }`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Download uploaded PO copy directly if present, otherwise generate & download PO PDF
  const handleDownloadPoCopy = (po: PurchaseOrder) => {
    if (isSafePoCopyDataUrl(po.poCopyFileDataUrl)) {
      const blobUrl = dataUrlToBlobUrl(po.poCopyFileDataUrl!);
      if (blobUrl) {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = sanitizeDownloadFilename(
          po.poCopyFileName,
          `${po.poNumber || 'PO'}-Copy.pdf`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
        return;
      }
    }
    exportPoCopyPdf(po);
  };

  // Print Team: Individual Document Verification (Delivery Challan, Tax Invoice, PO Copy)
  // Marking individual docs stays in Print Team; order only moves to Warehouse when user clicks "Verify & Move to Warehouse".
  const handleToggleDocVerify = async (
    po: PurchaseOrder,
    docType: 'dc' | 'invoice' | 'poCopy',
    nextVal?: boolean
  ) => {
    if (!firebaseUser || !employeeProfile) return;
    if (isOrderGrn(po) || isOrderRto(po)) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    const key =
      docType === 'dc'
        ? 'dcVerified'
        : docType === 'invoice'
        ? 'invoiceVerified'
        : 'poCopyVerified';
    const currentVal = Boolean(po[key]);
    const targetVal = typeof nextVal === 'boolean' ? nextVal : !currentVal;

    try {
      const updateData: any = {
        [key]: targetVal,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      // If unchecking a document on an already-verified order, keep it editable inside Print Team
      if (!targetVal && po.printVerified === 'YES') {
        updateData.printVerified = 'NO';
        if (po.workflowStage === 'WAREHOUSE') {
          updateData.workflowStage = 'PRINT_LOGISTICS';
          updateData.warehouseStatus = 'PENDING';
          updateData.packagingStatus = 'PENDING';
          updateData.status = 'Sent to Print Team';
        }
      }

      await updateDoc(poRef, updateData);

      await recordActivity(
        `Print Checklist: ${docType.toUpperCase()} = ${targetVal ? 'CHECKED' : 'UNCHECKED'}`,
        'PRINT_TEAM',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked ${docType.toUpperCase()} (${
          targetVal ? 'YES' : 'NO'
        }) for PO ${po.poNumber}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Print Team: Check or Uncheck ALL 3 Documents at once without auto-moving out of Print Team
  const handleToggleAllDocs = async (po: PurchaseOrder, markAll: boolean) => {
    if (!firebaseUser || !employeeProfile) return;
    if (isOrderGrn(po) || isOrderRto(po)) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    try {
      const updateData: any = {
        dcVerified: markAll,
        invoiceVerified: markAll,
        poCopyVerified: markAll,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      if (!markAll) {
        updateData.printVerified = 'NO';
        updateData.printVerifiedBy = '';
        if (po.workflowStage === 'WAREHOUSE' || po.workflowStage === 'PRINT_LOGISTICS') {
          updateData.workflowStage = 'PRINT_LOGISTICS';
          updateData.warehouseStatus = 'PENDING';
          updateData.packagingStatus = 'PENDING';
          updateData.status = 'Sent to Print Team';
        }
      }

      await updateDoc(poRef, updateData);

      await recordActivity(
        markAll ? 'All 3 Print Docs Checked' : 'Document Verification Reset to Pending',
        'PRINT_TEAM',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) ${
          markAll ? 'checked all 3 documents (staying in Print Team)' : 'reset all document verification'
        } for PO ${po.poNumber}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Step 1: Logistics / In Transit -> Mark Delivered & move to GRN & Inward (awaiting final GRN mark)
  const handleQuickShiftToGrn = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const payload: Partial<PurchaseOrder> = {
        workflowStage: 'GRN',
        inwardStatus: 'PENDING',
        status: 'Delivered - Pending GRN',
        grnDate: po.grnDate || todayStr,
        isRto: false,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'purchase_orders', po.id), payload);
      await recordActivity(
        'Marked Delivered → Moved to GRN & Inward',
        'GRN',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked PO ${po.poNumber} as Delivered. Shifted to GRN & Inward for final GRN marking.`
      );
      setActiveTab('GRN');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Step 2: GRN & Inward -> Mark GRN Complete & move permanently to Archive
  const handleMarkGrnCompleteToArchive = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const grnNum =
        po.grnNumber && po.grnNumber.trim() ? po.grnNumber.trim() : `GRN-${po.poNumber}`;
      const finalStatus = po.hasDn ? 'GRN Partial - DN Raised' : 'GRN Completed';
      const payload: Partial<PurchaseOrder> = {
        workflowStage: 'GRN',
        inwardStatus: 'SUCCESS',
        status: finalStatus,
        grnNumber: grnNum,
        grnDate: po.grnDate || todayStr,
        isRto: false,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'purchase_orders', po.id), payload);
      await autoSyncPoProductsToDn({
        ...po,
        ...payload,
        grnNumber: grnNum,
        grnDate: po.grnDate || todayStr,
      });
      await recordActivity(
        'Marked GRN Complete → Moved to Archive',
        'GRN',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked GRN complete (${grnNum}) for PO ${po.poNumber}. Data moved to Archive.`
      );
      setActiveTab('ARCHIVE');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Backoffice / Admin: Confirm PO Entry and Move to Warehouse
  const handleConfirmPoToWarehouse = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    try {
      await updateDoc(doc(db, 'purchase_orders', po.id), {
        isConfirmed: true,
        workflowStage: 'WAREHOUSE',
        status: 'Confirmed - Sent to WH',
        warehouseStatus: 'PENDING',
        packagingStatus: 'PENDING',
        confirmedByName: employeeProfile.employeeName.slice(0, 100),
        confirmedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      await recordActivity(
        'Confirmed PO → Sent to Warehouse',
        'WAREHOUSE',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) confirmed PO ${po.poNumber} and sent it to Warehouse for packaging.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Send a saved Draft PO from PO Entry straight to Print Team
  const handleSendPoToPrint = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    try {
      await updateDoc(doc(db, 'purchase_orders', po.id), {
        isConfirmed: true,
        workflowStage: 'PRINT_LOGISTICS',
        status: 'Sent to Print Team',
        printVerified: 'NO',
        confirmedByName: employeeProfile.employeeName.slice(0, 100),
        confirmedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      await recordActivity(
        'Confirmed PO → Sent to Print Team',
        'PRINT_TEAM',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) confirmed PO ${po.poNumber} and moved it from PO Entry to Print Team.`
      );
      setActiveTab('PRINT_TEAM');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Barcode / Scanning Gun: Record scanned box code for Print Team or Warehouse Team
  const handleRecordBoxScan = async (
    po: PurchaseOrder,
    scannedCode: string,
    sourceModule: 'PRINT_TEAM' | 'WAREHOUSE'
  ) => {
    if (!firebaseUser || !employeeProfile) return;
    const cleanCode = scannedCode.trim().slice(0, 100);
    if (!cleanCode) return;
    const existingCodes = Array.isArray(po.scannedBoxCodes) ? po.scannedBoxCodes : [];
    const alreadyExists = existingCodes.some(
      (c) => c.trim().toUpperCase() === cleanCode.toUpperCase()
    );
    const nextCodes = alreadyExists
      ? existingCodes
      : [...existingCodes, cleanCode].slice(-500);
    const nextCount = alreadyExists
      ? Math.max(Number(po.scannedBoxes) || 0, existingCodes.length)
      : Math.min(10000, (Number(po.scannedBoxes) || existingCodes.length) + 1);
    const nowIso = new Date().toISOString();

    if (sourceModule === 'PRINT_TEAM') {
      setLastPrintScannedPoId(po.id);
    }

    try {
      await updateDoc(doc(db, 'purchase_orders', po.id), {
        scannedBoxes: nextCount,
        scannedBoxCodes: nextCodes,
        lastScannedAt: nowIso,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });

      if (!alreadyExists) {
        void recordActivity(
          sourceModule === 'PRINT_TEAM' ? 'Print Team Scanned Box' : 'Warehouse Scanned Box',
          sourceModule,
          po.poNumber,
          `${employeeProfile.employeeName} (${employeeProfile.employeeId}) scanned code "${cleanCode}" for PO ${po.poNumber} (Total Scanned: ${nextCount}${po.noOfBoxes > 0 ? `/${po.noOfBoxes}` : ''}).`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Print Team: Print uploaded PO copy directly (or fallback to generated PO Copy PDF)
  const handlePrintPoCopyAction = (po: PurchaseOrder) => {
    if (isSafePoCopyDataUrl(po.poCopyFileDataUrl)) {
      const ok = printPoCopyDataUrl(po.poCopyFileDataUrl!, `PO ${po.poNumber}`);
      if (!ok) {
        setPreviewPoCopy(po);
      }
    } else {
      exportPoCopyPdf(po);
    }
  };

  // Create or Update Purchase Order
  const handleSavePo = async (values: PoFormValues) => {
    if (!firebaseUser || !employeeProfile) return;

    // Auto-save new SKUs into product_catalog if user has catalog permission
    if (canManageCatalog && Array.isArray(values.lineItems)) {
      for (const li of values.lineItems) {
        if (li.itemId && li.itemName) {
          const cleanSkuId = li.itemId
            .trim()
            .toUpperCase()
            .replace(/[^a-zA-Z0-9_-]/g, '-')
            .slice(0, 60);
          if (cleanSkuId) {
            setDoc(doc(db, 'product_catalog', cleanSkuId), {
              itemId: li.itemId.trim().toUpperCase().slice(0, 60),
              itemName: li.itemName.trim().slice(0, 200),
              orgScope: 'instamart_ops',
              updatedByName: `${employeeProfile.employeeName} (${employeeProfile.employeeId})`.slice(
                0,
                100
              ),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }
    }

    const isAlreadyGrn =
      editingPo?.workflowStage === 'GRN' ||
      editingPo?.inwardStatus === 'SUCCESS' ||
      Boolean(editingPo?.grnNumber) ||
      (values.status || '').toUpperCase().includes('GRN');
    const isAlreadyRto =
      editingPo?.workflowStage === 'RTO' ||
      editingPo?.isRto === true ||
      (values.status || '').toUpperCase().startsWith('RTO');

    const statusUpper = (values.status || '').toUpperCase();
    const isStatusGrn =
      statusUpper.includes('DELIVERED') ||
      statusUpper.includes('GRN');
    const isStatusRto =
      statusUpper.includes('RTO') ||
      statusUpper.includes('RETURN');

    let newStage: PurchaseOrder['workflowStage'] = 'PO_ENTRY';
    if (isAlreadyGrn || isStatusGrn) {
      newStage = 'GRN';
    } else if (isAlreadyRto || isStatusRto) {
      newStage = 'RTO';
    } else if (values.pickupStatus === 'YES') {
      newStage = 'IN_TRANSIT';
    } else if (values.targetStage) {
      newStage = values.targetStage;
    } else if (values.isConfirmed) {
      newStage = 'PRINT_LOGISTICS';
    } else if (editingPo?.workflowStage) {
      newStage = editingPo.workflowStage;
    }

    const isConfirmedOrder =
      values.isConfirmed !== undefined
        ? values.isConfirmed
        : newStage === 'WAREHOUSE' ||
          newStage === 'PRINT_LOGISTICS' ||
          newStage === 'IN_TRANSIT' ||
          newStage === 'GRN' ||
          newStage === 'RTO'
        ? true
        : Boolean(editingPo?.isConfirmed);

    if (editingPo) {
      const poRef = doc(db, 'purchase_orders', editingPo.id);
      const updatePayload = {
        poNumber: values.poNumber.trim().slice(0, 60),
        orderDate: values.orderDate.trim().slice(0, 30),
        poExpiryDate: (values.poExpiryDate || '').trim().slice(0, 30),
        warehouseName: values.warehouseName.trim().slice(0, 120),
        warehouseAddress: (values.warehouseAddress || '').trim().slice(0, 400),
        itemId: values.itemId.trim().slice(0, 60),
        itemName: values.itemName.trim().slice(0, 200),
        totalQty: Number(values.totalQty) || 0,
        lineItems: (values.lineItems || []).slice(0, 50),
        invoiceNo: values.invoiceNo.trim().slice(0, 80),
        shipDate: values.shipDate.trim().slice(0, 30),
        appointmentId: values.appointmentId.trim().slice(0, 80),
        appointmentDate: values.appointmentDate.trim().slice(0, 30),
        so: values.so.trim().slice(0, 80),
        status:
          values.pickupStatus === 'YES' && editingPo.workflowStage === 'PO_ENTRY'
            ? 'In Transit'
            : newStage === 'PRINT_LOGISTICS'
            ? 'Sent to Print Team'
            : newStage === 'WAREHOUSE' && (!editingPo.status || editingPo.status === 'Draft' || editingPo.status === 'New PO Created')
            ? 'Confirmed - Sent to WH'
            : values.status.trim().slice(0, 60),
        noOfBoxes: Number(values.noOfBoxes) || 0,
        boxDimensions: values.boxDimensions.trim().slice(0, 100),
        logisticsPortal: values.logisticsPortal.trim().slice(0, 100),
        pickupTrackingId: values.pickupTrackingId.trim().slice(0, 100),
        puc: values.puc.trim().slice(0, 80),
        asn: values.asn.trim().slice(0, 80),
        clearBagNo: values.clearBagNo.trim().slice(0, 80),
        comment: values.comment.trim().slice(0, 500),
        pickupStatus: values.pickupStatus,
        isConfirmed: isConfirmedOrder,
        warehouseStatus: editingPo.warehouseStatus || 'PENDING',
        packagingStatus:
          newStage === 'PRINT_LOGISTICS' || newStage === 'PO_ENTRY'
            ? 'PENDING'
            : editingPo.packagingStatus || 'PENDING',
        confirmedByName: isConfirmedOrder
          ? editingPo.confirmedByName || employeeProfile.employeeName
          : '',
        confirmedByEmpId: isConfirmedOrder
          ? editingPo.confirmedByEmpId || employeeProfile.employeeId
          : '',
        poCopyFileName: (values.poCopyFileName ?? editingPo.poCopyFileName ?? '').slice(0, 200),
        poCopyFileType: (values.poCopyFileType ?? editingPo.poCopyFileType ?? '').slice(0, 100),
        poCopyFileSize: Math.max(0, Math.min(10485760, Number(values.poCopyFileSize ?? editingPo.poCopyFileSize ?? 0) || 0)),
        poCopyFileDataUrl:
          values.poCopyFileDataUrl !== undefined
            ? values.poCopyFileDataUrl.slice(0, 740000)
            : (editingPo.poCopyFileDataUrl || '').slice(0, 740000),
        workflowStage: newStage as PurchaseOrder['workflowStage'],
        inwardStatus: (newStage === 'GRN' ? 'SUCCESS' : (editingPo.inwardStatus || 'PENDING')) as 'PENDING' | 'SUCCESS',
        isRto: newStage === 'RTO' ? true : Boolean(editingPo.isRto),
        grnNumber: newStage === 'GRN' ? (editingPo.grnNumber || `GRN-${values.poNumber}`) : (editingPo.grnNumber || ''),
        totalAmount:
          typeof values.totalAmount === 'number'
            ? values.totalAmount
            : editingPo.totalAmount !== undefined
            ? editingPo.totalAmount
            : (Number(values.totalQty) || 1) * 320,
        paidAmount:
          typeof values.paidAmount === 'number'
            ? values.paidAmount
            : editingPo.paidAmount || 0,
        paymentStatus: values.paymentStatus || editingPo.paymentStatus || 'PENDING',
        paymentDueDate: values.paymentDueDate || editingPo.paymentDueDate || '',
        paymentNotes: values.paymentNotes || editingPo.paymentNotes || '',
        paymentHistory: editingPo.paymentHistory || [],
        logisticsStatus: values.logisticsStatus || editingPo.logisticsStatus || (values.pickupStatus === 'YES' ? 'IN_TRANSIT' : 'PENDING_PICKUP'),
        attemptFailed: Boolean(values.attemptFailed !== undefined ? values.attemptFailed : editingPo.attemptFailed),
        attemptFailReason: values.attemptFailReason !== undefined ? values.attemptFailReason : (editingPo.attemptFailReason || ''),
        attemptFailDate: values.attemptFailDate !== undefined ? values.attemptFailDate : (editingPo.attemptFailDate || ''),
        attemptCount: typeof values.attemptCount === 'number' ? values.attemptCount : (editingPo.attemptCount || 0),
        attemptFailRemarks: values.attemptFailRemarks !== undefined ? values.attemptFailRemarks : (editingPo.attemptFailRemarks || ''),
        rescheduledApptDate: values.rescheduledApptDate !== undefined ? values.rescheduledApptDate : (editingPo.rescheduledApptDate || ''),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      const shiftedToTransit =
        editingPo.workflowStage === 'PO_ENTRY' && newStage === 'IN_TRANSIT';
      const shiftedToPrint =
        editingPo.workflowStage === 'PO_ENTRY' && newStage === 'PRINT_LOGISTICS';

      setIsPoModalOpen(false);
      setEditingPo(null);

      if (newStage === 'GRN' && editingPo.workflowStage !== 'GRN') {
        const upperNewStatus = (values.status || '').toUpperCase();
        if (upperNewStatus.includes('RECONCILIATION') || upperNewStatus.includes('PENDING')) {
          setActiveTab('GRN');
        } else {
          setActiveTab('ARCHIVE');
        }
      } else if (newStage === 'RTO' && editingPo.workflowStage !== 'RTO') {
        setActiveTab('RTO_TRACKER');
      } else if (shiftedToTransit) {
        setActiveTab('IN_TRANSIT');
      } else if (shiftedToPrint) {
        setActiveTab('PRINT_TEAM');
      }

      updateDoc(poRef, updatePayload).catch((err) => {
        console.error('PO update notice:', err);
      });

      if (newStage === 'IN_TRANSIT') {
        void autoSyncPoProductsToDn({
          id: editingPo.id,
          poNumber: values.poNumber,
          orderDate: values.orderDate,
          warehouseName: values.warehouseName,
          itemId: values.itemId,
          itemName: values.itemName,
          totalQty: Number(values.totalQty) || 0,
          invoiceNo: values.invoiceNo,
          pickupTrackingId: values.pickupTrackingId,
          asn: values.asn,
        });
      }

      void recordActivity(
        shiftedToTransit
          ? 'Pickup YES → Shifted to In Transit & Synced to DN'
          : newStage === 'GRN'
          ? 'Delivered → Shifted to GRN'
          : newStage === 'RTO'
          ? 'Status RTO → Shifted to RTO'
          : 'Updated PO Details',
        newStage === 'GRN'
          ? 'GRN'
          : newStage === 'RTO'
          ? 'RTO_TRACKER'
          : shiftedToTransit
          ? 'IN_TRANSIT'
          : 'PO_ENTRY',
        values.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) updated PO ${values.poNumber}${
          shiftedToTransit
            ? ' and shifted it to In Transit (Auto-synced to DN).'
            : newStage === 'GRN'
            ? ' (Marked Delivered → Moved to GRN).'
            : newStage === 'RTO'
            ? ' (Marked RTO → Moved to RTO Tracker).'
            : '.'
        }`
      );
    } else {
      const poId = generateSafeId('po');
      const newPoDoc: Omit<PurchaseOrder, 'id'> = {
        poNumber: values.poNumber.trim().slice(0, 60),
        orderDate: values.orderDate.trim().slice(0, 30),
        poExpiryDate: (values.poExpiryDate || '').trim().slice(0, 30),
        warehouseName: values.warehouseName.trim().slice(0, 120),
        warehouseAddress: (values.warehouseAddress || '').trim().slice(0, 400),
        itemId: values.itemId.trim().slice(0, 60),
        itemName: values.itemName.trim().slice(0, 200),
        totalQty: Number(values.totalQty) || 0,
        lineItems: (values.lineItems || []).slice(0, 50),
        invoiceNo: values.invoiceNo.trim().slice(0, 80),
        shipDate: values.shipDate.trim().slice(0, 30),
        appointmentId: values.appointmentId.trim().slice(0, 80),
        appointmentDate: values.appointmentDate.trim().slice(0, 30),
        so: values.so.trim().slice(0, 80),
        status:
          values.pickupStatus === 'YES'
            ? 'In Transit'
            : newStage === 'PRINT_LOGISTICS'
            ? 'Sent to Print Team'
            : newStage === 'WAREHOUSE'
            ? 'Confirmed - Sent to WH'
            : values.status.trim().slice(0, 60),
        noOfBoxes: Number(values.noOfBoxes) || 0,
        boxDimensions: values.boxDimensions.trim().slice(0, 100),
        logisticsPortal: values.logisticsPortal.trim().slice(0, 100),
        pickupTrackingId: values.pickupTrackingId.trim().slice(0, 100),
        puc: values.puc.trim().slice(0, 80),
        asn: values.asn.trim().slice(0, 80),
        clearBagNo: values.clearBagNo.trim().slice(0, 80),
        comment: values.comment.trim().slice(0, 500),
        pickupStatus: values.pickupStatus,
        isConfirmed: isConfirmedOrder,
        warehouseStatus: 'PENDING',
        packagingStatus: 'PENDING',
        confirmedByName: isConfirmedOrder ? employeeProfile.employeeName : '',
        confirmedByEmpId: isConfirmedOrder ? employeeProfile.employeeId : '',
        dcVerified: false,
        invoiceVerified: false,
        poCopyVerified: false,
        poCopyFileName: (values.poCopyFileName || '').slice(0, 200),
        poCopyFileType: (values.poCopyFileType || '').slice(0, 100),
        poCopyFileSize: Math.max(0, Math.min(10485760, Number(values.poCopyFileSize) || 0)),
        poCopyFileDataUrl: (values.poCopyFileDataUrl || '').slice(0, 740000),
        scannedBoxes: 0,
        scannedBoxCodes: [],
        lastScannedAt: '',
        printVerified: 'NO',
        printVerifiedBy: '',
        workflowStage: newStage as PurchaseOrder['workflowStage'],
        inwardStatus: 'PENDING',
        grnNumber: '',
        grnDnSummary: '',
        hasDn: false,
        totalAmount:
          typeof values.totalAmount === 'number' && values.totalAmount > 0
            ? values.totalAmount
            : (Number(values.totalQty) || 1) * 320,
        paidAmount: Number(values.paidAmount) || 0,
        paymentStatus: values.paymentStatus || 'PENDING',
        paymentDueDate: values.paymentDueDate || '',
        paymentNotes: values.paymentNotes || '',
        paymentHistory: [],
        logisticsStatus: values.logisticsStatus || (values.pickupStatus === 'YES' ? 'IN_TRANSIT' : 'PENDING_PICKUP'),
        attemptFailed: Boolean(values.attemptFailed),
        attemptFailReason: values.attemptFailReason || '',
        attemptFailDate: values.attemptFailDate || '',
        attemptCount: values.attemptCount || 0,
        attemptFailRemarks: values.attemptFailRemarks || '',
        rescheduledApptDate: values.rescheduledApptDate || '',
        orgScope: 'instamart_ops',
        createdByUid: firebaseUser.uid,
        createdByName: employeeProfile.employeeName.slice(0, 100),
        createdByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        createdAt: serverTimestamp() as any,
        updatedAt: serverTimestamp() as any,
      };

      setIsPoModalOpen(false);
      setEditingPo(null);

      if (values.pickupStatus === 'YES') {
        setActiveTab('IN_TRANSIT');
      } else if (newStage === 'PRINT_LOGISTICS') {
        setActiveTab('PRINT_TEAM');
      }

      if (values.warehouseName.trim() && (values.warehouseAddress || '').trim()) {
        saveWarehouseAddress(values.warehouseName, values.warehouseAddress);
      }

      setDoc(doc(db, 'purchase_orders', poId), newPoDoc).catch((err) => {
        console.error('PO create notice:', err);
      });

      if (values.pickupStatus === 'YES') {
        void autoSyncPoProductsToDn({
          id: poId,
          poNumber: values.poNumber,
          orderDate: values.orderDate,
          warehouseName: values.warehouseName,
          itemId: values.itemId,
          itemName: values.itemName,
          totalQty: Number(values.totalQty) || 0,
          invoiceNo: values.invoiceNo,
          pickupTrackingId: values.pickupTrackingId,
          asn: values.asn,
        });
      }

      void recordActivity(
        values.pickupStatus === 'YES'
          ? 'Created PO & Shifted to In Transit (Auto-Synced to DN)'
          : newStage === 'PRINT_LOGISTICS'
          ? 'Created PO & Sent to Print Team'
          : 'Created New PO Entry',
        values.pickupStatus === 'YES'
          ? 'IN_TRANSIT'
          : newStage === 'PRINT_LOGISTICS'
          ? 'PRINT_TEAM'
          : 'PO_ENTRY',
        values.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) created PO ${values.poNumber} (Amount: ₹${(newPoDoc.totalAmount || 0).toLocaleString('en-IN')}) for ${values.warehouseName}.${newStage === 'PRINT_LOGISTICS' ? ' Transferred to Print Team.' : ''}`
      );
    }
  };

  // Payment Tracker: Update PO Payment, record installments/transactions, and update payment status
  const handleUpdatePayment = async (
    poId: string,
    updates: {
      totalAmount?: number;
      paidAmount: number;
      paymentStatus: PaymentStatus;
      paymentNotes?: string;
      newTransaction?: Omit<PaymentTransaction, 'id' | 'createdAt'>;
    }
  ) => {
    if (!firebaseUser || !employeeProfile) return;
    const poRef = doc(db, 'purchase_orders', poId);
    const targetPo = purchaseOrders.find((p) => p.id === poId);
    if (!targetPo) return;

    try {
      const historyList = Array.isArray(targetPo.paymentHistory)
        ? [...targetPo.paymentHistory]
        : [];

      if (updates.newTransaction) {
        historyList.push({
          id: generateSafeId('tx'),
          amount: updates.newTransaction.amount,
          date: updates.newTransaction.date,
          paymentMethod: updates.newTransaction.paymentMethod,
          referenceNo: updates.newTransaction.referenceNo || '',
          notes: updates.newTransaction.notes || '',
          recordedByUid: firebaseUser.uid,
          recordedByName: `${employeeProfile.employeeName} (${employeeProfile.employeeId})`,
          createdAt: new Date().toISOString(),
        });
      }

      const patch: any = {
        paidAmount: updates.paidAmount,
        paymentStatus: updates.paymentStatus,
        paymentHistory: historyList,
        lastPaymentDate: updates.newTransaction?.date || new Date().toISOString().slice(0, 10),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      if (typeof updates.totalAmount === 'number') {
        patch.totalAmount = updates.totalAmount;
      }
      if (typeof updates.paymentNotes === 'string') {
        patch.paymentNotes = updates.paymentNotes;
      }

      updateDoc(poRef, patch).catch((err) => {
        console.error('Payment update notice:', err);
      });

      void recordActivity(
        `Recorded PO Payment (${updates.paymentStatus}): ₹${updates.paidAmount.toLocaleString('en-IN')}`,
        'PAYMENT_TRACKER',
        targetPo.poNumber,
        `${employeeProfile.employeeName} updated payment status to ${updates.paymentStatus} (Total Paid: ₹${updates.paidAmount.toLocaleString('en-IN')}${
          updates.newTransaction ? `, Added: ₹${updates.newTransaction.amount.toLocaleString('en-IN')}` : ''
        }) for PO ${targetPo.poNumber}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${poId}`);
    }
  };

  // Warehouse: Update Box Dimensions & Line Items Packaging (Moves to Print & Logistics when markReady is true)
  const handleWarehouseUpdateBoxDimensions = async (payload: WarehouseBoxUpdatePayload) => {
    if (!firebaseUser || !employeeProfile) return;
    const safeBoxDims = (payload.boxDimensions || '').trim().slice(0, 100);
    const safeNoOfBoxes = Math.max(0, Number(payload.noOfBoxes) || 0);
    const updateData: any = {
      noOfBoxes: safeNoOfBoxes,
      boxDimensions: safeBoxDims,
      lineItems: payload.lineItems,
      updatedByUid: firebaseUser.uid,
      updatedByName: employeeProfile.employeeName.slice(0, 100),
      updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
      updatedAt: serverTimestamp(),
    };
    if (payload.markReady) {
      updateData.workflowStage = 'WAREHOUSE';
      updateData.warehouseStatus = 'READY_FOR_DISPATCH';
      updateData.packagingStatus = 'READY';
      updateData.status = 'WH Confirmed - Ready for Logistics';
    }
    updateDoc(doc(db, 'purchase_orders', payload.poId), updateData).catch((err) => {
      console.error('Warehouse box update notice:', err);
    });
    void recordActivity(
      payload.markReady
        ? 'Warehouse Confirmed → Sent to Logistics'
        : 'Updated Box Dimensions & Packaging',
      'WAREHOUSE',
      payload.poNumber || payload.poId,
      `${employeeProfile.employeeName} (${employeeProfile.employeeId}) updated box dimensions (${safeBoxDims}) & ${safeNoOfBoxes} boxes for PO ${
        payload.poNumber || payload.poId
      }${
        payload.markReady
          ? ' and confirmed packaging complete (Ready for Logistics Team).'
          : '.'
      }`
    );
  };

  // Warehouse: Confirm Packaging Complete & Make Visible to Logistics Team
  const handleWarehouseMarkPackagingReady = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    updateDoc(doc(db, 'purchase_orders', po.id), {
      workflowStage: 'WAREHOUSE',
      warehouseStatus: 'READY_FOR_DISPATCH',
      packagingStatus: 'READY',
      status: 'WH Confirmed - Ready for Logistics',
      updatedByUid: firebaseUser.uid,
      updatedByName: employeeProfile.employeeName.slice(0, 100),
      updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.error('Warehouse packaging ready notice:', err);
    });
    void recordActivity(
      'Warehouse Confirmed → Sent to Logistics',
      'WAREHOUSE',
      po.poNumber,
      `${employeeProfile.employeeName} (${employeeProfile.employeeId}) confirmed order in Warehouse for PO ${po.poNumber}. Order is now visible to Logistics Team.`
    );
  };

  // Warehouse: Mark Shipment Handover / Pickup
  const handleWarehouseMarkPickup = async (payload: WarehousePickupPayload) => {
    if (!firebaseUser || !employeeProfile) return;
    const nowIso = new Date().toISOString();
    const todayStr = nowIso.slice(0, 10);
    updateDoc(doc(db, 'purchase_orders', payload.poId), {
      pickupStatus: 'YES',
      warehouseStatus: 'PICKED_UP',
      status: 'In Transit',
      workflowStage: 'IN_TRANSIT',
      logisticsPortal: payload.logisticsPortal,
      pickupTrackingId: payload.pickupTrackingId,
      puc: payload.puc,
      asn: payload.asn,
      pickupDate: payload.pickupDate || todayStr,
      pickupMarkedAt: nowIso,
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.error('Warehouse pickup notice:', err);
    });

    const matchedPo = purchaseOrders.find((p) => p.id === payload.poId);
    if (matchedPo) {
      void autoSyncPoProductsToDn({
        id: matchedPo.id,
        poNumber: matchedPo.poNumber,
        orderDate: matchedPo.orderDate,
        warehouseName: matchedPo.warehouseName,
        itemId: matchedPo.itemId,
        itemName: matchedPo.itemName,
        totalQty: Number(matchedPo.totalQty) || 0,
        invoiceNo: matchedPo.invoiceNo,
        pickupTrackingId: payload.pickupTrackingId || matchedPo.pickupTrackingId,
        asn: payload.asn || matchedPo.asn,
      });
    }

    void recordActivity(
      'Warehouse Shipment Handover / Picked Up → Moved to Logistics',
      'WAREHOUSE',
      payload.poNumber || payload.poId,
      `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked shipment pickup via ${payload.logisticsPortal || 'Transporter'} (Tracking: ${payload.pickupTrackingId || 'N/A'}, PUC: ${payload.puc || 'N/A'}, ASN: ${payload.asn || 'N/A'}) for PO ${payload.poNumber || payload.poId}. Shifted to Logistics Team.`
    );
  };

  // Warehouse: Dropdown Status Change (Pending, Processing, Ready for Dispatch, Picked Up)
  // Selecting "Picked Up" immediately moves order to Logistics Team (In Transit)
  const handleWarehouseStatusChange = async (po: PurchaseOrder, newStatus: WarehouseStatus) => {
    if (!firebaseUser || !employeeProfile) return;
    try {
      const poRef = doc(db, 'purchase_orders', po.id);
      const updateData: any = {
        warehouseStatus: newStatus,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      if (newStatus === 'PICKED_UP') {
        const todayStr = new Date().toISOString().slice(0, 10);
        updateData.pickupStatus = 'YES';
        updateData.workflowStage = 'IN_TRANSIT';
        updateData.status = 'In Transit - Picked Up';
        updateData.pickupDate = po.pickupDate || todayStr;
        updateData.pickupMarkedAt = new Date().toISOString();

        await updateDoc(poRef, updateData);

        await autoSyncPoProductsToDn({
          id: po.id,
          poNumber: po.poNumber,
          orderDate: po.orderDate,
          warehouseName: po.warehouseName,
          itemId: po.itemId,
          itemName: po.itemName,
          totalQty: Number(po.totalQty) || 0,
          invoiceNo: po.invoiceNo,
          pickupTrackingId: po.pickupTrackingId,
          asn: po.asn,
        });

        await recordActivity(
          'Warehouse Marked Picked Up → Moved to Logistics',
          'LOGISTICS',
          po.poNumber,
          `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked PO ${po.poNumber} as Picked Up in Warehouse. Order transferred to Logistics Team.`
        );
      } else {
        if (newStatus === 'READY_FOR_DISPATCH') {
          updateData.packagingStatus = 'READY';
          updateData.status = 'WH Confirmed - Ready for Logistics';
        } else if (newStatus === 'PROCESSING') {
          updateData.packagingStatus = 'PENDING';
          updateData.status = 'Warehouse - Processing';
        } else {
          updateData.packagingStatus = 'PENDING';
          updateData.status = 'Warehouse - Pending';
        }

        await updateDoc(poRef, updateData);

        await recordActivity(
          `Warehouse Status: ${newStatus}`,
          'WAREHOUSE',
          po.poNumber,
          `${employeeProfile.employeeName} (${employeeProfile.employeeId}) updated Warehouse status to ${newStatus} for PO ${po.poNumber}.`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Admin: Delete Employee Record
  const requestDeleteEmployee = (emp: EmployeeProfile) => {
    if (!isAdmin) return;
    setConfirmState({
      isOpen: true,
      title: `Remove Employee ${emp.employeeName} (${emp.employeeId})?`,
      description: `Are you sure you want to delete employee record ${emp.employeeName} (${emp.employeeId}) from the directory?`,
      confirmLabel: 'Delete Employee',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          await deleteDoc(doc(db, 'employees', emp.uid));
          await recordActivity(
            'Admin Removed Employee Profile',
            'ADMIN_IAM',
            emp.employeeId,
            `Admin ${employeeProfile?.employeeName} deleted employee ${emp.employeeName} (${emp.employeeId}).`
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `employees/${emp.uid}`);
        }
      },
    });
  };

  // Admin: Quick inline toggle for any employee's individual permission
  const handleQuickToggleEmployeePerm = async (
    emp: EmployeeProfile,
    permKey: keyof NonNullable<EmployeeProfile['permissions']>
  ) => {
    if (!isAdmin) return;
    const currentPerms = {
      ...getDefaultPermissionsForRole(emp.role),
      ...(emp.permissions || {}),
    };
    const nextVal = !currentPerms[permKey];
    const updatedPerms = {
      ...currentPerms,
      [permKey]: nextVal,
    };
    const matchingDocs = employeesList.filter(
      (e) =>
        e.uid === emp.uid ||
        (emp.email && e.email && e.email.trim().toLowerCase() === emp.email.trim().toLowerCase()) ||
        (emp.employeeId &&
          e.employeeId &&
          e.employeeId.trim().toLowerCase() === emp.employeeId.trim().toLowerCase())
    );
    try {
      for (const target of matchingDocs) {
        await updateDoc(doc(db, 'employees', target.uid), {
          permissions: updatedPerms,
          updatedAt: serverTimestamp(),
        });
      }
      await recordActivity(
        `Admin Toggled ${permKey}: ${nextVal ? 'ON' : 'OFF'}`,
        'ADMIN_IAM',
        emp.employeeId,
        `Admin ${employeeProfile?.employeeName} set ${permKey}=${nextVal ? 'YES' : 'NO'} for ${emp.employeeName} (${emp.employeeId}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${emp.uid}`);
    }
  };

  // Admin: Grant or Revoke ALL permissions for a single employee
  const handleSetAllEmployeePerms = async (emp: EmployeeProfile, grantAll: boolean) => {
    if (!isAdmin) return;
    const updatedPerms = {
      canEditPo: grantAll,
      canManageCatalog: grantAll,
      canManageLogistics: grantAll,
      canVerifyPrint: grantAll,
      canManageGrn: grantAll,
      canManageDn: grantAll,
    };
    const matchingDocs = employeesList.filter(
      (e) =>
        e.uid === emp.uid ||
        (emp.email && e.email && e.email.trim().toLowerCase() === emp.email.trim().toLowerCase()) ||
        (emp.employeeId &&
          e.employeeId &&
          e.employeeId.trim().toLowerCase() === emp.employeeId.trim().toLowerCase())
    );
    try {
      for (const target of matchingDocs) {
        await updateDoc(doc(db, 'employees', target.uid), {
          accessStatus: grantAll ? 'APPROVED' : emp.accessStatus || 'APPROVED',
          permissions: updatedPerms,
          updatedAt: serverTimestamp(),
        });
      }
      await recordActivity(
        grantAll ? 'Admin Granted Full Module Access' : 'Admin Revoked All Module Access',
        'ADMIN_IAM',
        emp.employeeId,
        `Admin ${employeeProfile?.employeeName} ${grantAll ? 'granted all module permissions to' : 'revoked module permissions from'} ${emp.employeeName} (${emp.employeeId}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${emp.uid}`);
    }
  };

  // Admin: Quick inline change of employee Department Role
  const handleQuickChangeEmployeeRole = async (emp: EmployeeProfile, newRole: TeamRole) => {
    if (!isAdmin) return;
    const defaultPerms = getDefaultPermissionsForRole(newRole);
    const matchingDocs = employeesList.filter(
      (e) =>
        e.uid === emp.uid ||
        (emp.email && e.email && e.email.trim().toLowerCase() === emp.email.trim().toLowerCase()) ||
        (emp.employeeId &&
          e.employeeId &&
          e.employeeId.trim().toLowerCase() === emp.employeeId.trim().toLowerCase())
    );
    try {
      for (const target of matchingDocs) {
        await updateDoc(doc(db, 'employees', target.uid), {
          role: newRole,
          permissions: defaultPerms,
          updatedAt: serverTimestamp(),
        });
      }
      await recordActivity(
        'Admin Changed Employee Department Role',
        'ADMIN_IAM',
        emp.employeeId,
        `Admin ${employeeProfile?.employeeName} changed ${emp.employeeName} (${emp.employeeId}) department role to ${newRole.toUpperCase()}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${emp.uid}`);
    }
  };

  // Admin: Quick inline toggle of employee APPROVED / RESTRICTED status
  const handleQuickToggleEmployeeStatus = async (emp: EmployeeProfile) => {
    if (!isAdmin) return;
    const nextStatus = emp.accessStatus === 'RESTRICTED' ? 'APPROVED' : 'RESTRICTED';
    const matchingDocs = employeesList.filter(
      (e) =>
        e.uid === emp.uid ||
        (emp.email && e.email && e.email.trim().toLowerCase() === emp.email.trim().toLowerCase()) ||
        (emp.employeeId &&
          e.employeeId &&
          e.employeeId.trim().toLowerCase() === emp.employeeId.trim().toLowerCase())
    );
    try {
      for (const target of matchingDocs) {
        await updateDoc(doc(db, 'employees', target.uid), {
          accessStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await recordActivity(
        `Admin Changed Access Status: ${nextStatus}`,
        'ADMIN_IAM',
        emp.employeeId,
        `Admin ${employeeProfile?.employeeName} set ${emp.employeeName} (${emp.employeeId}) portal access to ${nextStatus}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${emp.uid}`);
    }
  };

  // Admin: Bulk controller to grant or restrict all Backoffice & Staff members
  const handleBulkBackofficeAndStaffControl = async (
    mode: 'ENABLE_ALL_BACKOFFICE' | 'ENABLE_ALL_STAFF' | 'RESTRICT_NON_ADMIN'
  ) => {
    if (!isAdmin) return;
    try {
      for (const emp of employeesList) {
        if (emp.role === 'admin' && mode === 'RESTRICT_NON_ADMIN') continue;
        if (mode === 'ENABLE_ALL_BACKOFFICE' && emp.role !== 'backoffice') continue;

        if (mode === 'RESTRICT_NON_ADMIN') {
          await updateDoc(doc(db, 'employees', emp.uid), {
            accessStatus: 'RESTRICTED',
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'employees', emp.uid), {
            accessStatus: 'APPROVED',
            permissions: {
              canEditPo: true,
              canManageCatalog: true,
              canManageLogistics: true,
              canVerifyPrint: true,
              canManageGrn: true,
              canManageDn: true,
            },
            updatedAt: serverTimestamp(),
          });
        }
      }
      await recordActivity(
        `Admin Bulk Staff Control: ${mode}`,
        'ADMIN_IAM',
        'ALL-STAFF',
        `Admin ${employeeProfile?.employeeName} executed bulk staff controller action: ${mode}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'employees');
    }
  };

  // Admin: Delete DN Record
  const requestDeleteDn = (dn: DnRecord) => {
    if (!isAdmin) return;
    setConfirmState({
      isOpen: true,
      title: `Delete DN Record ${dn.dnNumber}?`,
      description: `Are you sure you want to permanently delete Discrepancy Note ${dn.dnNumber} (${dn.facilityName})?`,
      confirmLabel: 'Delete DN',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          await deleteDoc(doc(db, 'dn_records', dn.id));
          await recordActivity(
            'Admin Deleted DN Record',
            'DN_TRACKER',
            dn.dnNumber,
            `Admin ${employeeProfile?.employeeName} deleted DN ${dn.dnNumber}.`
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `dn_records/${dn.id}`);
        }
      },
    });
  };

  // Admin: Clear All Activity & Audit Trail Records
  const requestClearAuditLogs = () => {
    if (!isAdmin) return;
    setConfirmState({
      isOpen: true,
      title: 'Clear All Employee Activity Audit Trail Logs?',
      description:
        'Are you sure you want to delete all activity & audit logs from "05. Admin Employee Activity & Data Entry Audit Trail"? This will clear all historical action logs.',
      confirmLabel: 'Clear All Audit Logs',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          for (const l of activityLogs) {
            await deleteDoc(doc(db, 'activity_logs', l.id));
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'activity_logs');
        }
      },
    });
  };

  // Admin: Clear All Uploaded / Sample Records (Purchase Orders, DN Records, Catalog)
  const requestClearAllData = () => {
    if (!isAdmin) return;
    setConfirmState({
      isOpen: true,
      title: 'Clear All Uploaded PO, DN & SKU Data?',
      description:
        'This will permanently remove all Purchase Orders, DN Tracker records, and Catalog SKUs from the database so you can start fresh.',
      confirmLabel: 'Clear All Data',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          for (const po of purchaseOrders) {
            await deleteDoc(doc(db, 'purchase_orders', po.id));
          }
          for (const dn of dnRecords) {
            await deleteDoc(doc(db, 'dn_records', dn.id));
          }
          for (const cat of catalogItems) {
            await deleteDoc(doc(db, 'product_catalog', cat.id));
          }
          await recordActivity(
            'Admin Cleared All Uploaded Records',
            'ADMIN_IAM',
            'ALL-RECORDS',
            `Admin ${employeeProfile?.employeeName} cleared all PO, DN, and SKU records.`
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'purchase_orders');
        }
      },
    });
  };

  // Quick toggle Pickup Status YES on PO Entry table row -> Shifts to In Transit & Auto-Syncs to DN
  const handleQuickShiftToInTransit = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    try {
      await updateDoc(poRef, {
        pickupStatus: 'YES',
        logisticsStatus: 'IN_TRANSIT',
        workflowStage: 'IN_TRANSIT',
        status: 'In Transit',
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      await autoSyncPoProductsToDn({
        id: po.id,
        poNumber: po.poNumber,
        orderDate: po.orderDate,
        warehouseName: po.warehouseName,
        itemId: po.itemId,
        itemName: po.itemName,
        totalQty: Number(po.totalQty) || 0,
        invoiceNo: po.invoiceNo,
        pickupTrackingId: po.pickupTrackingId,
        asn: po.asn,
      });
      await recordActivity(
        'Pickup Status YES → Shifted to In Transit & Synced to DN',
        'IN_TRANSIT',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked Pickup Status YES for PO ${po.poNumber}. Record shifted to In Transit and automatically synced to DN Tracker.`
      );
      setActiveTab('IN_TRANSIT');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Confirm Logistics Delivery Attempt Failed, Appointment Missed, or Rescheduled update
  const handleConfirmLogisticsAttempt = async (data: LogisticsAttemptSubmitData) => {
    if (!firebaseUser || !employeeProfile || !attemptTargetPo) return;
    const poRef = doc(db, 'purchase_orders', attemptTargetPo.id);

    try {
      const updatePayload: Record<string, any> = {
        logisticsStatus: data.logisticsStatus,
        attemptFailed: Boolean(data.attemptFailed),
        attemptFailReason: data.attemptFailReason || '',
        attemptFailDate: data.attemptFailDate || '',
        attemptCount: data.attemptCount || 0,
        attemptFailRemarks: data.attemptFailRemarks || '',
        rescheduledApptDate: data.rescheduledApptDate || '',
        status: data.status.slice(0, 60),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      if (data.logisticsStatus === 'RESCHEDULED' && data.rescheduledApptDate) {
        updatePayload.appointmentDate = data.rescheduledApptDate;
      }

      const targetPo = attemptTargetPo;
      setIsAttemptModalOpen(false);
      setAttemptTargetPo(null);

      updateDoc(poRef, updatePayload).catch((err) => {
        console.error('Logistics attempt update notice:', err);
      });

      void recordActivity(
        data.attemptFailed
          ? `Marked Attempt Failed / Appt Missed (${data.logisticsStatus})`
          : `Updated Logistics Status (${data.logisticsStatus})`,
        'LOGISTICS',
        targetPo.poNumber,
        `PO ${targetPo.poNumber} Logistics status set to "${data.logisticsStatus}". Reason: "${data.attemptFailReason || 'None'}". Updated by ${employeeProfile.employeeName} (${employeeProfile.employeeId}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${attemptTargetPo.id}`);
    }
  };

  // Confirm Inward Success -> Shift PO to GRN or update GRN DN details
  const handleConfirmGrnUpdate = async (data: GrnUpdateSubmitData) => {
    if (!firebaseUser || !employeeProfile || !grnTargetPo) return;
    const poRef = doc(db, 'purchase_orders', grnTargetPo.id);

    const isTransitionFromTransit = grnTargetPo.workflowStage === 'IN_TRANSIT';
    const effectiveGrnDate = data.grnDate ? data.grnDate.slice(0, 30) : new Date().toISOString().slice(0, 10);
    
    // Auto-calculate 1-month payment maturity date from GRN Date
    const dueObj = new Date(effectiveGrnDate);
    dueObj.setMonth(dueObj.getMonth() + 1);
    const autoPaymentDueDate = dueObj.toISOString().slice(0, 10);

    const hasDn = Boolean(data.hasDn);
    const dnQty = hasDn ? Math.max(0, Number(data.dnQty) || 0) : 0;
    const dnAmount = hasDn ? Math.max(0, Number(data.dnAmount) || 0) : 0;
    const acceptedQty = hasDn
      ? Math.max(0, Number(data.acceptedQty) || (grnTargetPo.totalQty - dnQty))
      : grnTargetPo.totalQty;

    const originalAmount = typeof data.originalAmount === 'number' && data.originalAmount > 0
      ? data.originalAmount
      : (typeof grnTargetPo.originalAmount === 'number' && grnTargetPo.originalAmount > 0
        ? grnTargetPo.originalAmount
        : (typeof grnTargetPo.totalAmount === 'number' && grnTargetPo.totalAmount > 0
          ? (grnTargetPo.hasDn && grnTargetPo.dnAmount ? grnTargetPo.totalAmount + grnTargetPo.dnAmount : grnTargetPo.totalAmount)
          : grnTargetPo.totalQty * 320));

    const netPayableAmount = hasDn && dnAmount > 0
      ? Math.max(0, originalAmount - dnAmount)
      : (typeof data.netPayableAmount === 'number' ? data.netPayableAmount : originalAmount);

    try {
      const cleanDnReason = hasDn ? (data.dnReason || '').trim().slice(0, 200) : '';
      const cleanGrnNo = data.grnNumber.replace(/[^a-zA-Z0-9_-]/g, '') || grnTargetPo.poNumber;
      const cleanDnNumber = hasDn
        ? ((data.dnNumber || '').trim() || `DN-${cleanGrnNo}`).slice(0, 80)
        : '';
      const updatePayload: any = {
        status: data.status.slice(0, 60),
        grnNumber: data.grnNumber.slice(0, 80),
        grnDate: effectiveGrnDate,
        grnDnSummary: data.grnDnSummary.slice(0, 500),
        hasDn,
        dnNumber: cleanDnNumber,
        dnReason: cleanDnReason,
        dnQty,
        dnAmount,
        acceptedQty,
        originalAmount,
        totalAmount: netPayableAmount,
        paymentDueDate: grnTargetPo.paymentDueDate || autoPaymentDueDate,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      const upperDataStatus = data.status.toUpperCase();
      const shouldKeepInGrn =
        isTransitionFromTransit ||
        upperDataStatus.includes('RECONCILIATION') ||
        upperDataStatus.includes('PENDING');

      // Step 1 (from In Transit) lands in GRN & Inward (PENDING); Step 2 (marked in GRN) moves to Archive (SUCCESS)
      updatePayload.workflowStage = 'GRN';
      updatePayload.inwardStatus = shouldKeepInGrn ? 'PENDING' : 'SUCCESS';
      updatePayload.isRto = false;
      if (isTransitionFromTransit && !upperDataStatus.includes('PENDING') && !upperDataStatus.includes('RECONCILIATION')) {
        updatePayload.status = hasDn ? 'GRN Partial - Pending Archive' : 'Delivered - Pending GRN';
      }
      if (!isTransitionFromTransit) {
        updatePayload.comment = grnTargetPo.comment;
      }

      const targetPo = grnTargetPo;
      setIsGrnModalOpen(false);
      setActiveTab(shouldKeepInGrn ? 'GRN' : 'ARCHIVE');

      updateDoc(poRef, updatePayload).catch((err) => {
        console.error('GRN update notice:', err);
      });

      // Automatically register or update a Discrepancy Note (DN) record in Instamart DN Tracker
      if (hasDn && (dnQty > 0 || dnAmount > 0) && data.autoCreateDnRecord !== false) {
        const existingMatchingDn = dnRecords.find(
          (d) =>
            (d.parentPoDetails || '').toLowerCase().includes(targetPo.poNumber.toLowerCase()) ||
            (targetPo.dnNumber && (d.dnNumber || '').toLowerCase() === targetPo.dnNumber.toLowerCase()) ||
            (data.grnNumber && (d.dnNumber || '').toLowerCase().includes(data.grnNumber.toLowerCase()))
        );

        if (existingMatchingDn) {
          updateDoc(doc(db, 'dn_records', existingMatchingDn.id), {
            dnDate: effectiveGrnDate,
            dnNumber: cleanDnNumber,
            dnQty,
            dnReason: cleanDnReason,
            whPocDetails: `GRN DN Deduction: ₹${dnAmount.toLocaleString('en-IN')} (Net GRN: ₹${netPayableAmount.toLocaleString('en-IN')})`.slice(0, 200),
            updatedByUid: firebaseUser.uid,
            updatedByName: employeeProfile.employeeName.slice(0, 100),
            updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
            updatedAt: serverTimestamp(),
          }).catch((dnErr) => {
            console.warn('Failed to update matching DN record in dn_records collection:', dnErr);
          });
        } else {
          const dnDocId = generateSafeId('dn_grn');
          const newDnDoc: Omit<DnRecord, 'id'> = {
            dnDate: effectiveGrnDate,
            dnNumber: cleanDnNumber,
            facilityName: targetPo.warehouseName.slice(0, 120),
            parentPoDetails: `PO: ${targetPo.poNumber} | GRN: ${data.grnNumber} | Inv: ${targetPo.invoiceNo || 'N/A'}`.slice(0, 200),
            dnSkuIdItemName: `${targetPo.itemId} | ${targetPo.itemName}`.slice(0, 250),
            dnQty,
            dnReason: cleanDnReason,
            whPocDetails: `GRN DN Deduction: ₹${dnAmount.toLocaleString('en-IN')} (Net GRN: ₹${netPayableAmount.toLocaleString('en-IN')})`.slice(0, 200),
            lrNo: (targetPo.pickupTrackingId || targetPo.asn || 'GRN-INWARD').slice(0, 80),
            reportFileName: `GRN_DN_${targetPo.poNumber}.pdf`.slice(0, 200),
            reportFileType: 'application/pdf',
            reportFileSize: 0,
            reportFileDataUrl: '',
            orgScope: 'instamart_ops',
            createdByUid: firebaseUser.uid,
            createdByName: employeeProfile.employeeName.slice(0, 100),
            createdByEmpId: employeeProfile.employeeId.slice(0, 50),
            updatedByUid: firebaseUser.uid,
            updatedByName: employeeProfile.employeeName.slice(0, 100),
            updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          setDoc(doc(db, 'dn_records', dnDocId), newDnDoc).catch((dnErr) => {
            console.warn('Failed to auto-create DN record in dn_records collection:', dnErr);
          });
        }
      }

      void recordActivity(
        isTransitionFromTransit
          ? 'Inward Success → Shifted to GRN'
          : 'Updated GRN / DN Details',
        'GRN',
        targetPo.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) updated GRN ${data.grnNumber} for PO ${targetPo.poNumber}${
          hasDn ? ` with DN: ${dnQty} pcs reduced (-₹${dnAmount.toLocaleString('en-IN')}). Net GRN & Payable: ₹${netPayableAmount.toLocaleString('en-IN')}` : ''
        }.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${grnTargetPo.id}`);
    }
  };

  // Create or Update DN Record in Instamart DN Tracker
  const handleSaveDn = async (values: DnFormValues) => {
    if (!firebaseUser || !employeeProfile) return;

    const cleanDnNumber = values.dnNumber.trim().slice(0, 80);
    const cleanReason = (values.dnReason || '').trim().slice(0, 200);
    const parentLower = values.parentPoDetails.toLowerCase();
    const dnNumLower = cleanDnNumber.toLowerCase();
    const prevParentLower = (editingDn?.parentPoDetails || '').toLowerCase();
    const prevDnNumLower = (editingDn?.dnNumber || '').toLowerCase();
    const matchedPo =
      prefillDnFromPo ||
      purchaseOrders.find(
        (p) =>
          (p.poNumber &&
            (parentLower.includes(p.poNumber.toLowerCase()) ||
              dnNumLower.includes(p.poNumber.toLowerCase()) ||
              prevParentLower.includes(p.poNumber.toLowerCase()))) ||
          (p.dnNumber &&
            (p.dnNumber.toLowerCase() === dnNumLower ||
              (prevDnNumLower && p.dnNumber.toLowerCase() === prevDnNumLower))) ||
          (p.grnNumber &&
            (dnNumLower.includes(p.grnNumber.toLowerCase()) ||
              (prevDnNumLower && prevDnNumLower.includes(p.grnNumber.toLowerCase()))))
      );

    if (editingDn) {
      const targetDn = editingDn;
      const dnRef = doc(db, 'dn_records', targetDn.id);
      const updatePayload = {
        dnDate: values.dnDate.trim().slice(0, 30),
        dnNumber: cleanDnNumber,
        facilityName: values.facilityName.trim().slice(0, 120),
        parentPoDetails: values.parentPoDetails.trim().slice(0, 200),
        dnSkuIdItemName: values.dnSkuIdItemName.trim().slice(0, 250),
        dnQty: Number(values.dnQty) || 0,
        dnReason: cleanReason,
        whPocDetails: values.whPocDetails.trim().slice(0, 200),
        lrNo: values.lrNo.trim().slice(0, 80),
        reportFileName: '',
        reportFileType: '',
        reportFileSize: 0,
        reportFileDataUrl: '',
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };
      setIsDnModalOpen(false);
      setEditingDn(null);
      setPrefillDnFromPo(null);

      updateDoc(dnRef, updatePayload).catch((err) => {
        console.error('DN update notice:', err);
      });
      if (matchedPo) {
        const poSyncPatch: Record<string, any> = {
          dnNumber: cleanDnNumber,
          updatedByUid: firebaseUser.uid,
          updatedByName: employeeProfile.employeeName.slice(0, 100),
          updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
          updatedAt: serverTimestamp(),
        };
        if (cleanReason) poSyncPatch.dnReason = cleanReason;
        updateDoc(doc(db, 'purchase_orders', matchedPo.id), poSyncPatch).catch((err) => {
          console.warn('PO dnNumber/dnReason sync notice:', err);
        });
      }
      void recordActivity(
        'Updated Instamart DN Record',
        'DN_TRACKER',
        cleanDnNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) updated DN ${cleanDnNumber} (Qty: ${values.dnQty}, LR: ${values.lrNo}).`
      );
    } else {
      const dnId = generateSafeId('dn');
      const newDnDoc: Omit<DnRecord, 'id'> = {
        dnDate: values.dnDate.trim().slice(0, 30),
        dnNumber: cleanDnNumber,
        facilityName: values.facilityName.trim().slice(0, 120),
        parentPoDetails: values.parentPoDetails.trim().slice(0, 200),
        dnSkuIdItemName: values.dnSkuIdItemName.trim().slice(0, 250),
        dnQty: Number(values.dnQty) || 0,
        dnReason: cleanReason,
        whPocDetails: values.whPocDetails.trim().slice(0, 200),
        lrNo: values.lrNo.trim().slice(0, 80),
        reportFileName: '',
        reportFileType: '',
        reportFileSize: 0,
        reportFileDataUrl: '',
        orgScope: 'instamart_ops',
        createdByUid: firebaseUser.uid,
        createdByName: employeeProfile.employeeName.slice(0, 100),
        createdByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        createdAt: serverTimestamp() as any,
        updatedAt: serverTimestamp() as any,
      };
      setIsDnModalOpen(false);
      setEditingDn(null);
      setPrefillDnFromPo(null);

      setDoc(doc(db, 'dn_records', dnId), newDnDoc).catch((err) => {
        console.error('DN create notice:', err);
      });
      if (matchedPo) {
        const poSyncPatch: Record<string, any> = {
          dnNumber: cleanDnNumber,
          updatedByUid: firebaseUser.uid,
          updatedByName: employeeProfile.employeeName.slice(0, 100),
          updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
          updatedAt: serverTimestamp(),
        };
        if (cleanReason) poSyncPatch.dnReason = cleanReason;
        updateDoc(doc(db, 'purchase_orders', matchedPo.id), poSyncPatch).catch((err) => {
          console.warn('PO dnNumber/dnReason sync notice:', err);
        });
      }
      void recordActivity(
        'Created Instamart DN Record',
        'DN_TRACKER',
        cleanDnNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) created DN ${cleanDnNumber} for ${values.facilityName} (LR No: ${values.lrNo}).`
      );
    }
  };

  // Open the dedicated RTO Management Modal for a Purchase Order
  const openRtoModalForPo = (po: PurchaseOrder) => {
    setRtoTargetPo(po);
    setRtoForm({
      rtoPickedStatus: po.rtoPickedStatus || 'PENDING',
      rtoTrackingId: po.rtoTrackingId || po.pickupTrackingId || '',
      rtoCourierPartner: po.rtoCourierPartner || po.logisticsPortal || '',
      rtoPickDate: po.rtoPickDate || new Date().toISOString().slice(0, 10),
      rtoReceivedAtWh: po.rtoReceivedAtWh || 'NO',
      rtoReason: po.rtoReason || 'Appointment Rejected / WFA Expired',
      rtoRemarks: po.rtoRemarks || po.comment || '',
    });
    setIsRtoModalOpen(true);
  };

  // Logistics & Backoffice: Change PO status while in In-Transit (In Transit, Out for Delivered, RTO, WFA, Re-Attempt Scheduled, etc.)
  const handleChangeInTransitStatus = async (po: PurchaseOrder, newStatus: string) => {
    if (!firebaseUser || !employeeProfile) return;
    const isNowRto =
      newStatus.toUpperCase() === 'RTO' ||
      newStatus.toUpperCase().startsWith('RTO') ||
      newStatus.toUpperCase().includes('RETURN TO ORIGIN');
    const isNowGrn =
      newStatus.toUpperCase().includes('GRN') ||
      newStatus.toUpperCase().includes('DELIVERED') ||
      newStatus.toUpperCase().includes('INWARD DONE');
    const poRef = doc(db, 'purchase_orders', po.id);

    try {
      const updatePayload: Record<string, any> = {
        status: newStatus.slice(0, 60),
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      };

      if (isNowRto) {
        updatePayload.isRto = true;
        updatePayload.workflowStage = 'RTO';
        updatePayload.rtoPickedStatus = po.rtoPickedStatus || 'PENDING';
      } else if (isNowGrn) {
        // Step 1: Move Delivered PO from In Transit to GRN & Inward first (pending final GRN mark to Archive)
        updatePayload.workflowStage = 'GRN';
        updatePayload.inwardStatus = 'PENDING';
        updatePayload.status = 'Delivered - Pending GRN';
        updatePayload.isRto = false;
        if (!po.grnDate) {
          updatePayload.grnDate = new Date().toISOString().slice(0, 10);
        }
      } else {
        updatePayload.workflowStage = 'IN_TRANSIT';
        updatePayload.isRto = false;
      }

      await updateDoc(poRef, updatePayload);
      if (isNowGrn) {
        await autoSyncPoProductsToDn({
          ...po,
          ...updatePayload,
        });
      }
      await recordActivity(
        isNowRto
          ? `PO Marked RTO → Shifted from In-Transit to RTO Management`
          : isNowGrn
          ? `PO Delivered → Shifted from In-Transit to GRN & Inward`
          : `In-Transit Status Changed → ${newStatus}`,
        isNowRto ? 'RTO_TRACKER' : isNowGrn ? 'GRN' : 'IN_TRANSIT',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) changed In-Transit status of PO ${po.poNumber} to "${newStatus}". Order automatically shifted to ${
          isNowRto ? 'RTO Management' : isNowGrn ? 'GRN & Inward' : 'In Transit'
        }.`
      );
      if (isNowRto) {
        openRtoModalForPo({
          ...po,
          status: 'RTO',
          isRto: true,
          workflowStage: 'RTO',
          rtoPickedStatus: po.rtoPickedStatus || 'PENDING',
        });
      } else if (isNowGrn) {
        setActiveTab('GRN');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Save RTO System Details (RTO Picked YES/NO/PENDING, RTO Tracking ID, Courier, Pick Date, Reason, WH Received)
  const handleSaveRtoDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !employeeProfile || !rtoTargetPo) return;
    const targetPo = rtoTargetPo;
    const poRef = doc(db, 'purchase_orders', targetPo.id);
    const savedForm = { ...rtoForm };

    setIsRtoModalOpen(false);
    setRtoTargetPo(null);

    updateDoc(poRef, {
      status: 'RTO',
      isRto: true,
      workflowStage: 'RTO',
      rtoPickedStatus: savedForm.rtoPickedStatus,
      rtoTrackingId: savedForm.rtoTrackingId.trim().slice(0, 100),
      rtoCourierPartner: savedForm.rtoCourierPartner.trim().slice(0, 100),
      rtoPickDate: savedForm.rtoPickDate.trim().slice(0, 30),
      rtoReceivedAtWh: savedForm.rtoReceivedAtWh,
      rtoReason: savedForm.rtoReason.trim().slice(0, 200),
      rtoRemarks: savedForm.rtoRemarks.trim().slice(0, 500),
      updatedByUid: firebaseUser.uid,
      updatedByName: employeeProfile.employeeName.slice(0, 100),
      updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.error('RTO update notice:', err);
    });

    void recordActivity(
      `Updated RTO Tracking & Pickup Status (Picked: ${savedForm.rtoPickedStatus})`,
      'RTO_TRACKER',
      targetPo.poNumber,
      `${employeeProfile.employeeName} (${employeeProfile.employeeId}) updated RTO for PO ${targetPo.poNumber} — Picked: ${savedForm.rtoPickedStatus}, Tracking ID: ${savedForm.rtoTrackingId || 'N/A'}, Courier: ${savedForm.rtoCourierPartner || 'N/A'}, Received at WH: ${savedForm.rtoReceivedAtWh}. Automatically shifted from In-Transit to RTO Management.`
    );
  };

  // Quick toggle RTO Picked Status (YES / NO / PENDING) directly from RTO table
  const handleQuickToggleRtoPicked = async (
    po: PurchaseOrder,
    nextPicked: 'YES' | 'NO' | 'PENDING'
  ) => {
    if (!firebaseUser || !employeeProfile) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    try {
      await updateDoc(poRef, {
        isRto: true,
        workflowStage: 'RTO',
        status: 'RTO',
        rtoPickedStatus: nextPicked,
        rtoPickDate:
          nextPicked === 'YES' && !po.rtoPickDate
            ? new Date().toISOString().slice(0, 10)
            : po.rtoPickDate || '',
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      await recordActivity(
        `RTO Pickup Status → ${nextPicked}`,
        'RTO_TRACKER',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked RTO Picked = ${nextPicked} for PO ${po.poNumber}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Quick toggle RTO Received back at Origin Warehouse (YES / NO)
  const handleQuickToggleRtoWhReceived = async (po: PurchaseOrder, received: 'YES' | 'NO') => {
    if (!firebaseUser || !employeeProfile) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    try {
      await updateDoc(poRef, {
        rtoReceivedAtWh: received,
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      await recordActivity(
        `RTO Origin WH Received → ${received}`,
        'RTO_TRACKER',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) marked RTO Received at Origin WH = ${received} for PO ${po.poNumber}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };

  // Revert PO from RTO status back to In Transit
  const handleRevertFromRto = async (po: PurchaseOrder) => {
    if (!firebaseUser || !employeeProfile) return;
    const poRef = doc(db, 'purchase_orders', po.id);
    try {
      await updateDoc(poRef, {
        isRto: false,
        workflowStage: 'IN_TRANSIT',
        status: po.pickupStatus === 'YES' ? 'In Transit' : 'Scheduled',
        rtoPickedStatus: 'NO',
        updatedByUid: firebaseUser.uid,
        updatedByName: employeeProfile.employeeName.slice(0, 100),
        updatedByEmpId: employeeProfile.employeeId.slice(0, 50),
        updatedAt: serverTimestamp(),
      });
      await recordActivity(
        `Reverted PO from RTO → In Transit`,
        'RTO_TRACKER',
        po.poNumber,
        `${employeeProfile.employeeName} (${employeeProfile.employeeId}) removed PO ${po.poNumber} from RTO and restored it back to In Transit.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `purchase_orders/${po.id}`);
    }
  };


  // Admin delete PO with confirmation dialog
  const requestDeletePo = (po: PurchaseOrder) => {
    setConfirmState({
      isOpen: true,
      title: `Delete Purchase Order ${po.poNumber}?`,
      description: `Are you sure you want to permanently delete PO ${po.poNumber} (${po.itemName})? This action cannot be undone.`,
      confirmLabel: 'Delete PO',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        try {
          await deleteDoc(doc(db, 'purchase_orders', po.id));
          await recordActivity(
            'Deleted Purchase Order',
            'PO_ENTRY',
            po.poNumber,
            `Admin ${employeeProfile?.employeeName} (${employeeProfile?.employeeId}) deleted PO ${po.poNumber}.`
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `purchase_orders/${po.id}`);
        }
      },
    });
  };

  // Filtered lists
  const poEntryList = useMemo(
    () =>
      purchaseOrders
        .filter(
          (po) =>
            po.workflowStage === 'PO_ENTRY' &&
            (po.poNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
              po.warehouseName.toLowerCase().includes(searchQuery.toLowerCase()) ||
              po.itemName.toLowerCase().includes(searchQuery.toLowerCase()) ||
              po.itemId.toLowerCase().includes(searchQuery.toLowerCase()))
        )
        .sort(compareLastAddedFirst),
    [purchaseOrders, searchQuery]
  );

  const allFilteredPos = useMemo(
    () =>
      purchaseOrders
        .filter(
          (po) =>
            po.poNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
            po.warehouseName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            po.itemName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            po.itemId.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (po.logisticsPortal || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (po.pickupTrackingId || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
            (po.rtoTrackingId || '').toLowerCase().includes(searchQuery.toLowerCase())
        )
        .sort(compareLastAddedFirst),
    [purchaseOrders, searchQuery]
  );

  // Active today's pickup (ship date) signals in Logistics
  const logisticsTodaySignalPos = useMemo(() => {
    return purchaseOrders.filter((po) => {
      const ship = getShipmentDateStatus(po.shipDate);
      return ship.isToday;
    });
  }, [purchaseOrders]);

  // Helper to identify GRN / Delivered orders
  const isOrderGrn = (po: PurchaseOrder) => {
    return (
      po.workflowStage === 'GRN' ||
      po.inwardStatus === 'SUCCESS' ||
      Boolean(po.grnNumber && po.grnNumber.trim()) ||
      (po.status || '').toUpperCase().includes('GRN') ||
      (po.status || '').toUpperCase().includes('DELIVERED')
    );
  };

  // Helper to identify POs finalized in GRN & Inward (inwardStatus === 'SUCCESS') and shifted to Archive
  const isPoArchived = (po: PurchaseOrder) => {
    if (isOrderRto(po) || !isOrderGrn(po)) return false;
    const upperStatus = (po.status || '').toUpperCase();
    if (
      po.inwardStatus !== 'SUCCESS' ||
      upperStatus.includes('PENDING GRN') ||
      upperStatus.includes('PENDING ARCHIVE') ||
      upperStatus.includes('RECONCILIATION')
    ) {
      return false;
    }
    return true;
  };

  // Helper to identify RTO orders
  const isOrderRto = (po: PurchaseOrder) => {
    return (
      po.isRto === true ||
      po.workflowStage === 'RTO' ||
      (po.status || '').toUpperCase() === 'RTO' ||
      (po.status || '').toUpperCase().startsWith('RTO') ||
      (po.status || '').toUpperCase().includes('RETURN TO ORIGIN')
    );
  };

  // Gate: Only POs confirmed by Warehouse Team (or already In Transit / GRN / RTO) are visible to Logistics Team
  const isWarehouseConfirmedForLogistics = (po: PurchaseOrder) => {
    if (isOrderGrn(po) || isOrderRto(po)) return true;
    if (po.workflowStage === 'IN_TRANSIT') return true;
    if (po.pickupStatus === 'YES' && po.workflowStage !== 'PO_ENTRY') return true;
    if (po.workflowStage === 'WAREHOUSE') {
      return (
        po.warehouseStatus === 'READY_FOR_DISPATCH' ||
        po.warehouseStatus === 'PICKED_UP' ||
        po.packagingStatus === 'READY' ||
        po.pickupStatus === 'YES'
      );
    }
    return false;
  };

  const activeLogisticsCount = useMemo(() => {
    return purchaseOrders.filter(
      (po) => isWarehouseConfirmedForLogistics(po) && !isOrderGrn(po) && !isOrderRto(po)
    ).length;
  }, [purchaseOrders]);

  const deliveredLogisticsCount = useMemo(() => {
    return purchaseOrders.filter((po) => isOrderGrn(po) && !isOrderRto(po)).length;
  }, [purchaseOrders]);

  const logisticsConfirmedPos = useMemo(() => {
    return allFilteredPos.filter((po) => isWarehouseConfirmedForLogistics(po));
  }, [allFilteredPos]);

  const logisticsDisplayList = useMemo(() => {
    let list = logisticsConfirmedPos;
    if (logisticsFilterMode === 'ACTIVE') {
      list = list.filter((po) => !isOrderGrn(po) && !isOrderRto(po));
    } else if (logisticsFilterMode === 'DELIVERED') {
      list = list.filter((po) => isOrderGrn(po) && !isOrderRto(po));
    }

    return list;
  }, [logisticsConfirmedPos, logisticsFilterMode]);

  // Only orders explicitly verified & moved to Warehouse count as print-verified
  const isPrintOrderVerified = (po: PurchaseOrder) => po.printVerified === 'YES';

  // Print Verification Team List: Verified Archive shows ALL print-verified POs (including orders that moved to Warehouse, In-Transit, GRN, or RTO)
  const printTeamList = useMemo(() => {
    return allFilteredPos
      .filter((po) => {
        const isVerified = isPrintOrderVerified(po);
        if (printTeamFilter === 'VERIFIED') {
          return isVerified;
        }
        if (isOrderGrn(po) || isOrderRto(po)) return false;
        if (printTeamFilter === 'PENDING') {
          // Only POs explicitly confirmed & sent to Print Team appear here (never PO_ENTRY drafts)
          return !isVerified && po.workflowStage === 'PRINT_LOGISTICS';
        }
        return po.workflowStage === 'PRINT_LOGISTICS' || isVerified;
      })
      .sort(compareLastAddedFirst);
  }, [allFilteredPos, printTeamFilter]);

  // Authoritative unfiltered In Transit POs (always matches dashboard and tab count)
  const actualInTransitPos = useMemo(() => {
    return purchaseOrders.filter((po) => {
      // Exclude RTO
      const isRto =
        po.isRto === true ||
        po.workflowStage === 'RTO' ||
        (po.status || '').toUpperCase() === 'RTO' ||
        (po.status || '').toUpperCase().startsWith('RTO') ||
        (po.status || '').toUpperCase().includes('RETURN TO ORIGIN');
      if (isRto) return false;

      // Exclude GRN
      const isGrn =
        po.workflowStage === 'GRN' ||
        po.inwardStatus === 'SUCCESS' ||
        Boolean(po.grnNumber && po.grnNumber.trim()) ||
        (po.status || '').toUpperCase().includes('GRN') ||
        (po.status || '').toUpperCase().includes('DELIVERED');
      if (isGrn) return false;

      return (
        po.workflowStage === 'IN_TRANSIT' ||
        (po.pickupStatus === 'YES' && po.workflowStage !== 'PO_ENTRY')
      );
    });
  }, [purchaseOrders]);

  // Filtered & Chronologically Sorted In Transit List with Today/Tomorrow Appointments First
  const inTransitList = useMemo(
    () => {
      const q = searchQuery.toLowerCase().trim();

      const getAppointmentUrgency = (appointmentDate?: string) => {
        if (!appointmentDate || !appointmentDate.trim()) return 999;
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const todayStr = `${y}-${m}-${d}`;

        const tom = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const tomY = tom.getFullYear();
        const tomM = String(tom.getMonth() + 1).padStart(2, '0');
        const tomD = String(tom.getDate()).padStart(2, '0');
        const tomorrowStr = `${tomY}-${tomM}-${tomD}`;

        const appt = appointmentDate.trim();
        if (appt === todayStr) return 1; // Today's appointment - Priority 1
        if (appt === tomorrowStr) return 2; // Tomorrow's appointment - Priority 2
        if (appt < todayStr) return 3; // Past due appointment
        return 4; // Future appointment
      };

      return actualInTransitPos
        .filter((po) => {
          if (!q) return true;
          return (
            po.poNumber.toLowerCase().includes(q) ||
            po.warehouseName.toLowerCase().includes(q) ||
            po.itemName.toLowerCase().includes(q) ||
            po.itemId.toLowerCase().includes(q) ||
            (po.pickupTrackingId || '').toLowerCase().includes(q) ||
            (po.status || '').toLowerCase().includes(q)
          );
        })
        .sort((a, b) => {
          // 1. Show Today and Tomorrow's appointments first!
          const urgencyA = getAppointmentUrgency(a.appointmentDate);
          const urgencyB = getAppointmentUrgency(b.appointmentDate);
          if (urgencyA !== urgencyB) {
            return urgencyA - urgencyB;
          }

          // 2. Within each urgency group: Last added data in the first row!
          return compareLastAddedFirst(a, b);
        });
    },
    [actualInTransitPos, searchQuery]
  );

  const rtoList = useMemo(
    () =>
      purchaseOrders
        .filter((po) => {
          const isRto =
            po.isRto === true ||
            po.workflowStage === 'RTO' ||
            (po.status || '').toUpperCase() === 'RTO' ||
            (po.status || '').toUpperCase().startsWith('RTO') ||
            (po.status || '').toUpperCase().includes('RETURN TO ORIGIN');
          if (!isRto) return false;

          const q = searchQuery.toLowerCase();
          return (
            po.poNumber.toLowerCase().includes(q) ||
            po.warehouseName.toLowerCase().includes(q) ||
            po.itemName.toLowerCase().includes(q) ||
            po.pickupTrackingId.toLowerCase().includes(q) ||
            (po.rtoTrackingId || '').toLowerCase().includes(q) ||
            (po.rtoReason || '').toLowerCase().includes(q) ||
            (po.status || '').toLowerCase().includes(q)
          );
        })
        .sort(compareLastAddedFirst),
    [purchaseOrders, searchQuery]
  );

  const grnList = useMemo(
    () =>
      purchaseOrders
        .filter((po) => {
          // Do not include RTOs or already-archived completed GRNs in active GRN & Inward list
          if (isOrderRto(po) || !isOrderGrn(po) || isPoArchived(po)) return false;

          const q = searchQuery.toLowerCase();
          return (
            po.poNumber.toLowerCase().includes(q) ||
            (po.grnNumber || '').toLowerCase().includes(q) ||
            po.warehouseName.toLowerCase().includes(q) ||
            po.itemName.toLowerCase().includes(q)
          );
        })
        .sort(compareLastAddedFirst),
    [purchaseOrders, searchQuery]
  );

  // Archive automatically holds all Delivered / GRN Complete POs saved permanently in Firestore
  const archiveBaseList = useMemo(
    () =>
      purchaseOrders
        .filter((po) => isPoArchived(po))
        .sort(compareLastAddedFirst),
    [purchaseOrders]
  );

  const archiveList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return archiveBaseList.filter((po) => {
      if (archiveFilter === 'CLEAN' && po.hasDn) return false;
      if (archiveFilter === 'WITH_DN' && !po.hasDn) return false;
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        (po.grnNumber || '').toLowerCase().includes(q) ||
        (po.dnNumber || '').toLowerCase().includes(q) ||
        po.warehouseName.toLowerCase().includes(q) ||
        po.itemName.toLowerCase().includes(q) ||
        po.itemId.toLowerCase().includes(q) ||
        (po.pickupTrackingId || '').toLowerCase().includes(q) ||
        (po.status || '').toLowerCase().includes(q)
      );
    });
  }, [archiveBaseList, archiveFilter, searchQuery]);

  const archiveMetrics = useMemo(() => {
    let cleanCount = 0;
    let withDnCount = 0;
    let totalOrderedQty = 0;
    let totalAcceptedQty = 0;
    let totalValue = 0;

    archiveBaseList.forEach((po) => {
      const dnQty = po.hasDn ? po.dnQty || 0 : 0;
      const acceptedQty = po.hasDn
        ? typeof po.acceptedQty === 'number'
          ? po.acceptedQty
          : Math.max(0, po.totalQty - dnQty)
        : po.totalQty;
      const paymentInfo = calculatePaymentDetails(po);
      if (po.hasDn) {
        withDnCount += 1;
      } else {
        cleanCount += 1;
      }
      totalOrderedQty += Number(po.totalQty) || 0;
      totalAcceptedQty += Number(acceptedQty) || 0;
      totalValue += Number(paymentInfo.totalAmount) || 0;
    });

    return {
      totalCount: archiveBaseList.length,
      cleanCount,
      withDnCount,
      totalOrderedQty,
      totalAcceptedQty,
      totalValue,
    };
  }, [archiveBaseList]);

  const grnDnList = useMemo(
    () =>
      purchaseOrders
        .filter((po) => {
          if (!po.hasDn || (po.workflowStage !== 'GRN' && po.inwardStatus !== 'SUCCESS')) return false;
          const q = searchQuery.toLowerCase();
          if (!q) return true;
          const matchingDn = dnRecords.find(
            (d) =>
              d.parentPoDetails.toLowerCase().includes(po.poNumber.toLowerCase()) ||
              (po.dnNumber && d.dnNumber.toLowerCase() === po.dnNumber.toLowerCase()) ||
              (po.grnNumber && d.dnNumber.toLowerCase().includes(po.grnNumber.toLowerCase()))
          );
          return (
            po.poNumber.toLowerCase().includes(q) ||
            po.grnNumber.toLowerCase().includes(q) ||
            (po.dnNumber || '').toLowerCase().includes(q) ||
            (matchingDn?.dnNumber || '').toLowerCase().includes(q) ||
            po.warehouseName.toLowerCase().includes(q) ||
            po.itemName.toLowerCase().includes(q) ||
            po.itemId.toLowerCase().includes(q)
          );
        })
        .sort(compareLastAddedFirst),
    [purchaseOrders, dnRecords, searchQuery]
  );

  const filteredDnList = useMemo(
    () =>
      dnRecords
        .filter(
          (dn) =>
            dn.dnNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
            dn.facilityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            dn.parentPoDetails.toLowerCase().includes(searchQuery.toLowerCase()) ||
            dn.dnSkuIdItemName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            dn.lrNo.toLowerCase().includes(searchQuery.toLowerCase())
        )
        .sort(compareLastAddedFirst),
    [dnRecords, searchQuery]
  );

  const filteredLogs = useMemo(
    () =>
      activityLogs
        .filter(
          (l) =>
            l.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.employeeId.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.referenceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
            l.action.toLowerCase().includes(searchQuery.toLowerCase())
        )
        .sort(compareLastAddedFirst),
    [activityLogs, searchQuery]
  );

  const filteredPocList = useMemo(
    () =>
      pocContacts
        .filter(
          (p) =>
            p.facilityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.pocName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.contactNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.emailId.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (p.cityOrHub || '').toLowerCase().includes(searchQuery.toLowerCase())
        )
        .sort(compareLastAddedFirst),
    [pocContacts, searchQuery]
  );

  const allRtoOrders = useMemo(
    () => purchaseOrders.filter((po) => isOrderRto(po)),
    [purchaseOrders]
  );

  const totalRtoQty = useMemo(
    () => allRtoOrders.reduce((acc, po) => acc + (Number(po.totalQty) || 0), 0),
    [allRtoOrders]
  );

  const allGrnDnOrders = useMemo(
    () =>
      purchaseOrders.filter(
        (po) => po.hasDn && (po.workflowStage === 'GRN' || po.inwardStatus === 'SUCCESS')
      ),
    [purchaseOrders]
  );

  const totalDnQty = useMemo(
    () => allGrnDnOrders.reduce((acc, po) => acc + (Number(po.dnQty) || 0), 0),
    [allGrnDnOrders]
  );

  const totalDnCount = allGrnDnOrders.length;

  // Total accepted quantity for orders in Instamart DN Tracker
  const totalDnAcceptedQty = useMemo(() => {
    return allGrnDnOrders.reduce((acc, po) => {
      const dnQty = Number(po.dnQty) || 0;
      const accepted =
        typeof po.acceptedQty === 'number'
          ? po.acceptedQty
          : Math.max(0, (Number(po.totalQty) || 0) - dnQty);
      return acc + accepted;
    }, 0);
  }, [allGrnDnOrders]);

  const activePrintTeamCount = useMemo(() => {
    return purchaseOrders.filter((po) => {
      if (isPrintOrderVerified(po)) return false;
      if (isOrderGrn(po) || isOrderRto(po)) return false;
      return po.workflowStage === 'PRINT_LOGISTICS';
    }).length;
  }, [purchaseOrders]);

  const verifiedPrintTeamCount = useMemo(() => {
    return purchaseOrders.filter((po) => isPrintOrderVerified(po)).length;
  }, [purchaseOrders]);

  const activeWarehouseCount = useMemo(() => {
    return purchaseOrders.filter((po) => {
      if (po.workflowStage === 'GRN' || po.workflowStage === 'RTO' || po.isRto) return false;
      if (po.pickupStatus === 'YES' || po.workflowStage === 'IN_TRANSIT') return false;
      if (po.workflowStage === 'PO_ENTRY') return false;
      if (po.workflowStage === 'PRINT_LOGISTICS') return false;
      return po.workflowStage === 'WAREHOUSE';
    }).length;
  }, [purchaseOrders]);

  if (!authReady || isLoadingProfile) {
    return (
      <div
        className={`min-h-screen w-full flex items-center justify-center ${
          darkMode
            ? 'bg-slate-950 text-slate-200'
            : isGrey
            ? 'bg-zinc-200 text-zinc-900'
            : 'bg-slate-50 text-slate-800'
        }`}
      >
        <div className="text-sm font-medium">Loading Instamart Operations Workspace...</div>
      </div>
    );
  }

  if (!firebaseUser || !employeeProfile) {
    return (
      <AuthScreen
        firebaseUser={firebaseUser}
        existingProfile={employeeProfile}
        themeMode={themeMode}
        onChangeThemeMode={setThemeMode}
        onEmailSignIn={handleEmailSignIn}
        onCompleteProfile={handleCompleteProfile}
        isSubmitting={isSubmittingAuth}
        authError={authError}
      />
    );
  }

  const isAdmin = employeeProfile.role === 'admin';
  const isBackoffice = employeeProfile.role === 'backoffice';
  const isRestricted = employeeProfile.accessStatus === 'RESTRICTED' && !isAdmin;
  const effectivePerms = {
    ...getDefaultPermissionsForRole(employeeProfile.role),
    ...(employeeProfile.permissions || {}),
  };
  const canUserEditPo = !isRestricted && (isAdmin || isBackoffice || effectivePerms.canEditPo);
  const canUserManageLogistics =
    !isRestricted && (isAdmin || isBackoffice || effectivePerms.canManageLogistics);
  const canUserVerifyPrint =
    !isRestricted && (isAdmin || isBackoffice || effectivePerms.canVerifyPrint);
  const canUserManageGrn =
    !isRestricted && (isAdmin || isBackoffice || effectivePerms.canManageGrn);
  const canUserManageWarehouse =
    !isRestricted &&
    (isAdmin ||
      isBackoffice ||
      effectivePerms.canManageWarehouse ||
      effectivePerms.canEditPo ||
      effectivePerms.canManageLogistics);
  const canUserManageDn =
    !isRestricted &&
    (isAdmin ||
      isBackoffice ||
      effectivePerms.canManageDn ||
      effectivePerms.canManageLogistics);

  const formattedLiveDate = nowTime.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedLiveTime = nowTime.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const navTabs: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    badge?: number | string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'DASHBOARD',
      label: 'Performance Dashboard',
      shortLabel: 'Dashboard',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'PO_ENTRY',
      label: '01. New PO Entry',
      shortLabel: 'PO Entry',
      badge: purchaseOrders.filter((p) => p.workflowStage === 'PO_ENTRY').length,
      icon: <Plus className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'PRINT_TEAM',
      label: 'Print Team',
      shortLabel: 'Print Team',
      badge: activePrintTeamCount,
      icon: <Printer className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'WAREHOUSE',
      label: 'Warehouse',
      shortLabel: 'Warehouse',
      badge: activeWarehouseCount,
      icon: <WarehouseIcon className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'LOGISTICS',
      label: 'Logistics & Delivery',
      shortLabel: 'Logistics',
      badge: activeLogisticsCount,
      icon: <Truck className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'IN_TRANSIT',
      label: '02. In Transit',
      shortLabel: 'In Transit',
      badge: actualInTransitPos.length,
      icon: <Truck className="w-4 h-4 shrink-0 text-amber-500" />,
    },
    {
      id: 'RTO_TRACKER',
      label: 'RTO Management',
      shortLabel: 'RTO',
      badge: rtoList.length,
      icon: <RotateCcw className="w-4 h-4 shrink-0 text-orange-500" />,
    },
    {
      id: 'GRN',
      label: '03. GRN & Inward',
      shortLabel: 'GRN',
      badge: grnList.length,
      icon: <PackageCheck className="w-4 h-4 shrink-0 text-emerald-500" />,
    },
    {
      id: 'ARCHIVE',
      label: 'Archive',
      shortLabel: 'Archive',
      badge: archiveBaseList.length,
      icon: <Archive className="w-4 h-4 shrink-0 text-emerald-600" />,
    },
    {
      id: 'DN_TRACKER',
      label: `Instamart DN Tracker (${totalDnCount} DNs · ${totalDnQty} DN Qty)`,
      shortLabel: `DN (${totalDnQty} Qty)`,
      badge: totalDnQty,
      icon: <FileText className="w-4 h-4 shrink-0 text-rose-500" />,
    },
    {
      id: 'POC_DIRECTORY',
      label: 'Instamart POC Team',
      shortLabel: 'POC Team',
      badge: pocContacts.length,
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'PAYMENTS',
      label: 'PO Payments',
      shortLabel: 'Payments',
      badge:
        paymentLedgerMetrics.overdueCount > 0
          ? `🚨 ${paymentLedgerMetrics.overdueCount}`
          : purchaseOrders.length,
      icon: <CreditCard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'ADMIN_AUDIT',
      label: '05. Admin & Staff Controls',
      shortLabel: 'Admin',
      badge: employeesList.length,
      icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div
      className={`min-h-screen w-full flex flex-col lg:flex-row transition-colors ${
        darkMode
          ? 'bg-slate-950 text-slate-100'
          : isGrey
          ? 'bg-zinc-200 text-zinc-900'
          : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* ======================================================== */}
      {/* 1. LEFT SIDEBAR NAVIGATION (Desktop & Tablet >= lg)      */}
      {/* ======================================================== */}
      <aside
        className={`hidden lg:flex flex-col ${
          isSidebarCollapsed ? 'w-[60px]' : 'w-60'
        } shrink-0 h-screen sticky top-0 z-40 border-r select-none transition-all duration-150 ${
          darkMode
            ? 'bg-slate-900 border-slate-800 text-slate-200'
            : isGrey
            ? 'bg-zinc-100 border-zinc-300 text-zinc-900'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        {/* Sidebar Header: Brand Logo + Collapse Toggle */}
        <div
          className={`${
            isSidebarCollapsed ? 'px-2 py-2.5 justify-center' : 'px-3 py-2.5 justify-between'
          } border-b border-slate-200 dark:border-slate-800 flex items-center gap-2`}
        >
          {!isSidebarCollapsed && (
            <BrandLogo
              size="sm"
              showSubtitle={false}
            />
          )}
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed((prev) => !prev)}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
            title={isSidebarCollapsed ? 'Show Menu' : 'Hide Menu'}
            aria-label={isSidebarCollapsed ? 'Show Menu' : 'Hide Menu'}
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Compact User Identity */}
        {isSidebarCollapsed ? (
          <div
            className="px-2 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-center"
            title={`${employeeProfile.employeeName} (#${employeeProfile.employeeId}) · ${employeeProfile.role}`}
          >
            <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center font-semibold text-xs uppercase">
              {(employeeProfile.employeeName || 'U').slice(0, 2)}
            </div>
          </div>
        ) : (
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="font-semibold truncate" title={employeeProfile.employeeName}>
                {employeeProfile.employeeName}
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0">
                #{employeeProfile.employeeId}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 capitalize">
              {employeeProfile.role}
              {isAdmin && (
                <span className="text-orange-600 dark:text-orange-400 font-medium"> · Admin</span>
              )}
            </div>
          </div>
        )}

        {/* Vertical Navigation Tabs List */}
        <nav className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5 text-[13px]">
          {navTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                title={tab.label}
                className={`w-full flex items-center ${
                  isSidebarCollapsed ? 'justify-center px-1.5 py-2' : 'justify-between gap-2 px-2.5 py-1.5'
                } rounded-md transition-colors text-left cursor-pointer group relative ${
                  isActive
                    ? darkMode
                      ? 'bg-orange-500/15 text-orange-300 font-semibold'
                      : isGrey
                      ? 'bg-zinc-200 text-zinc-950 font-semibold'
                      : 'bg-orange-50 text-orange-700 font-semibold'
                    : darkMode
                    ? 'text-slate-300 hover:bg-slate-800/70 hover:text-white font-medium'
                    : isGrey
                    ? 'text-zinc-700 hover:bg-zinc-200/60 hover:text-zinc-900 font-medium'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <span
                    className={`shrink-0 ${
                      isActive
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'
                    }`}
                  >
                    {tab.icon}
                  </span>
                  {!isSidebarCollapsed && <span className="truncate">{tab.label}</span>}
                </div>
                {tab.badge !== undefined && !isSidebarCollapsed && (
                  <span
                    className={`font-mono text-xs shrink-0 tabular-nums ${
                      isActive
                        ? 'text-orange-700 dark:text-orange-300 font-semibold'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
                {tab.badge !== undefined && isSidebarCollapsed && Number(tab.badge) > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-orange-600" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Clock + Theme Switcher + Sign Out */}
        <div className="p-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
          {!isSidebarCollapsed && (
            <>
              <div className="flex items-center justify-between px-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>{formattedLiveDate}</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">{formattedLiveTime}</span>
              </div>

              <div
                className={`flex items-center gap-0.5 p-0.5 rounded-md border text-xs ${
                  darkMode
                    ? 'border-slate-800 bg-slate-950/60'
                    : isGrey
                    ? 'border-zinc-300 bg-zinc-200/70'
                    : 'border-slate-200 bg-slate-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setThemeMode('light')}
                  className={`flex-1 py-1 rounded text-center font-medium cursor-pointer transition-colors ${
                    themeMode === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode('grey')}
                  className={`flex-1 py-1 rounded text-center font-medium cursor-pointer transition-colors ${
                    themeMode === 'grey'
                      ? 'bg-zinc-700 text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Grey
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode('dark')}
                  className={`flex-1 py-1 rounded text-center font-medium cursor-pointer transition-colors ${
                    themeMode === 'dark'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Dark
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={logout}
            title="Sign Out"
            className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
              darkMode
                ? 'border-slate-700 text-slate-300 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/30'
                : 'border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!isSidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* ======================================================== */}
      {/* 2. RIGHT MAIN CONTENT AREA                               */}
      {/* ======================================================== */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Top Header Bar */}
        <header
          className={`sticky top-0 z-30 w-full flex items-center justify-between gap-3 px-3 sm:px-4 py-2 border-b ${
            darkMode
              ? 'bg-slate-900 border-slate-800'
              : isGrey
              ? 'bg-zinc-100 border-zinc-300'
              : 'bg-white border-slate-200'
          }`}
        >
          {/* Mobile Brand Logo + Menu Toggle (< lg) */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen(true)}
              className={`lg:hidden px-2 py-1.5 rounded-md border transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium ${
                darkMode
                  ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
              title="Open Navigation Menu"
            >
              <Menu className="w-4 h-4" />
              <span>Menu</span>
            </button>

            <div className="lg:hidden">
              <BrandLogo size="sm" showSubtitle={false} />
            </div>

            {/* Desktop Workspace Title */}
            <div className="hidden lg:flex items-center gap-2 text-[15px] min-w-0">
              <h1 className="font-semibold tracking-tight truncate">
                {navTabs.find((t) => t.id === activeTab)?.label}
              </h1>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
              <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                {employeeProfile.employeeName} · #{employeeProfile.employeeId}
              </span>
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton darkMode={darkMode} />

            <button
              type="button"
              onClick={() => setIsNotificationOpen((prev) => !prev)}
              title="Operations Notifications (Expiry & Appointments)"
              className={`px-2.5 py-1.5 rounded-md text-[13px] font-medium border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                visibleNotifications.length > 0
                  ? darkMode
                    ? 'border-orange-500/40 bg-orange-500/10 text-orange-300 hover:bg-orange-500/20'
                    : 'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100'
                  : darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {todayAppointmentNotifications.length > 0 || expiredNotifications.length > 0 ? (
                <BellRing className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
              ) : (
                <Bell className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">Alerts</span>
              {visibleNotifications.length > 0 && (
                <span className="font-mono text-xs font-semibold text-red-600 dark:text-red-400 tabular-nums">
                  {visibleNotifications.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsCatalogModalOpen(true)}
              className={`px-2.5 py-1.5 rounded-md text-[13px] font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Package className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="hidden sm:inline">SKU Master</span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {catalogItems.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportMasterWorkbookToExcel(purchaseOrders, dnRecords, activityLogs)
              }
              className={`px-2.5 py-1.5 rounded-md text-[13px] font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                darkMode
                  ? 'border-emerald-700/60 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Export Excel</span>
            </button>

            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              className={`lg:hidden p-1.5 rounded-md border transition-colors cursor-pointer ${
                darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-300 hover:text-red-400'
                  : 'border-slate-200 bg-white text-slate-700 hover:text-red-600'
              }`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Offline Status Connectivity Banner */}
        {!isOnline && (
          <div className="w-full bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>
              Offline Mode: Working from cached data. Changes will sync when connection is restored.
            </span>
          </div>
        )}

        {/* Main Content Body */}
        <main className="flex-1 w-full px-3 sm:px-4 py-3 pb-20 md:pb-5 space-y-3 overflow-x-hidden">
          {/* Compact 5-Column Summary Metrics Strip */}
          <div
            className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x rounded-lg border ${
              darkMode
                ? 'bg-slate-900 border-slate-800 divide-slate-800'
                : isGrey
                ? 'bg-zinc-100 border-zinc-300 divide-zinc-300'
                : 'bg-white border-slate-200 divide-slate-200'
            }`}
          >
            <div
              onClick={() => setActiveTab('PO_ENTRY')}
              className="px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-slate-500/5"
            >
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                PO Entry Queue
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {purchaseOrders.filter((p) => p.workflowStage === 'PO_ENTRY').length}
                </span>
                <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">Awaiting pickup</span>
              </div>
            </div>

            <div
              onClick={() => setActiveTab('IN_TRANSIT')}
              className="px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-slate-500/5"
            >
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                In Transit
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {actualInTransitPos.length}
                </span>
                <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">Active shipments</span>
              </div>
            </div>

            <div
              onClick={() => setIsNotificationOpen(true)}
              className="px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-slate-500/5"
            >
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
                <span className="truncate">Today's Appointments</span>
                {todayAppointmentNotifications.length > 0 && (
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    Due
                  </span>
                )}
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <span
                  className={`text-2xl sm:text-3xl font-semibold font-mono tabular-nums ${
                    todayAppointmentNotifications.length > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {todayAppointmentNotifications.length}
                </span>
                <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                  {todayAppointmentNotifications.length > 0 ? 'Scheduled today' : 'None today'}
                </span>
              </div>
            </div>

            <div
              onClick={() => setActiveTab('RTO_TRACKER')}
              className="px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-slate-500/5"
            >
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
                <span className="truncate">Total RTO Qty</span>
                {allRtoOrders.length > 0 && (
                  <span className="text-[13px] font-mono text-orange-600 dark:text-orange-400 shrink-0">
                    {allRtoOrders.length} orders
                  </span>
                )}
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <span
                  className={`text-2xl sm:text-3xl font-semibold font-mono tabular-nums ${
                    totalRtoQty > 0
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {totalRtoQty}
                  <span className="text-sm font-normal text-slate-400 ml-1">pcs</span>
                </span>
                <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                  {allRtoOrders.length > 0 ? 'Returned' : 'No RTOs'}
                </span>
              </div>
            </div>

            <div
              onClick={() => setActiveTab('DN_TRACKER')}
              className="px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-slate-500/5 col-span-2 sm:col-span-1"
            >
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
                <span className="truncate">DN Qty</span>
                <span className="text-[13px] font-mono text-rose-600 dark:text-rose-400 shrink-0">
                  {totalDnCount} DNs
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  {totalDnQty}
                </span>
                <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                  {totalDnAcceptedQty} accepted
                </span>
              </div>
            </div>
          </div>

        {/* Action & Export Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          {/* Search Input */}
          <div className="relative flex-1 w-full lg:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PO, SKU, warehouse, tracking ID..."
              className={`w-full pl-9 pr-3 py-1.5 rounded-md border text-[13px] focus:outline-none focus:ring-1 focus:ring-orange-500 focus:border-orange-500 ${
                darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder-slate-500'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-400 text-zinc-900 placeholder-zinc-500'
                  : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
              }`}
            />
          </div>

          {/* Context-Specific Primary Action + PDF / Excel / CSV Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'PO_ENTRY' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(poEntryList, 'PO_Entry')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(poEntryList, 'New PO Entry')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToCsv(poEntryList, 'PO_Entry')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                {canUserEditPo && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPo(null);
                      setIsPoModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ New Instamart PO Entry</span>
                  </button>
                )}
              </>
            )}

            {activeTab === 'LOGISTICS' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(allFilteredPos, 'Logistics_Deliveries')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(allFilteredPos, 'Logistics Deliveries')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                {canUserManageLogistics && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPo(null);
                      setIsPoModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>+ Add Logistics Delivery Entry</span>
                  </button>
                )}
                {canUserManageDn && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDn(null);
                      setPrefillDnFromPo(null);
                      setIsDnModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Add DN Note (Logistics)</span>
                  </button>
                )}
              </>
            )}

            {activeTab === 'PRINT_TEAM' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(allFilteredPos, activeTab)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(allFilteredPos, activeTab)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
              </>
            )}

            {activeTab === 'IN_TRANSIT' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(inTransitList, 'In_Transit')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(inTransitList, 'In Transit Shipments')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToCsv(inTransitList, 'In_Transit')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </>
            )}

            {activeTab === 'RTO_TRACKER' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(rtoList, 'RTO_Shipments')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(rtoList, 'RTO Management Shipments')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToCsv(rtoList, 'RTO_Shipments')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                {(canUserEditPo || canUserManageLogistics || isAdmin || isBackoffice) && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstEligible = purchaseOrders.find(
                        (p) =>
                          !p.isRto &&
                          (p.status || '').toUpperCase() !== 'RTO' &&
                          !(p.status || '').toUpperCase().startsWith('RTO')
                      );
                      if (firstEligible) {
                        openRtoModalForPo({
                          ...firstEligible,
                          isRto: true,
                          status: 'RTO',
                          rtoPickedStatus: 'PENDING',
                          rtoReason: 'Appointment Rejected / Gate Entry Denied',
                        });
                      } else if (purchaseOrders[0]) {
                        openRtoModalForPo(purchaseOrders[0]);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>+ Initiate RTO</span>
                  </button>
                )}
              </>
            )}

            {activeTab === 'GRN' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(grnList, 'GRN_Records')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(grnList, 'GRN & Inward Records')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToCsv(grnList, 'GRN_Records')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </>
            )}

            {activeTab === 'ARCHIVE' && (
              <>
                <button
                  type="button"
                  onClick={() => exportPoListToExcel(archiveList, 'Archived_POs')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToPdf(archiveList, 'Archived Completed POs')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportPoListToCsv(archiveList, 'Archived_POs')}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </>
            )}

            {activeTab === 'DN_TRACKER' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    exportPoListToExcel(grnDnList, 'DN_GRN_Discrepancies')
                  }
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportPoListToPdf(grnDnList, 'DN_GRN_Discrepancies')
                  }
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportPoListToCsv(grnDnList, 'DN_GRN_Discrepancies')
                  }
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </>
            )}

            {activeTab === 'POC_DIRECTORY' && (
              <>
                {(isAdmin || isBackoffice || canUserEditPo || canUserManageLogistics) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPoc(null);
                      setPocForm({
                        facilityName: '',
                        pocName: '',
                        designation: 'Warehouse / Facility POC',
                        contactNumber: '',
                        emailId: '',
                        cityOrHub: '',
                      });
                      setIsPocModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Add Instamart POC Contact</span>
                  </button>
                )}
              </>
            )}

            {activeTab === 'ADMIN_AUDIT' && (
              <>
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEmployee(null);
                        setIsEmployeeModalOpen(true);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>+ Add Staff / Backoffice</span>
                    </button>
                    {(purchaseOrders.length > 0 || dnRecords.length > 0 || catalogItems.length > 0) && (
                      <button
                        type="button"
                        onClick={requestClearAllData}
                        className="px-3 py-2 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear All Uploaded Data</span>
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => exportAuditLogsToExcel(filteredLogs)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportAuditLogsToPdf(filteredLogs)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                    darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-red-500" />
                  <span>PDF</span>
                </button>
              </>
            )}

            {activeTab === 'PAYMENTS' && (
              <>
                {canUserEditPo && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPo(null);
                      setIsPoModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ New PO Entry (With Amount)</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* TAB 0: PERFORMANCE DASHBOARD */}
        {activeTab === 'DASHBOARD' && (
          <PerformanceDashboard
            purchaseOrders={purchaseOrders}
            dnRecords={dnRecords}
            darkMode={darkMode}
            onNavigateToPayments={() => setActiveTab('PAYMENTS')}
          />
        )}

        {/* TAB: PO PAYMENTS & OVERDUE TRACKER */}
        {activeTab === 'PAYMENTS' && (
          <PaymentTrackerTab
            purchaseOrders={purchaseOrders}
            onUpdatePayment={handleUpdatePayment}
            onEditPo={(po) => {
              setEditingPo(po);
              setIsPoModalOpen(true);
            }}
            onViewPoDetails={(po) => setSelectedPoForDetails(po)}
            darkMode={darkMode}
            isGrey={isGrey}
            userRole={employeeProfile.role}
          />
        )}

        {/* TAB 1: NEW PO ENTRY */}
        {activeTab === 'PO_ENTRY' && (
          <div
            className={`rounded-lg border overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800'
                : isGrey
                ? 'bg-zinc-100 border-zinc-300'
                : 'bg-white border-slate-200'
            }`}
          >
            {poEntryList.length === 0 ? (
              <div className="p-10 sm:p-12 text-center space-y-3">
                <div className="text-sm font-semibold">No Pending PO Entries</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  When a new Instamart PO arrives, click below to enter all PO parameters manually.
                </p>
                {canUserEditPo && (
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPo(null);
                        setIsPoModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Log First Instamart PO</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr
                        className={`border-b font-semibold ${
                          darkMode
                            ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number & Expiry</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Warehouse</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Item ID & Name</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Total Qty</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Invoice & Ship Date</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Appointment ID / Date</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">SO & Status</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Boxes & Dimensions</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Logistics & Tracking</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">PUC / ASN / Clear Bag</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Comment</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Entered / Updated By</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Pickup Status (YES/NO)</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {poEntryList
                        .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                        .map((po) => {
                      const expiryInfo = getPoExpiryStatus(po.poExpiryDate);
                      const aptStatus = getAppointmentStatus(po.appointmentDate);
                      const shipStatus = getShipmentDateStatus(po.shipDate);
                      return (
                        <tr
                          key={po.id}
                          className={`transition-colors ${
                            expiryInfo.isExpired
                              ? 'bg-red-500/10 hover:bg-red-500/15'
                              : aptStatus.isToday
                              ? 'bg-amber-500/10 hover:bg-amber-500/15'
                              : shipStatus.isToday
                              ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                              : expiryInfo.isExpiringSoon
                              ? 'bg-amber-500/5 hover:bg-amber-500/10'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div className="font-bold">
                              <button
                                type="button"
                                onClick={() => setSelectedPoForDetails(po)}
                                className="text-orange-600 dark:text-orange-400 hover:underline cursor-pointer text-left font-mono font-bold"
                                title="Click to view full PO details"
                              >
                                {po.poNumber}
                              </button>
                            </div>
                            <div className="text-xs text-slate-500">
                              Ord: {po.orderDate}
                            </div>
                            {po.poExpiryDate && (
                              <div className="mt-0.5 flex items-center gap-1">
                                <span
                                  className={`text-xs font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                                    expiryInfo.isExpired
                                      ? 'bg-red-600 text-white font-semibold'
                                      : expiryInfo.isExpiringToday
                                      ? 'bg-red-500 text-white font-semibold'
                                      : expiryInfo.isExpiringSoon
                                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {(expiryInfo.isExpired ||
                                    expiryInfo.isExpiringToday ||
                                    expiryInfo.isExpiringSoon) && (
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>
                                    {expiryInfo.isExpired
                                      ? `EXPIRED (${Math.abs(expiryInfo.daysLeft || 0)}d ago)`
                                      : expiryInfo.isExpiringToday
                                      ? 'EXPIRES TODAY'
                                      : expiryInfo.isExpiringSoon
                                      ? `Exp: ${po.poExpiryDate} (${expiryInfo.daysLeft}d left)`
                                      : `Exp: ${po.poExpiryDate}`}
                                  </span>
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                            {po.warehouseName}
                          </td>
                          <td className="py-1.5 px-2.5 min-w-[200px]">
                            <div className="font-mono text-xs text-slate-500">
                              {po.itemId}
                            </div>
                            <div className="font-medium truncate max-w-[220px]">
                              {po.itemName}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums">
                            {po.totalQty}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div>{po.invoiceNo || '-'}</div>
                            <div
                              className={`text-xs ${
                                shipStatus.isToday
                                  ? 'font-bold text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500 pb-0.5 inline-block bg-emerald-500/10 px-1.5 py-0.5 rounded shadow-xs'
                                  : 'text-slate-500'
                              }`}
                            >
                              Ship: {po.shipDate || '-'}
                            </div>
                            {po.shipDate && (
                              <>
                                {shipStatus.isToday && (
                                  <div className="mt-0.5">
                                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium text-xs">
                                      <Truck className="w-3 h-3" />
                                      <span>SHIPMENT TODAY!</span>
                                    </span>
                                  </div>
                                )}
                                {shipStatus.isTomorrow && (
                                  <div className="mt-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold text-xs">
                                      <Truck className="w-3 h-3" />
                                      <span>Tomorrow</span>
                                    </span>
                                  </div>
                                )}
                                {shipStatus.isPast && (
                                  <div className="mt-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs">
                                      <AlertTriangle className="w-3 h-3" />
                                      <span>Shipment Due</span>
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div>{po.appointmentId || '-'}</div>
                            <div className="text-xs text-slate-500">
                              {po.appointmentDate || '-'}
                            </div>
                            {po.appointmentDate && (
                              <>
                                {aptStatus.isToday && (
                                  <div className="mt-0.5">
                                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium text-xs">
                                      <Calendar className="w-3 h-3" />
                                      <span>APPOINTMENT TODAY!</span>
                                    </span>
                                  </div>
                                )}
                                {aptStatus.isTomorrow && (
                                  <div className="mt-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold text-xs">
                                      <Calendar className="w-3 h-3" />
                                      <span>Tomorrow</span>
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-mono">{po.so || '-'}</div>
                            <div className="text-xs text-slate-500">{po.status}</div>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div>{po.noOfBoxes} Boxes</div>
                            <div className="text-xs text-slate-500">
                              {po.boxDimensions || '-'}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-medium">{po.logisticsPortal || '-'}</div>
                            <div className="font-mono text-xs text-slate-500">
                              {po.pickupTrackingId || '-'}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-xs whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {po.so ? (
                                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>SO{po.so !== 'YES' ? `: ${po.so}` : ''}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400">SO: -</span>
                              )}
                              <span>·</span>
                              {po.asn ? (
                                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>ASN{po.asn !== 'YES' ? `: ${po.asn}` : ''}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400">ASN: -</span>
                              )}
                            </div>
                            <div className="text-slate-500">PUC: {po.puc || '-'} · Bag: {po.clearBagNo || '-'}</div>
                          </td>
                          <td className="py-1.5 px-2.5 max-w-[180px] truncate">
                            {po.comment || '-'}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-semibold">{po.updatedByName}</div>
                            <div className="font-mono text-xs text-slate-500">
                              ID: {po.updatedByEmpId}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {canUserEditPo || canUserManageLogistics ? (
                              <button
                                type="button"
                                onClick={() => handleQuickShiftToInTransit(po)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Truck className="w-3.5 h-3.5" />
                                <span>Mark Pickup: YES</span>
                              </button>
                            ) : (
                              <span className="text-slate-400 text-xs">No Permission</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {(canUserEditPo || isAdmin) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSendPoToPrint(po)}
                                    className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shadow-xs active:scale-95"
                                    title="Confirm PO and move to Print Team"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span>Send to Print</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmPoToWarehouse(po)}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shadow-xs active:scale-95"
                                    title="Confirm PO and move to Warehouse packaging"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Confirm to WH</span>
                                  </button>
                                </>
                              )}
                              {(canUserEditPo || canUserManageLogistics) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPo(po);
                                    setIsPoModalOpen(true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => requestDeletePo(po)}
                                  className="p-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                  title="Admin Delete PO"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={currentPage}
                totalItems={poEntryList.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                darkMode={darkMode}
                itemLabel="PO entries"
              />
            </>
          )}
          </div>
        )}

        {/* TAB 1A: WAREHOUSE DEPARTMENT — PRODUCT BOX DIMENSIONS & SHIPMENT PICKUP */}
        {activeTab === 'WAREHOUSE' && (
          <WarehouseTab
            purchaseOrders={purchaseOrders}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onUpdateBoxDimensions={handleWarehouseUpdateBoxDimensions}
            onMarkPickup={handleWarehouseMarkPickup}
            onWarehouseStatusChange={handleWarehouseStatusChange}
            onMarkPackagingReady={handleWarehouseMarkPackagingReady}
            onScanBox={(po, code) => handleRecordBoxScan(po, code, 'WAREHOUSE')}
            onDeletePo={requestDeletePo}
            onViewPoDetails={(po) => setSelectedPoForDetails(po)}
            onEditPo={(po) => {
              setEditingPo(po);
              setIsPoModalOpen(true);
            }}
            darkMode={darkMode}
            isGrey={isGrey}
            userRole={employeeProfile.role}
            isAdmin={isAdmin}
          />
        )}

        {/* TAB 1B: LOGISTICS DEPARTMENT — DELIVERY & DN NOTE CONTROL */}
        {activeTab === 'LOGISTICS' && (
          <div className="space-y-6">
            <div
              className={`rounded-lg border overflow-hidden ${
                darkMode
                  ? 'bg-slate-900 border-slate-800'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              {/* Logistics Filter Mode Tabs (Active Deliveries / Delivered / All) */}
              <div className="px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLogisticsFilterMode('ACTIVE')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                      logisticsFilterMode === 'ACTIVE'
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>Active Deliveries</span>
                    <span className="px-1.5 py-0.2 rounded-full text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold">
                      {activeLogisticsCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLogisticsFilterMode('DELIVERED')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                      logisticsFilterMode === 'DELIVERED'
                        ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>Delivered (GRN)</span>
                    <span className="px-1.5 py-0.2 rounded-full text-xs bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-bold">
                      {deliveredLogisticsCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLogisticsFilterMode('ALL')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                      logisticsFilterMode === 'ALL'
                        ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>All Deliveries</span>
                    <span className="px-1.5 py-0.2 rounded-full text-xs bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                      {logisticsConfirmedPos.length}
                    </span>
                  </button>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 italic">
                  Only Warehouse-confirmed POs appear here. Marking &quot;Delivered&quot; transfers order directly to GRN &amp; Inward.
                </div>
              </div>

              {logisticsDisplayList.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 space-y-2">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    {logisticsFilterMode === 'ACTIVE'
                      ? 'No Warehouse-confirmed deliveries in active queue yet.'
                      : logisticsFilterMode === 'DELIVERED'
                      ? 'No delivered orders in history.'
                      : 'No Warehouse-confirmed Logistics deliveries found.'}
                  </div>
                  {logisticsFilterMode === 'ACTIVE' && deliveredLogisticsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setLogisticsFilterMode('DELIVERED')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      View Delivered Orders ({deliveredLogisticsCount})
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr
                          className={`border-b font-semibold ${
                            darkMode
                              ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number & Stage</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Warehouse</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Product SKU & Item</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Qty</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Pickup & Appt Dates (Live Signal)</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Boxes & Dimensions</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Logistics Partner</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Tracking / LR ID</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">PUC / ASN / Bag</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Pickup / Delivery Status</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">
                            Logistics Delivery & DN Note Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {logisticsDisplayList
                          .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                          .map((po) => {
                        const aptStatus = getAppointmentStatus(po.appointmentDate);
                        const shipStatus = getShipmentDateStatus(po.shipDate);
                        const isPickupToday = shipStatus.isToday;

                        return (
                          <tr
                            key={po.id}
                            className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedPoForDetails(po)}
                                  className="font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer text-left font-mono"
                                  title="Click to view full PO details"
                                >
                                  {po.poNumber}
                                </button>
                                {isPickupToday && (
                                  <span className="relative flex h-2.5 w-2.5 shrink-0" title="Pickup Scheduled Today!">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                                  </span>
                                )}
                              </div>
                              <div className="text-xs uppercase font-semibold text-slate-500">
                                {po.workflowStage}
                              </div>
                              {isPickupToday && (
                                <div className="mt-1">
                                  <span className="text-xs font-semibold px-1.5 py-0.5 rounded shadow-xs inline-flex items-center gap-1 bg-emerald-600 text-white">
                                    <Truck className="w-3 h-3 shrink-0" />
                                    <span>PICKUP TODAY SIGNAL</span>
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                              {po.warehouseName}
                            </td>
                            <td className="py-1.5 px-2.5 min-w-[180px]">
                              <div className="font-mono text-xs text-slate-500">{po.itemId}</div>
                              <div className="font-medium truncate max-w-[200px]">{po.itemName}</div>
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono font-bold tabular-nums">
                              {po.totalQty}
                            </td>

                            {/* Column: Pickup & Appt Dates with Live Signal */}
                            <td className="py-1.5 px-2.5 whitespace-nowrap font-mono text-xs">
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-400 font-sans text-xs">Pickup:</span>
                                <span
                                  className={`font-semibold ${
                                    isPickupToday
                                      ? 'text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500 pb-0.5 bg-emerald-500/10 px-1 rounded shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {po.shipDate || '-'}
                                </span>
                                {isPickupToday && (
                                  <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-slate-400 font-sans text-xs">Appt:</span>
                                <span className="text-slate-600 dark:text-slate-300 font-medium">
                                  {po.appointmentDate || '-'}
                                </span>
                              </div>
                              {isPickupToday && (
                                <div className="mt-1">
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white font-semibold text-xs shadow-xs">
                                    <Truck className="w-3 h-3" />
                                    <span>PICKUP TODAY SIGNAL</span>
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              <div>{po.noOfBoxes} Boxes</div>
                              <div className="text-xs text-slate-500">
                                {po.boxDimensions || '-'}
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap font-semibold">
                              {po.logisticsPortal || '-'}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              {po.pickupTrackingId || '-'}
                            </td>
                            <td className="py-1.5 px-2.5 font-mono text-xs whitespace-nowrap">
                              <div>PUC: {po.puc || '-'} · ASN: {po.asn || '-'}</div>
                              <div className="text-slate-500">Bag: {po.clearBagNo || '-'}</div>
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              {isOrderGrn(po) ? (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Delivered (GRN)</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab(isPoArchived(po) ? 'ARCHIVE' : 'GRN')}
                                    className="block text-xs text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                                  >
                                    {isPoArchived(po) ? 'View in Archive →' : 'View in GRN →'}
                                  </button>
                                </div>
                              ) : isOrderRto(po) ? (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold text-xs">
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>RTO (Returned)</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('RTO_TRACKER')}
                                    className="block text-xs text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                                  >
                                    View in RTO →
                                  </button>
                                </div>
                              ) : po.pickupStatus === 'YES' ? (
                                <div className="space-y-1">
                                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs block text-center">
                                    In Transit
                                  </span>
                                  {canUserManageLogistics && (
                                    <button
                                      type="button"
                                      onClick={() => handleQuickShiftToGrn(po)}
                                      className="w-full px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer flex items-center justify-center gap-1 shadow-xs active:scale-95"
                                      title="Mark Delivered & Shift to GRN"
                                    >
                                      <PackageCheck className="w-3 h-3" />
                                      <span>Mark Delivered → GRN</span>
                                    </button>
                                  )}
                                </div>
                              ) : canUserManageLogistics ? (
                                <div className="space-y-1">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickShiftToInTransit(po)}
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Mark Pickup: YES
                                  </button>
                                  {shipStatus.isToday && (
                                    <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                      <span>Pickup Scheduled Today</span>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div>
                                  <span className="text-slate-400">NO</span>
                                  {shipStatus.isToday && (
                                    <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                      <span>Pickup Scheduled Today</span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {canUserManageLogistics && !isOrderGrn(po) && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickShiftToGrn(po)}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shadow-xs active:scale-95"
                                    title="Mark Delivered: Shift PO directly to GRN"
                                  >
                                    <PackageCheck className="w-3.5 h-3.5" />
                                    <span>Delivered (GRN)</span>
                                  </button>
                                )}
                                {canUserManageLogistics && isOrderGrn(po) && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab(isPoArchived(po) ? 'ARCHIVE' : 'GRN')}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    title={isPoArchived(po) ? 'View this order in Archive' : 'View this order in GRN'}
                                  >
                                    <PackageCheck className="w-3.5 h-3.5" />
                                    <span>{isPoArchived(po) ? 'In Archive →' : 'In GRN →'}</span>
                                  </button>
                                )}
                                {canUserManageLogistics && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPo(po);
                                      setIsPoModalOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit</span>
                                  </button>
                                )}
                                {canUserManageDn && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingDn(null);
                                      setPrefillDnFromPo(po);
                                      setIsDnModalOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>+ DN Note</span>
                                  </button>
                                )}
                                {canUserManageLogistics && (
                                  <button
                                    type="button"
                                    onClick={() => openRtoModalForPo(po)}
                                    className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-rose-500/20"
                                    title="Route to RTO (Return to Origin)"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>RTO</span>
                                  </button>
                                )}
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => requestDeletePo(po)}
                                    className="p-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                    title="Admin Delete PO"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={currentPage}
                  totalItems={logisticsDisplayList.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={setCurrentPage}
                  darkMode={darkMode}
                  itemLabel="logistics deliveries"
                />
              </>
            )}
            </div>
          </div>
        )}

        {/* TAB 1C: PRINT VERIFICATION TEAM */}
        {activeTab === 'PRINT_TEAM' && (
          <div className="space-y-4">
            <BarcodeScannerBar
              mode="PRINT"
              purchaseOrders={purchaseOrders}
              onScanMatch={(po, code) => {
                setSearchQuery(po.poNumber);
                return handleRecordBoxScan(po, code, 'PRINT_TEAM');
              }}
              onPrintPoCopy={handlePrintPoCopyAction}
              onViewPo={(po) =>
                isSafePoCopyDataUrl(po.poCopyFileDataUrl)
                  ? setPreviewPoCopy(po)
                  : setSelectedPoForDetails(po)
              }
              darkMode={darkMode}
              isGrey={isGrey}
            />

          <div
            className={`rounded-lg border overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800'
                : isGrey
                ? 'bg-zinc-100 border-zinc-300'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3">
              {/* View filter: Pending (default) vs Verified History */}
              <div className="flex items-center gap-1.5 p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPrintTeamFilter('PENDING');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    printTeamFilter === 'PENDING'
                      ? 'bg-orange-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Pending Verification ({activePrintTeamCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrintTeamFilter('VERIFIED');
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    printTeamFilter === 'VERIFIED'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Verified Archive ({verifiedPrintTeamCount})
                </button>
              </div>
            </div>

            {printTeamList.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {printTeamFilter === 'PENDING'
                  ? 'All purchase orders have been verified and moved to Warehouse packaging! No pending print tasks.'
                  : 'No verified orders found in the archive.'}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr
                        className={`border-b font-semibold ${
                          darkMode
                            ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Warehouse</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Item ID &amp; Name</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Total Qty</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Document Verification Checklist</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Print Verified Status</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Print Documents (PDF / Excel)</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {printTeamList
                        .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                        .map((po) => {
                          const isAllVerified = isPrintOrderVerified(po);
                          const isDcOk = Boolean(po.dcVerified) || po.printVerified === 'YES';
                          const isInvOk = Boolean(po.invoiceVerified) || po.printVerified === 'YES';
                          const isPoCopyOk = Boolean(po.poCopyVerified) || po.printVerified === 'YES';
                          const isLockedArchive = isAllVerified && (isOrderGrn(po) || isOrderRto(po));

                          return (
                            <tr
                              key={po.id}
                              className={`transition-colors ${
                                lastPrintScannedPoId === po.id
                                  ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                                  : !isAllVerified
                                  ? darkMode
                                    ? 'bg-amber-500/5 hover:bg-amber-500/10'
                                    : 'bg-amber-50/50 hover:bg-amber-50'
                                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedPoForDetails(po)}
                                  className="font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer text-left font-mono"
                                  title="Click to view full PO details"
                                >
                                  {po.poNumber}
                                </button>
                                <div className="text-xs text-slate-400 font-sans">
                                  Stage: {po.workflowStage}
                                </div>
                                {(po.scannedBoxes || 0) > 0 && (
                                  <div className="text-xs font-sans font-semibold text-blue-600 dark:text-blue-400">
                                    Scanned: {po.scannedBoxes}{po.noOfBoxes > 0 ? `/${po.noOfBoxes}` : ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                                {po.warehouseName}
                              </td>
                              <td className="py-1.5 px-2.5 min-w-[180px]">
                                <div className="font-mono text-xs text-slate-500">{po.itemId}</div>
                                <div className="font-medium truncate max-w-[200px]">{po.itemName}</div>
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono font-bold tabular-nums">
                                {po.totalQty}
                              </td>

                              {/* Document Verification Checklist: Challan, Invoice, PO Copy */}
                              <td className="py-1.5 px-2.5 whitespace-nowrap">
                                <div className="flex flex-col gap-1.5 min-w-[170px]">
                                  <div className="flex items-center justify-between gap-1 pb-1 border-b border-slate-200 dark:border-slate-800">
                                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                      {isAllVerified ? '3 of 3 Verified' : `${(isDcOk ? 1 : 0) + (isInvOk ? 1 : 0) + (isPoCopyOk ? 1 : 0)} of 3 Checked`}
                                    </span>
                                    {!isLockedArchive && canUserVerifyPrint && (() => {
                                      const allDocsChecked = isDcOk && isInvOk && isPoCopyOk;
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => handleToggleAllDocs(po, !allDocsChecked)}
                                          className={`text-xs font-bold px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                                            allDocsChecked
                                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                                              : 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-xs'
                                          }`}
                                          title={allDocsChecked ? 'Click to reset all 3 documents to unchecked' : 'Click to check all 3 documents without moving the PO'}
                                        >
                                          {allDocsChecked ? 'Reset All' : '✓ Mark All (3/3)'}
                                        </button>
                                      );
                                    })()}
                                  </div>

                                  <button
                                    type="button"
                                    disabled={isLockedArchive || !canUserVerifyPrint}
                                    onClick={() => handleToggleDocVerify(po, 'dc')}
                                    className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors text-left ${
                                      isLockedArchive || !canUserVerifyPrint ? 'cursor-default opacity-85' : 'cursor-pointer'
                                    } ${
                                      isDcOk
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                                    }`}
                                    title={isLockedArchive ? 'Archived completed order' : 'Click to toggle Delivery Challan verification'}
                                  >
                                    {isDcOk ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    ) : (
                                      <span className="w-3.5 h-3.5 rounded-full border border-slate-400 shrink-0" />
                                    )}
                                    <span>Delivery Challan</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isLockedArchive || !canUserVerifyPrint}
                                    onClick={() => handleToggleDocVerify(po, 'invoice')}
                                    className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors text-left ${
                                      isLockedArchive || !canUserVerifyPrint ? 'cursor-default opacity-85' : 'cursor-pointer'
                                    } ${
                                      isInvOk
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                                    }`}
                                    title={isLockedArchive ? 'Archived completed order' : 'Click to toggle Tax Invoice verification'}
                                  >
                                    {isInvOk ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    ) : (
                                      <span className="w-3.5 h-3.5 rounded-full border border-slate-400 shrink-0" />
                                    )}
                                    <span>Tax Invoice</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isLockedArchive || !canUserVerifyPrint}
                                    onClick={() => handleToggleDocVerify(po, 'poCopy')}
                                    className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors text-left ${
                                      isLockedArchive || !canUserVerifyPrint ? 'cursor-default opacity-85' : 'cursor-pointer'
                                    } ${
                                      isPoCopyOk
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                                    }`}
                                    title={isLockedArchive ? 'Archived completed order' : 'Click to toggle PO Copy verification'}
                                  >
                                    {isPoCopyOk ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    ) : (
                                      <span className="w-3.5 h-3.5 rounded-full border border-slate-400 shrink-0" />
                                    )}
                                    <span>PO Copy</span>
                                  </button>
                                </div>
                              </td>

                              {/* Overall Print Verified Status */}
                              <td className="py-1.5 px-2.5 whitespace-nowrap">
                                {isAllVerified ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>VERIFIED (YES)</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs">
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>PENDING (NO)</span>
                                  </span>
                                )}
                                <div className="text-xs text-slate-400 mt-1">
                                  {po.printVerifiedBy ? `By: ${po.printVerifiedBy}` : 'Pending Check'}
                                </div>
                              </td>

                              {/* Print Documents (Challan, Invoice, PO Copy) */}
                              <td className="py-1.5 px-2.5 whitespace-nowrap">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => exportDeliveryChallanPdf(po)}
                                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-orange-50 dark:hover:bg-orange-950/30 text-orange-600 dark:text-orange-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    title="Download Triplicate Delivery Challan (PDF)"
                                  >
                                    <Printer className="w-3 h-3 text-orange-500" />
                                    <span>Challan</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => exportInvoicePdf(po)}
                                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    title="Download Tax Invoice (PDF)"
                                  >
                                    <FileText className="w-3 h-3 text-emerald-500" />
                                    <span>Invoice</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDownloadPoCopy(po)}
                                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-blue-600 dark:text-blue-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    title={
                                      isSafePoCopyDataUrl(po.poCopyFileDataUrl)
                                        ? `Download Uploaded PO Copy (${po.poCopyFileName || 'PO Copy'})`
                                        : 'Download Generated PO Copy (PDF)'
                                    }
                                  >
                                    <Download className="w-3 h-3 text-blue-500" />
                                    <span>PO Copy</span>
                                  </button>
                                </div>
                              </td>

                              {/* Actions */}
                              <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {canUserVerifyPrint && !(isAllVerified && (isOrderGrn(po) || isOrderRto(po))) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleTogglePrintVerify(
                                          po,
                                          isAllVerified ? 'NO' : 'YES'
                                        )
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shadow-xs active:scale-95 ${
                                        isAllVerified
                                          ? 'border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
                                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                      }`}
                                    >
                                      {isAllVerified
                                        ? 'Mark Unverified'
                                        : '✓ Verify & Move to Warehouse'}
                                    </button>
                                  )}
                                  {isAllVerified && (isOrderGrn(po) || isOrderRto(po)) && (
                                    <span className="px-2 py-1 rounded-lg bg-slate-500/10 text-slate-500 dark:text-slate-400 text-xs font-semibold">
                                      {isOrderRto(po) ? 'Archived (RTO)' : 'Archived (GRN)'}
                                    </span>
                                  )}

                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => requestDeletePo(po)}
                                      className="p-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                      title="Admin Delete PO"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              <Pagination
                currentPage={currentPage}
                totalItems={printTeamList.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                darkMode={darkMode}
                itemLabel="print orders"
              />
            </>
          )}
          </div>
          </div>
        )}

        {/* TAB 2: IN TRANSIT (FULL ACCESS FOR BACKOFFICE, ADMIN & PERMITTED STAFF) */}
        {activeTab === 'IN_TRANSIT' && (
          <div
            className={`rounded-lg border overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800'
                : isGrey
                ? 'bg-zinc-100 border-zinc-300'
                : 'bg-white border-slate-200'
            }`}
          >
            {inTransitList.length === 0 ? (
              <div className="p-10 sm:p-12 text-center space-y-2">
                <div className="text-sm font-semibold">No Shipments Currently In Transit</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  When Pickup Status is marked YES in the PO Entry or Logistics tab, the entire PO record automatically shifts here.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr
                        className={`border-b font-semibold ${
                          darkMode
                            ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number & Expiry</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Warehouse</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Item ID & Name</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Total Qty</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Invoice & Ship Date</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Appointment ID / Date</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Boxes & Dimensions</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Logistics & Tracking</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">PUC / ASN / Bag</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Updated By</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Inward / DN Actions</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">
                          Backoffice & Admin Controls
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {inTransitList
                        .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                        .map((po) => {
                      const expiryInfo = getPoExpiryStatus(po.poExpiryDate);
                      const aptStatus = getAppointmentStatus(po.appointmentDate);
                      const shipStatus = getShipmentDateStatus(po.shipDate);
                      return (
                        <tr
                          key={po.id}
                          className={`transition-colors ${
                            expiryInfo.isExpired
                              ? 'bg-red-500/10 hover:bg-red-500/15'
                              : aptStatus.isToday
                              ? 'bg-amber-500/10 hover:bg-amber-500/15'
                              : shipStatus.isToday
                              ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                              : expiryInfo.isExpiringSoon
                              ? 'bg-amber-500/5 hover:bg-amber-500/10'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div className="font-bold">
                              <button
                                type="button"
                                onClick={() => setSelectedPoForDetails(po)}
                                className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer text-left font-mono font-bold"
                                title="Click to view full PO details"
                              >
                                {po.poNumber}
                              </button>
                            </div>
                            <div className="text-xs text-slate-500">
                              Ord: {po.orderDate}
                            </div>
                            {po.poExpiryDate && (
                              <div className="mt-0.5 flex items-center gap-1">
                                <span
                                  className={`text-xs font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                                    expiryInfo.isExpired
                                      ? 'bg-red-600 text-white font-semibold'
                                      : expiryInfo.isExpiringToday
                                      ? 'bg-red-500 text-white font-semibold'
                                      : expiryInfo.isExpiringSoon
                                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {(expiryInfo.isExpired ||
                                    expiryInfo.isExpiringToday ||
                                    expiryInfo.isExpiringSoon) && (
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>
                                    {expiryInfo.isExpired
                                      ? `EXPIRED (${Math.abs(expiryInfo.daysLeft || 0)}d ago)`
                                      : expiryInfo.isExpiringToday
                                      ? 'EXPIRES TODAY'
                                      : expiryInfo.isExpiringSoon
                                      ? `Exp: ${po.poExpiryDate} (${expiryInfo.daysLeft}d left)`
                                      : `Exp: ${po.poExpiryDate}`}
                                  </span>
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                            {po.warehouseName}
                          </td>
                          <td className="py-1.5 px-2.5 min-w-[200px]">
                            <div className="font-mono text-xs text-slate-500">
                              {po.itemId}
                            </div>
                            <div className="font-medium truncate max-w-[220px]">
                              {po.itemName}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums">
                            {po.totalQty}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div>{po.invoiceNo || '-'}</div>
                            <div
                              className={`text-xs ${
                                shipStatus.isToday
                                  ? 'font-bold text-emerald-600 dark:text-emerald-400 border-b-2 border-emerald-500 pb-0.5 inline-block bg-emerald-500/10 px-1.5 py-0.5 rounded shadow-xs'
                                  : 'text-slate-500'
                              }`}
                            >
                              Ship: {po.shipDate || '-'}
                            </div>
                            {po.shipDate && (
                              <>
                                {shipStatus.isToday && (
                                  <div className="mt-0.5">
                                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium text-xs">
                                      <Truck className="w-3 h-3" />
                                      <span>SHIPMENT TODAY!</span>
                                    </span>
                                  </div>
                                )}
                                {shipStatus.isTomorrow && (
                                  <div className="mt-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold text-xs">
                                      <Truck className="w-3 h-3" />
                                      <span>Tomorrow</span>
                                    </span>
                                  </div>
                                )}
                                {shipStatus.isPast && (
                                  <div className="mt-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs">
                                      <AlertTriangle className="w-3 h-3" />
                                      <span>Shipment Due</span>
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div>{po.appointmentId || '-'}</div>
                            <div className="text-xs text-slate-500">
                              {po.appointmentDate || '-'}
                            </div>
                            {po.appointmentDate && (
                              <>
                                {aptStatus.isToday && (
                                  <div className="mt-0.5">
                                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium text-xs">
                                      <Calendar className="w-3 h-3" />
                                      <span>APPOINTMENT TODAY!</span>
                                    </span>
                                  </div>
                                )}
                                {aptStatus.isTomorrow && (
                                  <div className="mt-1">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold text-xs">
                                      <Calendar className="w-3 h-3" />
                                      <span>Tomorrow</span>
                                    </span>
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div>{po.noOfBoxes} Boxes</div>
                            <div className="text-xs text-slate-500">
                              {po.boxDimensions || '-'}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-medium">{po.logisticsPortal || '-'}</div>
                            <div className="font-mono text-xs text-slate-500">
                              {po.pickupTrackingId || '-'}
                            </div>
                            <div className="mt-1">
                              <select
                                value={po.status || 'In Transit'}
                                onChange={(e) => handleChangeInTransitStatus(po, e.target.value)}
                                className={`text-xs font-bold rounded px-1.5 py-0.5 border cursor-pointer ${
                                  darkMode
                                    ? 'bg-slate-800 border-slate-700 text-slate-200'
                                    : isGrey
                                    ? 'bg-zinc-200 border-zinc-400 text-zinc-900'
                                    : 'bg-slate-100 border-slate-300 text-slate-800'
                                }`}
                                title="Change status: selecting RTO or GRN will automatically move this shipment"
                              >
                                <option value="In Transit">Status: In Transit</option>
                                <option value="Out for Delivery">Status: Out for Delivery</option>
                                <option value="Waiting for Slot">Status: Waiting for Slot</option>
                                <option value="Appointment Re-scheduled">Status: Re-scheduled</option>
                                <option value="Delivered">Delivered &rarr; Move to GRN &amp; Inward</option>
                                <option value="GRN Completed">Move to GRN &amp; Inward &rarr;</option>
                                <option value="RTO">Move to RTO Management &rarr;</option>
                              </select>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-xs whitespace-nowrap">
                            <div>PUC: {po.puc || '-'} · ASN: {po.asn || '-'}</div>
                            <div className="text-slate-500">Bag: {po.clearBagNo || '-'}</div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-semibold">{po.updatedByName}</div>
                            <div className="font-mono text-xs text-slate-500">
                              ID: {po.updatedByEmpId}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {canUserManageGrn && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGrnTargetPo(po);
                                    setGrnModalMode('INWARD_TO_GRN');
                                    setIsGrnModalOpen(true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                  <span>Inward → GRN</span>
                                </button>
                              )}
                              {canUserManageDn && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDn(null);
                                    setPrefillDnFromPo(po);
                                    setIsDnModalOpen(true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>+ DN Note</span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                            {canUserEditPo || canUserManageLogistics ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPo(po);
                                    setIsPoModalOpen(true);
                                  }}
                                  className="px-3 py-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit All Fields</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openRtoModalForPo(po)}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-rose-500/20"
                                  title="Flag shipment for RTO (Return to Origin)"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>RTO</span>
                                </button>
                                {(isAdmin || isBackoffice) && (
                                  <button
                                    type="button"
                                    onClick={() => requestDeletePo(po)}
                                    className="p-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                    title="Delete PO"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-400 text-xs">
                                <Lock className="w-3.5 h-3.5" />
                                <span>Read-Only</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={currentPage}
                totalItems={inTransitList.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                darkMode={darkMode}
                itemLabel="in transit shipments"
              />
            </>
          )}
          </div>
        )}

        {/* TAB: RTO & REVERSE LOGISTICS MANAGEMENT */}
        {activeTab === 'RTO_TRACKER' && (
          <RtoTrackerTab
            rtoList={rtoList}
            allPurchaseOrders={purchaseOrders}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onOpenRtoModal={openRtoModalForPo}
            onQuickTogglePicked={handleQuickToggleRtoPicked}
            onQuickToggleWhReceived={handleQuickToggleRtoWhReceived}
            onRevertFromRto={handleRevertFromRto}
            onEditPo={(po) => {
              setEditingPo(po);
              setIsPoModalOpen(true);
            }}
            onViewPoDetails={(po) => setSelectedPoForDetails(po)}
            onDeletePo={requestDeletePo}
            isAdmin={isAdmin}
            darkMode={darkMode}
            isGrey={isGrey}
            userRole={employeeProfile.role}
          />
        )}

        {/* TAB 3: GRN & INWARD */}
        {activeTab === 'GRN' && (
          <div
            className={`rounded-lg border overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800'
                : isGrey
                ? 'bg-zinc-100 border-zinc-300'
                : 'bg-white border-slate-200'
            }`}
          >
            {grnList.length === 0 ? (
              <div className="p-10 sm:p-12 text-center space-y-3">
                <div className="text-sm font-semibold">No Pending GRN &amp; Inward Records</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  As soon as a PO is marked GRN Complete or Delivered, it automatically moves out of GRN &amp; Inward and stays saved in Archive.
                </p>
                {archiveBaseList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('ARCHIVE')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Open Archive ({archiveBaseList.length})</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr
                        className={`border-b font-semibold ${
                          darkMode
                            ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <th className="py-1.5 px-2.5 whitespace-nowrap">GRN Number</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number &amp; Date</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Warehouse</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Item ID &amp; Name</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Quantity (Shipped ➔ DN ➔ Accepted)</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">GRN Value &amp; Net Payment (₹)</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">GRN Status</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">DN Present?</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">GRN DN Summary / Remarks</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Updated By</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">DN / GRN Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {grnList
                        .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                        .map((po) => {
                      const dnQty = po.hasDn ? (po.dnQty || 0) : 0;
                      const acceptedQty = po.hasDn
                        ? (typeof po.acceptedQty === 'number' ? po.acceptedQty : Math.max(0, po.totalQty - dnQty))
                        : po.totalQty;
                      const paymentInfo = calculatePaymentDetails(po);

                      return (
                        <tr
                          key={po.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-1.5 px-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {po.grnNumber || 'GRN-VERIFIED'}
                            {po.grnDate && (
                              <div className="text-xs text-slate-400 font-normal">
                                {po.grnDate}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                            <div className="font-semibold">
                              <button
                                type="button"
                                onClick={() => setSelectedPoForDetails(po)}
                                className="text-orange-600 dark:text-orange-400 hover:underline cursor-pointer text-left font-mono font-semibold"
                                title="Click to view full PO details"
                              >
                                {po.poNumber}
                              </button>
                            </div>
                            <div className="text-xs text-slate-500">{po.orderDate}</div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                            {po.warehouseName}
                          </td>
                          <td className="py-1.5 px-2.5 min-w-[190px]">
                            <div className="font-mono text-xs text-orange-600 dark:text-orange-400 font-semibold">
                              {po.itemId}
                            </div>
                            <div className="font-medium truncate max-w-[210px]">{po.itemName}</div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono whitespace-nowrap">
                            {po.hasDn && dnQty > 0 ? (
                              <div>
                                <div className="font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                                  {acceptedQty} Accepted in GRN
                                </div>
                                <div className="text-xs text-red-500 font-bold">
                                  -{dnQty} DN / Shortage
                                </div>
                                <div className="text-xs text-slate-400">
                                  ({po.totalQty} Shipped)
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                                  {po.totalQty} units
                                </div>
                                <div className="text-xs text-emerald-500 font-medium">
                                  Full Accepted
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono whitespace-nowrap">
                            {po.hasDn && (po.dnAmount || 0) > 0 ? (
                              <div>
                                <div className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs">
                                  {formatINR(paymentInfo.totalAmount)} Net
                                </div>
                                <div className="text-xs text-red-500 font-bold">
                                  -{formatINR(po.dnAmount || 0)} Decreased
                                </div>
                                <div className="text-xs text-slate-400 line-through">
                                  {formatINR(po.originalAmount || (paymentInfo.totalAmount + (po.dnAmount || 0)))}
                                </div>
                              </div>
                            ) : (
                              <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                                {formatINR(paymentInfo.totalAmount)}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                            <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                              po.status.includes('DN')
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            }`}>
                              {po.status}
                            </span>
                            <div className="mt-0.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                <span>Mark GRN to shift → Archive</span>
                              </span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap font-mono">
                            {po.hasDn ? (
                              <div className="space-y-1">
                                <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-400 font-bold text-xs block text-center">
                                  YES (DN Raised)
                                </span>
                                {po.dnNumber && (
                                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400 block text-center">
                                    {po.dnNumber}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('DN_TRACKER')}
                                  className="text-xs text-orange-600 dark:text-orange-400 hover:underline cursor-pointer block text-center"
                                >
                                  View in DN Tracker &rarr;
                                </button>
                              </div>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold text-xs">
                                NO (Clean GRN)
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 max-w-[220px]">
                            <div className="truncate text-xs" title={po.grnDnSummary}>
                              {po.grnDnSummary || 'No discrepancy noted'}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-semibold">{po.updatedByName}</div>
                            <div className="font-mono text-xs text-slate-500">
                              ID: {po.updatedByEmpId}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {canUserManageGrn && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleMarkGrnCompleteToArchive(po)}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    title="Mark GRN Complete and move straight to Archive"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                    <span>Mark GRN → Archive</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setGrnTargetPo(po);
                                      setGrnModalMode('UPDATE_GRN_DN');
                                      setIsGrnModalOpen(true);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                                  >
                                    Update GRN / DN
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('PAYMENTS');
                                  setSearchQuery(po.poNumber);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600/20 text-xs font-semibold cursor-pointer border border-emerald-500/20"
                                title="View Payment Details"
                              >
                                Payments &rarr;
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => requestDeletePo(po)}
                                  className="p-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                  title="Admin Delete GRN Record"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={currentPage}
                totalItems={grnList.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                darkMode={darkMode}
                itemLabel="GRN orders"
              />
            </>
          )}
          </div>
        )}

        {/* TAB: ARCHIVE (Permanently Saved Delivered & GRN Complete POs) */}
        {activeTab === 'ARCHIVE' && (
          <div className="space-y-3">
            {/* Summary Strip & Filters */}
            <div
              className={`rounded-lg border overflow-hidden ${
                darkMode
                  ? 'bg-slate-900 border-slate-800'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-md bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Archive className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold leading-tight">
                      Completed PO Archive
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Delivered &amp; GRN Complete orders automatically shift here and remain saved.
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setArchiveFilter('ALL')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                      archiveFilter === 'ALL'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    All Saved ({archiveMetrics.totalCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveFilter('CLEAN')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                      archiveFilter === 'CLEAN'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    Clean GRN ({archiveMetrics.cleanCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveFilter('WITH_DN')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                      archiveFilter === 'WITH_DN'
                        ? 'bg-rose-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    With DN ({archiveMetrics.withDnCount})
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800">
                <div className="px-3.5 py-2.5">
                  <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Archived POs
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {archiveMetrics.totalCount}
                    </span>
                    <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                      Saved orders
                    </span>
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Accepted Qty
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {archiveMetrics.totalAcceptedQty.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                      of {archiveMetrics.totalOrderedQty.toLocaleString('en-IN')} ordered
                    </span>
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Total Net Value
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(archiveMetrics.totalValue)}
                    </span>
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Orders with DN
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span
                      className={`text-2xl sm:text-3xl font-semibold font-mono tabular-nums ${
                        archiveMetrics.withDnCount > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {archiveMetrics.withDnCount}
                    </span>
                    <span className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                      {archiveMetrics.cleanCount} clean GRN
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Archive Table */}
            <div
              className={`rounded-lg border overflow-hidden ${
                darkMode
                  ? 'bg-slate-900 border-slate-800'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              {archiveList.length === 0 ? (
                <div className="p-10 sm:p-12 text-center space-y-2">
                  <Archive className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-sm font-semibold">No Archived POs Found</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {archiveBaseList.length === 0
                      ? 'As soon as a PO is marked Delivered or GRN Complete, it will automatically appear and stay saved in Archive.'
                      : 'No archived orders match your current search or filter.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr
                          className={`border-b font-semibold ${
                            darkMode
                              ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number &amp; Date</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">GRN Number &amp; Date</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Warehouse</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Item ID &amp; Name</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Qty (Ord / Acc / DN)</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Net Amount (₹)</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Status &amp; Payment</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">PO Copy</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {archiveList
                          .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                          .map((po) => {
                            const dnQty = po.hasDn ? po.dnQty || 0 : 0;
                            const acceptedQty = po.hasDn
                              ? typeof po.acceptedQty === 'number'
                                ? po.acceptedQty
                                : Math.max(0, po.totalQty - dnQty)
                              : po.totalQty;
                            const paymentInfo = calculatePaymentDetails(po);
                            const hasUploadedCopy = isSafePoCopyDataUrl(po.poCopyFileDataUrl);

                            return (
                              <tr
                                key={po.id}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPoForDetails(po)}
                                    className="text-orange-600 dark:text-orange-400 hover:underline cursor-pointer font-semibold text-left"
                                    title="View full PO details"
                                  >
                                    {po.poNumber}
                                  </button>
                                  <div className="text-xs text-slate-500">{po.orderDate}</div>
                                </td>
                                <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                                  <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                                    {po.grnNumber || 'GRN-VERIFIED'}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {po.grnDate || '—'}
                                  </div>
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">
                                  <div>{po.warehouseName}</div>
                                  {po.warehouseAddress && (
                                    <div
                                      className="text-xs text-slate-500 truncate max-w-[180px]"
                                      title={po.warehouseAddress}
                                    >
                                      {po.warehouseAddress}
                                    </div>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 min-w-[180px]">
                                  <div className="font-mono text-xs text-orange-600 dark:text-orange-400 font-semibold">
                                    {po.itemId}
                                  </div>
                                  <div
                                    className="font-medium truncate max-w-[220px]"
                                    title={po.itemName}
                                  >
                                    {po.itemName}
                                  </div>
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                                    {acceptedQty} / {po.totalQty}
                                  </div>
                                  {po.hasDn && dnQty > 0 ? (
                                    <div className="text-xs text-rose-500 font-semibold">
                                      -{dnQty} DN
                                    </div>
                                  ) : (
                                    <div className="text-xs text-slate-400">Full accepted</div>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    {formatINR(paymentInfo.totalAmount)}
                                  </div>
                                  {po.hasDn && (po.dnAmount || 0) > 0 && (
                                    <div className="text-xs text-rose-500">
                                      -{formatINR(po.dnAmount || 0)} DN
                                    </div>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap">
                                  <div className="flex flex-col gap-0.5 items-start">
                                    <span
                                      className={`px-2 py-0.5 rounded text-xs font-semibold ${
                                        po.hasDn
                                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      }`}
                                    >
                                      {po.status || 'Delivered / GRN Complete'}
                                    </span>
                                    <span
                                      className={`text-xs font-medium ${
                                        paymentInfo.isPaid
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : paymentInfo.isOverdue
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {paymentInfo.statusLabel}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap">
                                  {hasUploadedCopy ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setPreviewPoCopy(po)}
                                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                                      >
                                        View
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          printPoCopyDataUrl(
                                            po.poCopyFileDataUrl || '',
                                            po.poNumber
                                          )
                                        }
                                        className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                        title="Print uploaded PO copy"
                                      >
                                        <Printer className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => exportPoCopyPdf(po)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                                      title="Download generated PO PDF"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>PDF</span>
                                    </button>
                                  )}
                                </td>
                                <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {canUserManageGrn && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setGrnTargetPo(po);
                                          setGrnModalMode('UPDATE_GRN_DN');
                                          setIsGrnModalOpen(true);
                                        }}
                                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                                        title="Update GRN or DN details"
                                      >
                                        GRN / DN
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPoForDetails(po)}
                                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                                    >
                                      Details
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveTab('PAYMENTS');
                                        setSearchQuery(po.poNumber);
                                      }}
                                      className="px-2 py-1 rounded bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600/20 border border-emerald-500/20 text-xs font-semibold cursor-pointer"
                                    >
                                      Payments
                                    </button>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => requestDeletePo(po)}
                                        className="p-1 rounded border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                        title="Admin Delete Archived PO"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={currentPage}
                    totalItems={archiveList.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setCurrentPage}
                    darkMode={darkMode}
                    itemLabel="archived POs"
                  />
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: INSTAMART DN TRACKER (AUTOMATICALLY SHOWS GRN DISCREPANCY PRODUCTS + IN-TRANSIT + LOGGED DN RECORDS) */}
        {activeTab === 'DN_TRACKER' && (
          <div className="space-y-6">
            {/* 1. Automatic GRN & Inward Discrepancy Products Feed in DN Tab */}
            <div
              className={`rounded-lg border overflow-hidden ${
                darkMode
                  ? 'bg-slate-900 border-slate-800'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              {grnDnList.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No products currently have DN discrepancies in GRN &amp; Inward. When a product is marked with a DN during Inward or GRN update, it will automatically appear here with the decreased price, accepted GRN, and adjusted payment.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr
                          className={`border-b font-semibold ${
                            darkMode
                              ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <th className="py-1.5 px-2.5 whitespace-nowrap">DN Number &amp; Date</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">GRN Number &amp; Date</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">PO Number &amp; Date</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Facility / Warehouse</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Discrepancy Product (SKU | Name)</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Quantity (Shipped ➔ DN ➔ Accepted)</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Price Decreased &amp; Net Payment</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">DN Remarks / Reason</th>
                          <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {grnDnList
                          .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                          .map((po) => {
                        const dnQty = po.dnQty || 0;
                        const acceptedQty = typeof po.acceptedQty === 'number' ? po.acceptedQty : Math.max(0, po.totalQty - dnQty);
                        const paymentInfo = calculatePaymentDetails(po);
                        const matchingDn = dnRecords.find((d) =>
                          d.parentPoDetails.toLowerCase().includes(po.poNumber.toLowerCase()) ||
                          (po.dnNumber && d.dnNumber.toLowerCase() === po.dnNumber.toLowerCase()) ||
                          (po.grnNumber && d.dnNumber.toLowerCase().includes(po.grnNumber.toLowerCase()))
                        );
                        const displayDnNumber =
                          (po.dnNumber && po.dnNumber.trim()) ||
                          (matchingDn?.dnNumber && matchingDn.dnNumber.trim()) ||
                          (po.grnNumber ? `DN-${po.grnNumber.replace(/[^a-zA-Z0-9_-]/g, '')}` : `DN-${po.poNumber.replace(/[^a-zA-Z0-9_-]/g, '')}`);
                        const displayDnDate = matchingDn?.dnDate || po.grnDate || po.shipDate || '-';
                        const summaryReasonMatch = (po.grnDnSummary || '').match(/\[Reason:\s*([^\]]+)\]/i);
                        const selectedReason =
                          (po.dnReason && po.dnReason.trim()) ||
                          (matchingDn?.dnReason && matchingDn.dnReason.trim()) ||
                          (summaryReasonMatch ? summaryReasonMatch[1].trim() : '');

                        return (
                          <tr
                            key={po.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              <div className="font-bold text-rose-600 dark:text-rose-400">
                                {displayDnNumber}
                              </div>
                              <div className="text-xs text-slate-500">{displayDnDate}</div>
                            </td>
                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              <div className="font-bold text-emerald-600 dark:text-emerald-400">
                                {po.grnNumber || 'GRN-INWARD'}
                              </div>
                              <div className="text-xs text-slate-500">{po.grnDate || po.shipDate || '-'}</div>
                            </td>
                            <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                              <div className="font-bold">
                                <button
                                  type="button"
                                  onClick={() => setSelectedPoForDetails(po)}
                                  className="text-orange-600 dark:text-orange-400 hover:underline cursor-pointer text-left font-mono font-bold"
                                  title="Click to view full PO details"
                                >
                                  {po.poNumber}
                                </button>
                              </div>
                              <div className="text-xs text-slate-500">Order: {po.orderDate}</div>
                            </td>
                            <td className="py-1.5 px-2.5 font-medium whitespace-nowrap">
                              {po.warehouseName}
                            </td>
                            <td className="py-1.5 px-2.5 min-w-[200px]">
                              <div className="font-mono text-xs text-orange-600 dark:text-orange-400 font-semibold">
                                {po.itemId}
                              </div>
                              <div className="font-medium truncate max-w-[220px]">{po.itemName}</div>
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono whitespace-nowrap">
                              <div className="font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                                {acceptedQty} Accepted in GRN
                              </div>
                              <div className="text-xs text-red-500 font-bold">
                                -{dnQty} pcs DN / Shortage
                              </div>
                              <div className="text-xs text-slate-400">
                                ({po.totalQty} Total Shipped)
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono whitespace-nowrap">
                              <div className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs">
                                {formatINR(paymentInfo.totalAmount)} Net Payment
                              </div>
                              <div className="text-xs text-red-500 font-bold">
                                -{formatINR(po.dnAmount || 0)} Decreased
                              </div>
                              <div className="text-xs text-slate-400 line-through">
                                {formatINR(po.originalAmount || (paymentInfo.totalAmount + (po.dnAmount || 0)))}
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 max-w-[260px]">
                              {selectedReason && (
                                <div
                                  className="mb-1 inline-block px-2 py-0.5 rounded text-xs font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/20"
                                  title={`Discrepancy / Rejection Reason: ${selectedReason}`}
                                >
                                  {selectedReason}
                                </div>
                              )}
                              <div className="truncate text-xs font-medium" title={po.grnDnSummary}>
                                {po.grnDnSummary || (selectedReason ? '' : 'Discrepancy noted during inward')}
                              </div>
                              <div className="mt-0.5">
                                <span className="inline-block px-2 py-0.5 rounded text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                  DN Price Deducted
                                </span>
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveTab('PAYMENTS');
                                    setSearchQuery(po.poNumber);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600/20 text-xs font-semibold cursor-pointer border border-emerald-500/20"
                                >
                                  View Payment &rarr;
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (matchingDn) {
                                      setEditingDn(matchingDn);
                                      setPrefillDnFromPo(null);
                                    } else {
                                      setEditingDn(null);
                                      setPrefillDnFromPo(po);
                                    }
                                    setIsDnModalOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {matchingDn ? 'Edit DN' : '+ DN Report'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={currentPage}
                  totalItems={grnDnList.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={setCurrentPage}
                  darkMode={darkMode}
                  itemLabel="discrepancy items"
                />
              </>
            )}
            </div>
          </div>
        )}

        {/* TAB 4B: INSTAMART POC TEAM DIRECTORY (CONTACT NUMBERS & EMAIL IDS) */}
        {activeTab === 'POC_DIRECTORY' && (
          <div
            className={`rounded-lg border overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800'
                : isGrey
                ? 'bg-zinc-100 border-zinc-300'
                : 'bg-white border-slate-200'
            }`}
          >
            {filteredPocList.length === 0 ? (
              <div className="p-10 sm:p-12 text-center space-y-3">
                <div className="text-sm font-semibold">
                  No Instamart POC Team Contacts Added Yet
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Add Instamart Facility / Warehouse POC names, mobile numbers, and official email IDs so all teams can reach them and auto-fill POC details in DN Notes.
                </p>
                {(isAdmin || isBackoffice || canUserEditPo || canUserManageLogistics) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPoc(null);
                      setPocForm({
                        facilityName: '',
                        pocName: '',
                        designation: 'Warehouse / Facility POC',
                        contactNumber: '',
                        emailId: '',
                        cityOrHub: '',
                      });
                      setIsPocModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Add First Instamart POC Contact</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[13px]">
                    <thead>
                      <tr
                        className={`border-b font-semibold ${
                          darkMode
                            ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Facility / Warehouse Name</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">City / Hub</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">POC Name</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Role / Designation</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Contact Number</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Official Email ID</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap">Updated By</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredPocList
                        .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                        .map((poc) => (
                      <tr
                        key={poc.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-1.5 px-2.5 font-bold text-orange-600 dark:text-orange-400 whitespace-nowrap">
                          {poc.facilityName}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">
                          {poc.cityOrHub || '-'}
                        </td>
                        <td className="py-1.5 px-2.5 font-semibold whitespace-nowrap">
                          {poc.pocName}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-500">
                          {poc.designation || 'Warehouse POC'}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono font-semibold whitespace-nowrap">
                          {(() => {
                            const digits = (poc.contactNumber || '').replace(/\D/g, '');
                            const waNumber =
                              digits.length === 10
                                ? `91${digits}`
                                : digits.length === 11 && digits.startsWith('0')
                                ? `91${digits.slice(1)}`
                                : digits;
                            return (
                              <a
                                href={waNumber ? `https://wa.me/${waNumber}` : '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open in WhatsApp"
                                className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 hover:underline"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>{poc.contactNumber}</span>
                              </a>
                            );
                          })()}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                          {poc.emailId ? (
                            <a
                              href={`mailto:${poc.emailId}`}
                              className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>{poc.emailId}</span>
                            </a>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-500">
                          {poc.updatedByName}
                        </td>
                        <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                          {(isAdmin || isBackoffice || canUserEditPo || canUserManageLogistics) && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPoc(poc);
                                  setPocForm({
                                    facilityName: poc.facilityName,
                                    pocName: poc.pocName,
                                    designation: poc.designation || 'Warehouse / Facility POC',
                                    contactNumber: poc.contactNumber,
                                    emailId: poc.emailId || '',
                                    cityOrHub: poc.cityOrHub || '',
                                  });
                                  setIsPocModalOpen(true);
                                }}
                                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              {(isAdmin || isBackoffice) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeletePocContact(poc)}
                                  className="p-1.5 rounded border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                  title="Delete POC Contact"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={currentPage}
                totalItems={filteredPocList.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                darkMode={darkMode}
                itemLabel="POC contacts"
              />
            </>
          )}
        </div>
      )}

        {/* TAB 5: ADMIN MASTER CONTROLLER FOR ALL BACKOFFICE & ALL STAFF + AUDIT LOG */}
        {activeTab === 'ADMIN_AUDIT' && (
          <div className="space-y-6">
            {/* Password Security & Status Banner */}
            {adminPasswordNotice && (
              <div
                className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                  adminPasswordNotice.type === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                }`}
              >
                <span>{adminPasswordNotice.message}</span>
                <button
                  type="button"
                  onClick={() => setAdminPasswordNotice(null)}
                  className="text-xs font-bold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Admin Master Controller Panel */}
            <div
              className={`rounded-lg border overflow-hidden ${
                darkMode
                  ? 'bg-slate-900 border-slate-800'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <KeyRound className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <span>
                  Set &amp; view initial passwords when adding a new employee. Existing passwords are encrypted by Firebase Auth—use Reset Password to send a secure update link anytime.
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr
                      className={`border-b font-semibold ${
                        darkMode
                          ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <th className="py-1.5 px-2.5 whitespace-nowrap">Staff Name & Email</th>
                      <th className="py-1.5 px-2.5 whitespace-nowrap">Employee ID</th>
                      <th className="py-1.5 px-2.5 whitespace-nowrap">Department Role (Admin Switch)</th>
                      <th className="py-1.5 px-2.5 whitespace-nowrap">Portal Access Status</th>
                      <th className="py-1.5 px-2.5">
                        Live Module & Backoffice Permissions (Click Badge to Toggle ON / OFF)
                      </th>
                      <th className="py-1.5 px-2.5 text-right whitespace-nowrap">
                        Admin Staff Controller
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {employeesList.map((emp) => {
                      const empPerms = {
                        ...getDefaultPermissionsForRole(emp.role),
                        ...(emp.permissions || {}),
                      };
                      const permButtons: {
                        key: keyof NonNullable<EmployeeProfile['permissions']>;
                        label: string;
                      }[] = [
                        { key: 'canEditPo', label: 'PO & In-Transit' },
                        { key: 'canManageCatalog', label: 'SKU Master (Add/Del)' },
                        { key: 'canManageLogistics', label: 'Logistics & Delivery' },
                        { key: 'canVerifyPrint', label: 'Print Verify' },
                        { key: 'canManageGrn', label: 'GRN Inward' },
                        { key: 'canManageDn', label: 'DN Notes' },
                      ];

                      return (
                        <tr
                          key={emp.uid}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="font-bold">{emp.employeeName}</div>
                            <div className="font-mono text-xs text-slate-500">
                              {emp.email || 'No email'}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono font-semibold text-orange-600 dark:text-orange-400 whitespace-nowrap">
                            {emp.employeeId}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {isAdmin ? (
                              <select
                                value={emp.role}
                                onChange={(e) =>
                                  handleQuickChangeEmployeeRole(
                                    emp,
                                    e.target.value as TeamRole
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold uppercase cursor-pointer ${
                                  darkMode
                                    ? 'bg-slate-800 border-slate-700 text-slate-100'
                                    : 'bg-white border-slate-300 text-slate-900'
                                }`}
                              >
                                <option value="admin">ADMIN</option>
                                <option value="backoffice">BACKOFFICE</option>
                                <option value="logistics">LOGISTICS</option>
                                <option value="print">PRINT TEAM</option>
                                <option value="warehouse">WAREHOUSE / GRN</option>
                              </select>
                            ) : (
                              <span className="uppercase font-mono text-xs font-bold">
                                {emp.role}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {isAdmin ? (
                              <button
                                type="button"
                                onClick={() => handleQuickToggleEmployeeStatus(emp)}
                                className={`px-2.5 py-1 rounded-md font-bold text-xs inline-flex items-center gap-1 cursor-pointer ${
                                  emp.accessStatus === 'RESTRICTED'
                                    ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30'
                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                                }`}
                                title="Click to toggle Approved / Restricted"
                              >
                                {emp.accessStatus === 'RESTRICTED' ? (
                                  <>
                                    <Lock className="w-3 h-3" />
                                    <span>RESTRICTED (Click to Approve)</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>APPROVED (Active)</span>
                                  </>
                                )}
                              </button>
                            ) : emp.accessStatus === 'RESTRICTED' ? (
                              <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-400 font-bold text-xs">
                                RESTRICTED
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                                APPROVED
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 min-w-[340px]">
                            <div className="flex flex-wrap gap-1.5">
                              {permButtons.map((pb) => {
                                const active = Boolean(empPerms[pb.key]);
                                return (
                                  <button
                                    key={pb.key}
                                    type="button"
                                    disabled={!isAdmin}
                                    onClick={() =>
                                      handleQuickToggleEmployeePerm(emp, pb.key)
                                    }
                                    className={`px-2 py-1 rounded-md text-xs font-semibold border transition-all flex items-center gap-1 ${
                                      isAdmin ? 'cursor-pointer' : 'cursor-default'
                                    } ${
                                      active
                                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/50 text-slate-400 line-through'
                                    }`}
                                    title={
                                      isAdmin
                                        ? `Click to turn ${active ? 'OFF' : 'ON'} ${pb.label}`
                                        : pb.label
                                    }
                                  >
                                    <span>{pb.label}:</span>
                                    <span className="font-bold">
                                      {active ? 'ON' : 'OFF'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                            {isAdmin ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSetAllEmployeePerms(emp, true)}
                                  className="px-2 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 cursor-pointer"
                                  title="Grant all module permissions to this employee"
                                >
                                  Grant All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetAllEmployeePerms(emp, false)}
                                  className="px-2 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-semibold hover:bg-amber-500/20 cursor-pointer"
                                  title="Revoke all module permissions from this employee"
                                >
                                  Revoke All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingEmployee(emp);
                                    setIsEmployeeModalOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg border border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Full Edit</span>
                                </button>
                                {emp.email && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSendEmployeePasswordReset(emp.email || '', emp.employeeName).catch(
                                        (err: any) =>
                                          setAdminPasswordNotice({
                                            type: 'error',
                                            message: err?.message || 'Failed to send reset link.',
                                          })
                                      );
                                    }}
                                    className="px-2 py-1 rounded border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-blue-500/20"
                                    title={`Send password reset link to ${emp.email}`}
                                  >
                                    <KeyRound className="w-3 h-3" />
                                    <span>Reset Password</span>
                                  </button>
                                )}
                                {emp.uid !== firebaseUser.uid && (
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteEmployee(emp)}
                                    className="p-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
                                    title="Delete Employee"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-xs">Admin Only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Activity & Audit Log Table */}
            <div
              className={`rounded-lg border overflow-hidden ${
                darkMode
                  ? 'bg-slate-900 border-slate-800'
                  : isGrey
                  ? 'bg-zinc-100 border-zinc-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold">
                    05. Admin Employee Activity & Data Entry Audit Trail ({filteredLogs.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Every time any Backoffice, Warehouse, Logistics, Print, or Admin employee creates or updates a PO, In-Transit status, GRN, POC Contact, or DN record, their Employee Name and Employee ID are displayed here.
                  </p>
                </div>
                {isAdmin && filteredLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={requestClearAuditLogs}
                    className="px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All Audit Trail Data</span>
                  </button>
                )}
              </div>

              {filteredLogs.length === 0 ? (
                <div className="p-10 sm:p-12 text-center space-y-2">
                  <div className="text-sm font-semibold">No Employee Activity Recorded Yet</div>
                  <p className="text-xs text-slate-500">
                    All PO and DN entries and updates will appear here with the acting employee's Name and Employee ID.
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead>
                        <tr
                          className={`border-b font-semibold ${
                            darkMode
                              ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Employee Name</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Employee ID</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Team Role</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Module</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Action</th>
                          <th className="py-1.5 px-2.5 whitespace-nowrap">Reference (PO / DN)</th>
                          <th className="py-1.5 px-2.5">Audit Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {filteredLogs
                          .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
                          .map((log) => (
                            <tr
                              key={log.id}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                            >
                              <td className="py-1.5 px-2.5 font-bold whitespace-nowrap">
                                {log.employeeName}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono font-semibold text-orange-600 dark:text-orange-400 whitespace-nowrap">
                                {log.employeeId}
                              </td>
                              <td className="py-1.5 px-2.5 uppercase font-mono text-xs whitespace-nowrap">
                                {log.employeeRole}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono text-xs whitespace-nowrap">
                                {log.module}
                              </td>
                              <td className="py-1.5 px-2.5 font-semibold whitespace-nowrap">
                                {log.action}
                              </td>
                              <td className="py-1.5 px-2.5 font-mono whitespace-nowrap">
                                {log.referenceNo}
                              </td>
                              <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                                {log.details}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={currentPage}
                    totalItems={filteredLogs.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setCurrentPage}
                    darkMode={darkMode}
                    itemLabel="audit records"
                  />
                </>
              )}
            </div>
          </div>
        )}
      </main>
      </div>

      {/* POC Contact Add / Edit Modal */}
      {isPocModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div
            className={`w-full max-w-lg rounded-lg border shadow-lg overflow-hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold">
                  {editingPoc
                    ? `Edit Instamart POC: ${editingPoc.pocName}`
                    : 'Add Instamart Facility POC Contact'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Save Facility Name, POC Name, Contact Number, and Email ID for the Instamart POC Team directory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPocModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSavePocContact} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold mb-1">
                    Facility / Warehouse Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={pocForm.facilityName}
                    onChange={(e) =>
                      setPocForm((prev) => ({ ...prev, facilityName: e.target.value }))
                    }
                    placeholder="e.g. BLR-IM-HUB-04"
                    className={`w-full px-3 py-2 rounded-lg border ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">City / Region Hub</label>
                  <input
                    type="text"
                    value={pocForm.cityOrHub}
                    onChange={(e) =>
                      setPocForm((prev) => ({ ...prev, cityOrHub: e.target.value }))
                    }
                    placeholder="e.g. Bangalore / Kolkata / Mumbai"
                    className={`w-full px-3 py-2 rounded-lg border ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold mb-1">POC Full Name *</label>
                  <input
                    type="text"
                    required
                    value={pocForm.pocName}
                    onChange={(e) =>
                      setPocForm((prev) => ({ ...prev, pocName: e.target.value }))
                    }
                    placeholder="e.g. Rahul Sharma"
                    className={`w-full px-3 py-2 rounded-lg border ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Role / Designation</label>
                  <input
                    type="text"
                    value={pocForm.designation}
                    onChange={(e) =>
                      setPocForm((prev) => ({ ...prev, designation: e.target.value }))
                    }
                    placeholder="e.g. Inward / GRN Lead"
                    className={`w-full px-3 py-2 rounded-lg border ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold mb-1">Contact Number *</label>
                  <input
                    type="text"
                    required
                    value={pocForm.contactNumber}
                    onChange={(e) =>
                      setPocForm((prev) => ({ ...prev, contactNumber: e.target.value }))
                    }
                    placeholder="e.g. +91 9876543210"
                    className={`w-full px-3 py-2 rounded-lg border font-mono ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Official Email ID *</label>
                  <input
                    type="email"
                    required
                    value={pocForm.emailId}
                    onChange={(e) =>
                      setPocForm((prev) => ({ ...prev, emailId: e.target.value }))
                    }
                    placeholder="e.g. poc.blr04@swiggy.in"
                    className={`w-full px-3 py-2 rounded-lg border font-mono ${
                      darkMode
                        ? 'bg-slate-800 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsPocModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-semibold cursor-pointer"
                >
                  {editingPoc ? 'Update POC Contact' : 'Save POC Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modals */}
      <PoFormModal
        isOpen={isPoModalOpen}
        onClose={() => setIsPoModalOpen(false)}
        onSave={handleSavePo}
        initialPo={editingPo}
        darkMode={darkMode}
        userRole={employeeProfile.role}
        catalogItems={catalogItems}
        existingPos={purchaseOrders}
      />

      <DnFormModal
        isOpen={isDnModalOpen}
        onClose={() => setIsDnModalOpen(false)}
        onSave={handleSaveDn}
        initialDn={editingDn}
        prefillFromPo={prefillDnFromPo}
        purchaseOrders={purchaseOrders}
        pocContacts={pocContacts}
        darkMode={darkMode}
      />

      <GrnUpdateModal
        isOpen={isGrnModalOpen}
        onClose={() => setIsGrnModalOpen(false)}
        po={grnTargetPo}
        mode={grnModalMode}
        initialDnNumber={
          grnTargetPo
            ? grnTargetPo.dnNumber ||
              dnRecords.find(
                (d) =>
                  d.parentPoDetails.toLowerCase().includes(grnTargetPo.poNumber.toLowerCase()) ||
                  (grnTargetPo.grnNumber &&
                    d.dnNumber.toLowerCase().includes(grnTargetPo.grnNumber.toLowerCase()))
              )?.dnNumber
            : undefined
        }
        onConfirm={handleConfirmGrnUpdate}
        onOpenDnTrackerWithPo={(po) => {
          setEditingDn(null);
          setPrefillDnFromPo(po);
          setIsDnModalOpen(true);
        }}
        darkMode={darkMode}
      />

      <EmployeeModal
        isOpen={isEmployeeModalOpen}
        onClose={() => setIsEmployeeModalOpen(false)}
        onSave={handleSaveEmployee}
        onSendPasswordReset={handleSendEmployeePasswordReset}
        initialEmployee={editingEmployee}
        themeMode={themeMode}
      />

      <ProductCatalogModal
        isOpen={isCatalogModalOpen}
        onClose={() => setIsCatalogModalOpen(false)}
        catalogItems={catalogItems}
        canManageCatalog={canManageCatalog}
        onAddCatalogItem={handleAddCatalogItem}
        onDeleteCatalogItem={handleDeleteCatalogItem}
        themeMode={themeMode}
      />

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
        darkMode={darkMode}
      />

      {/* Ops Notification Center Dropdown / Modal */}
      <NotificationCenter
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        notifications={visibleNotifications}
        onSelectPo={handleSelectPoFromNotification}
        onOpenPaymentPo={(poNumber) => {
          setActiveTab('PAYMENTS');
          setSearchQuery(poNumber);
        }}
        onDismissNotification={handleDismissNotification}
        onDismissAll={handleDismissAllNotifications}
        darkMode={darkMode}
        isGrey={isGrey}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        hasBrowserNotificationPermission={hasBrowserNotificationPermission}
        onRequestBrowserNotification={handleRequestBrowserNotification}
      />

      {/* RTO Reverse Logistics Modal */}
      <RtoModal
        isOpen={isRtoModalOpen}
        onClose={() => {
          setIsRtoModalOpen(false);
          setRtoTargetPo(null);
        }}
        onSave={handleSaveRtoDetails}
        po={rtoTargetPo}
        form={rtoForm}
        onChange={(updates) => setRtoForm((prev) => ({ ...prev, ...updates }))}
        darkMode={darkMode}
        isGrey={isGrey}
      />

      {/* Global Interactive PO Details Dialog (PO details, items, product name, date) */}
      <PoDetailsModal
        isOpen={Boolean(selectedPoForDetails)}
        onClose={() => setSelectedPoForDetails(null)}
        po={selectedPoForDetails}
        onEditPo={(po) => {
          setSelectedPoForDetails(null);
          setEditingPo(po);
          setIsPoModalOpen(true);
        }}
        onPreviewPoCopy={(po) => setPreviewPoCopy(po)}
        darkMode={darkMode}
        canEdit={canUserEditPo || canUserManageWarehouse}
      />

      {/* Safe inline preview & print modal for uploaded PO copies */}
      <PoCopyPreviewModal
        isOpen={Boolean(previewPoCopy)}
        po={previewPoCopy}
        onClose={() => setPreviewPoCopy(null)}
        darkMode={darkMode}
      />

      {/* Dedicated Mobile Bottom Navigation Menu with New PO, Logistics, Printing, GRN, RTO */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onNewPo={() => {
          setEditingPo(null);
          setIsPoModalOpen(true);
          setActiveTab('PO_ENTRY');
        }}
        purchaseOrders={purchaseOrders}
        rtoCount={rtoList.length}
        grnCount={grnList.length}
        archiveCount={archiveBaseList.length}
        logisticsAlertCount={logisticsTodaySignalPos.length}
        darkMode={darkMode}
        isGrey={isGrey}
        isDrawerOpen={isMobileDrawerOpen}
        onToggleDrawer={setIsMobileDrawerOpen}
      />

      {/* Floating Install Prompt Banner for Mobile & Computer Users */}
      <FloatingInstallBanner darkMode={darkMode} />
    </div>
  );
}
