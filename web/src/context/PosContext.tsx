import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { PinConfirmModal } from "../components/PinConfirmModal";
import {
  DEMO_ATTENDANCES,
  DEMO_CATEGORIES,
  DEMO_CUSTOMERS,
  DEMO_EMPLOYEES,
  DEMO_OUTLETS,
  DEMO_PRODUCTS,
  DEMO_PROMOS,
  DEMO_STOCK_MOVEMENTS,
  DEMO_TRANSACTIONS,
  DEMO_VOID_REQUESTS,
} from "../data/demoData";
import {
  getAndroidDeviceInfo,
  setKeepScreenOn,
  type AndroidDeviceInfo,
} from "../services/androidBridge";
import {
  applyBrandTheme,
  applyCleanWebUpdate,
  checkGitHubUpdates,
  DEFAULT_BRAND_CONFIG,
  fetchGitHubBrandConfig,
  type UpdateCheckResult,
} from "../services/githubSync";
import { idbDelete, idbGet, idbSet } from "../services/storage";
import {
  getEffectiveIntegrations,
  getSupabaseClient,
  invokeEdgeFunction,
  isSupabaseConfigured,
} from "../services/supabaseClient";
import type {
  AttendanceRecord,
  AttendanceUnlockRequest,
  BrandConfig,
  CartItem,
  Category,
  Customer,
  DailyClosing,
  Employee,
  HoldOrder,
  ManualBonusKind,
  ManualBonusRecord,
  MidtransChargeData,
  Outlet,
  PaymentEntry,
  PaymentMethod,
  PricingMode,
  Product,
  Promo,
  RuntimeIntegrations,
  StockMovement,
  Transaction,
  VoidRequest,
} from "../types/pos";
import {
  DEFAULT_TRANSACTION_BONUS_PERCENT,
  getLocalMonthKey,
  getLocalMonthRangeIso,
  resolveEmployeeBonusPercent,
} from "../utils/bonusPolicy";
import {
  DEFAULT_ATTENDANCE_RADIUS_METERS,
  DEFAULT_OFFICE_LOC,
  getLocalDateKey,
  getMissedAttendanceLock,
  getTransactionGateStatus,
  normalizeEmployeeKey,
  validateAttendanceLocation,
  type TransactionGateResult,
} from "../utils/attendancePolicy";
import {
  buildCartLine,
  calculateBaseStockDeduction,
  calculateCartTotals,
  computeNegotiatedCheckoutAmounts,
  findProductByBarcode,
  generateInvoiceNo,
  generateUuid,
  normalizeCartForPricingMode,
} from "../utils/pricing";
import {
  aggregateRestoredStockByProduct,
  applyCustomerRollback,
  applyStockRestoreForDeletedTx,
  shouldRestoreStockOnDelete,
} from "../utils/transactionRollback";
import { DEFAULT_ACTION_PIN, isAdminRole } from "../utils/roles";
import {
  getTransactionSyncWindow,
  resolveSyncSections,
  type LiveSyncSection,
} from "../utils/syncScope";

export interface ToastNotice {
  id: string;
  tone: "info" | "success" | "warning" | "danger";
  message: string;
}

interface PosContextValue {
  brand: BrandConfig;
  deviceInfo: AndroidDeviceInfo;
  updateState: UpdateCheckResult;
  refreshGitHubConfig: () => Promise<void>;
  applyWebOtaUpdate: () => Promise<void>;

  isOnline: boolean;
  isBootstrapping: boolean;
  isDemoMode: boolean;
  cloudSessionActive: boolean;
  supabaseConnected: boolean;
  integrations: RuntimeIntegrations;
  saveIntegrations: (next: Partial<RuntimeIntegrations>) => void;

  outlets: Outlet[];
  activeOutlet: Outlet;
  setActiveOutletId: (id: string) => void;
  updateOutlet: (patch: Partial<Outlet>) => Promise<void>;

