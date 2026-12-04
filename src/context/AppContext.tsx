import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  NavScreen,
  Product,
  SaleRecord,
  CreditBill,
  Expense,
  PurchaseBill,
  PartyLedgerEntry,
  Party,
} from '../types';
import {
  ApiProduct,
  ApiCustomer,
  ApiBrand,
  ApiUnit,
  ApiSupplier,
  ApiCreditBill,
  ApiExpense,
  ApiSale,
  AUTH_SESSION_KEY,
  AUTH_SESSION_EXPIRED_EVENT,
  AUTH_SESSION_REFRESHED_EVENT,
  AuthSession,
  CreateProductPayload,
  StockAdjustmentPayload,
  SupplierPayload,
  SupplierPaymentGroupDecision,
  SupplierPaymentMethod,
  createCustomerRequest,
  createBrandRequest,
  createUnitRequest,
  updateUnitRequest,
  createProductRequest,
  createStockAdjustmentRequest,
  createSaleRequest,
  createCustomerPaymentRequest,
  getCustomerCreditBillsRequest,
  createCustomerCreditBillRequest,
  deleteCustomerCreditBillRequest,
  recordManualCreditBillPaymentRequest,
  cancelSaleCreditBillRequest,
  settleCreditBillRefundRequest,
  createExpenseRequest,
  getExpensesRequest,
  updateExpenseRequest,
  getSupplierLedgerReport,
  createPurchaseRequest,
  createSupplierPaymentRequest,
  cancelPurchaseRequest,
  settleSupplierRefundRequest,
  createSupplierRequest,
  getBrands,
  getCustomers,
  getProducts,
  getProductRequest,
  getSuppliers,
  getUnits,
  loginRequest,
  logoutRequest,
  UpdateProductPayload,
  CreateSalePayload,
  CreateCreditBillPayload,
  CreatePurchasePayload,
  ExpensePayload,
  PaymentMethod,
  CustomerPayload,
  updateCustomerRequest,
  updateProductRequest,
  updateSupplierRequest,
  UserRole,
} from '../services/api';
import { formatCurrency } from '../utils/currency';
import { getSaleCouponErrorMessage, normalizeCouponCode } from '../utils/coupons';
import { isUnitQuantityValid } from '../utils/unitQuantity';

const toPaymentMethodLabel = (method: PaymentMethod | 'STORE_CREDIT') => ({
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  STORE_CREDIT: 'Store credit',
})[method];

const mapCreditBill = (bill: ApiCreditBill): CreditBill => ({
  id: bill.id,
  saleId: bill.saleId,
  customerId: bill.customerId,
  paidAmount: Number(bill.paidAmount),
  billDate: bill.billDate,
  billNumber: bill.billNumber,
  partyName: bill.partyName,
  gstin: '',
  term: bill.term,
  status: bill.status,
  priorBalance: Number(bill.priorBalance),
  billAmount: Number(bill.billAmount),
  netDue: Number(bill.netDue),
  dueDate: bill.dueDate,
  cancellationExpiresAt: bill.cancellationExpiresAt || undefined,
  cancellationEligible: bill.cancellationEligible === true,
  remarks: bill.remarks || undefined,
  invoiceReference: bill.invoiceReference || undefined,
  saleItems: bill.saleItems?.map((item) => ({ ...item, quantity: Number(item.quantity) })),
  cancelledAt: bill.cancelledAt || undefined,
  cancellationReason: bill.cancellationReason || undefined,
  cancelledByName: bill.cancelledByName || undefined,
  actualReceivedAmount: bill.actualReceivedAmount == null ? undefined : Number(bill.actualReceivedAmount),
  paymentCorrections: bill.paymentCorrections?.map((correction) => ({ ...correction, amount: Number(correction.amount) })),
  refundPayable: Number(bill.refundPayable || 0),
  refunds: bill.refunds?.map((refund) => ({ ...refund, amount: Number(refund.amount) })),
  payments: bill.payments?.map((payment) => ({ ...payment, amount: Number(payment.amount) })),
});

const mapSupplierLedgerReports = (ledgers: any[]) => {
  const purchaseRows: PurchaseBill[] = [];
  const ledgerRows: PartyLedgerEntry[] = [];
  for (const ledger of ledgers) {
    for (const purchase of ledger.purchases || []) {
      const invoiceNumber = purchase.supplierInvoiceNumber || purchase.purchaseNumber;
      const amountPaid = Number(purchase.paid) || 0;
      const totalAmount = Number(purchase.total) || 0;
      const creditApplied = Number(purchase.creditApplied) || 0;
      const outstanding = Number(purchase.outstanding) || 0;
      purchaseRows.push({
        id: purchase.id,
        supplierId: ledger.supplier?.id,
        status: purchase.status === 'CANCELLED' ? 'CANCELLED' : outstanding > 0 ? (amountPaid + creditApplied > 0 ? 'PARTIALLY_PAID' : 'UNPAID') : 'PAID',
        invoiceNumber,
        partyName: ledger.supplier?.name || '',
        invoiceDate: String(purchase.date || '').slice(0, 10),
        createdAt: purchase.createdAt ? String(purchase.createdAt) : undefined,
        items: (purchase.items || []).map((item: any) => ({
          id: item.id,
          productId: item.productId || undefined,
          name: item.productName || 'Product',
          unit: item.unitName || '',
          quantity: Number(item.quantity) || 0,
          sellingPrice: 0,
          purchaseRate: Number(item.purchaseRate) || 0,
          mrp: null,
          totalAmount: Number(item.lineTotal) || 0,
        })),
        subtotal: totalAmount,
        taxShipping: 0,
        totalAmount,
        amountPaid,
        supplierCreditApplied: creditApplied,
        outstandingBalance: outstanding,
        payments: (purchase.payments || []).map((payment: any) => ({
          id: payment.id,
          paymentGroupId: payment.paymentGroupId ?? null,
          amount: Number(payment.amount) || 0,
          method: payment.method,
          date: String(payment.date || ''),
          receiptNumber: payment.receiptNumber ?? null,
        })),
        cancellation: purchase.cancellation ? {
          reason: purchase.cancellation.reason,
          cancelledAt: purchase.cancellation.cancelledAt,
          cancellationMode: purchase.cancellation.cancellationMode,
          refund: purchase.cancellation.refund ? {
            amount: Number(purchase.cancellation.refund.amount) || 0,
            settled: Number(purchase.cancellation.refund.settled) || 0,
            pending: Number(purchase.cancellation.refund.pending) || 0,
            status: purchase.cancellation.refund.status,
          } : undefined,
        } : undefined,
      });
      (purchase.payments || []).forEach((payment: any) => ledgerRows.push({
        id: payment.id,
        supplierId: ledger.supplier?.id,
        partyName: ledger.supplier?.name || '',
        invoiceNumber,
        invoiceDate: String(purchase.date || '').slice(0, 10),
        billAmount: 0,
        paymentDate: String(payment.date || '').slice(0, 10),
        amountPaid: Number(payment.amount) || 0,
        outstandingBalance: outstanding,
        transactionType: 'PAYMENTS',
        paymentMode: toPaymentMethodLabel(payment.method) || payment.method,
        receiptNumber: payment.receiptNumber ?? null,
        partyType: 'supplier',
      }));
      (purchase.reallocations || []).forEach((allocation: any) => ledgerRows.push({
        id: allocation.id,
        supplierId: ledger.supplier?.id,
        partyName: ledger.supplier?.name || '',
        invoiceNumber,
        invoiceDate: String(purchase.date || '').slice(0, 10),
        billAmount: 0,
        paymentDate: String(allocation.date || '').slice(0, 10),
        amountPaid: Number(allocation.amount) || 0,
        outstandingBalance: outstanding,
        transactionType: 'PAYMENTS',
        paymentMode: `Reallocated ${toPaymentMethodLabel(allocation.method) || allocation.method}`,
        receiptNumber: allocation.receiptNumber ?? null,
        partyType: 'supplier',
      }));
    }
  }
  purchaseRows.sort((left, right) => right.invoiceDate.localeCompare(left.invoiceDate));
  return { purchaseRows, ledgerRows };
};

const DEMO_STORAGE_PREFIX = 'able_lubes_demo_v1_';
const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const loadAuthSession = (): AuthSession | null => {
  try {
    const saved = localStorage.getItem(AUTH_SESSION_KEY);
    if (saved) return JSON.parse(saved) as AuthSession;

    // Migrate sessions created before persistent login was enabled.
    const previousTabSession = sessionStorage.getItem(AUTH_SESSION_KEY);
    if (!previousTabSession) return null;
    localStorage.setItem(AUTH_SESSION_KEY, previousTabSession);
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    return JSON.parse(previousTabSession) as AuthSession;
  } catch {
    return null;
  }
};

const mapExpense = (expense: ApiExpense): Expense => ({
  id: expense.id,
  date: String(expense.expenseDate).slice(0, 10),
  description: expense.description || '',
  amount: Number(expense.amount) || 0,
  category: expense.category || '',
  paymentMethod: expense.paymentMethod === 'UPI' ? 'UPI' : 'Cash',
  notes: expense.notes || undefined,
});

const mapProduct = (product: ApiProduct): Product => ({
  id: product.id,
  name: product.name,
  sku: product.sku || '',
  brandId: product.brandId || (typeof product.brand === 'object' ? product.brand?.id : undefined),
  unitId: product.unitId,
  hsn: '',
  brand: typeof product.brand === 'string' ? product.brand : product.brand?.name || product.brandName || '',
  unit: product.unitSymbol || (typeof product.unit === 'object' ? product.unit?.symbol : undefined) || product.unitName || (typeof product.unit === 'string' ? product.unit : undefined) || (typeof product.unit === 'object' ? product.unit?.name : undefined) || '',
  unitName: product.unitName || (typeof product.unit === 'object' ? product.unit?.name : undefined) || (typeof product.unit === 'string' ? product.unit : undefined) || product.unitSymbol || '',
  unitAllowsDecimals: product.unitAllowsDecimals ?? (typeof product.unit === 'object' ? product.unit?.allowsDecimals : undefined) ?? false,
  unitMeasurementType: product.unitMeasurementType ?? (typeof product.unit === 'object' ? product.unit?.measurementType : undefined) ?? 'QUANTITY',
  sellingPrice: Number(product.sellingPrice),
  purchaseRate: Number(product.purchaseRate),
  mrp: Number(product.mrp),
  quantity: Number(product.currentStock),
  batches: (product.batches || []).map((batch) => ({
    id: batch.id,
    label: batch.label,
    purchaseRate: Number(batch.purchaseRate),
    sellingRate: Number(batch.sellingRate),
    mrp: batch.mrp == null ? null : Number(batch.mrp),
    isDefaultSellingRate: Boolean(batch.isDefaultSellingRate),
    receivedQuantity: Number(batch.receivedQuantity ?? batch.remainingQuantity),
    remainingQuantity: Number(batch.remainingQuantity),
    receivedAt: batch.receivedAt,
    source: batch.source,
  })),
  status: product.active === false ? 'Inactive' : 'Active',
  minThreshold: 10,
});

const mapCustomer = (customer: ApiCustomer): Party => ({
  id: customer.id,
  name: customer.name,
  phone: customer.phone || '',
  address: customer.address || '',
  active: customer.active !== false,
  availableStoreCredit: Number(customer.availableStoreCredit) || 0,
  type: 'customer',
});

const mapSupplier = (supplier: ApiSupplier): Party => ({
  id: supplier.id,
  name: supplier.name,
  phone: supplier.phone || '',
  address: supplier.address || '',
  active: supplier.active !== false,
  type: 'supplier',
});

interface ToastInfo {
  id: string;
  message: string;
  type?: 'success' | 'info' | 'warning' | 'error';
}

interface AppContextType {
  authSession: AuthSession | null;
  login: (email: string, password: string, expectedRole: UserRole) => Promise<void>;
  logout: () => void;
  masterDataLoading: boolean;
  masterDataError: string | null;
  customerLoading: boolean;
  customerError: string | null;
  supplierLoading: boolean;
  supplierError: string | null;
  catalogLoading: boolean;
  catalogError: string | null;
  activeScreen: NavScreen;
  setActiveScreen: (screen: NavScreen) => void;
  creditBillPartyTarget: { type: 'customers' | 'suppliers'; name: string } | null;
  setCreditBillPartyTarget: (target: { type: 'customers' | 'suppliers'; name: string } | null) => void;
  searchModalOpen: boolean;
  setSearchModalOpen: (open: boolean) => void;
  toast: ToastInfo | null;
  showToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  hideToast: () => void;

  // Products
  products: Product[];
  refreshProducts: () => Promise<void>;
  brands: ApiBrand[];
  units: ApiUnit[];
  createBrand: (name: string) => Promise<ApiBrand>;
  createUnit: (name: string, symbol: string | null, measurementType: ApiUnit['measurementType']) => Promise<ApiUnit>;
  updateUnit: (id: string, payload: { name: string; symbol: string | null; measurementType: ApiUnit['measurementType'] }) => Promise<ApiUnit>;
  addProduct: (product: CreateProductPayload) => Promise<Product>;
  updateProduct: (id: string, updates: UpdateProductPayload) => Promise<void>;
  adjustProductStock: (
    id: string,
    quantity: number,
    reason?: string,
    batchDetails?: { inventoryBatchId?: string; purchaseRate?: number; sellingRate?: number; mrp?: number | null },
  ) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;

  addSale: (sale: Omit<SaleRecord, 'id'>) => Promise<ApiSale | false>;