  employees: Employee[];
  currentUser: Employee | null;
  loginWithPin: (pin: string) => boolean;
  loginWithSupabaseEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerOwnerSupabase: (
    email: string,
    password: string,
    fullName: string,
    outletName: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  loginDemoUser: (role?: Employee["role"]) => void;
  lockOperatorScreen: () => void;
  logout: () => Promise<void>;
  saveEmployee: (emp: Omit<Employee, "id"> & { id?: string }) => Promise<void>;
  createStaffAccount: (input: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    role: Employee["role"];
    pinCode: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  categories: Category[];
  products: Product[];
  saveProduct: (prod: Omit<Product, "id"> & { id?: string }) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  addBarcodeToCart: (barcode: string) => { ok: boolean; message: string };

  cart: CartItem[];
  selectedCustomerId: string | null;
  setSelectedCustomerId: (id: string | null) => void;
  selectedPromoId: string | null;
  setSelectedPromoId: (id: string | null) => void;
  manualDiscountIdr: number;
  setManualDiscountIdr: (val: number) => void;
  cartTotals: ReturnType<typeof calculateCartTotals>;
  addToCart: (product: Product, unitId?: string | "base", qty?: number) => void;
  updateCartItem: (
    lineId: string,
    patch: { qty?: number; unitId?: string | "base"; customUnitPriceIdr?: number | null; discountIdr?: number },
  ) => void;
  removeCartItem: (lineId: string) => void;
  clearCart: () => void;

  holdOrders: HoldOrder[];
  holdCurrentCart: (label?: string) => void;
  resumeHoldOrder: (holdId: string) => void;

  transactions: Transaction[];
  offlineQueueCount: number;
  syncOfflineQueue: () => Promise<number>;
  checkoutCart: (input: {
    paymentMethod: PaymentMethod;
    payments: PaymentEntry[];
    notes?: string;
    midtransType?: "qris" | "snap";
    negotiatedSubtotalIdr?: number;
  }) => Promise<{
    ok: boolean;
    transaction?: Transaction;
    midtransData?: MidtransChargeData;
    error?: string;
  }>;
  simulateMidtransSettled: (transactionId: string) => void;
  /** Buat ulang / ambil QRIS Midtrans untuk transaksi yang masih "Menunggu Bayar". */
  regenerateMidtransPayment: (transactionId: string) => Promise<{
    ok: boolean;
    transaction?: Transaction;
    midtransData?: MidtransChargeData;
    error?: string;
  }>;

  voidRequests: VoidRequest[];
  requestVoidOrRefund: (
    transactionId: string,
    requestType: "void" | "refund",
    reason: string,
  ) => Promise<{ ok: boolean; message: string }>;
  localApproveVoid: (voidId: string, approve: boolean) => Promise<void>;
  deleteTransaction: (
    transactionId: string,
  ) => Promise<{ ok: boolean; message: string; stockRestored?: boolean }>;

  stockMovements: StockMovement[];
  recordStockOpname: (productId: string, physicalQty: number, note: string) => Promise<void>;
  recordSupplierPurchase: (input: {
    supplierName: string;
    invoiceNo: string;
    productId: string;
    unitName: string;
    conversionQty: number;
    qty: number;
    unitCostIdr: number;
    note: string;
  }) => Promise<void>;

  customers: Customer[];
  promos: Promo[];
  saveCustomer: (c: Omit<Customer, "id" | "outletId" | "points" | "totalSpentIdr"> & { id?: string }) => void;
  savePromo: (p: Omit<Promo, "id" | "outletId"> & { id?: string }) => void;

  attendances: AttendanceRecord[];
  attendanceUnlockRequests: AttendanceUnlockRequest[];
  dailyClosings: DailyClosing[];
  transactionGate: TransactionGateResult;
  clockAttendance: (input: {
    clockType: "in" | "out";
    photoDataUrl?: string;
    latitude?: number;
    longitude?: number;
    locationLabel: string;
    note: string;
  }) => Promise<{ ok: boolean; message: string; distanceMeters?: number | null }>;
  adminSaveManualAttendance: (input: {
    id?: string;
    employeeId: string;
    dateKey: string;
    timeStr: string;
    clockType?: "in" | "out";
    note?: string;
  }) => Promise<void>;
  adminDeleteAttendance: (attendanceId: string) => Promise<void>;
  requestAttendanceUnlock: (reason: string) => Promise<{ ok: boolean; message: string }>;
  reviewAttendanceUnlock: (requestId: string, decision: "approved" | "rejected") => Promise<void>;
  deleteAttendanceUnlock: (requestId: string) => Promise<void>;
  closeTransactionsToday: (input: {
    scope: "global" | "user";
    targetEmployeeId?: string;
    note?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  cancelClosingToday: (input: { closingId: string; targetEmployee?: Employee | null }) => Promise<void>;

  manualBonuses: ManualBonusRecord[];
  monthlyBonusData: {
    monthKey: string;
    transactions: Transaction[];
    attendances: AttendanceRecord[];
    loading: boolean;
  };
  loadMonthlyEmployeeData: (monthKey: string) => Promise<void>;
  saveManualBonus: (input: {
    id?: string;
    employeeId?: string;
    employeeName: string;
    employeeEmail?: string;
    kind: ManualBonusKind;
    amountIdr: number;
    note: string;
    dateKey?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  deleteManualBonus: (bonusId: string) => Promise<void>;

  keepScreenOn: boolean;
  toggleKeepScreenOn: (enabled: boolean) => void;
  sendTestNotification: () => Promise<{ ok: boolean; message: string }>;
  confirmActionPin: (actionLabel: string) => Promise<boolean>;

  toasts: ToastNotice[];
  notify: (tone: ToastNotice["tone"], message: string) => void;
  dismissToast: (id: string) => void;
}

const PosContext = createContext<PosContextValue | null>(null);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveValidProfileUuid(candidateId: string | undefined, employees: Employee[]): string | null {
  if (!candidateId || !UUID_REGEX.test(candidateId)) return null;
  return employees.some((e) => e.id === candidateId) ? candidateId : null;
}

function mapOutletRow(
  o: Record<string, unknown>,
  fallbackPricingMode: PricingMode = "negotiable",
  fallbackActionPin: string = DEFAULT_ACTION_PIN,
  fallbackBonusPercent: number = DEFAULT_TRANSACTION_BONUS_PERCENT,
): Outlet {
  const rawMode = o.pricing_mode;
  const pricingMode: PricingMode =
    rawMode === "fixed" || rawMode === "negotiable" ? rawMode : fallbackPricingMode;
  const rawPin = typeof o.action_pin === "string" ? o.action_pin.trim() : "";
  const latNum = Number(o.office_lat);
  const lngNum = Number(o.office_lng);
  const radiusNum = Number(o.attendance_radius_m);
  const bonusPctNum = Number(o.transaction_bonus_percent);
  return {
    id: String(o.id),
    name: String(o.name || "Toko Utama"),
    code: String(o.code || "OUTLET-01"),
    address: String(o.address || ""),
    phone: String(o.phone || ""),
    city: String(o.city || ""),
    taxRateBps: Number(o.tax_rate_bps || 0),
    receiptHeader: String(o.receipt_header || ""),
    receiptFooter: String(o.receipt_footer || ""),
    telegramChatId: String(o.telegram_chat_id || ""),
    pricingMode,
    actionPin: rawPin || fallbackActionPin || DEFAULT_ACTION_PIN,
    officeLat: Number.isFinite(latNum) && o.office_lat !== null && o.office_lat !== undefined ? latNum : DEFAULT_OFFICE_LOC.lat,
    officeLng: Number.isFinite(lngNum) && o.office_lng !== null && o.office_lng !== undefined ? lngNum : DEFAULT_OFFICE_LOC.lng,
    attendanceRadiusM:
      Number.isFinite(radiusNum) && radiusNum > 0
        ? radiusNum
        : DEFAULT_ATTENDANCE_RADIUS_METERS,
    transactionBonusPercent:
      Number.isFinite(bonusPctNum) &&
      o.transaction_bonus_percent !== null &&
      o.transaction_bonus_percent !== undefined &&
      bonusPctNum >= 0
        ? bonusPctNum
        : fallbackBonusPercent,
  };
}

export function PosProvider({ children }: { children: React.ReactNode }) {
  const [brand, setBrand] = useState<BrandConfig>(DEFAULT_BRAND_CONFIG);
  const [deviceInfo, setDeviceInfo] = useState<AndroidDeviceInfo>(() => getAndroidDeviceInfo());
  const [updateState, setUpdateState] = useState<UpdateCheckResult>({
    manifest: null,
    hasWebUpdate: false,
    hasApkUpdate: false,
    forceApkUpdate: false,
  });

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [runtimeOverrides, setRuntimeOverrides] = useState<Partial<RuntimeIntegrations>>({});
  const integrations = useMemo(() => getEffectiveIntegrations(runtimeOverrides), [runtimeOverrides]);
  const supabase = useMemo(() => getSupabaseClient(integrations), [integrations]);
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null);

  const [outlets, setOutlets] = useState<Outlet[]>(DEMO_OUTLETS);
  const [activeOutletId, setActiveOutletId] = useState<string>(DEMO_OUTLETS[0].id);
  const outletPricingModesRef = useRef<Record<string, PricingMode>>({});
  const outletActionPinsRef = useRef<Record<string, string>>({});
  const outletBonusPercentsRef = useRef<Record<string, number>>({});
  const activeOutlet = useMemo(
    () => outlets.find((o) => o.id === activeOutletId) || outlets[0],
    [outlets, activeOutletId],
  );

  const [employees, setEmployees] = useState<Employee[]>(DEMO_EMPLOYEES);
  const [currentUser, setCurrentUser] = useState<Employee | null>(null);
  const currentUserRoleRef = useRef<Employee["role"] | undefined>(undefined);
  currentUserRoleRef.current = currentUser?.role;
  const [categories, setCategories] = useState<Category[]>(DEMO_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(DEMO_PRODUCTS);
  const [customers, setCustomers] = useState<Customer[]>(DEMO_CUSTOMERS);
  const [promos, setPromos] = useState<Promo[]>(DEMO_PROMOS);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedPromoId, setSelectedPromoId] = useState<string | null>(null);
  const [manualDiscountIdr, setManualDiscountIdr] = useState<number>(0);
  const [holdOrders, setHoldOrders] = useState<HoldOrder[]>([]);

  const [transactions, setTransactions] = useState<Transaction[]>(DEMO_TRANSACTIONS);
  const [offlineQueue, setOfflineQueue] = useState<Transaction[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(DEMO_STOCK_MOVEMENTS);
  const [attendances, setAttendances] = useState<AttendanceRecord[]>(DEMO_ATTENDANCES);
  const [attendanceUnlockRequests, setAttendanceUnlockRequests] = useState<
    AttendanceUnlockRequest[]
  >([]);
  const [dailyClosings, setDailyClosings] = useState<DailyClosing[]>([]);
  const [manualBonuses, setManualBonuses] = useState<ManualBonusRecord[]>([]);
  const [monthlyBonusData, setMonthlyBonusData] = useState<{
    monthKey: string;
    transactions: Transaction[];
    attendances: AttendanceRecord[];
    loading: boolean;
  }>({
    monthKey: getLocalMonthKey(),
    transactions: [],
    attendances: [],
    loading: false,
  });
  const [voidRequests, setVoidRequests] = useState<VoidRequest[]>(DEMO_VOID_REQUESTS);
  const [keepScreenOnState, setKeepScreenOnState] = useState<boolean>(true);
  const lastOperatorIdRef = useRef<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const hydratedRef = useRef(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [pinPrompt, setPinPrompt] = useState<{
    actionLabel: string;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const pinPromptRef = useRef<typeof pinPrompt>(null);
  pinPromptRef.current = pinPrompt;

  const confirmActionPin = useCallback((actionLabel: string) => {
    if (pinPromptRef.current) {
      pinPromptRef.current.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      setPinPrompt({ actionLabel, resolve });
    });
  }, []);

  const notify = useCallback((tone: ToastNotice["tone"], message: string) => {
    const id = generateUuid();
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshGitHubConfig = useCallback(async () => {
    const info = getAndroidDeviceInfo();
    setDeviceInfo(info);
    const [b, upd] = await Promise.all([
      fetchGitHubBrandConfig(),
      checkGitHubUpdates(info.versionCode),
    ]);
    setBrand(b);
    applyBrandTheme(b);
    setUpdateState(upd);
  }, []);

  // Hydrate persisted offline state from IndexedDB
  useEffect(() => {
    let alive = true;
    (async () => {
      const [
        savedOverrides,
        savedUser,
        savedProducts,
        savedTxs,
        savedQueue,
        savedCart,
        savedHolds,
        savedStockMovs,
        savedCustomers,
        savedPromos,
        savedVoids,
        savedAttendances,
        savedUnlockRequests,
        savedClosings,
        savedManualBonuses,
        savedEmployees,
        savedOutletModes,
        savedOutletPins,
        savedOutletBonusPercents,
      ] = await Promise.all([
        idbGet<Partial<RuntimeIntegrations>>("integrations", {}),
        idbGet<Employee | null>("currentUser", null),
        idbGet<Product[]>("products", DEMO_PRODUCTS),
        idbGet<Transaction[]>("transactions", DEMO_TRANSACTIONS),
        idbGet<Transaction[]>("offlineQueue", []),
        idbGet<CartItem[]>("cart", []),
        idbGet<HoldOrder[]>("holdOrders", []),
        idbGet<StockMovement[]>("stockMovements", DEMO_STOCK_MOVEMENTS),
        idbGet<Customer[]>("customers", DEMO_CUSTOMERS),
        idbGet<Promo[]>("promos", DEMO_PROMOS),
        idbGet<VoidRequest[]>("voidRequests", DEMO_VOID_REQUESTS),
        idbGet<AttendanceRecord[]>("attendances", DEMO_ATTENDANCES),
        idbGet<AttendanceUnlockRequest[]>("attendanceUnlockRequests", []),
        idbGet<DailyClosing[]>("dailyClosings", []),
        idbGet<ManualBonusRecord[]>("manualBonuses", []),
        idbGet<Employee[]>("employees", DEMO_EMPLOYEES),
        idbGet<Record<string, PricingMode>>("outletPricingModes", {}),
        idbGet<Record<string, string>>("outletActionPins", {}),
        idbGet<Record<string, number>>("outletTransactionBonusPercents", {}),
      ]);
      // Hapus sisa data Shift & Kas lama di IndexedDB/localStorage perangkat
      void Promise.all([
        idbDelete("activeShift"),
        idbDelete("shiftHistory"),
        idbDelete("cashMovements"),
      ]);
      if (!alive) return;
      outletPricingModesRef.current = savedOutletModes;
      outletActionPinsRef.current = savedOutletPins;
      outletBonusPercentsRef.current = savedOutletBonusPercents;
      setOutlets((prev) =>
        prev.map((o) => ({
          ...o,
          pricingMode: savedOutletModes[o.id] || o.pricingMode,
          actionPin: savedOutletPins[o.id] || o.actionPin,
          transactionBonusPercent:
            savedOutletBonusPercents[o.id] ?? o.transactionBonusPercent,
        })),
      );
      setRuntimeOverrides(savedOverrides);
      if (savedUser) lastOperatorIdRef.current = savedUser.id;
      setCurrentUser(savedUser);
      setProducts(savedProducts);
      setTransactions(savedTxs);
      setOfflineQueue(savedQueue);
      setCart(savedCart);
      setHoldOrders(savedHolds);
      setStockMovements(savedStockMovs);
      setCustomers(savedCustomers);
      setPromos(savedPromos);
      setVoidRequests(savedVoids);
      setAttendances(savedAttendances);
      setAttendanceUnlockRequests(savedUnlockRequests);
      setDailyClosings(savedClosings);
      setManualBonuses(savedManualBonuses);
      setEmployees(savedEmployees);
      hydratedRef.current = true;
      setIsHydrated(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Persist critical states to IndexedDB on change
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("products", products);
  }, [products]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("transactions", transactions);
  }, [transactions]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("offlineQueue", offlineQueue);
  }, [offlineQueue]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("cart", cart);
  }, [cart]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("holdOrders", holdOrders);
  }, [holdOrders]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("stockMovements", stockMovements);
  }, [stockMovements]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("customers", customers);
  }, [customers]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("promos", promos);
  }, [promos]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("voidRequests", voidRequests);
  }, [voidRequests]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("attendances", attendances);
  }, [attendances]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("attendanceUnlockRequests", attendanceUnlockRequests);
  }, [attendanceUnlockRequests]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("dailyClosings", dailyClosings);
  }, [dailyClosings]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("manualBonuses", manualBonuses);
  }, [manualBonuses]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("employees", employees);
  }, [employees]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    idbSet("currentUser", currentUser);
  }, [currentUser]);

  // Fetch GitHub brand & version manifest on boot and window focus
  useEffect(() => {
    refreshGitHubConfig();
    const onFocus = () => {
      refreshGitHubConfig();
    };
    window.addEventListener("focus", onFocus);
    window.__onNativeFcmMessage = (payloadJson: string) => {
      try {
        const p = JSON.parse(payloadJson);
        notify("info", `${p.title || "Notifikasi"}: ${p.body || ""}`);
      } catch {
        // ignore
      }
    };
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshGitHubConfig, notify]);

  // Network listeners
  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      notify("success", "Koneksi kembali online");
    };
    const goOffline = () => {
      setIsOnline(false);
      notify("warning", "Mode Offline aktif. Transaksi tersimpan di perangkat.");
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [notify]);

  // Keep screen on for Android cashier mode
  useEffect(() => {
    setKeepScreenOn(keepScreenOnState);
  }, [keepScreenOnState]);

  // Load Supabase live data when authenticated
  const loadLiveOutletData = useCallback(
    async (
      outletId: string,
      options?: {
        sections?: LiveSyncSection[];
        roleOverride?: Employee["role"];
        prefetchedProfiles?: Array<Record<string, unknown>>;
      },
    ) => {
      if (!supabase) return;
      const wanted = resolveSyncSections(options?.sections);
      const txWindow = getTransactionSyncWindow(
        options?.roleOverride ?? currentUserRoleRef.current,
      );
      const fetchTransactions = () => {
        let query = supabase
          .from("transactions")
          .select("*, transaction_items(*), payments(*)")
          .eq("outlet_id", outletId)
          .order("created_at", { ascending: false })
          .limit(txWindow.limit);
        if (txWindow.createdAfterIso) {
          query = query.gte("created_at", txWindow.createdAfterIso);
        }
        return query;
      };

      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const attSinceIso = new Date(
        Math.min(monthStart.getTime(), Date.now() - 7 * 86400000),
      ).toISOString();

      const [
        outletRes,
        catsRes,
        prodsRes,
        unitsRes,
        tiersRes,
        custRes,
        promoRes,
        txRes,
        profRes,
        attRes,
        unlockRes,
        closingRes,
        manualBonusRes,
      ] = await Promise.all([
        wanted.has("outlets")
          ? supabase.from("outlets").select("*").eq("id", outletId).maybeSingle()
          : Promise.resolve({ data: null }),
        wanted.has("catalog")
          ? supabase.from("categories").select("*").eq("outlet_id", outletId).order("sort_order")
          : Promise.resolve({ data: null }),
        wanted.has("catalog")
          ? supabase.from("products").select("*").eq("outlet_id", outletId).order("name")
          : Promise.resolve({ data: null }),
        wanted.has("catalog")
          ? supabase.from("product_units").select("*").eq("outlet_id", outletId)
          : Promise.resolve({ data: null }),
        wanted.has("catalog")
          ? supabase.from("wholesale_tiers").select("*").eq("outlet_id", outletId)
          : Promise.resolve({ data: null }),
        wanted.has("customers")
          ? supabase.from("customers").select("*").eq("outlet_id", outletId).order("name")
          : Promise.resolve({ data: null }),
        wanted.has("promos")
          ? supabase.from("promos").select("*").eq("outlet_id", outletId)
          : Promise.resolve({ data: null }),
        wanted.has("transactions") ? fetchTransactions() : Promise.resolve({ data: null }),
        options?.prefetchedProfiles
          ? Promise.resolve({ data: options.prefetchedProfiles })
          : wanted.has("profiles")
            ? supabase.from("profiles").select("*").eq("outlet_id", outletId).order("created_at")
            : Promise.resolve({ data: null }),
        wanted.has("attendances")
          ? supabase
              .from("attendances")
              .select("*")
              .eq("outlet_id", outletId)
              .gte("created_at", attSinceIso)
              .order("created_at", { ascending: false })
              .limit(300)
          : Promise.resolve({ data: null }),
        wanted.has("unlockRequests")
          ? supabase
              .from("attendance_unlock_requests")
              .select("*")
              .eq("outlet_id", outletId)
              .order("created_at", { ascending: false })
              .limit(60)
          : Promise.resolve({ data: null, error: null }),
        wanted.has("closings")
          ? supabase
              .from("daily_closings")
              .select("*")
              .eq("outlet_id", outletId)
              .order("date_key", { ascending: false })
              .limit(60)
          : Promise.resolve({ data: null, error: null }),
        wanted.has("manualBonuses")
          ? supabase
              .from("manual_bonuses")
              .select("*")
              .eq("outlet_id", outletId)
              .order("created_at", { ascending: false })
              .limit(300)
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (outletRes.data) {
        const o = outletRes.data as Record<string, unknown>;
        const oid = String(o.id);
        const mapped = mapOutletRow(
          o,
          outletPricingModesRef.current[oid] || "negotiable",
          outletActionPinsRef.current[oid] || DEFAULT_ACTION_PIN,
          outletBonusPercentsRef.current[oid] ?? DEFAULT_TRANSACTION_BONUS_PERCENT,
        );
        setOutlets((prev) => prev.map((item) => (item.id === mapped.id ? mapped : item)));
      }

      if (catsRes.data) {
        setCategories(
          catsRes.data.map((c) => ({
            id: c.id,
            outletId: c.outlet_id,
            name: c.name,
            color: c.color,
            sortOrder: c.sort_order,
          })),
        );
      }
      if (prodsRes.data) {
        const unitRows = unitsRes.data || [];
        const tierRows = tiersRes.data || [];
        setProducts(
          prodsRes.data.map((p) => ({
            id: p.id,
            outletId: p.outlet_id,
            categoryId: p.category_id || "",
            sku: p.sku,
            barcode: p.barcode || "",
            name: p.name,
            baseUnit: p.base_unit,
            costPriceIdr: Number(p.cost_price_idr),
            sellPriceIdr: Number(p.sell_price_idr),
            stockQty: Number(p.stock_qty),
            minStock: Number(p.min_stock),
            imageUrl: p.image_url || undefined,
            isActive: p.is_active,
            units: unitRows
              .filter((u) => u.product_id === p.id)
              .map((u) => ({
                id: u.id,
                productId: u.product_id,
                unitName: u.unit_name,
                conversionQty: Number(u.conversion_qty),
                barcode: u.barcode || "",
                sellPriceIdr: Number(u.sell_price_idr),
                isDefault: u.is_default,
              })),
            wholesaleTiers: tierRows
              .filter((t) => t.product_id === p.id)
              .map((t) => ({
                id: t.id,
                productId: t.product_id,
                minQty: Number(t.min_qty),
                unitPriceIdr: Number(t.unit_price_idr),
                label: t.label,
              })),
          })),
        );
      }
      if (custRes.data) {
        setCustomers(
          custRes.data.map((c) => ({
            id: c.id,
            outletId: c.outlet_id,
            name: c.name,
            phone: c.phone,
            email: c.email,
            memberTier: c.member_tier,
            points: c.points,
            totalSpentIdr: Number(c.total_spent_idr),
            notes: c.notes,
          })),
        );
      }
      if (promoRes.data) {
        setPromos(
          promoRes.data.map((p) => ({
            id: p.id,
            outletId: p.outlet_id,
            code: p.code,
            name: p.name,
            discountType: p.discount_type,
            discountValue: p.discount_value,
            minPurchaseIdr: Number(p.min_purchase_idr),
            active: p.active,
          })),
        );
      }
      if (txRes.data) {
        setTransactions(
          txRes.data.map((t) => ({
            id: t.id,
            clientTxId: t.client_tx_id,
            outletId: t.outlet_id,
            cashierId: t.cashier_id || undefined,
            cashierName: t.cashier_name,
            customerId: t.customer_id || undefined,
            customerName: t.customer_name,
            invoiceNo: t.invoice_no,
            status: t.status,
            subtotalIdr: Number(t.subtotal_idr),
            discountIdr: Number(t.discount_idr),
            taxIdr: Number(t.tax_idr),
            totalIdr: Number(t.total_idr),
            paymentMethod: t.payment_method,
            items: (t.transaction_items || []).map((i: Record<string, unknown>) => ({
              productId: String(i.product_id || ""),
              productName: String(i.product_name),
              sku: String(i.sku || ""),
              unitName: String(i.unit_name),
              conversionQty: Number(i.conversion_qty),
              qty: Number(i.qty),
              baseQtyDeducted: Number(i.base_qty_deducted),
              unitPriceIdr: Number(i.unit_price_idr),
              costPriceIdr: Number(i.cost_price_idr),
              discountIdr: Number(i.discount_idr),
              subtotalIdr: Number(i.subtotal_idr),
              isCustomPrice: Boolean(i.is_custom_price),
            })),
            payments: (t.payments || []).map((p: Record<string, unknown>) => ({
              provider: p.provider as PaymentEntry["provider"],
              amountIdr: Number(p.amount_idr),
              paidIdr: Number(p.paid_idr),
              changeIdr: Number(p.change_idr),
              midtransOrderId: p.midtrans_order_id ? String(p.midtrans_order_id) : undefined,
              midtransSnapToken: p.midtrans_snap_token ? String(p.midtrans_snap_token) : undefined,
              midtransRedirectUrl: p.midtrans_redirect_url
                ? String(p.midtrans_redirect_url)
                : undefined,
              midtransQrisUrl: p.midtrans_qris_url ? String(p.midtrans_qris_url) : undefined,
              status: p.status as PaymentEntry["status"],
            })),
            notes: t.notes || "",
            bonusRate:
              t.bonus_rate !== undefined && t.bonus_rate !== null
                ? Number(t.bonus_rate)
                : undefined,
            bonusExempt: Boolean(t.bonus_exempt),
            createdAt: t.created_at,
            synced: true,
          })),
        );
      }
      if (profRes.data && profRes.data.length > 0) {
        setEmployees(
          profRes.data.map((p) => {
            const row = p as Record<string, unknown>;
            return {
              id: String(row.id),
              outletId: String(row.outlet_id),
              fullName: String(row.full_name || ""),
              email: String(row.email || ""),
              phone: String(row.phone || ""),
              role: (row.role as Employee["role"]) || "cashier",
              pinCode: String(row.pin_code || "1234"),
              commissionBps: Number(row.commission_bps || 0),
              isActive: Boolean(row.is_active ?? true),
            };
          }),
        );
      }
      if (attRes.data) {
        setAttendances(
          attRes.data.map((a) => ({
            id: a.id,
            employeeId: a.employee_id || undefined,
            employeeName: a.employee_name,
            clockType: a.clock_type,
            photoDataUrl: a.photo_url || undefined,
            latitude: a.latitude !== null ? Number(a.latitude) : undefined,
            longitude: a.longitude !== null ? Number(a.longitude) : undefined,
            locationLabel: a.location_label || "",
            note: a.note || "",
            createdAt: a.created_at,
          })),
        );
      }
      if (unlockRes.data) {
        setAttendanceUnlockRequests(
          unlockRes.data.map((r) => {
            const row = r as Record<string, unknown>;
            return {
              id: String(row.id),
              outletId: String(row.outlet_id),
              employeeId: row.employee_id ? String(row.employee_id) : undefined,
              employeeName: String(row.employee_name || ""),
              missedDate: String(row.missed_date || ""),
              targetDate: String(row.target_date || ""),
              reason: String(row.reason || ""),
              status: (row.status as AttendanceUnlockRequest["status"]) || "pending",
              reviewedBy: row.reviewed_by ? String(row.reviewed_by) : undefined,
              reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
              createdAt: String(row.created_at || new Date().toISOString()),
            };
          }),
        );
      }
      if (closingRes.data) {
        setDailyClosings(
          closingRes.data.map((c) => {
            const row = c as Record<string, unknown>;
            const canceledRaw = Array.isArray(row.canceled_employee_ids)
              ? row.canceled_employee_ids
              : [];
            return {
              id: String(row.id),
              outletId: String(row.outlet_id),
              dateKey: String(row.date_key || ""),
              scope: row.scope === "user" ? "user" : "global",
              targetEmployeeId: row.target_employee_id ? String(row.target_employee_id) : undefined,
              targetEmployeeName: String(row.target_employee_name || ""),
              isClosed: Boolean(row.is_closed),
              canceledEmployeeIds: canceledRaw.map((x) => String(x)),
              closedByName: String(row.closed_by_name || "Admin"),
              note: String(row.note || ""),
              closedAt: String(row.closed_at || new Date().toISOString()),
            };
          }),
        );
      }
      if (manualBonusRes.data) {
        setManualBonuses(
          manualBonusRes.data.map((m) => {
            const row = m as Record<string, unknown>;
            const rawKind = String(row.kind || "add");
            const kind: ManualBonusKind =
              rawKind === "subtract" || rawKind === "withdraw" ? rawKind : "add";
            return {
              id: String(row.id),
              outletId: String(row.outlet_id),
              employeeId: row.employee_id ? String(row.employee_id) : undefined,
              employeeName: String(row.employee_name || ""),
              employeeEmail: row.employee_email ? String(row.employee_email) : "",
              kind,
              amountIdr: Math.abs(Number(row.amount_idr || 0)),
              note: String(row.note || ""),
              dateKey: String(row.date_key || ""),
              monthKey: String(row.month_key || ""),
              createdBy: String(row.created_by || "Admin"),
              createdAt: String(row.created_at || new Date().toISOString()),
            };
          }),
        );
      }
    },
    [supabase],
  );

  const syncUserOutletsAndFcm = useCallback(
    async (
      user: { id: string; email?: string; user_metadata?: Record<string, unknown> },
      preferredOutletName?: string,
      preferredFullName?: string,
    ): Promise<{ outletId: string; profile: Employee | null; error?: string }> => {
      if (!supabase) return { outletId: activeOutlet.id, profile: null, error: "Supabase belum dikonfigurasi" };

      // Kaitkan otomatis bila email login sudah didaftarkan Owner di daftar staf
      try {
        await supabase.rpc("link_my_staff_profile");
      } catch {
        // Abaikan jika SQL belum di-update
      }

      let { data: outletRows, error: outletSelectErr } = await supabase.from("outlets").select("*");
      if (outletSelectErr) {
        return {
          outletId: activeOutlet.id,
          profile: null,
          error: `Gagal akses database Supabase (${outletSelectErr.message}). Jalankan SQL migrasi & GRANT di Supabase SQL Editor.`,
        };
      }
      if (!outletRows || outletRows.length === 0) {
        const defaultName =
          preferredOutletName ||
          String(user.user_metadata?.outlet_name || "").trim() ||
          "Toko Utama";
        const defaultOwnerName =
          preferredFullName ||
          String(user.user_metadata?.full_name || "").trim() ||
          user.email?.split("@")[0] ||
          "Owner";

        const { data: createdOutlet, error: createOutletErr } = await supabase
          .from("outlets")
          .insert({ owner_id: user.id, name: defaultName, code: "OUTLET-01" })
          .select()
          .single();

        if (createOutletErr || !createdOutlet) {
          return {
            outletId: activeOutlet.id,
            profile: null,
            error: `Gagal membuat outlet di Supabase (${createOutletErr?.message || "unknown"})`,
          };
        }

        await supabase.from("profiles").insert({
          user_id: user.id,
          outlet_id: createdOutlet.id,
          full_name: defaultOwnerName,
          email: (user.email || "").toLowerCase(),
          role: "owner",
          pin_code: "1234",
        });
        outletRows = [createdOutlet];
      }

      if (outletRows && outletRows.length > 0) {
        const mappedOutlets: Outlet[] = outletRows.map((o) => {
          const oid = String(o.id);
          return mapOutletRow(
            o as Record<string, unknown>,
            outletPricingModesRef.current[oid] || "negotiable",
            outletActionPinsRef.current[oid] || DEFAULT_ACTION_PIN,
            outletBonusPercentsRef.current[oid] ?? DEFAULT_TRANSACTION_BONUS_PERCENT,
          );
        });
        const primaryOutlet = mappedOutlets[0];
        setOutlets(mappedOutlets);
        setActiveOutletId(primaryOutlet.id);

        // Ambil peran (role) asli user lebih dulu (1 query saja, sekaligus dipakai loadLiveOutletData)
        const { data: profRows } = await supabase
          .from("profiles")
          .select("*")
          .eq("outlet_id", primaryOutlet.id)
          .order("created_at");

        const userEmail = (user.email || "").toLowerCase();
        const myProfRow = (profRows || []).find(
          (p) => p.user_id === user.id || (userEmail && (p.email || "").toLowerCase() === userEmail),
        );
        const isOutletOwner = outletRows[0].owner_id === user.id;

        const resolvedProfile: Employee = myProfRow
          ? {
              id: myProfRow.id,
              outletId: primaryOutlet.id,
              fullName: myProfRow.full_name,
              email: myProfRow.email || userEmail,
              phone: myProfRow.phone || "",
              role: myProfRow.role,
              pinCode: myProfRow.pin_code || "1234",
              commissionBps: Number(myProfRow.commission_bps || 0),
              isActive: myProfRow.is_active,
            }
          : {
              id: user.id,
              outletId: primaryOutlet.id,
              fullName:
                preferredFullName ||
                String(user.user_metadata?.full_name || "").trim() ||
                userEmail.split("@")[0] ||
                "Staf",
              email: userEmail,
              phone: "",
              role: isOutletOwner ? "owner" : "cashier",
              pinCode: "1234",
              commissionBps: 0,
              isActive: true,
            };

        await loadLiveOutletData(primaryOutlet.id, {
          roleOverride: resolvedProfile.role,
          prefetchedProfiles: (profRows as Array<Record<string, unknown>> | null) || undefined,
        });

        if (deviceInfo.fcmToken) {
          await supabase.from("fcm_tokens").upsert(
            {
              outlet_id: primaryOutlet.id,
              user_id: user.id,
              device_label: `${resolvedProfile.fullName} (${deviceInfo.model})`,
              platform: "android",
              token: deviceInfo.fcmToken,
            },
            { onConflict: "token" },
          );
        }
        return { outletId: primaryOutlet.id, profile: resolvedProfile };
      }

      return { outletId: activeOutlet.id, profile: null };
    },
    [supabase, activeOutlet.id, deviceInfo.fcmToken, deviceInfo.model, loadLiveOutletData],
  );

  const syncUserOutletsRef = useRef(syncUserOutletsAndFcm);
  syncUserOutletsRef.current = syncUserOutletsAndFcm;

  // Sync Supabase Auth session & Realtime listeners
  useEffect(() => {
    if (!supabase) {
      setIsRestoringSession(false);
      return;
    }
    let alive = true;
    setIsRestoringSession(true);
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!alive) return;
        if (data.session?.user) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            return;
          }
          const res = await syncUserOutletsRef.current(data.session.user);
          if (!alive) return;
          if (res.error) {
            notify("danger", res.error);
            return;
          }
          if (res.profile) {
            setSupabaseUserId(data.session.user.id);
            setCurrentUser(res.profile);
          }
        } else {
          setSupabaseUserId(null);
        }
      } catch {
        // Abaikan error jaringan saat bootstrap agar user tetap bisa masuk ke layar login/lokal
      } finally {
        if (alive) setIsRestoringSession(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [supabase, notify]);

  // Realtime listener selektif: hanya memuat ulang tabel/bagian yang berubah
  useEffect(() => {
    if (!supabase || !supabaseUserId || !activeOutlet?.id) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const dirtySections = new Set<LiveSyncSection>();
    const scheduleSync = (...sections: LiveSyncSection[]) => {
      for (const s of sections) dirtySections.add(s);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const toSync = Array.from(dirtySections);
        dirtySections.clear();
        void loadLiveOutletData(activeOutlet.id, { sections: toSync });
      }, 300);
    };

    const filter = `outlet_id=eq.${activeOutlet.id}`;
    const channel = supabase
      .channel(`pos-live-${activeOutlet.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "products", filter }, () =>
        scheduleSync("catalog"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "categories", filter }, () =>
        scheduleSync("catalog"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions", filter }, () =>
        scheduleSync("transactions"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "customers", filter }, () =>
        scheduleSync("customers"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "promos", filter }, () =>
        scheduleSync("promos"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles", filter }, () =>
        scheduleSync("profiles"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "attendances", filter }, () =>
        scheduleSync("attendances"),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance_unlock_requests", filter },
        () => scheduleSync("unlockRequests"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_closings", filter }, () =>
        scheduleSync("closings"),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "manual_bonuses", filter }, () =>
        scheduleSync("manualBonuses"),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "outlets", filter: `id=eq.${activeOutlet.id}` },
        () => scheduleSync("outlets"),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "payments", filter },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (row.status === "settled") {
            notify("success", `Pembayaran Midtrans ${row.midtrans_order_id || ""} LUNAS!`);
          }
          scheduleSync("transactions");
        },
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [supabase, supabaseUserId, activeOutlet?.id, loadLiveOutletData, notify]);

  // Sinkronisasi otomatis saat layar aplikasi kembali aktif / bangun dari sleep (Android WebView & Browser)
  useEffect(() => {
    if (!supabase || !supabaseUserId || !isOnline || !activeOutlet?.id) return;
    let lastSyncAt = 0;
    const syncOnResume = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastSyncAt < 8000) return;
      lastSyncAt = now;
      void loadLiveOutletData(activeOutlet.id);
    };
    window.addEventListener("focus", syncOnResume);
    document.addEventListener("visibilitychange", syncOnResume);
    return () => {
      window.removeEventListener("focus", syncOnResume);
      document.removeEventListener("visibilitychange", syncOnResume);
    };
  }, [supabase, supabaseUserId, isOnline, activeOutlet?.id, loadLiveOutletData]);

  // Bila operator berganti lewat PIN dari Staff ke Admin, tarik riwayat transaksi lengkap
  const prevIsAdminRef = useRef<boolean>(false);
  useEffect(() => {
    const nowAdmin = isAdminRole(currentUser?.role);
    const becameAdmin = nowAdmin && !prevIsAdminRef.current;
    prevIsAdminRef.current = nowAdmin;
    if (!becameAdmin || !supabase || !supabaseUserId || !isOnline || !activeOutlet?.id) return;
    void loadLiveOutletData(activeOutlet.id, {
      sections: ["transactions"],
      roleOverride: currentUser?.role,
    });
  }, [currentUser?.role, supabase, supabaseUserId, isOnline, activeOutlet?.id, loadLiveOutletData]);

  const saveIntegrations = useCallback(
    (next: Partial<RuntimeIntegrations>) => {
      const nextEffective = getEffectiveIntegrations({ ...runtimeOverrides, ...next });
      const supabaseChanged =
        nextEffective.supabaseUrl !== integrations.supabaseUrl ||
        nextEffective.supabaseAnonKey !== integrations.supabaseAnonKey;

      const applySave = () => {
        setRuntimeOverrides((prev) => {
          const merged = { ...prev, ...next };
          idbSet("integrations", merged);
          return merged;
        });
      };

      if (supabaseChanged && supabaseUserId) {
        setSupabaseUserId(null);
        setCurrentUser(null);
        if (supabase) {
          // Bersihkan sesi lokal lebih dulu agar client baru tidak membaca token sesi lama
          void supabase.auth.signOut({ scope: "local" }).finally(applySave);
        } else {
          applySave();
        }
        notify("info", "Server Supabase diubah. Silakan login kembali ke server baru.");
        return;
      }

      applySave();
      notify("success", "Konfigurasi integrasi disimpan");
    },
    [
      runtimeOverrides,
      integrations.supabaseUrl,
      integrations.supabaseAnonKey,
      supabaseUserId,
      supabase,
      notify,
    ],
  );

  const isDemoMode = !supabase || !supabaseUserId;

  const loginWithPin = useCallback(
    (pin: string): boolean => {
      const found = employees.find((e) => e.isActive && e.pinCode === pin.trim());
      if (!found) return false;
      if (lastOperatorIdRef.current && lastOperatorIdRef.current !== found.id) {
        setCart([]);
        setSelectedCustomerId(null);
        setSelectedPromoId(null);
        setManualDiscountIdr(0);
      }
      lastOperatorIdRef.current = found.id;
      setCurrentUser(found);
      notify("success", `Selamat datang, ${found.fullName}`);
      return true;
    },
    [employees, notify],
  );

  const loginDemoUser = useCallback(
    (role: Employee["role"] = "owner") => {
      const found = employees.find((e) => e.role === role) || employees[0];
      lastOperatorIdRef.current = found.id;
      setCurrentUser(found);
      notify("info", `Masuk sebagai ${found.fullName} (Mode Demo Lokal)`);
    },
    [employees, notify],
  );

  const loginWithSupabaseEmail = useCallback(
    async (email: string, password: string) => {
      if (!supabase) return { ok: false, error: "Supabase URL/Anon Key belum diisi di Pengaturan" };
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        return { ok: false, error: error?.message || "Login gagal" };
      }
      const res = await syncUserOutletsAndFcm(data.user);
      if (res.error || !res.profile) {
        await supabase.auth.signOut({ scope: "local" });
        return { ok: false, error: res.error || "Gagal memuat profil toko dari Supabase" };
      }
      if (!res.profile.isActive) {
        await supabase.auth.signOut({ scope: "local" });
        return { ok: false, error: "Akun karyawan ini sedang dinonaktifkan oleh Owner." };
      }
      setSupabaseUserId(data.user.id);
      lastOperatorIdRef.current = res.profile.id;
      setCurrentUser(res.profile);
      notify("success", `Login berhasil sebagai ${res.profile.fullName} (${res.profile.role})`);
      return { ok: true };
    },
    [supabase, syncUserOutletsAndFcm, notify],
  );

  const registerOwnerSupabase = useCallback(
    async (email: string, password: string, fullName: string, outletName: string) => {
      if (!supabase) return { ok: false, error: "Supabase URL/Anon Key belum diisi" };
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName, outlet_name: outletName } },
      });
      if (error) return { ok: false, error: error.message };
      if (!data.session || !data.user) {
        return {
          ok: true,
          error: "Pendaftaran berhasil! Cek email verifikasi Anda lalu login.",
        };
      }
      const res = await syncUserOutletsAndFcm(data.user, outletName, fullName);
      if (res.error || !res.profile) {
        await supabase.auth.signOut({ scope: "local" });
        return { ok: false, error: res.error || "Gagal membuat outlet toko di Supabase" };
      }
      setSupabaseUserId(data.user.id);
      lastOperatorIdRef.current = res.profile.id;
      setCurrentUser(res.profile);
      notify("success", "Akun & Toko Supabase berhasil dibuat!");
      return { ok: true };
    },
    [supabase, syncUserOutletsAndFcm, notify],
  );

  const lockOperatorScreen = useCallback(() => {
    setCurrentUser(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (supabase) {
        await supabase.auth.signOut({ scope: "local" });
      }
    } finally {
      lastOperatorIdRef.current = null;
      setSupabaseUserId(null);
      setCurrentUser(null);
    }
  }, [supabase]);

  const updateOutlet = useCallback(
    async (patch: Partial<Outlet>) => {
      const nextPricingMode = patch.pricingMode ?? activeOutlet.pricingMode;
      const nextActionPin =
        (patch.actionPin ?? activeOutlet.actionPin).trim() || DEFAULT_ACTION_PIN;
      const nextOfficeLat =
        patch.officeLat !== undefined && Number.isFinite(patch.officeLat)
          ? patch.officeLat
          : activeOutlet.officeLat;
      const nextOfficeLng =
        patch.officeLng !== undefined && Number.isFinite(patch.officeLng)
          ? patch.officeLng
          : activeOutlet.officeLng;
      const nextRadiusM =
        patch.attendanceRadiusM !== undefined && Number.isFinite(patch.attendanceRadiusM)
          ? Math.max(20, Math.round(patch.attendanceRadiusM))
          : activeOutlet.attendanceRadiusM;
      const nextBonusPercent =
        patch.transactionBonusPercent !== undefined && Number.isFinite(patch.transactionBonusPercent)
          ? Math.max(0, Math.min(100, Number(patch.transactionBonusPercent.toFixed(3))))
          : activeOutlet.transactionBonusPercent;

      if (patch.pricingMode) {
        const nextModes = { ...outletPricingModesRef.current, [activeOutlet.id]: patch.pricingMode };
        outletPricingModesRef.current = nextModes;
        void idbSet("outletPricingModes", nextModes);
      }
      if (patch.actionPin !== undefined) {
        const nextPins = { ...outletActionPinsRef.current, [activeOutlet.id]: nextActionPin };
        outletActionPinsRef.current = nextPins;
        void idbSet("outletActionPins", nextPins);
      }
      if (patch.transactionBonusPercent !== undefined) {
        const nextBonusPercents = {
          ...outletBonusPercentsRef.current,
          [activeOutlet.id]: nextBonusPercent,
        };
        outletBonusPercentsRef.current = nextBonusPercents;
        void idbSet("outletTransactionBonusPercents", nextBonusPercents);
      }

      setOutlets((prev) =>
        prev.map((o) =>
          o.id === activeOutlet.id
            ? {
                ...o,
                ...patch,
                pricingMode: nextPricingMode,
                actionPin: nextActionPin,
                officeLat: nextOfficeLat,
                officeLng: nextOfficeLng,
                attendanceRadiusM: nextRadiusM,
                transactionBonusPercent: nextBonusPercent,
              }
            : o,
        ),
      );
      if (nextPricingMode === "fixed") {
        setCart((prev) => normalizeCartForPricingMode(prev, products, "fixed"));
      }

      if (supabase && supabaseUserId) {
        const basePayload = {
          name: patch.name ?? activeOutlet.name,
          address: patch.address ?? activeOutlet.address,
          phone: patch.phone ?? activeOutlet.phone,
          city: patch.city ?? activeOutlet.city,
          tax_rate_bps: patch.taxRateBps ?? activeOutlet.taxRateBps,
          receipt_header: patch.receiptHeader ?? activeOutlet.receiptHeader,
          receipt_footer: patch.receiptFooter ?? activeOutlet.receiptFooter,
          telegram_chat_id: patch.telegramChatId ?? activeOutlet.telegramChatId,
        };
        const optionalFields: Array<[string, unknown]> = [
          ["pricing_mode", nextPricingMode],
          ["action_pin", nextActionPin],
          ["office_lat", nextOfficeLat],
          ["office_lng", nextOfficeLng],
          ["attendance_radius_m", nextRadiusM],
          ["transaction_bonus_percent", nextBonusPercent],
        ];
        const { error } = await supabase
          .from("outlets")
          .update({
            ...basePayload,
            ...Object.fromEntries(optionalFields),
          })
          .eq("id", activeOutlet.id);

        if (error) {
          const msg = error.message || "";
          const missingAny = optionalFields.some(([col]) => msg.includes(col));
          if (missingAny) {
            const partialPayload: Record<string, unknown> = { ...basePayload };
            for (const [col, val] of optionalFields) {
              if (!msg.includes(col)) partialPayload[col] = val;
            }
            const retry = await supabase
              .from("outlets")
              .update(partialPayload)
              .eq("id", activeOutlet.id);
            if (!retry.error) {
              notify(
                "warning",
                "Pengaturan tersimpan di perangkat ini. Jalankan SQL migrasi terbaru di Supabase agar sinkron ke semua HP kasir.",
              );
              return;
            }
          }
          notify("danger", `Gagal memperbarui data outlet: ${msg}`);
          return;
        }
      }
      notify("success", "Data outlet diperbarui");
    },
    [supabase, supabaseUserId, activeOutlet, products, notify],
  );

  const saveEmployee = useCallback(
    async (emp: Omit<Employee, "id"> & { id?: string }) => {
      const id = emp.id || generateUuid();
      const full: Employee = { ...emp, id, outletId: emp.outletId || activeOutlet.id };
      setEmployees((prev) => {
        const exists = prev.some((e) => e.id === id);
        return exists ? prev.map((e) => (e.id === id ? full : e)) : [...prev, full];
      });
      if (supabase && supabaseUserId) {
        const { error } = await supabase.from("profiles").upsert({
          id,
          outlet_id: activeOutlet.id,
          full_name: full.fullName,
          email: full.email.trim().toLowerCase(),
          phone: full.phone,
          role: full.role,
          pin_code: full.pinCode,
          commission_bps: full.commissionBps,
          is_active: full.isActive,
        });
        if (error) {
          notify("warning", `Disimpan lokal, gagal ke Supabase: ${error.message}`);
          return;
        }
      }
      notify("success", "Data karyawan disimpan");
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const createStaffAccount = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      phone: string;
      role: Employee["role"];
      pinCode: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (supabase && supabaseUserId) {
        const res = await invokeEdgeFunction<{
          ok?: boolean;
          profile?: Record<string, unknown>;
          error?: string;
        }>(supabase, "manage-staff-account", {
          outlet_id: activeOutlet.id,
          full_name: input.fullName.trim(),
          email: input.email.trim().toLowerCase(),
          password: input.password,
          phone: input.phone.trim(),
          role: input.role,
          pin_code: input.pinCode || "1234",
        });

        if (res.data?.ok && res.data.profile) {
          await loadLiveOutletData(activeOutlet.id);
          notify("success", `Akun staf ${input.fullName} aktif dan siap login di HP karyawan!`);
          return { ok: true };
        }
        return {
          ok: false,
          error: res.error || res.data?.error || "Gagal membuat akun staf lewat Edge Function",
        };
      }

      // Mode demo lokal
      await saveEmployee({
        outletId: activeOutlet.id,
        fullName: input.fullName.trim(),
        email: input.email.trim().toLowerCase(),
        phone: input.phone.trim(),
        role: input.role,
        pinCode: input.pinCode || "1234",
        commissionBps: 0,
        isActive: true,
      });
      return { ok: true };
    },
    [supabase, supabaseUserId, activeOutlet.id, loadLiveOutletData, saveEmployee, notify],
  );

  const saveProduct = useCallback(
    async (prod: Omit<Product, "id"> & { id?: string }) => {
      const id = prod.id || generateUuid();
      const full: Product = {
        ...prod,
        id,
        units: prod.units.map((u) => ({ ...u, productId: id })),
        wholesaleTiers: prod.wholesaleTiers.map((t) => ({ ...t, productId: id })),
      };
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === id);
        return exists ? prev.map((p) => (p.id === id ? full : p)) : [full, ...prev];
      });
      if (supabase && supabaseUserId) {
        await supabase.from("products").upsert({
          id,
          outlet_id: activeOutlet.id,
          category_id: prod.categoryId || null,
          sku: prod.sku,
          barcode: prod.barcode,
          name: prod.name,
          base_unit: prod.baseUnit,
          cost_price_idr: prod.costPriceIdr,
          sell_price_idr: prod.sellPriceIdr,
          stock_qty: prod.stockQty,
          min_stock: prod.minStock,
          image_url: prod.imageUrl || "",
          is_active: prod.isActive,
        });
        await supabase.from("product_units").delete().eq("product_id", id);
        if (full.units.length > 0) {
          await supabase.from("product_units").insert(
            full.units.map((u) => ({
              id: u.id,
              product_id: id,
              outlet_id: activeOutlet.id,
              unit_name: u.unitName,
              conversion_qty: u.conversionQty,
              barcode: u.barcode || "",
              sell_price_idr: u.sellPriceIdr,
              is_default: u.isDefault,
            })),
          );
        }
        await supabase.from("wholesale_tiers").delete().eq("product_id", id);
        if (full.wholesaleTiers.length > 0) {
          await supabase.from("wholesale_tiers").insert(
            full.wholesaleTiers.map((t) => ({
              id: t.id,
              product_id: id,
              outlet_id: activeOutlet.id,
              min_qty: t.minQty,
              unit_price_idr: t.unitPriceIdr,
              label: t.label,
            })),
          );
        }
      }
      notify("success", `Produk "${prod.name}" disimpan`);
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      setProducts((prev) => prev.filter((p) => p.id !== id));
      if (supabase && supabaseUserId) {
        await supabase.from("products").delete().eq("id", id);
      }
      notify("info", "Produk dihapus");
    },
    [supabase, supabaseUserId, notify],
  );

  useEffect(() => {
    if (activeOutlet.pricingMode === "fixed") {
      setCart((prev) => normalizeCartForPricingMode(prev, products, "fixed"));
    }
  }, [activeOutlet.pricingMode, products]);

  // Cart & Barcode Engine
  const addToCart = useCallback(
    (product: Product, unitId: string | "base" = "base", qtyToAdd = 1) => {
      setCart((prev) => {
        const lineId = `${product.id}::${unitId}`;
        const existing = prev.find((i) => i.lineId === lineId);
        if (existing) {
          const nextQty = existing.qty + qtyToAdd;
          const updated = buildCartLine(product, unitId, nextQty, {
            discountIdr: existing.discountIdr,
            customUnitPriceIdr:
              activeOutlet.pricingMode === "negotiable" && existing.isCustomPrice
                ? existing.unitPriceIdr
                : undefined,
            existingLineId: lineId,
          });
          return prev.map((i) => (i.lineId === lineId ? updated : i));
        }
        return [...prev, buildCartLine(product, unitId, qtyToAdd, { existingLineId: lineId })];
      });
    },
    [activeOutlet.pricingMode],
  );

  const addBarcodeToCart = useCallback(
    (barcode: string) => {
      const hit = findProductByBarcode(products, barcode);
      if (!hit) {
        notify("warning", `Barcode "${barcode}" tidak ditemukan di katalog`);
        return { ok: false, message: `Barcode "${barcode}" tidak ditemukan` };
      }
      addToCart(hit.product, hit.unitId, 1);
      const unitObj =
        hit.unitId !== "base" ? hit.product.units.find((u) => u.id === hit.unitId) : undefined;
      const unitLabel = unitObj ? unitObj.unitName : hit.product.baseUnit;
      notify("success", `+1 ${hit.product.name} (${unitLabel})`);
      return { ok: true, message: `Ditambahkan: ${hit.product.name}` };
    },
    [products, addToCart, notify],
  );

  const updateCartItem = useCallback(
    (
      lineId: string,
      patch: {
        qty?: number;
        unitId?: string | "base";
        customUnitPriceIdr?: number | null;
        discountIdr?: number;
      },
    ) => {
      setCart((prev) =>
        prev
          .map((item) => {
            if (item.lineId !== lineId) return item;
            const product = products.find((p) => p.id === item.productId);
            if (!product) return item;
            const targetUnitId = patch.unitId ?? item.unitId;
            const targetQty = patch.qty ?? item.qty;
            if (targetQty <= 0) return null;

            let customUnitPriceIdr: number | undefined;
            if (activeOutlet.pricingMode === "negotiable") {
              if (patch.customUnitPriceIdr === null) {
                customUnitPriceIdr = undefined;
              } else if (patch.customUnitPriceIdr !== undefined) {
                customUnitPriceIdr = patch.customUnitPriceIdr;
              } else if (patch.unitId && patch.unitId !== item.unitId) {
                customUnitPriceIdr = undefined;
              } else if (item.isCustomPrice) {
                customUnitPriceIdr = item.unitPriceIdr;
              }
            }

            return buildCartLine(product, targetUnitId, targetQty, {
              discountIdr: patch.discountIdr ?? item.discountIdr,
              customUnitPriceIdr,
              existingLineId: `${product.id}::${targetUnitId}`,
            });
          })
          .filter((x): x is CartItem => x !== null),
      );
    },
    [products, activeOutlet.pricingMode],
  );

  const removeCartItem = useCallback((lineId: string) => {
    setCart((prev) => prev.filter((i) => i.lineId !== lineId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setSelectedCustomerId(null);
    setSelectedPromoId(null);
    setManualDiscountIdr(0);
  }, []);

  const selectedPromo = useMemo(
    () => promos.find((p) => p.id === selectedPromoId) || null,
    [promos, selectedPromoId],
  );

  const cartTotals = useMemo(
    () =>
      calculateCartTotals(cart, activeOutlet.taxRateBps, manualDiscountIdr, selectedPromo),
    [cart, activeOutlet.taxRateBps, manualDiscountIdr, selectedPromo],
  );

  const holdCurrentCart = useCallback(
    (label?: string) => {
      if (cart.length === 0) return;
      const customer = customers.find((c) => c.id === selectedCustomerId);
      const hold: HoldOrder = {
        id: generateUuid(),
        label: label || `Antrian #${holdOrders.length + 1}`,
        customerId: customer?.id,
        customerName: customer?.name || "Umum",
        items: cart,
        createdAt: new Date().toISOString(),
      };
      setHoldOrders((prev) => [hold, ...prev]);
      clearCart();
      notify("info", `Transaksi disimpan sementara (${hold.label})`);
    },
    [cart, customers, selectedCustomerId, holdOrders.length, clearCart, notify],
  );

  const resumeHoldOrder = useCallback(
    (holdId: string) => {
      const target = holdOrders.find((h) => h.id === holdId);
      if (!target) return;
      setCart(normalizeCartForPricingMode(target.items, products, activeOutlet.pricingMode));
      setSelectedCustomerId(target.customerId || null);
      setHoldOrders((prev) => prev.filter((h) => h.id !== holdId));
      notify("info", `Melanjutkan ${target.label}`);
    },
    [holdOrders, products, activeOutlet.pricingMode, notify],
  );

  // Sync offline transactions to Supabase RPC
  const pushTransactionToSupabase = useCallback(
    async (tx: Transaction): Promise<{ ok: boolean; lowStocks: Array<{ name: string; stock_qty: number; min_stock: number }> }> => {
      if (!supabase || !supabaseUserId) return { ok: false, lowStocks: [] };
      const safeCashierId = resolveValidProfileUuid(tx.cashierId, employees);
      const { data, error } = await supabase.rpc("process_pos_checkout", {
        p_outlet_id: tx.outletId,
        p_shift_id: null,
        p_cashier_id: safeCashierId,
        p_cashier_name: tx.cashierName,
        p_customer_id: tx.customerId || null,
        p_customer_name: tx.customerName,
        p_invoice_no: tx.invoiceNo,
        p_client_tx_id: tx.clientTxId,
        p_subtotal_idr: tx.subtotalIdr,
        p_discount_idr: tx.discountIdr,
        p_tax_idr: tx.taxIdr,
        p_total_idr: tx.totalIdr,
        p_payment_method: tx.paymentMethod,
        p_status: tx.status,
        p_notes: tx.notes,
        p_items: tx.items.map((i) => ({
          product_id: i.productId,
          product_name: i.productName,
          sku: i.sku,
          unit_name: i.unitName,
          conversion_qty: i.conversionQty,
          qty: i.qty,
          base_qty_deducted: i.baseQtyDeducted,
          unit_price_idr: i.unitPriceIdr,
          cost_price_idr: i.costPriceIdr,
          discount_idr: i.discountIdr,
          subtotal_idr: i.subtotalIdr,
          is_custom_price: i.isCustomPrice,
        })),
        p_payments: tx.payments.map((p) => ({
          provider: p.provider,
          amount_idr: p.amountIdr,
          paid_idr: p.paidIdr,
          change_idr: p.changeIdr,
          midtrans_order_id: p.midtransOrderId || "",
          status: p.status,
        })),
      });

      if (error) return { ok: false, lowStocks: [] };
      if (data?.transaction_id && tx.bonusRate !== undefined) {
        void Promise.resolve(
          supabase
            .from("transactions")
            .update({
              bonus_rate: tx.bonusRate,
              bonus_exempt: Boolean(tx.bonusExempt),
            })
            .eq("id", String(data.transaction_id))
            .eq("outlet_id", tx.outletId),
        ).catch(() => {});
      }
      return {
        ok: true,
        lowStocks: (data?.low_stock_products || []) as Array<{
          name: string;
          stock_qty: number;
          min_stock: number;
        }>,
      };
    },
    [supabase, supabaseUserId, employees],
  );

  const syncOfflineQueue = useCallback(async () => {
    if (!supabase || !supabaseUserId || !isOnline || offlineQueue.length === 0) return 0;
    let syncedCount = 0;
    const remaining: Transaction[] = [];
    for (const tx of offlineQueue) {
      const res = await pushTransactionToSupabase(tx);
      if (res.ok) {
        syncedCount++;
        setTransactions((prev) =>
          prev.map((item) => (item.clientTxId === tx.clientTxId ? { ...item, synced: true } : item)),
        );
      } else {
        remaining.push(tx);
      }
    }
    setOfflineQueue(remaining);
    if (syncedCount > 0) {
      notify("success", `${syncedCount} transaksi offline berhasil disinkronkan ke cloud`);
    }
    return syncedCount;
  }, [supabase, supabaseUserId, isOnline, offlineQueue, pushTransactionToSupabase, notify]);

  useEffect(() => {
    if (isOnline && supabase && supabaseUserId && offlineQueue.length > 0) {
      syncOfflineQueue();
    }
  }, [isOnline, supabase, supabaseUserId, offlineQueue.length, syncOfflineQueue]);

  const transactionGate = useMemo(
    () =>
      getTransactionGateStatus({
        user: currentUser,
        attendances,
        unlockRequests: attendanceUnlockRequests,
        closings: dailyClosings,
      }),
    [currentUser, attendances, attendanceUnlockRequests, dailyClosings],
  );

  // Midtrans charge (QRIS/Snap) untuk transaksi "Menunggu Bayar" + simpan URL ke transaksi lokal
  const createMidtransCharge = useCallback(
    async (
      tx: Transaction,
      paymentType: "qris" | "snap",
    ): Promise<{ data?: MidtransChargeData; transaction: Transaction; error?: string }> => {
      if (!supabase || !supabaseUserId || !isOnline) {
        return {
          transaction: tx,
          error: "Butuh koneksi internet & Supabase aktif untuk membuat QRIS Midtrans",
        };
      }
      const customer = customers.find((c) => c.id === tx.customerId);
      const midRes = await invokeEdgeFunction<{
        order_id: string;
        snap_token?: string;
        redirect_url?: string;
        qris_url?: string;
      }>(supabase, "midtrans-create-tx", {
        transaction_id: tx.id,
        invoice_no: tx.invoiceNo,
        amount_idr: tx.totalIdr,
        payment_type: paymentType,
        customer_name: customer?.name || "Pelanggan Toko",
        customer_email: customer?.email || "pelanggan@toko.local",
      });
      if (midRes.error || !midRes.data) {
        return { transaction: tx, error: midRes.error || "Gagal membuat pembayaran Midtrans" };
      }
      const data: MidtransChargeData = {
        orderId: midRes.data.order_id,
        snapToken: midRes.data.snap_token,
        redirectUrl: midRes.data.redirect_url,
        qrisUrl: midRes.data.qris_url,
      };
      const updatedTx: Transaction = {
        ...tx,
        payments: tx.payments.map((p) =>
          p.provider === "midtrans_qris" || p.provider === "midtrans_snap"
            ? {
                ...p,
                midtransOrderId: data.orderId,
                midtransSnapToken: data.snapToken || p.midtransSnapToken,
                midtransRedirectUrl: data.redirectUrl || p.midtransRedirectUrl,
                midtransQrisUrl: data.qrisUrl || p.midtransQrisUrl,
              }
            : p,
        ),
      };
      setTransactions((prev) => prev.map((t) => (t.id === tx.id ? { ...t, payments: updatedTx.payments } : t)));
      return { data, transaction: updatedTx };
    },
    [supabase, supabaseUserId, isOnline, customers],
  );

  // Checkout Cart (Tunai, Transfer, Split, Midtrans QRIS/Snap)
  const checkoutCart = useCallback(
    async (input: {
      paymentMethod: PaymentMethod;
      payments: PaymentEntry[];
      notes?: string;
      midtransType?: "qris" | "snap";
      negotiatedSubtotalIdr?: number;
    }) => {
      if (!transactionGate.allowed) {
        return { ok: false, error: transactionGate.message };
      }
      if (cart.length === 0) {
        return { ok: false, error: "Keranjang belanja masih kosong" };
      }

      const isMidtrans =
        input.paymentMethod === "midtrans_qris" || input.paymentMethod === "midtrans_snap";
      const customer = customers.find((c) => c.id === selectedCustomerId);
      const txId = generateUuid();
      const clientTxId = generateUuid();
      const invoiceNo = generateInvoiceNo("INV");

      const useNegotiatedTotal =
        activeOutlet.pricingMode === "negotiable" && input.negotiatedSubtotalIdr !== undefined;
      const finalTotals = useNegotiatedTotal
        ? computeNegotiatedCheckoutAmounts(
            input.negotiatedSubtotalIdr || 0,
            activeOutlet.taxRateBps,
            manualDiscountIdr,
            selectedPromo,
            cartTotals.itemCount,
          )
        : cartTotals;

      const txItems = cart.map((c, idx) => {
        if (!useNegotiatedTotal) {
          return {
            productId: c.productId,
            productName: c.productName,
            sku: c.sku,
            unitName: c.unitName,
            conversionQty: c.conversionQty,
            qty: c.qty,
            baseQtyDeducted: calculateBaseStockDeduction(c.qty, c.conversionQty),
            unitPriceIdr: c.unitPriceIdr,
            costPriceIdr: c.costPriceIdr,
            discountIdr: c.discountIdr,
            subtotalIdr: c.subtotalIdr,
            isCustomPrice: c.isCustomPrice,
          };
        }
        const allocateSingle = cart.length === 1 && idx === 0 && c.qty > 0;
        return {
          productId: c.productId,
          productName: c.productName,
          sku: c.sku,
          unitName: c.unitName,
          conversionQty: c.conversionQty,
          qty: c.qty,
          baseQtyDeducted: calculateBaseStockDeduction(c.qty, c.conversionQty),
          unitPriceIdr: allocateSingle ? Math.round(finalTotals.subtotalIdr / c.qty) : 0,
          costPriceIdr: c.costPriceIdr,
          discountIdr: 0,
          subtotalIdr: allocateSingle ? finalTotals.subtotalIdr : 0,
          isCustomPrice: true,
        };
      });

      const tx: Transaction = {
        id: txId,
        clientTxId,
        outletId: activeOutlet.id,
        cashierId: currentUser?.id,
        cashierName: currentUser?.fullName || "Kasir",
        customerId: customer?.id,
        customerName: customer?.name || "Umum",
        invoiceNo,
        status: isMidtrans ? "pending_payment" : "paid",
        subtotalIdr: finalTotals.subtotalIdr,
        discountIdr: finalTotals.totalDiscountIdr,
        taxIdr: finalTotals.taxIdr,
        totalIdr: finalTotals.totalIdr,
        paymentMethod: input.paymentMethod,
        items: txItems,
        payments: input.payments,
        notes: input.notes || "",
        bonusRate:
          resolveEmployeeBonusPercent(currentUser, activeOutlet.transactionBonusPercent) / 100,
        createdAt: new Date().toISOString(),
        synced: false,
      };

      // Update stok & ledger lokal segera untuk transaksi langsung lunas
      const newlyLowStocks: Array<{ name: string; stock_qty: number; min_stock: number }> = [];
      if (!isMidtrans) {
        setProducts((prev) =>
          prev.map((p) => {
            const deducted = txItems
              .filter((i) => i.productId === p.id)
              .reduce((s, i) => s + i.baseQtyDeducted, 0);
            if (deducted <= 0) return p;
            const nextStock = Math.round((p.stockQty - deducted) * 1000) / 1000;
            if (nextStock <= p.minStock) {
              newlyLowStocks.push({ name: p.name, stock_qty: nextStock, min_stock: p.minStock });
            }
            return { ...p, stockQty: nextStock };
          }),
        );

        setStockMovements((prev) => [
          ...txItems.map((i) => {
            const prod = products.find((p) => p.id === i.productId);
            const before = prod?.stockQty ?? 0;
            return {
              id: generateUuid(),
              productId: i.productId,
              productName: i.productName,
              refType: "sale" as const,
              qtyDelta: -i.baseQtyDeducted,
              stockBefore: before,
              stockAfter: Math.round((before - i.baseQtyDeducted) * 1000) / 1000,
              note: `Penjualan ${invoiceNo} (${i.qty} ${i.unitName})`,
              createdBy: tx.cashierName,
              createdAt: tx.createdAt,
            };
          }),
          ...prev,
        ]);

        if (customer) {
          setCustomers((prev) =>
            prev.map((c) =>
              c.id === customer.id
                ? {
                    ...c,
                    totalSpentIdr: c.totalSpentIdr + tx.totalIdr,
                    points: c.points + Math.floor(tx.totalIdr / 10000),
                  }
                : c,
            ),
          );
        }
      }

      setTransactions((prev) => [tx, ...prev]);
      clearCart();

      // Sync to Supabase jika online & terkonfigurasi
      if (supabase && supabaseUserId && isOnline) {
        const res = await pushTransactionToSupabase(tx);
        if (res.ok) {
          tx.synced = true;
          setTransactions((prev) =>
            prev.map((item) => (item.id === tx.id ? { ...item, synced: true } : item)),
          );

          if (!isMidtrans) {
            await invokeEdgeFunction(supabase, "notify-event", {
              event_type: "new_sale",
              outlet_id: activeOutlet.id,
              payload: {
                invoice_no: invoiceNo,
                cashier_name: tx.cashierName,
                total_idr: tx.totalIdr,
                payment_method: tx.paymentMethod,
              },
            });
            const lowToAlert = res.lowStocks.length > 0 ? res.lowStocks : newlyLowStocks;
            if (lowToAlert.length > 0) {
              await invokeEdgeFunction(supabase, "notify-event", {
                event_type: "low_stock",
                outlet_id: activeOutlet.id,
                payload: { products: lowToAlert },
              });
            }
          } else {
            const charge = await createMidtransCharge(tx, input.midtransType || "qris");
            if (charge.error || !charge.data) {
              return { ok: true, transaction: tx, error: charge.error };
            }
            return { ok: true, transaction: charge.transaction, midtransData: charge.data };
          }
        } else if (!isMidtrans) {
          setOfflineQueue((prev) => [...prev, tx]);
        }
      } else {
        if (!isMidtrans) {
          setOfflineQueue((prev) => [...prev, tx]);
        }
      }

      return { ok: true, transaction: tx };
    },
    [
      cart,
      customers,
      selectedCustomerId,
      activeOutlet.id,
      activeOutlet.pricingMode,
      activeOutlet.taxRateBps,
      activeOutlet.transactionBonusPercent,
      currentUser,
      manualDiscountIdr,
      selectedPromo,
      cartTotals,
      products,
      clearCart,
      supabase,
      supabaseUserId,
      isOnline,
      pushTransactionToSupabase,
      transactionGate,
      createMidtransCharge,
    ],
  );

  const regenerateMidtransPayment = useCallback(
    async (transactionId: string) => {
      const tx = transactions.find((t) => t.id === transactionId);
      if (!tx) return { ok: false, error: "Transaksi tidak ditemukan" };
      if (tx.status !== "pending_payment") {
        return { ok: false, transaction: tx, error: "Transaksi ini tidak sedang menunggu pembayaran" };
      }
      const paymentType = tx.paymentMethod === "midtrans_snap" ? "snap" : "qris";
      const charge = await createMidtransCharge(tx, paymentType);
      if (charge.error || !charge.data) {
        return { ok: false, transaction: tx, error: charge.error };
      }
      return { ok: true, transaction: charge.transaction, midtransData: charge.data };
    },
    [transactions, createMidtransCharge],
  );

  const simulateMidtransSettled = useCallback(
    (transactionId: string) => {
      const tx = transactions.find((t) => t.id === transactionId);
      if (!tx || tx.status === "paid") return;
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === transactionId
            ? {
                ...t,
                status: "paid",
                payments: t.payments.map((p) => ({ ...p, status: "settled" })),
              }
            : t,
        ),
      );
      setProducts((prev) =>
        prev.map((p) => {
          const deducted = tx.items
            .filter((i) => i.productId === p.id)
            .reduce((s, i) => s + i.baseQtyDeducted, 0);
          return deducted > 0
            ? { ...p, stockQty: Math.round((p.stockQty - deducted) * 1000) / 1000 }
            : p;
        }),
      );
      notify("success", `Simulasi Midtrans ${tx.invoiceNo} LUNAS & stok terpotong`);
    },
    [transactions, notify],
  );

  // Void / Refund with Telegram Approval
  const requestVoidOrRefund = useCallback(
    async (transactionId: string, requestType: "void" | "refund", reason: string) => {
      const tx = transactions.find((t) => t.id === transactionId);
      if (!tx) return { ok: false, message: "Transaksi tidak ditemukan" };
      const reqId = generateUuid();
      const vr: VoidRequest = {
        id: reqId,
        transactionId: tx.id,
        invoiceNo: tx.invoiceNo,
        requestedByName: currentUser?.fullName || "Kasir",
        reason: reason || "Salah input item",
        requestType,
        amountIdr: tx.totalIdr,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      setVoidRequests((prev) => [vr, ...prev]);
      setTransactions((prev) =>
        prev.map((t) => (t.id === tx.id ? { ...t, status: "void_requested" } : t)),
      );

      if (supabase && supabaseUserId && isOnline) {
        await supabase.from("void_requests").insert({
          id: vr.id,
          outlet_id: activeOutlet.id,
          transaction_id: tx.id,
          invoice_no: tx.invoiceNo,
          requested_by_name: vr.requestedByName,
          reason: vr.reason,
          request_type: requestType,
          amount_idr: tx.totalIdr,
        });
        await supabase.from("transactions").update({ status: "void_requested" }).eq("id", tx.id);
        await invokeEdgeFunction(supabase, "notify-event", {
          event_type: "void_request",
          outlet_id: activeOutlet.id,
          payload: {
            void_request_id: vr.id,
            invoice_no: tx.invoiceNo,
            request_type: requestType,
            amount_idr: tx.totalIdr,
            requested_by_name: vr.requestedByName,
            reason: vr.reason,
          },
        });
      }
      notify("info", `Permintaan ${requestType.toUpperCase()} dikirim ke Telegram Owner`);
      return { ok: true, message: "Menunggu persetujuan Owner" };
    },
    [transactions, currentUser?.fullName, supabase, supabaseUserId, isOnline, activeOutlet.id, notify],
  );

  const localApproveVoid = useCallback(
    async (voidId: string, approve: boolean) => {
      const target = voidRequests.find((v) => v.id === voidId);
      if (!target || target.status !== "pending") return;
      const decision = approve ? "approved" : "rejected";
      setVoidRequests((prev) =>
        prev.map((v) =>
          v.id === voidId ? { ...v, status: decision, decidedBy: "Owner Lokal" } : v,
        ),
      );
      const tx = transactions.find((t) => t.id === target.transactionId);
      if (tx) {
        if (approve) {
          setTransactions((prev) =>
            prev.map((t) =>
              t.id === tx.id
                ? { ...t, status: target.requestType === "refund" ? "refunded" : "voided" }
                : t,
            ),
          );
          setProducts((prev) =>
            prev.map((p) => {
              const restored = tx.items
                .filter((i) => i.productId === p.id)
                .reduce((s, i) => s + i.baseQtyDeducted, 0);
              return restored > 0
                ? { ...p, stockQty: Math.round((p.stockQty + restored) * 1000) / 1000 }
                : p;
            }),
          );
        } else {
          setTransactions((prev) =>
            prev.map((t) => (t.id === tx.id ? { ...t, status: "paid" } : t)),
          );
        }
      }
      if (supabase && supabaseUserId) {
        await supabase.rpc("decide_void_request", {
          p_void_request_id: voidId,
          p_decision: decision,
          p_decided_by: currentUser?.fullName || "Owner",
        });
      }
      notify(approve ? "success" : "warning", `Permintaan ${target.invoiceNo} ${approve ? "disetujui" : "ditolak"}`);
    },
    [voidRequests, transactions, supabase, supabaseUserId, currentUser?.fullName, notify],
  );

  const deleteTransaction = useCallback(
    async (transactionId: string) => {
      const tx = transactions.find((t) => t.id === transactionId);
      if (!tx) return { ok: false, message: "Transaksi tidak ditemukan" };

      const actorName = currentUser?.fullName || "Staf";
      const isCloudSession = Boolean(supabase && supabaseUserId);

      if (tx.synced && isCloudSession && !isOnline) {
        const msg = "Perlu koneksi internet untuk menghapus transaksi Cloud yang sudah tersinkron.";
        notify("warning", msg);
        return { ok: false, message: msg };
      }

      let stockRestored = shouldRestoreStockOnDelete(tx.status);

      if (supabase && supabaseUserId && isOnline && tx.synced) {
        const rpcRes = await supabase.rpc("delete_pos_transaction", {
          p_outlet_id: activeOutlet.id,
          p_transaction_id: tx.id,
          p_client_tx_id: tx.clientTxId,
          p_deleted_by: actorName,
        });

        if (rpcRes.error) {
          const errMsg = rpcRes.error.message || "";
          const missingRpc =
            rpcRes.error.code === "PGRST202" ||
            errMsg.includes("delete_pos_transaction") ||
            errMsg.includes("Could not find the function");

          if (!missingRpc) {
            notify("danger", `Gagal menghapus transaksi: ${errMsg}`);
            return { ok: false, message: errMsg };
          }

          // Fallback jika RPC delete_pos_transaction belum dijalankan di Supabase SQL Editor
          let { data: liveTx, error: fetchErr } = await supabase
            .from("transactions")
            .select(
              "id, status, customer_id, total_idr, invoice_no, transaction_items(product_id, qty, conversion_qty, base_qty_deducted)",
            )
            .eq("outlet_id", activeOutlet.id)
            .eq("client_tx_id", tx.clientTxId)
            .maybeSingle();

          if (!liveTx && !fetchErr) {
            const byIdRes = await supabase
              .from("transactions")
              .select(
                "id, status, customer_id, total_idr, invoice_no, transaction_items(product_id, qty, conversion_qty, base_qty_deducted)",
              )
              .eq("outlet_id", activeOutlet.id)
              .eq("id", tx.id)
              .maybeSingle();
            liveTx = byIdRes.data;
            fetchErr = byIdRes.error;
          }

          if (fetchErr) {
            notify("danger", `Gagal membaca transaksi di cloud: ${fetchErr.message}`);
            return { ok: false, message: fetchErr.message };
          }

          if (!liveTx) {
            setTransactions((prev) =>
              prev.filter((item) => item.id !== tx.id && item.clientTxId !== tx.clientTxId),
            );
            setVoidRequests((prev) =>
              prev.filter((v) => v.transactionId !== tx.id && v.invoiceNo !== tx.invoiceNo),
            );
            await loadLiveOutletData(activeOutlet.id);
            notify("info", `Transaksi ${tx.invoiceNo} sudah terhapus di server.`);
            return { ok: true, message: "Transaksi sudah terhapus di server", stockRestored: false };
          }

          const { data: deletedRows, error: delErr } = await supabase
            .from("transactions")
            .delete()
            .eq("id", liveTx.id)
            .eq("outlet_id", activeOutlet.id)
            .select("id");

          if (delErr) {
            notify("danger", `Gagal menghapus transaksi: ${delErr.message}`);
            return { ok: false, message: delErr.message };
          }

          if (deletedRows && deletedRows.length > 0 && shouldRestoreStockOnDelete(liveTx.status)) {
            stockRestored = true;
            const liveItems = (liveTx.transaction_items || []) as Array<{
              product_id: string | null;
              qty: number;
              conversion_qty: number;
              base_qty_deducted: number;
            }>;
            const restoredMap = aggregateRestoredStockByProduct(
              liveItems.map((i) => ({
                productId: i.product_id || "",
                productName: "",
                sku: "",
                unitName: "",
                conversionQty: Number(i.conversion_qty || 1),
                qty: Number(i.qty || 0),
                baseQtyDeducted: Number(i.base_qty_deducted || 0),
                unitPriceIdr: 0,
                costPriceIdr: 0,
                discountIdr: 0,
                subtotalIdr: 0,
                isCustomPrice: false,
              })),
            );

            for (const [productId, restoreQty] of Object.entries(restoredMap)) {
              const { data: prodRow } = await supabase
                .from("products")
                .select("stock_qty")
                .eq("id", productId)
                .eq("outlet_id", activeOutlet.id)
                .maybeSingle();
              if (prodRow) {
                const stockBefore = Number(prodRow.stock_qty);
                const stockAfter = Math.round((stockBefore + restoreQty) * 1000) / 1000;
                await supabase
                  .from("products")
                  .update({ stock_qty: stockAfter, updated_at: new Date().toISOString() })
                  .eq("id", productId)
                  .eq("outlet_id", activeOutlet.id);
                await supabase.from("stock_movements").insert({
                  outlet_id: activeOutlet.id,
                  product_id: productId,
                  ref_type: "void",
                  ref_id: liveTx.id,
                  qty_delta: restoreQty,
                  stock_before: stockBefore,
                  stock_after: stockAfter,
                  note: `Hapus transaksi ${liveTx.invoice_no}`,
                  created_by: actorName,
                });
              }
            }

            if (liveTx.customer_id) {
              const { data: custRow } = await supabase
                .from("customers")
                .select("total_spent_idr, points")
                .eq("id", liveTx.customer_id)
                .eq("outlet_id", activeOutlet.id)
                .maybeSingle();
              if (custRow) {
                const totalIdr = Number(liveTx.total_idr || 0);
                await supabase
                  .from("customers")
                  .update({
                    total_spent_idr: Math.max(0, Number(custRow.total_spent_idr) - totalIdr),
                    points: Math.max(0, Number(custRow.points) - Math.floor(totalIdr / 10000)),
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", liveTx.customer_id)
                  .eq("outlet_id", activeOutlet.id);
              }
            }
          } else {
            stockRestored = false;
          }
        } else {
          stockRestored = Boolean(rpcRes.data?.stock_restored);
        }

        setTransactions((prev) =>
          prev.filter((item) => item.id !== tx.id && item.clientTxId !== tx.clientTxId),
        );
        setMonthlyBonusData((prev) => ({
          ...prev,
          transactions: prev.transactions.filter(
            (item) => item.id !== tx.id && item.clientTxId !== tx.clientTxId,
          ),
        }));
        setOfflineQueue((prev) => prev.filter((item) => item.clientTxId !== tx.clientTxId));
        setVoidRequests((prev) =>
          prev.filter((v) => v.transactionId !== tx.id && v.invoiceNo !== tx.invoiceNo),
        );
        await loadLiveOutletData(activeOutlet.id);

        const msg = stockRestored
          ? `Transaksi ${tx.invoiceNo} dihapus & stok dikembalikan.`
          : `Transaksi ${tx.invoiceNo} dihapus dari riwayat.`;
        notify("success", msg);
        return { ok: true, message: msg, stockRestored };
      }

      // Mode lokal / Demo / transaksi offline yang belum tersinkron ke cloud
      const { nextProducts, movements } = applyStockRestoreForDeletedTx(
        products,
        tx,
        actorName,
        generateUuid,
      );
      setProducts(nextProducts);
      if (movements.length > 0) {
        setStockMovements((prev) => [...movements, ...prev]);
      }
      setCustomers((prev) => prev.map((c) => applyCustomerRollback(c, tx)));
      setTransactions((prev) =>
        prev.filter((item) => item.id !== tx.id && item.clientTxId !== tx.clientTxId),
      );
      setMonthlyBonusData((prev) => ({
        ...prev,
        transactions: prev.transactions.filter(
          (item) => item.id !== tx.id && item.clientTxId !== tx.clientTxId,
        ),
      }));
      setOfflineQueue((prev) => prev.filter((item) => item.clientTxId !== tx.clientTxId));
      setVoidRequests((prev) =>
        prev.filter((v) => v.transactionId !== tx.id && v.invoiceNo !== tx.invoiceNo),
      );

      const msg = stockRestored
        ? `Transaksi ${tx.invoiceNo} dihapus & stok dikembalikan.`
        : `Transaksi ${tx.invoiceNo} dihapus dari riwayat.`;
      notify("success", msg);
      return { ok: true, message: msg, stockRestored };
    },
    [
      transactions,
      products,
      currentUser?.fullName,
      supabase,
      supabaseUserId,
      isOnline,
      activeOutlet.id,
      loadLiveOutletData,
      notify,
    ],
  );

  // Stock Opname & Supplier Purchases
  const recordStockOpname = useCallback(
    async (productId: string, physicalQty: number, note: string) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      const diff = Math.round((physicalQty - prod.stockQty) * 1000) / 1000;
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, stockQty: physicalQty } : p)),
      );
      setStockMovements((prev) => [
        {
          id: generateUuid(),
          productId,
          productName: prod.name,
          refType: "opname",
          qtyDelta: diff,
          stockBefore: prod.stockQty,
          stockAfter: physicalQty,
          note: note || "Stock Opname",
          createdBy: currentUser?.fullName || "Admin",
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      if (supabase && supabaseUserId) {
        await supabase.from("products").update({ stock_qty: physicalQty }).eq("id", productId);
        await supabase.from("stock_opnames").insert({
          outlet_id: activeOutlet.id,
          product_id: productId,
          system_qty: prod.stockQty,
          physical_qty: physicalQty,
          diff_qty: diff,
          note,
          created_by: currentUser?.fullName || "Admin",
        });
      }
      notify("success", `Stok Opname ${prod.name} disimpan (selisih ${diff})`);
    },
    [products, currentUser?.fullName, supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const recordSupplierPurchase = useCallback(
    async (input: {
      supplierName: string;
      invoiceNo: string;
      productId: string;
      unitName: string;
      conversionQty: number;
      qty: number;
      unitCostIdr: number;
      note: string;
    }) => {
      const prod = products.find((p) => p.id === input.productId);
      if (!prod) return;
      const baseAdded = calculateBaseStockDeduction(input.qty, input.conversionQty);
      const nextStock = Math.round((prod.stockQty + baseAdded) * 1000) / 1000;
      const nextBaseCost = Math.round(input.unitCostIdr / Math.max(1, input.conversionQty));

      setProducts((prev) =>
        prev.map((p) =>
          p.id === input.productId ? { ...p, stockQty: nextStock, costPriceIdr: nextBaseCost } : p,
        ),
      );
      setStockMovements((prev) => [
        {
          id: generateUuid(),
          productId: prod.id,
          productName: prod.name,
          refType: "purchase",
          qtyDelta: baseAdded,
          stockBefore: prod.stockQty,
          stockAfter: nextStock,
          note: `Pembelian ${input.invoiceNo} (${input.supplierName})`,
          createdBy: currentUser?.fullName || "Gudang",
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      if (supabase && supabaseUserId) {
        await supabase
          .from("products")
          .update({ stock_qty: nextStock, cost_price_idr: nextBaseCost })
          .eq("id", prod.id);
      }
      notify("success", `Stok masuk +${baseAdded} ${prod.baseUnit} untuk ${prod.name}`);
    },
    [products, currentUser?.fullName, supabase, supabaseUserId, notify],
  );

  const saveCustomer = useCallback(
    (c: Omit<Customer, "id" | "outletId" | "points" | "totalSpentIdr"> & { id?: string }) => {
      const id = c.id || generateUuid();
      setCustomers((prev) => {
        const existing = prev.find((x) => x.id === id);
        if (existing) {
          return prev.map((x) => (x.id === id ? { ...x, ...c } : x));
        }
        return [
          {
            ...c,
            id,
            outletId: activeOutlet.id,
            points: 0,
            totalSpentIdr: 0,
          },
          ...prev,
        ];
      });
      if (supabase && supabaseUserId) {
        supabase
          .from("customers")
          .upsert({
            id,
            outlet_id: activeOutlet.id,
            name: c.name,
            phone: c.phone,
            email: c.email,
            member_tier: c.memberTier,
            notes: c.notes,
          })
          .then(() => {});
      }
      notify("success", "Data pelanggan disimpan");
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const savePromo = useCallback(
    (p: Omit<Promo, "id" | "outletId"> & { id?: string }) => {
      const id = p.id || generateUuid();
      setPromos((prev) => {
        const exists = prev.some((x) => x.id === id);
        const full: Promo = { ...p, id, outletId: activeOutlet.id };
        return exists ? prev.map((x) => (x.id === id ? full : x)) : [full, ...prev];
      });
      if (supabase && supabaseUserId) {
        supabase
          .from("promos")
          .upsert({
            id,
            outlet_id: activeOutlet.id,
            code: p.code,
            name: p.name,
            discount_type: p.discountType,
            discount_value: p.discountValue,
            min_purchase_idr: p.minPurchaseIdr,
            active: p.active,
          })
          .then(() => {});
      }
      notify("success", "Promo disimpan");
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const clockAttendance = useCallback(
    async (input: {
      clockType: "in" | "out";
      photoDataUrl?: string;
      latitude?: number;
      longitude?: number;
      locationLabel: string;
      note: string;
    }) => {
      if (!currentUser) {
        return { ok: false, message: "Silakan login terlebih dahulu." };
      }

      const todayKey = getLocalDateKey();
      const validEmpUuid = resolveValidProfileUuid(currentUser.id, employees);
      let finalLocationLabel = input.locationLabel;
      let distanceMeters: number | null = null;

      if (input.clockType === "in") {
        const currentGate = getTransactionGateStatus({
          user: currentUser,
          attendances,
          unlockRequests: attendanceUnlockRequests,
          closings: dailyClosings,
        });
        if (currentGate.clockInToday) {
          const msg = "Anda sudah melakukan Absen Masuk hari ini.";
          notify("info", msg);
          return { ok: false, message: msg };
        }

        const missedLock = getMissedAttendanceLock({
          user: currentUser,
          attendances,
          unlockRequests: attendanceUnlockRequests,
        });
        if (missedLock) {
          const msg = `Absen terkunci karena tidak ada absen ${missedLock.missedDate}. Minta buka fitur ke Admin dulu.`;
          notify("danger", msg);
          return { ok: false, message: msg };
        }

        const locCheck = validateAttendanceLocation({
          lat: input.latitude,
          lng: input.longitude,
          officeLat: activeOutlet.officeLat,
          officeLng: activeOutlet.officeLng,
          radiusMeters: activeOutlet.attendanceRadiusM,
        });
        distanceMeters = locCheck.distanceMeters;
        if (!locCheck.ok) {
          notify("danger", locCheck.message);
          return { ok: false, message: locCheck.message, distanceMeters };
        }
        finalLocationLabel = locCheck.message;
      } else if (typeof input.latitude === "number" && typeof input.longitude === "number") {
        const locCheck = validateAttendanceLocation({
          lat: input.latitude,
          lng: input.longitude,
          officeLat: activeOutlet.officeLat,
          officeLng: activeOutlet.officeLng,
          radiusMeters: activeOutlet.attendanceRadiusM,
        });
        distanceMeters = locCheck.distanceMeters;
        finalLocationLabel = locCheck.message;
      }

      const rec: AttendanceRecord = {
        id: generateUuid(),
        employeeId: currentUser.id,
        employeeName: currentUser.fullName || "Karyawan",
        clockType: input.clockType,
        photoDataUrl: input.photoDataUrl,
        latitude: input.latitude,
        longitude: input.longitude,
        locationLabel: finalLocationLabel,
        note: input.note || (input.clockType === "in" ? `Absen masuk ${todayKey}` : ""),
        createdAt: new Date().toISOString(),
      };
      setAttendances((prev) => [rec, ...prev]);

      if (supabase && supabaseUserId) {
        const { error } = await supabase.from("attendances").insert({
          id: rec.id,
          outlet_id: activeOutlet.id,
          employee_id: validEmpUuid,
          employee_name: rec.employeeName,
          clock_type: rec.clockType,
          photo_url: rec.photoDataUrl || "",
          latitude: rec.latitude ?? null,
          longitude: rec.longitude ?? null,
          location_label: rec.locationLabel,
          note: rec.note,
        });
        if (error) {
          notify("warning", `Absen tersimpan lokal (sinkron cloud tertunda: ${error.message})`);
          return { ok: true, message: "Absen tercatat lokal", distanceMeters };
        }
      }

      const okMsg =
        input.clockType === "in"
          ? `Absen Masuk berhasil (${finalLocationLabel})`
          : "Absen Pulang tercatat";
      notify("success", okMsg);
      return { ok: true, message: okMsg, distanceMeters };
    },
    [
      currentUser,
      employees,
      attendances,
      attendanceUnlockRequests,
      dailyClosings,
      activeOutlet.id,
      activeOutlet.officeLat,
      activeOutlet.officeLng,
      activeOutlet.attendanceRadiusM,
      supabase,
      supabaseUserId,
      notify,
    ],
  );

  const adminSaveManualAttendance = useCallback(
    async (input: {
      id?: string;
      employeeId: string;
      dateKey: string;
      timeStr: string;
      clockType?: "in" | "out";
      note?: string;
    }) => {
      const targetEmp = employees.find((e) => e.id === input.employeeId);
      if (!targetEmp) {
        notify("warning", "Karyawan tidak ditemukan");
        return;
      }
      const createdDate = new Date(`${input.dateKey}T${input.timeStr || "08:00"}:00`);
      const createdAt = Number.isNaN(createdDate.getTime())
        ? new Date().toISOString()
        : createdDate.toISOString();
      const id = input.id || generateUuid();
      const rec: AttendanceRecord = {
        id,
        employeeId: targetEmp.id,
        employeeName: targetEmp.fullName,
        clockType: input.clockType || "in",
        locationLabel: "Manual Admin",
        note: input.note?.trim() || "Input manual Admin",
        createdAt,
      };

      setAttendances((prev) => {
        const exists = prev.some((a) => a.id === id);
        return exists ? prev.map((a) => (a.id === id ? rec : a)) : [rec, ...prev];
      });

      if (supabase && supabaseUserId) {
        const { error } = await supabase.from("attendances").upsert({
          id,
          outlet_id: activeOutlet.id,
          employee_id: resolveValidProfileUuid(targetEmp.id, employees),
          employee_name: rec.employeeName,
          clock_type: rec.clockType,
          photo_url: "",
          latitude: null,
          longitude: null,
          location_label: rec.locationLabel,
          note: rec.note,
          created_at: rec.createdAt,
        });
        if (error) {
          notify("danger", `Gagal simpan absen manual ke cloud: ${error.message}`);
          return;
        }
      }
      notify("success", `Absen manual ${targetEmp.fullName} tersimpan`);
    },
    [employees, supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const adminDeleteAttendance = useCallback(
    async (attendanceId: string) => {
      setAttendances((prev) => prev.filter((a) => a.id !== attendanceId));
      if (supabase && supabaseUserId) {
        const { error } = await supabase
          .from("attendances")
          .delete()
          .eq("id", attendanceId)
          .eq("outlet_id", activeOutlet.id);
        if (error) {
          notify("warning", `Terhapus lokal (cloud: ${error.message})`);
          return;
        }
      }
      notify("info", "Data absen dihapus");
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const requestAttendanceUnlock = useCallback(
    async (reason: string): Promise<{ ok: boolean; message: string }> => {
      if (!currentUser) {
        return { ok: false, message: "Silakan login terlebih dahulu." };
      }
      const lock = getMissedAttendanceLock({
        user: currentUser,
        attendances,
        unlockRequests: attendanceUnlockRequests,
      });
      if (!lock) {
        return { ok: false, message: "Akses kerja sudah terbuka." };
      }
      if (lock.pendingRequest) {
        return { ok: false, message: "Permintaan buka fitur sudah dikirim dan masih menunggu Admin." };
      }
      const cleanReason = reason.trim();
      if (cleanReason.length < 5) {
        return { ok: false, message: "Alasan wajib diisi minimal 5 karakter." };
      }

      const req: AttendanceUnlockRequest = {
        id: generateUuid(),
        outletId: activeOutlet.id,
        employeeId: currentUser.id,
        employeeName: currentUser.fullName,
        missedDate: lock.missedDate,
        targetDate: lock.targetDate,
        reason: cleanReason,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      setAttendanceUnlockRequests((prev) => [req, ...prev]);

      if (supabase && supabaseUserId) {
        const { error } = await supabase.from("attendance_unlock_requests").insert({
          id: req.id,
          outlet_id: activeOutlet.id,
          employee_id: resolveValidProfileUuid(currentUser.id, employees),
          employee_name: req.employeeName,
          missed_date: req.missedDate,
          target_date: req.targetDate,
          reason: req.reason,
          status: "pending",
        });
        if (error) {
          notify(
            "warning",
            "Permintaan tercatat di perangkat ini. Jalankan SQL migrasi terbaru di Supabase agar Admin menerima request secara realtime.",
          );
          return { ok: true, message: "Permintaan tersimpan lokal" };
        }
      }

      notify("success", "Permintaan buka fitur terkirim ke Admin");
      return { ok: true, message: "Permintaan buka fitur terkirim ke Admin" };
    },
    [
      currentUser,
      attendances,
      attendanceUnlockRequests,
      activeOutlet.id,
      supabase,
      supabaseUserId,
      employees,
      notify,
    ],
  );

  const reviewAttendanceUnlock = useCallback(
    async (requestId: string, decision: "approved" | "rejected") => {
      const reviewerName = currentUser?.fullName || "Admin";
      const reviewedAt = new Date().toISOString();
      setAttendanceUnlockRequests((prev) =>
        prev.map((r) =>
          r.id === requestId ? { ...r, status: decision, reviewedBy: reviewerName, reviewedAt } : r,
        ),
      );

      if (supabase && supabaseUserId) {
        const { error } = await supabase
          .from("attendance_unlock_requests")
          .update({
            status: decision,
            reviewed_by: reviewerName,
            reviewed_at: reviewedAt,
          })
          .eq("id", requestId)
          .eq("outlet_id", activeOutlet.id);
        if (error) {
          notify("danger", `Gagal update status di Supabase: ${error.message}`);
          return;
        }
      }
      notify(
        decision === "approved" ? "success" : "info",
        decision === "approved" ? "Akses absen & transaksi staf dibuka" : "Permintaan ditolak",
      );
    },
    [currentUser?.fullName, supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const deleteAttendanceUnlock = useCallback(
    async (requestId: string) => {
      setAttendanceUnlockRequests((prev) => prev.filter((r) => r.id !== requestId));
      if (supabase && supabaseUserId) {
        await supabase
          .from("attendance_unlock_requests")
          .delete()
          .eq("id", requestId)
          .eq("outlet_id", activeOutlet.id);
      }
      notify("info", "Riwayat permintaan buka fitur dihapus");
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const closeTransactionsToday = useCallback(
    async (input: {
      scope: "global" | "user";
      targetEmployeeId?: string;
      note?: string;
    }): Promise<{ ok: boolean; message: string }> => {
      const todayKey = getLocalDateKey();
      const targetEmp =
        input.scope === "user" && input.targetEmployeeId
          ? employees.find((e) => e.id === input.targetEmployeeId) || null
          : null;
      if (input.scope === "user" && !targetEmp) {
        return { ok: false, message: "Pilih staf yang akan di-closing terlebih dahulu." };
      }

      const duplicate = dailyClosings.find(
        (c) =>
          c.isClosed &&
          c.dateKey === todayKey &&
          c.scope === input.scope &&
          (input.scope === "global" ||
            c.targetEmployeeId === targetEmp?.id ||
            normalizeEmployeeKey(c.targetEmployeeName) === normalizeEmployeeKey(targetEmp?.fullName)),
      );
      if (duplicate) {
        return {
          ok: false,
          message:
            input.scope === "global"
              ? "Closing global hari ini sudah aktif."
              : `${targetEmp?.fullName} sudah closing hari ini.`,
        };
      }

      const rec: DailyClosing = {
        id: generateUuid(),
        outletId: activeOutlet.id,
        dateKey: todayKey,
        scope: input.scope,
        targetEmployeeId: targetEmp?.id,
        targetEmployeeName: targetEmp?.fullName || "",
        isClosed: true,
        canceledEmployeeIds: [],
        closedByName: currentUser?.fullName || "Admin",
        note: input.note?.trim() || "",
        closedAt: new Date().toISOString(),
      };
      setDailyClosings((prev) => [rec, ...prev]);

      if (supabase && supabaseUserId) {
        const { error } = await supabase.from("daily_closings").insert({
          id: rec.id,
          outlet_id: activeOutlet.id,
          date_key: rec.dateKey,
          scope: rec.scope,
          target_employee_id:
            input.scope === "user" ? resolveValidProfileUuid(targetEmp?.id, employees) : null,
          target_employee_name: rec.targetEmployeeName,
          is_closed: true,
          canceled_employee_ids: [],
          closed_by_name: rec.closedByName,
          note: rec.note,
          closed_at: rec.closedAt,
        });
        if (error) {
          notify(
            "warning",
            "Closing tersimpan lokal. Jalankan SQL migrasi terbaru di Supabase agar sinkron ke semua HP kasir.",
          );
          return { ok: true, message: "Closing tersimpan lokal" };
        }
      }

      const okMsg =
        input.scope === "global"
          ? "Transaksi toko (Global) ditutup hari ini"
          : `Transaksi ${targetEmp?.fullName} ditutup hari ini`;
      notify("success", okMsg);
      return { ok: true, message: okMsg };
    },
    [employees, dailyClosings, activeOutlet.id, currentUser?.fullName, supabase, supabaseUserId, notify],
  );

  const cancelClosingToday = useCallback(
    async (input: { closingId: string; targetEmployee?: Employee | null }) => {
      const existing = dailyClosings.find((c) => c.id === input.closingId);
      if (!existing) return;

      if (existing.scope === "global" && input.targetEmployee) {
        const emp = input.targetEmployee;
        const tokens = [emp.id, normalizeEmployeeKey(emp.fullName)].filter(Boolean);
        const nextCanceled = Array.from(new Set([...existing.canceledEmployeeIds, ...tokens]));
        setDailyClosings((prev) =>
          prev.map((c) =>
            c.id === existing.id ? { ...c, canceledEmployeeIds: nextCanceled } : c,
          ),
        );
        if (supabase && supabaseUserId) {
          await supabase
            .from("daily_closings")
            .update({
              canceled_employee_ids: nextCanceled,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existing.id)
            .eq("outlet_id", activeOutlet.id);
        }
        notify("info", `Closing dibatalkan khusus untuk ${emp.fullName}`);
        return;
      }

      setDailyClosings((prev) =>
        prev.map((c) => (c.id === existing.id ? { ...c, isClosed: false } : c)),
      );
      if (supabase && supabaseUserId) {
        await supabase
          .from("daily_closings")
          .update({
            is_closed: false,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
          .eq("outlet_id", activeOutlet.id);
      }
      notify(
        "info",
        existing.scope === "global"
          ? "Closing Global dibatalkan — kasir bisa transaksi lagi"
          : `Closing ${existing.targetEmployeeName} dibatalkan`,
      );
    },
    [dailyClosings, supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const loadMonthlyEmployeeData = useCallback(
    async (targetMonthKey: string) => {
      const mk = targetMonthKey || getLocalMonthKey();
      setMonthlyBonusData((prev) => ({ ...prev, monthKey: mk, loading: true }));
      if (!supabase || !supabaseUserId || !isOnline) {
        setMonthlyBonusData((prev) => ({ ...prev, monthKey: mk, loading: false }));
        return;
      }

      const { startIso, endIso } = getLocalMonthRangeIso(mk);
      const baseCols =
        "id, client_tx_id, outlet_id, cashier_id, cashier_name, customer_id, customer_name, invoice_no, status, subtotal_idr, discount_idr, tax_idr, total_idr, payment_method, notes, created_at";

      let txQuery = await supabase
        .from("transactions")
        .select(`${baseCols}, bonus_rate, bonus_exempt`)
        .eq("outlet_id", activeOutlet.id)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(1000);

      if (txQuery.error && (txQuery.error.message || "").includes("bonus_")) {
        txQuery = (await supabase
          .from("transactions")
          .select(baseCols)
          .eq("outlet_id", activeOutlet.id)
          .gte("created_at", startIso)
          .lt("created_at", endIso)
          .order("created_at", { ascending: false })
          .limit(1000)) as typeof txQuery;
      }

      const [attQuery, manualQuery] = await Promise.all([
        supabase
          .from("attendances")
          .select("id, employee_id, employee_name, clock_type, location_label, note, created_at")
          .eq("outlet_id", activeOutlet.id)
          .gte("created_at", startIso)
          .lt("created_at", endIso)
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("manual_bonuses")
          .select("*")
          .eq("outlet_id", activeOutlet.id)
          .eq("month_key", mk)
          .order("created_at", { ascending: false })
          .limit(300),
      ]);

      const mappedTxs: Transaction[] = (txQuery.data || []).map((t) => {
        const row = t as Record<string, unknown>;
        return {
          id: String(row.id),
          clientTxId: String(row.client_tx_id || row.id),
          outletId: String(row.outlet_id || activeOutlet.id),
          cashierId: row.cashier_id ? String(row.cashier_id) : undefined,
          cashierName: String(row.cashier_name || "Kasir"),
          customerId: row.customer_id ? String(row.customer_id) : undefined,
          customerName: String(row.customer_name || "Umum"),
          invoiceNo: String(row.invoice_no || ""),
          status: (row.status as Transaction["status"]) || "paid",
          subtotalIdr: Number(row.subtotal_idr || 0),
          discountIdr: Number(row.discount_idr || 0),
          taxIdr: Number(row.tax_idr || 0),
          totalIdr: Number(row.total_idr || 0),
          paymentMethod: (row.payment_method as PaymentMethod) || "cash",
          items: [],
          payments: [],
          notes: String(row.notes || ""),
          bonusRate:
            row.bonus_rate !== undefined && row.bonus_rate !== null
              ? Number(row.bonus_rate)
              : undefined,
          bonusExempt: Boolean(row.bonus_exempt),
          createdAt: String(row.created_at || new Date().toISOString()),
          synced: true,
        };
      });

      const mappedAtts: AttendanceRecord[] = (attQuery.data || []).map((a) => {
        const row = a as Record<string, unknown>;
        return {
          id: String(row.id),
          employeeId: row.employee_id ? String(row.employee_id) : undefined,
          employeeName: String(row.employee_name || ""),
          clockType: row.clock_type === "out" ? "out" : "in",
          locationLabel: String(row.location_label || ""),
          note: String(row.note || ""),
          createdAt: String(row.created_at || new Date().toISOString()),
        };
      });

      if (manualQuery.data) {
        const mappedManual: ManualBonusRecord[] = manualQuery.data.map((m) => {
          const row = m as Record<string, unknown>;
          const rawKind = String(row.kind || "add");
          const kind: ManualBonusKind =
            rawKind === "subtract" || rawKind === "withdraw" ? rawKind : "add";
          return {
            id: String(row.id),
            outletId: String(row.outlet_id),
            employeeId: row.employee_id ? String(row.employee_id) : undefined,
            employeeName: String(row.employee_name || ""),
            employeeEmail: row.employee_email ? String(row.employee_email) : "",
            kind,
            amountIdr: Math.abs(Number(row.amount_idr || 0)),
            note: String(row.note || ""),
            dateKey: String(row.date_key || ""),
            monthKey: String(row.month_key || mk),
            createdBy: String(row.created_by || "Admin"),
            createdAt: String(row.created_at || new Date().toISOString()),
          };
        });
        setManualBonuses((prev) => {
          const others = prev.filter((p) => p.monthKey !== mk);
          return [...mappedManual, ...others];
        });
      }

      setMonthlyBonusData({
        monthKey: mk,
        transactions: mappedTxs,
        attendances: mappedAtts,
        loading: false,
      });
    },
    [supabase, supabaseUserId, isOnline, activeOutlet.id],
  );

  const saveManualBonus = useCallback(
    async (input: {
      id?: string;
      employeeId?: string;
      employeeName: string;
      employeeEmail?: string;
      kind: ManualBonusKind;
      amountIdr: number;
      note: string;
      dateKey?: string;
    }) => {
      const amountIdr = Math.abs(Math.round(Number(input.amountIdr || 0)));
      if (amountIdr <= 0) {
        return { ok: false, message: "Nominal bonus wajib lebih dari Rp 0." };
      }
      const existing = input.id ? manualBonuses.find((m) => m.id === input.id) : undefined;
      const dateKey = (input.dateKey || existing?.dateKey || getLocalDateKey()).slice(0, 10);
      const monthKey = dateKey.slice(0, 7) || getLocalMonthKey();
      const id = input.id || generateUuid();
      const defaultNote =
        input.kind === "subtract"
          ? "Koreksi pengurangan bonus"
          : input.kind === "withdraw"
            ? "Ambil bonus sebagian"
            : "Bonus manual";

      const record: ManualBonusRecord = {
        id,
        outletId: activeOutlet.id,
        employeeId: input.employeeId || existing?.employeeId,
        employeeName: input.employeeName,
        employeeEmail: input.employeeEmail || existing?.employeeEmail || "",
        kind: input.kind,
        amountIdr,
        note: input.note.trim() || defaultNote,
        dateKey,
        monthKey,
        createdBy: currentUser?.fullName || existing?.createdBy || "Admin",
        createdAt: existing?.createdAt || new Date().toISOString(),
      };

      setManualBonuses((prev) =>
        existing ? prev.map((m) => (m.id === id ? record : m)) : [record, ...prev],
      );

      if (supabase && supabaseUserId) {
        const validEmpUuid = resolveValidProfileUuid(record.employeeId, employees);
        const { error } = await supabase.from("manual_bonuses").upsert({
          id: record.id,
          outlet_id: record.outletId,
          employee_id: validEmpUuid,
          employee_name: record.employeeName,
          employee_email: record.employeeEmail || "",
          kind: record.kind,
          amount_idr: record.amountIdr,
          note: record.note,
          date_key: record.dateKey,
          month_key: record.monthKey,
          created_by: record.createdBy,
          updated_at: new Date().toISOString(),
        });
        if (error) {
          notify("warning", `Tersimpan lokal. Jalankan SQL bonus di Supabase: ${error.message}`);
          return { ok: true, message: "Disimpan lokal" };
        }
      }

      const label =
        record.kind === "subtract"
          ? "Bonus dikurangi"
          : record.kind === "withdraw"
            ? "Ambil bonus dicatat"
            : existing
              ? "Riwayat bonus diperbarui"
              : "Bonus manual ditambahkan";
      notify("success", `${label} untuk ${record.employeeName}`);
      return { ok: true, message: label };
    },
    [manualBonuses, activeOutlet.id, currentUser?.fullName, employees, supabase, supabaseUserId, notify],
  );

  const deleteManualBonus = useCallback(
    async (bonusId: string) => {
      setManualBonuses((prev) => prev.filter((m) => m.id !== bonusId));
      if (supabase && supabaseUserId) {
        const { error } = await supabase
          .from("manual_bonuses")
          .delete()
          .eq("id", bonusId)
          .eq("outlet_id", activeOutlet.id);
        if (error) {
          notify("warning", `Terhapus lokal (${error.message})`);
          return;
        }
      }
      notify("info", "Riwayat bonus dihapus");
    },
    [supabase, supabaseUserId, activeOutlet.id, notify],
  );

  const sendTestNotification = useCallback(async () => {
    if (!supabase || !supabaseUserId) {
      notify("warning", "Mode Demo aktif: isi & login Supabase dahulu untuk mengetes Edge Function");
      return { ok: false, message: "Belum terhubung ke Supabase" };
    }
    const { error } = await invokeEdgeFunction(supabase, "notify-event", {
      event_type: "test_connection",
      outlet_id: activeOutlet.id,
      payload: {},
    });
    if (error) return { ok: false, message: error };
    notify("success", "Tes notifikasi dikirim ke Telegram Bot & Firebase FCM!");
    return { ok: true, message: "Terkirim ke Telegram & Firebase" };
  }, [supabase, supabaseUserId, activeOutlet.id, notify]);

  const applyWebOtaUpdate = useCallback(async () => {
    if (!updateState.manifest) return;
    await applyCleanWebUpdate(updateState.manifest.webVersion);
  }, [updateState.manifest]);

  return (
    <PosContext.Provider
      value={{
        brand,
        deviceInfo,
        updateState,
        refreshGitHubConfig,
        applyWebOtaUpdate,
        isOnline,
        isBootstrapping: !isHydrated || (!currentUser && isRestoringSession),
        isDemoMode,
        cloudSessionActive: Boolean(supabase && supabaseUserId),
        supabaseConnected: isSupabaseConfigured(integrations),
        integrations,
        saveIntegrations,
        outlets,
        activeOutlet,
        setActiveOutletId,
        updateOutlet,
        employees,
        currentUser,
        loginWithPin,
        loginWithSupabaseEmail,
        registerOwnerSupabase,
        loginDemoUser,
        lockOperatorScreen,
        logout,
        saveEmployee,
        createStaffAccount,
        categories,
        products,
        saveProduct,
        deleteProduct,
        addBarcodeToCart,
        cart,
        selectedCustomerId,
        setSelectedCustomerId,
        selectedPromoId,
        setSelectedPromoId,
        manualDiscountIdr,
        setManualDiscountIdr,
        cartTotals,
        addToCart,
        updateCartItem,
        removeCartItem,
        clearCart,
        holdOrders,
        holdCurrentCart,
        resumeHoldOrder,
        transactions,
        offlineQueueCount: offlineQueue.length,
        syncOfflineQueue,
        checkoutCart,
        simulateMidtransSettled,
        regenerateMidtransPayment,
        voidRequests,
        requestVoidOrRefund,
        localApproveVoid,
        deleteTransaction,
        stockMovements,
        recordStockOpname,
        recordSupplierPurchase,
        customers,
        promos,
        saveCustomer,
        savePromo,
        attendances,
        attendanceUnlockRequests,
        dailyClosings,
        transactionGate,
        clockAttendance,
        adminSaveManualAttendance,
        adminDeleteAttendance,
        requestAttendanceUnlock,
        reviewAttendanceUnlock,
        deleteAttendanceUnlock,
        closeTransactionsToday,
        cancelClosingToday,
        manualBonuses,
        monthlyBonusData,
        loadMonthlyEmployeeData,
        saveManualBonus,
        deleteManualBonus,
        keepScreenOn: keepScreenOnState,
        toggleKeepScreenOn: setKeepScreenOnState,
        sendTestNotification,
        confirmActionPin,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
      <PinConfirmModal
        open={Boolean(pinPrompt)}
        actionLabel={pinPrompt?.actionLabel || ""}
        expectedPin={activeOutlet.actionPin || DEFAULT_ACTION_PIN}
        onConfirm={() => {
          const current = pinPromptRef.current;
          setPinPrompt(null);
          current?.resolve(true);
        }}
        onCancel={() => {
          const current = pinPromptRef.current;
          setPinPrompt(null);
          current?.resolve(false);
        }}
      />
    </PosContext.Provider>
  );
}

export function usePos() {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error("usePos must be used within PosProvider");
  return ctx;
}