  // Credit Bills
  creditBills: CreditBill[];
  creditBillLoading: boolean;
  creditBillError: string | null;
  refreshCreditBillDetails: (id: string) => Promise<CreditBill>;
  addCreditBill: (bill: Omit<CreditBill, 'id'> & { customerId?: string }) => Promise<boolean>;
  deleteCreditBill: (id: string) => Promise<boolean>;
  cancelCreditBillSale: (id: string, reason: string, refundMode: 'PENDING' | 'NOW', actualPayments: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER' }>, refunds: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string; originalPaymentId?: string }>, actualReceivedConfirmed: boolean) => Promise<boolean>;
  settleCreditBillRefund: (id: string, amount: number, method: 'CASH' | 'UPI' | 'BANK' | 'OTHER', reference: string | undefined, idempotencyKey: string, originalPaymentId?: string) => Promise<boolean>;
  collectCreditPayment: (billNumber: string, amount: number, paymentMethod: string) => Promise<boolean>;

  // Expenses
  expenses: Expense[];
  addExpense: (expense: Omit<Expense, 'id'>) => Promise<boolean>;
  updateExpense: (id: string, updates: Partial<Expense>) => Promise<boolean>;

  // Purchase Bills
  purchases: PurchaseBill[];
  addPurchaseBill: (bill: Omit<PurchaseBill, 'id'>, paymentMethod: SupplierPaymentMethod, idempotencyKey: string) => Promise<boolean>;
  cancelPurchaseBill: (id: string, input: { idempotencyKey: string; previewToken: string; reason: string; paymentGroupDecisions: SupplierPaymentGroupDecision[]; refundNow: Array<{ originalPaymentId: string; amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string }>; refundPending: Array<{ originalPaymentId: string; amount: number }>; refundDate?: string }) => Promise<boolean>;
  settleSupplierRefund: (id: string, input: { idempotencyKey: string; settledAt?: string; refunds: Array<{ originalPaymentId: string; amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string }> }) => Promise<boolean>;

  // Party Ledger
  customers: Party[];
  refreshCustomers: () => Promise<void>;
  addCustomer: (customer: CustomerPayload) => Promise<void>;
  updateCustomer: (id: string, updates: Partial<CustomerPayload>) => Promise<void>;
  deactivateCustomer: (id: string) => Promise<void>;
  suppliers: Party[];
  addSupplier: (supplier: SupplierPayload) => Promise<void>;
  updateSupplier: (id: string, updates: Partial<SupplierPayload>) => Promise<void>;
  deactivateSupplier: (id: string) => Promise<void>;
  supplierLedger: PartyLedgerEntry[];
  refreshSupplierFinancials: (supplierId: string) => Promise<boolean>;
  recordSupplierPayment: (invoiceNumber: string, partyName: string, amount: number, paymentDate: string, paymentMode: string, purchaseId: string, outstandingBalance: number, invoiceDate?: string) => Promise<boolean>;

  // Quick Action Modals
  quickCollectTarget: { party: string; bill: string; amount: number } | null;
  setQuickCollectTarget: (target: { party: string; bill: string; amount: number } | null) => void;
  activeReceiptToPrint: {
    title: string;
    refNumber: string;
    date: string;
    party: string;
    items?: Array<{ name: string; qty: number; price: number; total: number; unit?: string }>;
    subtotal?: number;
    billDiscount?: number;
    couponCode?: string;
    couponDiscount?: number;
    total: number;
    mode: string;
    creditStatement?: {
      status: string;
      dueDate?: string;
      creditTerm?: string;
      billAmount: number;
      amountPaid: number;
      balanceDue: number;
    };
  } | null;
  setActiveReceiptToPrint: (receipt: any) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const supplierPaymentRequestKeys = useRef(new Map<string, string>());
  const [authSession, setAuthSession] = useState<AuthSession | null>(loadAuthSession);

  useEffect(() => {
    const handleSessionRefreshed = (event: Event) => {
      const session = (event as CustomEvent<AuthSession>).detail;
      if (session?.token && session.user?.id) setAuthSession(session);
    };
    const handleSessionExpired = () => {
      setAuthSession(null);
      setActiveScreen('dashboard');
    };
    window.addEventListener(AUTH_SESSION_REFRESHED_EVENT, handleSessionRefreshed);
    window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => {
      window.removeEventListener(AUTH_SESSION_REFRESHED_EVENT, handleSessionRefreshed);
      window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, []);
  const [masterDataLoading, setMasterDataLoading] = useState(false);
  const [masterDataError, setMasterDataError] = useState<string | null>(null);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [supplierError, setSupplierError] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [activeScreen, setActiveScreen] = useState<NavScreen>('dashboard');
  const [creditBillPartyTarget, setCreditBillPartyTarget] = useState<{ type: 'customers' | 'suppliers'; name: string } | null>(null);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastInfo | null>(null);

  // Quick interactive targets
  const [quickCollectTarget, setQuickCollectTarget] = useState<{
    party: string;
    bill: string;
    amount: number;
  } | null>(null);

  const [activeReceiptToPrint, setActiveReceiptToPrint] = useState<any>(null);

  // Server records are held in memory only as view data; persistent business records come from the API.
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<ApiBrand[]>([]);
  const [units, setUnits] = useState<ApiUnit[]>([]);
  const [creditBills, setCreditBills] = useState<CreditBill[]>([]);
  const [creditBillLoading, setCreditBillLoading] = useState(false);
  const [creditBillError, setCreditBillError] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [purchases, setPurchases] = useState<PurchaseBill[]>([]);
  const [supplierLedger, setSupplierLedger] = useState<PartyLedgerEntry[]>([]);
  const [customers, setCustomers] = useState<Party[]>([]);
  const [suppliers, setSuppliers] = useState<Party[]>([]);

  // Remove legacy browser-cached CRM records. Saved business records load from the API.
  useEffect(() => {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(DEMO_STORAGE_PREFIX) || key === 'able_lubes_purchase_draft_v1' || key?.startsWith('able_lubes_purchase_draft_v1:')) {
        localStorage.removeItem(key);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token) {
      setMasterDataError(null);
      return;
    }

    setMasterDataLoading(true);
    setMasterDataError(null);
    getProducts(token).then((result) => {
      if (cancelled) return;
      setProducts(result.map(mapProduct));
      setMasterDataError(null);
    }).catch((error) => {
      if (!cancelled) setMasterDataError(error instanceof Error ? error.message : 'Products could not be loaded.');
    }).finally(() => {
      if (!cancelled) setMasterDataLoading(false);
    });

    return () => { cancelled = true; };
  }, [authSession?.token]);

  const refreshProducts = async (): Promise<void> => {
    if (!authSession) return;
    setMasterDataLoading(true);
    setMasterDataError(null);
    try {
      const result = await getProducts(authSession.token);
      setProducts(result.map(mapProduct));
    } catch (error) {
      setMasterDataError(error instanceof Error ? error.message : 'Unable to load products. Please try again.');
      throw error;
    } finally {
      setMasterDataLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token) {
      setCreditBills([]);
      setCreditBillError(null);
      setCreditBillLoading(false);
      return;
    }
    setCreditBillLoading(true);
    setCreditBillError(null);
    getCustomerCreditBillsRequest(token)
      .then((rows) => { if (!cancelled) setCreditBills(rows.map(mapCreditBill)); })
      .catch((error) => {
        if (!cancelled) setCreditBillError(error instanceof Error ? error.message : 'Customer credit bills could not be loaded.');
      })
      .finally(() => { if (!cancelled) setCreditBillLoading(false); });
    return () => { cancelled = true; };
  }, [authSession?.token]);

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token) {
      setBrands([]);
      setUnits([]);
      setCatalogError(null);
      setCatalogLoading(false);
      return;
    }

    setCatalogLoading(true);
    setCatalogError(null);
    Promise.all([getBrands(token), getUnits(token)]).then(([brandRows, unitRows]) => {
      if (cancelled) return;
      setBrands(brandRows.filter((brand) => brand.active !== false && isUuid(brand.id)));
      setUnits(unitRows.filter((unit) => unit.active !== false && isUuid(unit.id)));
    }).catch((error) => {
      if (!cancelled) setCatalogError(error instanceof Error ? error.message : 'Brand and unit options could not be loaded.');
    }).finally(() => {
      if (!cancelled) setCatalogLoading(false);
    });

    return () => { cancelled = true; };
  }, [authSession?.token]);

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token || !suppliers.length) {
      setPurchases([]);
      setSupplierLedger([]);
      return;
    }
    Promise.all(suppliers.map((supplier) => getSupplierLedgerReport(token, supplier.id)))
      .then((ledgers: any[]) => {
        if (cancelled) return;
        const { purchaseRows, ledgerRows } = mapSupplierLedgerReports(ledgers);
        setPurchases(purchaseRows);
        setSupplierLedger(ledgerRows);
      })
      .catch((error) => {
        if (!cancelled) showToast(error instanceof Error ? error.message : 'Purchase records could not be loaded.', 'error');
      });
    return () => { cancelled = true; };
  }, [authSession?.token, suppliers]);

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token) { setExpenses([]); return; }
    getExpensesRequest(token)
      .then((rows) => { if (!cancelled) setExpenses(rows.map(mapExpense)); })
      .catch((error) => { if (!cancelled) showToast(error instanceof Error ? error.message : 'Expenses could not be loaded.', 'error'); });
    return () => { cancelled = true; };
  }, [authSession?.token]);

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token) {
      setCustomers([]);
      setCustomerError(null);
      setCustomerLoading(false);
      return;
    }

    setCustomerLoading(true);
    setCustomerError(null);
    getCustomers(token).then((result) => {
      if (!cancelled) setCustomers(result.map(mapCustomer).filter((customer) => customer.active !== false));
    }).catch((error) => {
      if (!cancelled) setCustomerError(error instanceof Error ? error.message : 'Customers could not be loaded.');
    }).finally(() => {
      if (!cancelled) setCustomerLoading(false);
    });

    return () => { cancelled = true; };
  }, [authSession?.token]);

  useEffect(() => {
    let cancelled = false;
    const token = authSession?.token;
    if (!token) {
      setSuppliers([]);
      setSupplierError(null);
      setSupplierLoading(false);
      return;
    }

    setSupplierLoading(true);
    setSupplierError(null);
    getSuppliers(token).then((result) => {
      if (!cancelled) setSuppliers(result.map(mapSupplier).filter((supplier) => supplier.active !== false));
    }).catch((error) => {
      if (!cancelled) setSupplierError(error instanceof Error ? error.message : 'Suppliers could not be loaded.');
    }).finally(() => {
      if (!cancelled) setSupplierLoading(false);
    });

    return () => { cancelled = true; };
  }, [authSession?.token]);


  // Global Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success') => {
    const id = Date.now().toString();
    setToast({ id, message, type });
  }, []);

  const hideToast = useCallback(() => {
    setToast(null);
  }, []);

  const login = async (email: string, password: string, expectedRole: UserRole) => {
    const session = await loginRequest(email, password);
    if (!session.token || !session.user?.id || !session.user?.role) {
      throw new Error('Sign-in could not be completed. Please try again.');
    }
    if (session.user.role !== expectedRole) {
      throw new Error(`This account is ${session.user.role === 'ADMIN' ? 'an Admin' : 'a Staff'} account. Select the matching account type.`);
    }
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    setAuthSession(session);
  };

  const logout = () => {
    void logoutRequest().catch(() => undefined);
    localStorage.removeItem(AUTH_SESSION_KEY);
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    setAuthSession(null);
    setActiveScreen('dashboard');
  };

  // Product Actions
  const createBrand = async (name: string) => {
    if (!authSession) throw new Error('Sign in to add brands.');
    const existing = brands.find((brand) => brand.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (existing) return existing;
    const created = await createBrandRequest(authSession.token, name.trim());
    if (!isUuid(created.id)) throw new Error('Unable to confirm the new brand. Refresh and check the list.');
    setBrands((previous) => [created, ...previous]);
    showToast(`Brand "${created.name}" added.`);
    return created;
  };

  const createUnit = async (name: string, symbol: string | null, measurementType: ApiUnit['measurementType']) => {
    if (!authSession) throw new Error('Sign in to add units.');
    const existing = units.find((unit) => unit.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (existing) throw new Error('A unit with this name already exists.');
    const created = await createUnitRequest(authSession.token, { name: name.trim(), symbol: symbol?.trim() || null, measurementType });
    if (!isUuid(created.id)) throw new Error('Unable to confirm the new unit. Refresh and check the list.');
    setUnits((previous) => [created, ...previous]);
    showToast(`Unit "${created.name}" added.`);
    return created;
  };

  const updateUnit = async (id: string, payload: { name: string; symbol: string | null; measurementType: ApiUnit['measurementType'] }) => {
    if (!authSession) throw new Error('Sign in to update units.');
    const existing = units.find((unit) => unit.id !== id && unit.name.trim().toLowerCase() === payload.name.trim().toLowerCase());
    if (existing) throw new Error('A unit with this name already exists.');
    const updated = await updateUnitRequest(authSession.token, id, {
      name: payload.name.trim(),
      symbol: payload.symbol?.trim() || null,
      measurementType: payload.measurementType,
    });
    setUnits((previous) => previous.map((unit) => unit.id === id ? updated : unit));
    setProducts((previous) => previous.map((product) => product.unitId === id ? {
      ...product,
      unit: updated.symbol || updated.name,
      unitName: updated.name,
      unitAllowsDecimals: updated.allowsDecimals ?? false,
      unitMeasurementType: updated.measurementType,
    } : product));
    showToast(`Unit "${updated.name}" updated.`);
    return updated;
  };

  const addProduct = async (prodData: CreateProductPayload) => {
    if (!authSession) throw new Error('Sign in to add products.');
    const created = await createProductRequest(authSession.token, { ...prodData, active: true });
    const newProduct = mapProduct(created);
    setProducts((prev) => [newProduct, ...prev]);
    showToast(`Product "${newProduct.name}" added to catalog.`);
    return newProduct;
  };

  const updateProduct = async (id: string, updates: UpdateProductPayload) => {
    if (!authSession) throw new Error('Sign in to update products.');
    let updated: ApiProduct;
    try {
      updated = await updateProductRequest(authSession.token, id, updates);
    } catch (error) {
      try {
        const latest = await getProductRequest(authSession.token, id);
        const refreshed = mapProduct(latest);
        setProducts((previous) => previous.map((product) => product.id === id ? refreshed : product));
      } catch {
        // Keep the original update error; a later refresh can reconcile an uncertain result.
      }
      throw error;
    }
    let authoritative = updated;
    try {
      authoritative = await getProductRequest(authSession.token, id);
    } catch {
      // The committed PATCH response remains authoritative if the follow-up read is unavailable.
    }
    const mapped = mapProduct(authoritative);
    setProducts((prev) => prev.map((product) => product.id === id ? mapped : product));
    showToast(`Product details updated successfully.`);
  };

  const adjustProductStock = async (
    id: string,
    desiredQuantity: number,
    reason = "",
    batchDetails: { inventoryBatchId?: string; purchaseRate?: number; sellingRate?: number; mrp?: number | null } = {},
  ) => {
    if (!authSession) throw new Error('Sign in to adjust product stock.');
    if (authSession.user.role !== 'ADMIN') throw new Error('Only Admin users can adjust product stock.');
    const product = products.find((entry) => entry.id === id);
    if (!product) throw new Error('Product is no longer in the catalog.');
    if (!Number.isFinite(desiredQuantity) || desiredQuantity < 0) throw new Error('Enter a valid non-negative quantity.');
    if (!isUnitQuantityValid(desiredQuantity, product.unitAllowsDecimals ?? false)) {
      throw new Error(product.unitAllowsDecimals ? 'Quantity can have up to 3 decimal places.' : 'This unit only allows whole-number quantities.');
    }
    const current = await getProductRequest(authSession.token, id);
    const currentQuantity = Number(current.currentStock);
    if (!Number.isFinite(currentQuantity)) throw new Error('Unable to confirm the current stock quantity.');
    const delta = desiredQuantity - currentQuantity;
    if (Math.abs(delta) < 0.0005) {
      setProducts((previous) => previous.map((product) => product.id === id ? { ...product, quantity: currentQuantity } : product));
      return;
    }

    const common = {
      productId: id,
      quantity: Math.abs(delta),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    };
    const payload: StockAdjustmentPayload = delta > 0
      ? {
          ...common,
          direction: 'IN',
          purchaseRate: batchDetails.purchaseRate ?? 0,
          sellingRate: batchDetails.sellingRate ?? 0,
          mrp: batchDetails.mrp ?? null,
        }
      : {
          ...common,
          direction: 'OUT',
          inventoryBatchId: batchDetails.inventoryBatchId ?? '',
        };

    try {
      const adjustment = await createStockAdjustmentRequest(authSession.token, payload);
      const stockAfter = Number(adjustment.stockAfter);
      if (!Number.isFinite(stockAfter)) throw new Error('Unable to confirm the updated stock. Refresh and check the quantity.');
      setProducts((previous) => previous.map((product) => product.id === id ? { ...product, quantity: stockAfter } : product));
      try {
        const refreshed = await getProductRequest(authSession.token, id);
        setProducts((previous) => previous.map((product) => product.id === id ? mapProduct(refreshed) : product));
      } catch {
        // The committed movement response is enough to keep aggregate stock current.
      }
      showToast(`Stock quantity updated to ${stockAfter}.`);
    } catch (error) {
      // Refresh in case the server committed the adjustment but the response was lost.
      try {
        const latest = await getProductRequest(authSession.token, id);
        const latestQuantity = Number(latest.currentStock);
        if (Number.isFinite(latestQuantity)) {
          setProducts((previous) => previous.map((product) => product.id === id ? mapProduct(latest) : product));
        }
      } catch {
        // Keep the original adjustment error for the form.
      }
      throw error;
    }
  };

  const deleteProduct = async (id: string) => {
    if (!authSession) throw new Error('Sign in to deactivate products.');
    const target = products.find((p) => p.id === id);
    if (!target) return;
    await updateProductRequest(authSession.token, id, { active: false });
    setProducts((prev) => prev.map((product) => product.id === id ? { ...product, status: 'Inactive' } : product));
    showToast(`"${target.name}" was deactivated and removed from the active catalog.`, 'info');
  };

  const addCustomer = async (customerData: CustomerPayload) => {
    if (!authSession) throw new Error('Sign in to add customers.');
    const created = await createCustomerRequest(authSession.token, { ...customerData, active: true });
    const customer = mapCustomer(created);
    setCustomers((previous) => [customer, ...previous.filter((entry) => entry.id !== customer.id)]);
    showToast(`Customer "${customer.name}" added.`);
  };

  const refreshCustomers = async () => {
    if (!authSession) return;
    const latest = await getCustomers(authSession.token);
    setCustomers(latest.map(mapCustomer).filter((customer) => customer.active !== false));
  };

  const updateCustomer = async (id: string, updates: Partial<CustomerPayload>) => {
    if (!authSession) throw new Error('Sign in to update customers.');
    const updated = await updateCustomerRequest(authSession.token, id, updates);
    const current = customers.find((entry) => entry.id === id);
    const customer = mapCustomer({
      ...updated,
      name: updated.name ?? current?.name ?? '',
      phone: updated.phone ?? current?.phone ?? '',
      address: updated.address ?? current?.address ?? '',
      active: updated.active ?? current?.active ?? true,
    });
    setCustomers((previous) => previous.map((entry) => entry.id === id ? customer : entry));
    showToast(`Customer "${customer.name}" updated.`);
  };

  const deactivateCustomer = async (id: string) => {
    if (!authSession) throw new Error('Sign in to deactivate customers.');
    const customer = customers.find((entry) => entry.id === id);
    if (!customer) return;
    await updateCustomerRequest(authSession.token, id, { active: false });
    setCustomers((previous) => previous.filter((entry) => entry.id !== id));
    showToast(`Customer "${customer.name}" deactivated.`);
  };

  const addSupplier = async (supplierData: SupplierPayload) => {
    if (!authSession) throw new Error('Sign in to add suppliers.');
    const created = await createSupplierRequest(authSession.token, { ...supplierData, active: true });
    const supplier = mapSupplier(created);
    setSuppliers((previous) => [supplier, ...previous.filter((entry) => entry.id !== supplier.id)]);
    showToast(`Supplier "${supplier.name}" added.`);
  };

  const updateSupplier = async (id: string, updates: Partial<SupplierPayload>) => {
    if (!authSession) throw new Error('Sign in to update suppliers.');
    const updated = await updateSupplierRequest(authSession.token, id, updates);
    const current = suppliers.find((entry) => entry.id === id);
    const supplier = mapSupplier({
      ...updated,
      name: updated.name ?? current?.name ?? '',
      phone: updated.phone ?? current?.phone ?? '',
      address: updated.address ?? current?.address ?? '',
      active: updated.active ?? current?.active ?? true,
    });
    setSuppliers((previous) => previous.map((entry) => entry.id === id ? supplier : entry));
    showToast(`Supplier "${supplier.name}" updated.`);
  };

  const deactivateSupplier = async (id: string) => {
    if (!authSession) throw new Error('Sign in to deactivate suppliers.');
    const supplier = suppliers.find((entry) => entry.id === id);
    if (!supplier) return;
    await updateSupplierRequest(authSession.token, id, { active: false });
    setSuppliers((previous) => previous.filter((entry) => entry.id !== id));
    showToast(`Supplier "${supplier.name}" deactivated.`);
  };

  // Sales Actions
  const addSale = async (saleData: Omit<SaleRecord, 'id'>): Promise<ApiSale | false> => {
    if (!authSession) {
      showToast('Sign in before completing a sale.', 'error');
      return false;
    }

    const requested = saleData.lineItems || [];
    if (!requested.length) {
      showToast('Add at least one catalog product to the bill.', 'error');
      return false;
    }
    const unassignedBatch = requested.find((item) => !item.inventoryBatchId);
    if (unassignedBatch) {
      showToast('Choose a stock batch for every product line.', 'error');
      return false;
    }
    const quantityByBatch = requested.reduce<Record<string, number>>((totals, item) => {
      const batchId = item.inventoryBatchId!;
      totals[batchId] = (totals[batchId] || 0) + item.quantity;
      return totals;
    }, {});
    const unavailableBatch = Object.entries(quantityByBatch).find(([batchId, quantity]) => {
      const batch = products.flatMap((product) => product.batches).find((entry) => entry.id === batchId);
      return !batch || batch.remainingQuantity < quantity;
    });
    if (unavailableBatch) {
      showToast('The selected stock batch does not have enough remaining quantity.', 'error');
      return false;
    }
    const invalidQuantity = requested.find((item) => {
      const product = products.find((candidate) => candidate.id === item.productId);
      return !isUnitQuantityValid(item.quantity, product?.unitAllowsDecimals ?? false);
    });
    if (invalidQuantity) {
      const product = products.find((candidate) => candidate.id === invalidQuantity.productId);
      showToast(product?.unitAllowsDecimals ? 'Quantity can have up to 3 decimal places.' : 'This unit only allows whole-number quantities.', 'error');
      return false;
    }
    const quantityByProduct = requested.reduce<Record<string, number>>((totals, item) => {
      totals[item.productId] = (totals[item.productId] || 0) + item.quantity;
      return totals;
    }, {});
    const unavailable = Object.entries(quantityByProduct).find(([id, qty]) => {
      const product = products.find((candidate) => candidate.id === id);
      return !product || product.status !== 'Active' || product.quantity < qty;
    });
    if (unavailable) {
      const product = products.find((candidate) => candidate.id === unavailable[0]);
      showToast(product ? `Not enough stock for ${product.name}. Available: ${product.quantity}.` : 'A selected product is no longer in the catalog.', 'error');
      return false;
    }
    if (saleData.paymentMode === 'Credit' && !saleData.customerName.trim()) {
      showToast('Select a customer for credit sales.', 'error');
      return false;
    }
    const customer = saleData.customerType === 'registered'
      ? customers.find((entry) => entry.name === saleData.customerName)
      : undefined;
    if (saleData.customerType === 'registered' && !customer) {
      showToast('Select a valid registered customer before completing this sale.', 'error');
      return false;
    }
    const tenderAllocations = saleData.paymentTenders !== undefined
      ? saleData.paymentTenders
      : saleData.paymentMode === 'Credit'
        ? [{ method: 'CREDIT' as const, amount: saleData.amount }]
        : saleData.paymentMode === 'Cash' || saleData.paymentMode === 'UPI' || saleData.paymentMode === 'Coupon'
          ? [{ method: saleData.paymentMode.toUpperCase() as 'CASH' | 'UPI' | 'COUPON', amount: saleData.amount }]
          : [];
    const paymentOnlyTenders = tenderAllocations.filter((tender) => tender.method !== 'CREDIT');
    const initialTenderAmount = paymentOnlyTenders.reduce((total, tender) => total + tender.amount, 0);
    const declaredCreditAmount = tenderAllocations
      .filter((tender) => tender.method === 'CREDIT')
      .reduce((total, tender) => total + tender.amount, 0);
    const creditAmount = tenderAllocations.some((tender) => tender.method === 'CREDIT')
      ? declaredCreditAmount
      : Math.max(0, saleData.amount - initialTenderAmount);
    if (creditAmount > 0 && !customer) {
      showToast('Select a registered customer for credit balances.', 'error');
      return false;
    }
    const payload: CreateSalePayload = {
      idempotencyKey: saleData.idempotencyKey || crypto.randomUUID(),
      ...(customer ? { customerId: customer.id } : {}),
      ...(customer && creditAmount > 0 ? {
        creditBill: {
          billNumber: `CR-${saleData.billNumber}`,
          dueDate: saleData.creditDueDate || new Date().toISOString().slice(0, 10),
          term: 'Due on agreed date',
          priorBalance: creditBills.filter((bill) => bill.customerId === customer.id || bill.partyName === customer.name).reduce((sum, bill) => sum + bill.netDue, 0),
        },
      } : {}),
      discountAmount: saleData.billDiscountAmount || 0,
      paymentAllocations: tenderAllocations.map((tender) => ({
        method: tender.method,
        amount: tender.amount,
        ...(tender.notes ? { notes: tender.notes } : {}),
      })),
      ...(saleData.couponCode && saleData.couponPrice !== undefined
        ? {
            couponCode: normalizeCouponCode(saleData.couponCode),
            couponPrice: saleData.couponPrice,
          }
        : {}),
      items: requested.map((item) => ({
        productId: item.productId,
        inventoryBatchId: item.inventoryBatchId!,
        quantity: item.quantity,
        unitSellingPrice: item.sellingPrice,
        ...(item.displayQuantity !== undefined && item.displayUnitName
          ? {
              displayQuantity: item.displayQuantity,
              displayUnitName: item.displayUnitName,
              displayUnitSymbol: item.displayUnitSymbol,
            }
          : {}),
        discountAmount: 0,
      })),
    };

    let apiSale;
    try {
      apiSale = await createSaleRequest(authSession.token, payload);
    } catch (error) {
      showToast(
        saleData.couponCode
          ? getSaleCouponErrorMessage(error)
          : error instanceof Error ? error.message : 'The sale could not be saved.',
        'error',
      );
      return false;
    }

    const paymentRecordedAmount = paymentOnlyTenders.reduce((total, tender) => total + tender.amount, 0);
    const storeCreditUsed = paymentOnlyTenders
      .filter((tender) => tender.method === 'STORE_CREDIT')
      .reduce((total, tender) => total + tender.amount, 0);
    if (customer && storeCreditUsed > 0) {
      setCustomers((previous) => previous.map((entry) => entry.id === customer.id
        ? { ...entry, availableStoreCredit: Math.max(0, (entry.availableStoreCredit || 0) - storeCreditUsed) }
        : entry));
    }

    const newSale: SaleRecord = {
      ...saleData,
      id: apiSale.id,
      amount: Number(apiSale.totalAmount),
      paymentTenders: tenderAllocations,
      costOfGoodsSold: apiSale.items
        ? apiSale.items.reduce((sum, item) => sum + Number(item.historicalCostSnapshot || 0) * Number(item.quantity), 0)
        : requested.reduce((sum, item) => sum + item.quantity * item.purchaseRate, 0),
    };
    setProducts((prev) => prev.map((product) => {
      const qty = quantityByProduct[product.id];
      if (!qty) return product;
      return {
        ...product,
        quantity: product.quantity - qty,
        batches: product.batches.map((batch) => {
          const batchQuantity = quantityByBatch[batch.id] || 0;
          return batchQuantity ? { ...batch, remainingQuantity: Math.max(0, batch.remainingQuantity - batchQuantity) } : batch;
        }),
      };
    }));
    try {
      await refreshProducts();
    } catch {
      // The sale is already committed; keep the optimistic stock until the next catalog refresh.
    }

    // Keep the current view responsive; the backend credit-bill row is created with the sale.
    if (creditAmount > 0 && customer) {
      const priorBalance = creditBills.filter((bill) => bill.partyName === newSale.customerName).reduce((sum, bill) => sum + bill.netDue, 0);
      const outstanding = Math.max(0, newSale.amount - paymentRecordedAmount);
      const newCreditBill: CreditBill = {
        id: 'cr-' + Date.now(),
        saleId: apiSale.id,
        customerId: customer.id,
        billDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        billNumber: 'CR-' + newSale.billNumber,
        partyName: newSale.customerName,
        gstin: '',
        term: 'Due on agreed date',
        status: outstanding === 0 ? 'Settled' : paymentRecordedAmount > 0 ? 'Partially Paid' : 'Unpaid',
        priorBalance,
        billAmount: newSale.amount,
        netDue: outstanding,
        dueDate: newSale.creditDueDate || new Date().toISOString().slice(0, 10),
        remarks: `Generated from Sales Bill ${newSale.billNumber}`,
      };
      setCreditBills((prev) => [newCreditBill, ...prev]);
      try {
        const persistedBills = await getCustomerCreditBillsRequest(authSession.token);
        setCreditBills(persistedBills.map(mapCreditBill));
        setCreditBillError(null);
      } catch (error) {
        setCreditBillError(error instanceof Error ? error.message : 'Customer credit bills could not be refreshed.');
      }

    }

    showToast(`Sale Bill ${newSale.billNumber} created successfully! (${formatCurrency(newSale.amount)})`);
    return apiSale;
  };

  // Credit Bill Actions
  const addCreditBill = async (billData: Omit<CreditBill, 'id'> & { customerId?: string }): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in to save a customer credit bill.', 'error');
      return false;
    }
    const customer = customers.find((entry) => entry.id === billData.customerId || entry.name === billData.partyName);
    if (!customer) {
      showToast('Select an active customer before saving this credit bill.', 'error');
      return false;
    }
    const payload: CreateCreditBillPayload = {
      customerId: customer.id,
      billNumber: billData.billNumber,
      billDate: billData.billDate,
      dueDate: billData.dueDate,
      term: billData.term,
      billAmount: billData.billAmount,
      priorBalance: billData.priorBalance,
      remarks: billData.remarks,
    };
    try {
      const created = await createCustomerCreditBillRequest(authSession.token, payload);
      const newBill = mapCreditBill(created);
      setCreditBills((prev) => [newBill, ...prev.filter((bill) => bill.id !== newBill.id)]);
      setCreditBillError(null);


      showToast(`Credit Bill ${newBill.billNumber} recorded for ${newBill.partyName}.`);
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The credit bill could not be saved.', 'error');
      return false;
    }
  };

  const deleteCreditBill = async (id: string): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in to delete a customer credit bill.', 'error');
      return false;
    }
    const bill = creditBills.find((entry) => entry.id === id);
    if (!bill) {
      showToast('Credit bill was not found. Refresh the list and try again.', 'error');
      return false;
    }
    if (bill.saleId || (bill.paidAmount || 0) > 0) {
      showToast('Only manually added credit bills with no payments can be deleted.', 'error');
      return false;
    }
    try {
      await deleteCustomerCreditBillRequest(authSession.token, id);
      setCreditBills((previous) => previous.filter((entry) => entry.id !== id));
      showToast(`Credit bill ${bill.billNumber} deleted.`);
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The credit bill could not be deleted.', 'error');
      return false;
    }
  };

  const cancelCreditBillSale = async (
    id: string,
    reason: string,
    refundMode: 'PENDING' | 'NOW',
    actualPayments: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER' }>,
    refunds: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string; originalPaymentId?: string }>,
    actualReceivedConfirmed: boolean,
  ): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in to cancel a sale.', 'error');
      return false;
    }
    try {
      await cancelSaleCreditBillRequest(authSession.token, id, { reason, refundMode, actualPayments, refunds, actualReceivedConfirmed });
      const [billResult, productResult, customerResult] = await Promise.allSettled([
        getCustomerCreditBillsRequest(authSession.token),
        getProducts(authSession.token),
        getCustomers(authSession.token),
      ]);
      if (billResult.status === 'fulfilled') {
        setCreditBills(billResult.value.map(mapCreditBill));
        setCreditBillError(null);
      } else setCreditBillError('Sale was cancelled, but the bill history could not be refreshed.');
      if (productResult.status === 'fulfilled') setProducts(productResult.value.map(mapProduct));
      if (customerResult.status === 'fulfilled') setCustomers(customerResult.value.map(mapCustomer).filter((customer) => customer.active !== false));
      const refreshSucceeded = billResult.status === 'fulfilled' && productResult.status === 'fulfilled' && customerResult.status === 'fulfilled';
      showToast(refreshSucceeded
        ? 'Sale cancelled. Original bill and receipts are preserved.'
        : 'Sale cancelled. Refresh the page to reload all updated records.', refreshSucceeded ? 'success' : 'warning');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The sale could not be cancelled.', 'error');
      return false;
    }
  };

  const refreshCreditBillDetails = async (id: string): Promise<CreditBill> => {
    if (!authSession) throw new Error('Sign in to refresh credit bill details.');
    const rows = await getCustomerCreditBillsRequest(authSession.token);
    const refreshed = rows.map(mapCreditBill);
    setCreditBills(refreshed);
    const bill = refreshed.find((entry) => entry.id === id);
    if (!bill) throw new Error('Credit bill details could not be found.');
    return bill;
  };

  const settleCreditBillRefund = async (
    id: string,
    amount: number,
    method: 'CASH' | 'UPI' | 'BANK' | 'OTHER',
    reference: string | undefined,
    idempotencyKey: string,
    originalPaymentId?: string,
  ): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in to settle a customer refund.', 'error');
      return false;
    }
    try {
      await settleCreditBillRefundRequest(authSession.token, id, { amount, method, reference, idempotencyKey, originalPaymentId });
      try {
        const rows = await getCustomerCreditBillsRequest(authSession.token);
        setCreditBills(rows.map(mapCreditBill));
        setCreditBillError(null);
      } catch {
        setCreditBillError('Refund was recorded, but the bill history could not be refreshed.');
        showToast('Refund recorded. Refresh the page to reload the updated balance.', 'warning');
        return true;
      }
      showToast('Customer refund settlement recorded.');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The refund settlement could not be saved.', 'error');
      return false;
    }
  };

  const collectCreditPayment = async (billNumber: string, amount: number, paymentMethod: string): Promise<boolean> => {
    const target = creditBills.find((bill) => bill.billNumber === billNumber);
    if (!target || amount <= 0 || amount > target.netDue) {
      showToast(target ? 'Receipt must be positive and cannot exceed the outstanding balance.' : 'Credit bill was not found.', 'error');
      return false;
    }
    const customer = customers.find((entry) => entry.id === target.customerId || entry.name === target.partyName);
    const method = paymentMethod.toLowerCase().includes('coupon') ? 'COUPON' : paymentMethod.toLowerCase().includes('upi') ? 'UPI' : 'CASH';
    if (!authSession) {
      showToast('Sign in to record a credit payment.', 'error');
      return false;
    }
    let updatedBill: CreditBill;
    try {
      if (target.saleId) {
        await createCustomerPaymentRequest(authSession.token, {
          ...(customer ? { customerId: customer.id } : {}),
          saleId: target.saleId,
          amount,
          method,
          paymentDate: new Date().toISOString(),
        });
        updatedBill = {
          ...target,
          paidAmount: (target.paidAmount || 0) + amount,
          netDue: Math.max(0, target.netDue - amount),
          status: target.netDue <= amount ? 'Settled' : 'Partially Paid',
        };
        void getCustomerCreditBillsRequest(authSession.token)
          .then((rows) => {
            setCreditBills(rows.map(mapCreditBill));
            setCreditBillError(null);
          })
          .catch((error) => setCreditBillError(error instanceof Error ? error.message : 'Customer credit bills could not be refreshed.'));
      } else {
        if (method === 'COUPON') {
          showToast('Manual credit bill payments support Cash or UPI.', 'error');
          return false;
        }
        const updated = await recordManualCreditBillPaymentRequest(authSession.token, target.id, {
          amount,
          method,
          paymentDate: new Date().toISOString(),
        });
        updatedBill = mapCreditBill(updated);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The credit payment could not be saved.', 'error');
      return false;
    }
    const newDue = updatedBill.netDue;
    setCreditBills((prev) => prev.map((bill) => bill.id === target.id ? updatedBill : bill));

    showToast(`Payment receipt of ${formatCurrency(amount)} recorded for bill ${billNumber} via ${paymentMethod}.`);
    return true;
  };

  // Expense Actions
  const addExpense = async (expenseData: Omit<Expense, 'id'>): Promise<boolean> => {
    if (!authSession) { showToast('Sign in to save an expense.', 'error'); return false; }
    const payload: ExpensePayload = {
      description: expenseData.description.trim(),
      category: expenseData.category || 'General',
      amount: expenseData.amount,
      expenseDate: expenseData.date,
      paymentMethod: expenseData.paymentMethod?.toLowerCase() === 'upi' ? 'UPI' : 'CASH',
      notes: expenseData.notes || undefined,
    };
    try {
      const created = await createExpenseRequest(authSession.token, payload);
      const saved = mapExpense(created);
      setExpenses((prev) => [saved, ...prev.filter((entry) => entry.id !== saved.id)]);
      showToast(`Expense of ${formatCurrency(saved.amount)}${saved.description ? ` for "${saved.description}"` : ''} logged.`);
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The expense could not be saved.', 'error');
      return false;
    }
  };

  const updateExpense = async (id: string, updates: Partial<Expense>): Promise<boolean> => {
    if (!authSession) { showToast('Sign in to update an expense.', 'error'); return false; }
    const payload: Partial<ExpensePayload> = {
      ...(updates.description !== undefined ? { description: updates.description.trim() } : {}),
      ...(updates.category !== undefined ? { category: updates.category } : {}),
      ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
      ...(updates.date !== undefined ? { expenseDate: updates.date } : {}),
      ...(updates.paymentMethod !== undefined ? { paymentMethod: updates.paymentMethod.toLowerCase() === 'upi' ? 'UPI' : 'CASH' } : {}),
      ...(updates.notes !== undefined ? { notes: updates.notes || null } : {}),
    };
    try {
      const updated = await updateExpenseRequest(authSession.token, id, payload);
      const saved = mapExpense(updated);
      setExpenses((prev) => prev.map((expense) => expense.id === id ? saved : expense));
      showToast('Expense updated.');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The expense could not be updated.', 'error');
      return false;
    }
  };

  // Purchase Bill Actions
  const refreshSupplierFinancials = async (supplierId: string): Promise<boolean> => {
    if (!authSession?.token) return false;
    try {
      const report = await getSupplierLedgerReport(authSession.token, supplierId);
      const { purchaseRows, ledgerRows } = mapSupplierLedgerReports([report]);
      setPurchases((previous) => [...previous.filter((purchase) => purchase.supplierId !== supplierId), ...purchaseRows]);
      setSupplierLedger((previous) => [...previous.filter((entry) => entry.supplierId !== supplierId), ...ledgerRows]);
      return true;
    } catch {
      return false;
    }
  };

  const addPurchaseBill = async (
    billData: Omit<PurchaseBill, 'id'>,
    paymentMethod: SupplierPaymentMethod,
    idempotencyKey: string,
  ): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in before recording a purchase.', 'error');
      return false;
    }
    const supplier = suppliers.find((entry) => entry.name === billData.partyName);
    if (!supplier) {
      showToast('Choose a valid supplier before recording this purchase.', 'error');
      return false;
    }
    const items = billData.items.filter((item) => item.productId && item.quantity > 0);
    if (!items.length || items.length !== billData.items.length) {
      showToast('Choose a catalog product and valid quantity for every purchase line.', 'error');
      return false;
    }
    const invalidQuantity = items.find((item) => {
      const product = products.find((candidate) => candidate.id === item.productId);
      return !isUnitQuantityValid(item.quantity, product?.unitAllowsDecimals ?? false);
    });
    if (invalidQuantity) {
      const product = products.find((candidate) => candidate.id === invalidQuantity.productId);
      showToast(product?.unitAllowsDecimals ? 'Quantity can have up to 3 decimal places.' : 'This unit only allows whole-number quantities.', 'error');
      return false;
    }

    const payload: CreatePurchasePayload = {
      idempotencyKey,
      supplierId: supplier.id,
      supplierInvoiceNumber: billData.invoiceNumber,
      purchaseDate: billData.invoiceDate,
      discountAmount: 0,
      items: items.map((item) => ({
        productId: item.productId!,
        quantity: item.quantity,
        supplierRate: item.purchaseRate,
        sellingRate: item.sellingPrice,
        mrp: item.mrp,
      })),
    };

    const enteredPayment = Math.max(0, Number(billData.amountPaid) || 0);
    if (enteredPayment > Number(billData.totalAmount) + 0.000001) {
      showToast('The initial payment cannot exceed the purchase total.', 'error');
      return false;
    }

    let apiPurchase;
    try {
      apiPurchase = await createPurchaseRequest(authSession.token, {
        ...payload,
        ...(enteredPayment > 0 ? {
          initialPayment: {
            amount: enteredPayment,
            method: paymentMethod,
            notes: billData.remarks?.trim() || undefined,
          },
        } : {}),
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The purchase could not be saved.', 'error');
      return false;
    }

    const totalAmount = Number(apiPurchase.totalAmount);
    const amountPaid = Number(apiPurchase.paid) || 0;
    const creditApplied = Number(apiPurchase.creditApplied) || 0;
    const outstandingBalance = Number(apiPurchase.outstanding);
    const payments = (apiPurchase.payments || []).map((payment) => ({
      id: payment.id,
      paymentGroupId: payment.paymentGroupId ?? null,
      amount: Number(payment.amount) || 0,
      method: payment.method,
      date: payment.paymentDate,
      receiptNumber: payment.receiptNumber ?? null,
    }));

    const newPurchase: PurchaseBill = {
      ...billData,
      id: apiPurchase.id,
      supplierId: supplier.id,
      createdAt: apiPurchase.createdAt,
      status: apiPurchase.paymentStatus || 'UNPAID',
      totalAmount,
      subtotal: totalAmount,
      amountPaid,
      supplierCreditApplied: creditApplied,
      outstandingBalance: Number.isFinite(outstandingBalance) ? outstandingBalance : Math.max(0, totalAmount - creditApplied - amountPaid),
      payments,
      items: items.map((item) => ({ ...item, totalAmount: item.quantity * item.purchaseRate })),
    };
    setPurchases((prev) => [newPurchase, ...prev]);

    // The purchase endpoint increments stock. Refresh the API catalog after it confirms success.
    try {
      const refreshedProducts = await getProducts(authSession.token);
      setProducts(refreshedProducts.map(mapProduct));
    } catch {
      setProducts((prev) => prev.map((product) => {
        const receivedQty = items.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.quantity, 0);
        const purchaseRate = items.find((item) => item.productId === product.id)?.purchaseRate;
        const newBatches = (apiPurchase.items || [])
          .filter((item) => item.productId === product.id && item.inventoryBatch)
          .map((item) => ({
            id: item.inventoryBatch!.id,
            label: item.inventoryBatch!.label,
            purchaseRate: Number(item.inventoryBatch!.purchaseRate),
            sellingRate: Number(item.inventoryBatch!.sellingRate),
            mrp: item.inventoryBatch!.mrp == null ? null : Number(item.inventoryBatch!.mrp),
            isDefaultSellingRate: Boolean(item.inventoryBatch!.isDefaultSellingRate),
            receivedQuantity: Number(item.inventoryBatch!.receivedQuantity ?? item.inventoryBatch!.remainingQuantity),
            remainingQuantity: Number(item.inventoryBatch!.remainingQuantity),
            receivedAt: item.inventoryBatch!.receivedAt,
            source: item.inventoryBatch!.source,
          }));
        return receivedQty ? {
          ...product,
          quantity: product.quantity + receivedQty,
          purchaseRate: purchaseRate || product.purchaseRate,
          batches: [...product.batches, ...newBatches],
        } : product;
      }));
    }

    const refreshed = await refreshSupplierFinancials(supplier.id);
    showToast(`Purchase invoice ${newPurchase.invoiceNumber} saved${amountPaid > 0 ? ' with its initial payment' : ''}.${!refreshed ? ' The supplier ledger could not refresh; reload it to see any payment reallocations.' : ''}`);
    return true;
  };

  const cancelPurchaseBill = async (id: string, input: { idempotencyKey: string; previewToken: string; reason: string; paymentGroupDecisions: SupplierPaymentGroupDecision[]; refundNow: Array<{ originalPaymentId: string; amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string }>; refundPending: Array<{ originalPaymentId: string; amount: number }>; refundDate?: string }): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in before cancelling a purchase.', 'error');
      return false;
    }
    const purchase = purchases.find((entry) => entry.id === id);
    if (!purchase) {
      showToast('Purchase invoice was not found.', 'error');
      return false;
    }
    let result;
    try {
      result = await cancelPurchaseRequest(authSession.token, id, input);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The purchase could not be cancelled.', 'error');
      return false;
    }

    const refund = result.cancellation?.refund;
    const cancellation = result.cancellation ? {
      reason: result.cancellation.reason,
      cancelledAt: result.cancellation.cancelledAt,
      cancellationMode: result.cancellation.cancellationMode,
      refund: refund ? {
        amount: Number(refund.amount) || 0,
        settled: Number(refund.settled) || 0,
        pending: Number(refund.pending) || 0,
        status: refund.status,
      } : undefined,
    } : undefined;
    setPurchases((previous) => previous.map((entry) => entry.id === id ? { ...entry, status: 'CANCELLED', outstandingBalance: 0, cancellation } : entry));
    try {
      const refreshedProducts = await getProducts(authSession.token);
      setProducts(refreshedProducts.map(mapProduct));
    } catch {
      // A ledger-only cancellation does not change product stock, so retain the current product data.
    }
    const supplierId = purchase.supplierId || suppliers.find((entry) => entry.name === purchase.partyName)?.id;
    const refreshedLedger = supplierId ? await refreshSupplierFinancials(supplierId) : false;
    showToast(`Purchase invoice ${purchase.invoiceNumber} cancelled from the supplier ledger. Product stock and sales remain unchanged.${!refreshedLedger ? ' Supplier balances may need a refresh.' : ''}`);
    return true;
  };

  const settleSupplierRefund = async (id: string, input: { idempotencyKey: string; settledAt?: string; refunds: Array<{ originalPaymentId: string; amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string }> }): Promise<boolean> => {
    if (!authSession) {
      showToast('Sign in before recording a supplier refund.', 'error');
      return false;
    }
    try {
      await settleSupplierRefundRequest(authSession.token, id, input);
      showToast('Supplier refund settlement recorded.');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The supplier refund could not be recorded.', 'error');
      return false;
    }
  };

  const recordSupplierPayment = async (invoiceNumber: string, partyName: string, amount: number, paymentDate: string, paymentMode: string, purchaseId: string, outstandingBalance: number, invoiceDate?: string): Promise<boolean> => {
    const purchase = purchases.find((entry) => entry.id === purchaseId);
    const due = outstandingBalance;
    if (!isUuid(purchaseId) || amount <= 0 || amount > due) {
      showToast(!isUuid(purchaseId) ? 'The selected purchase is missing its saved purchase ID. Refresh the supplier ledger and try again.' : 'Payment cannot exceed the outstanding balance.', 'error');
      return false;
    }
    if (!authSession) {
      showToast('Sign in before recording a supplier payment.', 'error');
      return false;
    }
    const supplier = suppliers.find((entry) => entry.name === partyName);
    if (!supplier) {
      showToast('The supplier for this invoice is not available.', 'error');
      return false;
    }
    const methodMap: Record<string, SupplierPaymentMethod> = { Cash: 'CASH', CASH: 'CASH', UPI: 'UPI' };
    const normalizedPaymentMethod = methodMap[paymentMode];
    if (!normalizedPaymentMethod) {
      showToast('Choose Cash or UPI for supplier payments.', 'error');
      return false;
    }
    const supplierId = supplier.id;
    const requestSignature = JSON.stringify({ supplierId, purchaseId, amount, paymentDate, method: normalizedPaymentMethod });
    let idempotencyKey = supplierPaymentRequestKeys.current.get(requestSignature);
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      supplierPaymentRequestKeys.current.set(requestSignature, idempotencyKey);
    }
    try {
      await createSupplierPaymentRequest(authSession.token, {
        idempotencyKey,
        supplierId: supplier.id,
        purchaseId,
        amount,
        method: normalizedPaymentMethod,
        paymentDate,
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The supplier payment could not be saved.', 'error');
      return false;
    }
    supplierPaymentRequestKeys.current.delete(requestSignature);
    const refreshedLedger = await refreshSupplierFinancials(supplier.id);
    showToast(`Supplier payment of ${formatCurrency(amount)} recorded for ${invoiceNumber}.${!refreshedLedger ? ' Supplier balances may need a refresh.' : ''}`);
    return true;
  };

  return (
    <AppContext.Provider
      value={{
        authSession,
        login,
        logout,
        masterDataLoading,
        masterDataError,
        customerLoading,
        customerError,
        supplierLoading,
        supplierError,
        catalogLoading,
        catalogError,
        activeScreen,
        setActiveScreen,
        creditBillPartyTarget,
        setCreditBillPartyTarget,
        searchModalOpen,
        setSearchModalOpen,
        toast,
        showToast,
        hideToast,
        products,
        refreshProducts,
        brands,
        units,
        createBrand,
        createUnit,
    updateUnit,
        addProduct,
        updateProduct,
        adjustProductStock,
        deleteProduct,
        addSale,
        creditBills,
        creditBillLoading,
        creditBillError,
        refreshCreditBillDetails,
        addCreditBill,
        deleteCreditBill,
        cancelCreditBillSale,
        settleCreditBillRefund,
        collectCreditPayment,
        expenses,
        addExpense,
        updateExpense,
        purchases,
        addPurchaseBill,
        cancelPurchaseBill,
        settleSupplierRefund,
        customers,
        refreshCustomers,
        addCustomer,
        updateCustomer,
        deactivateCustomer,
        suppliers,
        addSupplier,
        updateSupplier,
        deactivateSupplier,
        supplierLedger,
        refreshSupplierFinancials,
        recordSupplierPayment,
        quickCollectTarget,
        setQuickCollectTarget,
        activeReceiptToPrint,
        setActiveReceiptToPrint,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
