export type UserRole = 'ADMIN' | 'STAFF';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface DashboardSummary {
  today: { date: string; salesTotal: string; expensesTotal: string; paymentsCollected: string };
  balances: { customerOutstanding: string; supplierPayable: string };
  currentMonth: { month: string; salesCount: number };
  chart: { month: string; days: Array<{ date: string; paidSales: string; creditSales: string }> };
  latestSales: Array<{
    invoiceNumber: string;
    customerName: string;
    paymentMethod: string;
    total: string;
    date: string;
  }>;
}

export interface ApiExpense {
  id: string;
  description: string;
  category: string;
  amount: string | number;
  expenseDate: string;
  paymentMethod?: string | null;
  notes?: string | null;
}

export interface ExpensePayload {
  description?: string;
  category: string;
  amount: number;
  expenseDate?: string;
  paymentMethod?: 'CASH' | 'UPI' | null;
  notes?: string | null;
}

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T;
  meta?: { total: number; page: number; limit: number; totalPages: number };
  error?: string;
  message?: string;
  errors?: Array<{ field?: string; message?: string }>;
}

export class ApiClientError extends Error {
  public readonly technicalMessage: string;
  public readonly outcomeUnknown: boolean;

  constructor(
    message: string,
    public readonly status?: number,
    public readonly fieldErrors: Array<{ field?: string; message?: string }> = [],
    options: { kind?: 'timeout' | 'connection'; mutation?: boolean; authAttempt?: boolean } = {},
  ) {
    const technicalMessage = message;
    const outcomeUnknown = Boolean(!options.authAttempt && options.mutation && (options.kind === 'timeout' || options.kind === 'connection' || (status !== undefined && status >= 500)));
    let userMessage: string;
    if (outcomeUnknown) {
      userMessage = 'Unable to confirm your transaction. It may have been saved. Please verify before submitting again.';
    } else if (options.kind === 'timeout') {
      userMessage = 'The system is taking longer than expected. Please try again.';
    } else if (options.kind === 'connection') {
      userMessage = 'Unable to connect. Please check your internet connection and try again.';
    } else if (options.authAttempt && status === 401) {
      userMessage = 'Incorrect email or password.';
    } else if (status === 401) {
      userMessage = 'Your session has expired. Please sign in again.';
    } else if (status === 403) {
      userMessage = 'You do not have permission to perform this action.';
    } else if (status === 503) {
      userMessage = 'The service is temporarily unavailable. Please try again shortly.';
    } else if (status !== undefined && status >= 500) {
      userMessage = 'Something went wrong. Please try again.';
    } else if (message === 'Validation failed') {
      const labels: Record<string, string> = { paymentAllocations: 'Payment amounts', items: 'Products', quantity: 'Quantity', amount: 'Amount', customerId: 'Customer', supplierId: 'Supplier', invoiceNumber: 'Invoice number', dueDate: 'Due date', reason: 'Reason', method: 'Payment method', date: 'Date', idempotencyKey: 'Request' };
      const fields = [...new Set(fieldErrors.map(({ field }) => {
        const leaf = field?.split('.').filter(Boolean).pop()?.replace(/\[\d+\]/g, '') || '';
        return labels[leaf] || leaf.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase());
      }).filter(Boolean))].slice(0, 3);
      userMessage = fields.length
        ? `Please check ${fields.join(', ').toLowerCase()} and try again.`
        : 'Please check the entered details and try again.';
    } else if (/internal server error|request failed \(\d+\)|database|prisma|\bstack trace\b|https?:\/\/|\bapi\b|\b(uuid|typeerror|syntaxerror)\b|unexpected response|invalid input: expected/i.test(message)) {
      userMessage = 'Something went wrong. Please try again.';
    } else if (/concurrent update conflict; retry the request/i.test(message)) {
      userMessage = 'The information changed. Refresh and try again.';
    } else {
      userMessage = message;
    }
    super(userMessage);
    this.technicalMessage = technicalMessage;
    this.outcomeUnknown = outcomeUnknown;
    this.name = 'ApiClientError';
  }
}

const API_BASE_URL = import.meta.env.API_BASE_URL.replace(/\/$/, '');

export const AUTH_SESSION_KEY = 'able_lubes_auth_session_v1';
export const AUTH_SESSION_REFRESHED_EVENT = 'able-lubes:auth-session-refreshed';
export const AUTH_SESSION_EXPIRED_EVENT = 'able-lubes:auth-session-expired';

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
    const body = (await response.json().catch(() => ({}))) as ApiEnvelope<{ token: string; user: AuthUser }>;
    if (response.status === 401) {
      localStorage.removeItem(AUTH_SESSION_KEY);
      window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT));
      return null;
    }
    if (!response.ok || !body.data?.token || !body.data.user) {
      throw new ApiClientError(body.message || body.error || 'Could not refresh the sign-in session.', response.status);
    }
    const session = { token: body.data.token, user: body.data.user };
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_REFRESHED_EVENT, { detail: session }));
    return session.token;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function requestEnvelope<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  allowRefresh = true,
  timeoutMs = 10_000,
): Promise<ApiEnvelope<T>> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  const mutation = !['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase());

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: options.credentials ?? 'include',
      signal: controller.signal,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });

    const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
    if (!response.ok) {
      if (response.status === 401 && token && allowRefresh && !path.startsWith('/auth/')) {
        const renewedToken = await refreshAccessToken();
        if (renewedToken) return requestEnvelope<T>(path, options, renewedToken, false, timeoutMs);
      }
      throw new ApiClientError(
        body.message || body.error || `Request failed (${response.status})`,
        response.status,
        body.errors || [],
        { mutation, authAttempt: path === '/auth/login' },
      );
    }
    if (response.status === 204) {
      return body;
    }
    if (body.data === undefined) {
      throw new ApiClientError('The API returned an unexpected response.', undefined, [], { mutation });
    }
    return body;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiClientError(`Request timed out after ${timeoutMs}ms`, undefined, [], { kind: 'timeout', mutation, authAttempt: path === '/auth/login' });
    }
    if (error instanceof TypeError) {
      throw new ApiClientError('Network request failed', undefined, [], { kind: 'connection', mutation, authAttempt: path === '/auth/login' });
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}, token?: string, timeoutMs = 10_000): Promise<T> {
  const response = await requestEnvelope<T>(path, options, token, true, timeoutMs);
  if (response.data === undefined) return undefined as T;
  return response.data as T;
}

export async function apiRequestPage<T>(path: string, token: string, page: number, limit = 100) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  const response = await requestEnvelope<T[]>(`${path}?${query.toString()}`, {}, token);
  return { data: response.data as T[], meta: response.meta };
}

export async function getAllPages<T>(path: string, token: string): Promise<T[]> {
  const all: T[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const result = await apiRequestPage<T>(path, token, page);
    all.push(...result.data);
    totalPages = result.meta?.totalPages ?? page;
    page += 1;
  } while (page <= totalPages && page <= 100);
  return all;
}

export interface ProductPayload {
  name: string;
  brandId: string;
  unitId: string;
  purchaseRate: number;
  sellingPrice: number;
  mrp?: number | null;
  active?: boolean;
}

export interface ProductBatchInput {
  clientKey?: string;
  quantity: number;
  purchaseRate: number;
  sellingRate: number;
  mrp?: number | null;
  isDefaultSellingRate?: boolean;
}

export interface ProductBatchPricingUpdate {
  updates: Array<{
    id: string;
    expectedRemainingQuantity?: number;
    remainingQuantity?: number;
    sellingRate?: number;
    mrp?: number | null;
  }>;
  additions: ProductBatchInput[];
  defaultBatchKey: string | null;
}

export type UpdateProductPayload = Partial<ProductPayload> & {
  idempotencyKey?: string;
  batchPricing?: ProductBatchPricingUpdate;
};

export interface CreateProductPayload extends ProductPayload {
  qty?: number;
  batches?: Array<ProductBatchInput & { isDefaultSellingRate: boolean }>;
}

export interface ApiBrand {
  id: string;
  name: string;
  active?: boolean;
}

export interface ApiUnit {
  id: string;
  name: string;
  symbol?: string | null;
  active?: boolean;
  allowsDecimals: boolean;
  measurementType: 'QUANTITY' | 'WEIGHT' | 'LIQUID';
}

export interface ApiProduct {
  id: string;
  name: string;
  brandId?: string;
  unitId: string;
  purchaseRate: string | number;
  sellingPrice: string | number;
  mrp: string | number | null;
  sku?: string;
  currentStock: string | number;
  brand?: string | ApiBrand;
  unit?: string | ApiUnit;
  brandName?: string;
  unitName: string;
  unitSymbol: string | null;
  unitAllowsDecimals: boolean;
  unitMeasurementType: 'QUANTITY' | 'WEIGHT' | 'LIQUID';
  active?: boolean;
  batches?: Array<{
    id: string;
    label?: string | null;
    purchaseRate: string | number;
    sellingRate: string | number;
    mrp?: string | number | null;
    isDefaultSellingRate?: boolean;
    receivedQuantity?: string | number;
    remainingQuantity: string | number;
    receivedAt: string;
    source: 'PURCHASE' | 'OPENING' | 'ADJUSTMENT';
  }>;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateSalePayload {
  idempotencyKey: string;
  customerId?: string;
  creditBill?: { billNumber: string; dueDate: string; term: string; priorBalance: number };
  discountAmount?: number;
  couponCode?: string;
  couponPrice?: number;
  paymentAllocations: Array<{
    method: 'CASH' | 'UPI' | 'COUPON' | 'STORE_CREDIT' | 'CREDIT';
    amount: number;
    notes?: string;
  }>;
  items: Array<{
    productId: string;
    inventoryBatchId: string;
    quantity: number;
    unitSellingPrice?: number;
    displayQuantity?: number;
    displayUnitName?: string;
    displayUnitSymbol?: string;
    discountAmount: number;
  }>;
}

export interface ApiSale {
  id: string;
  invoiceNumber?: string;
  customerId?: string;
  totalAmount: string | number;
  discountAmount?: string | number;
  status?: string;
  items?: Array<{
    id: string;
    productId: string;
    inventoryBatchId?: string | null;
    quantity: string | number;
    displayQuantity?: string | number | null;
    displayUnitName?: string | null;
    displayUnitSymbol?: string | null;
    sellingPrice: string | number;
    historicalCostSnapshot?: string | number | null;
    historicalMrpSnapshot?: string | number | null;
    batchSellingPriceSnapshot?: string | number | null;
    costSnapshotSource?: 'VERIFIED_BATCH' | 'LEGACY_ESTIMATE' | null;
    discountAmount: string | number;
    totalAmount: string | number;
  }>;
  createdAt?: string;
}

export interface ApiSaleReturnDetail {
  id: string;
  invoiceNumber: string;
  billDate: string;
  totalAmount: string | number;
  discountAmount: string | number;
  status: string;
  returnStatus: 'NONE' | 'PARTIALLY_RETURNED' | 'FULLY_RETURNED';
  customer: { id: string; name: string; availableStoreCredit: string | number } | null;
  payments: Array<{ id: string; amount: string | number; method: string; paymentDate: string }>;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    inventoryBatchId: string | null;
    quantity: string | number;
    displayQuantity?: string | number | null;
    displayUnitName?: string | null;
    displayUnitSymbol?: string | null;
    unitName: string;
    unitSymbol?: string | null;
    unitAllowsDecimals: boolean;
    inventoryBatchReceivedAt?: string | null;
    unitSellingPrice: string | number;
    discountAmount: string | number;
    lineTotal: string | number;
    historicalCostSnapshot?: string | number | null;
    costSnapshotSource?: 'VERIFIED_BATCH' | 'LEGACY_ESTIMATE' | null;
    historicalMrpSnapshot?: string | number | null;
    returnedQuantity: string | number;
    returnedAmount: string | number;
    returnedDisplayQuantity?: string | number | null;
    remainingQuantity: string | number;
  }>;
  returns: Array<{
    id: string;
    reason: string;
    returnedAt: string;
    returnedBy?: { id: string; name: string } | null;
    amount: string | number;
    creditAppliedAmount: string | number;
    settlementType: 'BALANCE_OFFSET' | 'REFUND' | 'CUSTOMER_CREDIT' | 'PENDING';
    pendingRefundPayable: string | number;
    items: Array<{
      saleItemId: string;
      productName: string;
      quantity: string | number;
      displayQuantity?: string | number | null;
      displayUnitName?: string | null;
      displayUnitSymbol?: string | null;
      unitName?: string | null;
      unitSymbol?: string | null;
      amount: string | number;
      costAmount: string | number;
    }>;
    settlements: Array<{ id: string; type: string; amount: string | number; method?: string | null; reference?: string | null; createdAt: string; createdBy?: { id: string; name: string } | null }>;
  }>;
  creditBill: { id: string; billAmount: string | number; paidAmount: string | number } | null;
}

export interface CreateSalesReturnPayload {
  idempotencyKey: string;
  reason: string;
  settlementType: 'BALANCE_OFFSET' | 'REFUND' | 'CUSTOMER_CREDIT' | 'PENDING';
  items: Array<{ saleItemId: string; quantity: number }>;
  refunds?: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string }>;
}

export const getSaleForReturnRequest = (token: string, id: string) =>
  apiRequest<ApiSaleReturnDetail>(`/sales/${encodeURIComponent(id)}`, {}, token);
export const createSalesReturnRequest = (token: string, id: string, payload: CreateSalesReturnPayload) =>
  apiRequest(`/sales/${encodeURIComponent(id)}/returns`, { method: 'POST', body: JSON.stringify(payload) }, token);
export const settleSalesReturnRequest = (token: string, id: string, payload: { idempotencyKey: string; refunds: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string }> }) =>
  apiRequest(`/sales/returns/${encodeURIComponent(id)}/settlements`, { method: 'POST', body: JSON.stringify(payload) }, token);

export interface ApiCreditBill {
  id: string;
  saleId?: string | null;
  customerId: string;
  partyName: string;
  billNumber: string;
  billDate: string;
  dueDate: string;
  cancellationExpiresAt?: string;
  cancellationEligible?: boolean;
  term: string;
  status: 'Overdue' | 'Partially Paid' | 'Unpaid' | 'Settled' | 'Cancelled';
  priorBalance: string | number;
  billAmount: string | number;
  paidAmount: string | number;
  netDue: string | number;
  remarks?: string | null;
  invoiceReference?: string | null;
  saleItems?: Array<{ productName: string; quantity: string | number; unitName: string; unitSymbol?: string | null }>;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  cancelledByName?: string | null;
  actualReceivedAmount?: string | number | null;
  paymentCorrections?: Array<{ id: string; type: 'REVERSAL' | 'ACTUAL_RECEIPT'; amount: string | number; method: string; reason: string; createdAt: string; originalPaymentId?: string | null }>;
  refundPayable?: string | number;
  refunds?: Array<{ id: string; amount: string | number; method: string; reference?: string | null; date: string; createdByName?: string | null; originalPaymentId?: string | null }>;
  payments?: Array<{ id: string; amount: string | number; method: string; date: string }>;
}

export interface CreateCreditBillPayload {
  customerId: string;
  billNumber: string;
  billDate: string;
  dueDate: string;
  term: string;
  billAmount: number;
  priorBalance: number;
  remarks?: string;
}

export interface ApiCoupon {
  id: string;
  code: string;
  price: string | number;
  isSaleBased: boolean;
  saleId?: string | null;
  sale?: { id: string; invoiceNumber: string } | null;
  createdAt?: string;
  updatedAt?: string;
  redeemedAmount?: string | number;
  remainingAmount?: string | number | null;
  redemptions?: ApiCouponRedemption[];
}

export interface ApiCouponRedemption {
  id: string;
  code: string;
  amount: string | number;
  paymentDate: string;
  saleId?: string | null;
  isSaleBased?: boolean;
  billNumber: string;
  customerName: string;
}

export interface CouponPayload {
  code: string;
  price: number;
}

export type CouponFilter = 'all' | 'sales-based' | 'non-sale-based';

export interface ApiPage<T> {
  data: T[];
  meta?: { total: number; page: number; limit: number; totalPages: number };
}

export interface CreatePurchasePayload {
  idempotencyKey: string;
  supplierId: string;
  supplierInvoiceNumber: string;
  purchaseDate?: string;
  discountAmount: number;
  initialPayment?: {
    amount: number;
    method: SupplierPaymentMethod;
    notes?: string;
  };
  items: Array<{
    productId: string;
    quantity: number;
    supplierRate: number;
    sellingRate: number;
    mrp?: number | null;
  }>;
}

export interface ApiPurchase {
  id: string;
  supplierId: string;
  supplierInvoiceNumber: string;
  totalAmount: string | number;
  creditApplied?: string | number;
  paid?: string | number;
  outstanding?: string | number;
  paymentStatus?: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID';
  discountAmount?: string | number;
  status?: string;
  payments?: Array<{
    id: string;
    paymentGroupId?: string | null;
    amount: string | number;
    method: string;
    paymentDate: string;
    receiptNumber?: string | null;
  }>;
  items?: Array<{
    id: string;
    productId: string;
    quantity: string | number;
    supplierRate: string | number;
    inventoryBatch?: {
      id: string;
      label?: string | null;
      purchaseRate: string | number;
      sellingRate: string | number;
      mrp?: string | number | null;
      isDefaultSellingRate?: boolean;
      receivedQuantity?: string | number;
      remainingQuantity: string | number;
      receivedAt: string;
      source: 'PURCHASE' | 'OPENING' | 'ADJUSTMENT';
    } | null;
    totalAmount: string | number;
  }>;
  createdAt?: string;
}

export interface ApiPurchaseCancellation {
  id: string;
  status: string;
  updatedAt?: string;
  cancellation?: {
    reason: string;
    cancelledAt: string;
    cancellationMode: 'LEDGER_ONLY' | null;
    refund?: {
      id: string;
      amount: string | number;
      settled: string | number;
      pending: string | number;
      status: 'NO_REFUND_REQUIRED' | 'REFUND_PENDING' | 'PARTIALLY_REFUNDED' | 'FULLY_REFUNDED';
    };
  };
}

export interface ApiPurchaseCancellationPreview {
  previewToken: string;
  purchaseId: string;
  cancelledBillAmount: string | number;
  transferredPaymentAmount: string | number;
  refundReceivedNow: string | number;
  refundPending: string | number;
  reallocations: Array<{
    originalPaymentId: string;
    predecessorReallocationId?: string | null;
    targetPurchaseId: string;
    targetPurchaseNumber: string;
    amount: string | number;
  }>;
}

export interface SupplierRefundLinePayload {
  originalPaymentId: string;
  amount: number;
  method: 'CASH' | 'UPI' | 'BANK' | 'OTHER';
  reference?: string;
}

export type SupplierPaymentGroupDecisionIdentity =
  | { paymentGroupId: string; paymentId?: never }
  | { paymentId: string; paymentGroupId?: never };

export type SupplierPaymentGroupDecision = SupplierPaymentGroupDecisionIdentity & {
  wasTransferred: boolean;
};

export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';
export type SupplierPaymentMethod = 'CASH' | 'UPI';
export type CustomerTenderMethod = 'CASH' | 'UPI' | 'COUPON' | 'STORE_CREDIT';

export interface CustomerPaymentPayload {
  customerId?: string;
  saleId: string;
  idempotencyKey?: string;
  amount: number;
  method: CustomerTenderMethod;
  notes?: string;
  paymentDate?: string;
}

export const createCustomerPaymentRequest = (token: string, payload: CustomerPaymentPayload) =>
  apiRequest('/customer-payments', { method: 'POST', body: JSON.stringify(payload) }, token);

export type ApiDailyCreditCancellation = {
  id: string;
  invoiceNumber: string;
  customer: string;
  reason: string;
  date: string;
  amount: string | number;
  creditReversedAmount: string | number | null;
  refundedAmount: string | number;
  actualReceivedAmount: string | number;
  pendingRefundAmount: string | number;
  cancelledBy?: string | null;
  recordedPayments: Array<{ id: string; method: string; amount: string | number }>;
  actualPayments: Array<{ method: string; amount: string | number }>;
  paymentCorrections: Array<{ id: string; type: string; method: string; amount: string | number; date: string }>;
  refunds: Array<{ id: string; amount: string | number; method: string; reference?: string | null; date: string }>;
};

export type ApiDailySalesReport = {
  salesReturns?: Array<{
    id: string;
    date: string;
    invoiceNumber: string;
    customer: string;
    reason: string;
    amount: string | number;
    creditAppliedAmount: string | number;
    settlementType: string;
    returnedBy?: string | null;
    items: Array<{
      productName: string;
      quantity: string | number;
      displayQuantity: string | number | null;
      displayUnitName?: string | null;
      displayUnitSymbol?: string | null;
      unitName: string;
      unitSymbol?: string | null;
    }>;
    settlements: Array<{ id: string; type: string; amount: string | number; method?: string | null; reference?: string | null; date: string }>;
  }>;
  creditCancellations: ApiDailyCreditCancellation[];
  refunds?: Array<{
    id: string;
    saleId?: string;
    type?: 'SALES_RETURN' | 'CREDIT_CANCELLATION';
    invoiceNumber: string;
    customer: string;
    amount: string | number;
    method: string;
    date: string;
  }>;
  [key: string]: any;
};

export const getDailySalesReport = (token: string, date: string) =>
  apiRequest<ApiDailySalesReport>(`/reports/daily-sales?date=${encodeURIComponent(date)}`, {}, token);

export const getProfitReport = (token: string, from: string, to: string) => {
  const query = new URLSearchParams({ from, to });
  return apiRequest<any>(`/reports/profit?${query.toString()}`, {}, token);
};

export const getSalesReport = (token: string, from: string, to: string) => {
  const query = new URLSearchParams({ from, to });
  return apiRequest<any>(`/reports/sales?${query.toString()}`, {}, token);
};

export const getExpenseReport = (token: string, from: string, to: string) => {
  const query = new URLSearchParams({ from, to });
  return apiRequest<any>(`/reports/expenses?${query.toString()}`, {}, token);
};

export interface PurchaseReportEvent {
  eventType: 'PURCHASE' | 'CANCELLATION';
  date: string;
  purchaseDate: string;
  cancellationDate: string | null;
  purchaseId: string;
  purchaseNumber: string;
  supplierName: string;
  originalAmount: string | null;
  cancellationAmount: string;
  netAmount: string;
  status: string;
  cancellationMode?: 'LEDGER_ONLY' | null;
}

export interface PurchaseReportResponse {
  count: number;
  postedCount: number;
  postedPurchaseTotal: string | number;
  cancelledPurchaseCount: number;
  total: string | number;
  grossTotal: string | number;
  cancellationCount: number;
  cancellationTotal: string | number;
  netTotal: string | number;
  cancellations?: Array<{
    id: string;
    date: string;
    cancellationMode: 'LEDGER_ONLY' | null;
    purchaseId: string;
    purchaseNumber: string;
    supplierName: string;
    amount: string;
    reason: string;
  }>;
  events: PurchaseReportEvent[];
}

export const getPurchaseReport = (token: string, from: string, to: string) => {
  const query = new URLSearchParams({ from, to });
  return apiRequest<PurchaseReportResponse>(`/reports/purchases?${query.toString()}`, {}, token);
};

export const getSupplierOutstandingReport = (token: string) =>
  apiRequest<any[]>('/reports/suppliers/outstanding', {}, token);

export const getSupplierLedgerReport = (token: string, supplierId: string) =>
  apiRequest<any>(`/reports/suppliers/${encodeURIComponent(supplierId)}/ledger`, {}, token);

export type StockAdjustmentPayload =
  | {
      productId: string;
      quantity: number;
      direction: 'IN';
      purchaseRate: number;
      sellingRate: number;
      mrp?: number | null;
      reason?: string;
      notes?: string;
    }
  | {
      productId: string;
      quantity: number;
      direction: 'OUT';
      inventoryBatchId: string;
      reason?: string;
      notes?: string;
    };

export interface ApiStockAdjustment {
  id: string;
  productId: string;
  quantity: string | number;
  direction: 'IN' | 'OUT';
  stockAfter: string | number;
  reason: string;
  createdAt?: string;
}

export interface CustomerPayload {
  name: string;
  phone: string;
  address: string;
  active?: boolean;
}

export interface ApiCustomer extends CustomerPayload {
  id: string;
  availableStoreCredit?: string | number;
  createdAt?: string;
  updatedAt?: string;
}

export type SupplierPayload = CustomerPayload;

export interface ApiSupplier extends SupplierPayload {
  id: string;
  createdAt?: string;
  updatedAt?: string;
}

export const getProducts = (token: string) => getAllPages<ApiProduct>('/products', token);
export const getProductRequest = (token: string, id: string) =>
  apiRequest<ApiProduct>(`/products/${encodeURIComponent(id)}`, {}, token);
export const getBrands = (token: string) => getAllPages<ApiBrand>('/brands', token);
export const getUnits = (token: string) => getAllPages<ApiUnit>('/units', token);
export const getDashboardSummary = (token: string, month: string) =>
  apiRequest<DashboardSummary>(`/dashboard/summary?month=${encodeURIComponent(month)}`, {}, token);

export async function getExpensesRequest(token: string, from?: string, to?: string): Promise<ApiExpense[]> {
  const all: ApiExpense[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const query = new URLSearchParams({ page: String(page), limit: '100' });
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    const response = await requestEnvelope<ApiExpense[]>(`/expenses?${query.toString()}`, {}, token);
    all.push(...(response.data || []));
    totalPages = response.meta?.totalPages ?? page;
    page += 1;
  } while (page <= totalPages && page <= 100);
  return all;
}

export const createExpenseRequest = (token: string, payload: ExpensePayload) =>
  apiRequest<ApiExpense>('/expenses', { method: 'POST', body: JSON.stringify(payload) }, token);

export const updateExpenseRequest = (token: string, id: string, payload: Partial<ExpensePayload>) =>
  apiRequest<ApiExpense>(`/expenses/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);

export const createBrandRequest = (token: string, name: string) =>
  apiRequest<ApiBrand>('/brands', { method: 'POST', body: JSON.stringify({ name, active: true }) }, token);

export const createUnitRequest = (token: string, payload: { name: string; symbol: string | null; measurementType: ApiUnit['measurementType'] }) =>
  apiRequest<ApiUnit>('/units', { method: 'POST', body: JSON.stringify(payload) }, token);

export const updateUnitRequest = (token: string, id: string, payload: Partial<{ name: string; symbol: string | null; measurementType: ApiUnit['measurementType'] }>) =>
  apiRequest<ApiUnit>(`/units/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);

export const getCustomers = (token: string) => getAllPages<ApiCustomer>('/customers', token);

export const createCustomerRequest = (token: string, payload: CustomerPayload) =>
  apiRequest<ApiCustomer>('/customers', { method: 'POST', body: JSON.stringify(payload) }, token);

export const updateCustomerRequest = (token: string, id: string, payload: Partial<CustomerPayload>) =>
  apiRequest<ApiCustomer>(`/customers/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);

export const getSuppliers = (token: string) => getAllPages<ApiSupplier>('/suppliers', token);

export const createSupplierRequest = (token: string, payload: SupplierPayload) =>
  apiRequest<ApiSupplier>('/suppliers', { method: 'POST', body: JSON.stringify(payload) }, token);

export const updateSupplierRequest = (token: string, id: string, payload: Partial<SupplierPayload>) =>
  apiRequest<ApiSupplier>(`/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);

export const createProductRequest = (token: string, payload: CreateProductPayload) =>
  apiRequest<ApiProduct>('/products', { method: 'POST', body: JSON.stringify(payload) }, token);

export const updateProductRequest = (token: string, id: string, payload: UpdateProductPayload) =>
  apiRequest<ApiProduct>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }, token, 20_000);

export const createStockAdjustmentRequest = (token: string, payload: StockAdjustmentPayload) =>
  apiRequest<ApiStockAdjustment>('/stock-adjustments', { method: 'POST', body: JSON.stringify(payload) }, token);

export const createSaleRequest = (token: string, payload: CreateSalePayload) =>
  apiRequest<ApiSale>('/sales', { method: 'POST', body: JSON.stringify(payload) }, token);

export const getCustomerCreditBillsRequest = (token: string) =>
  apiRequest<ApiCreditBill[]>('/credit-bills', {}, token);

export const createCustomerCreditBillRequest = (token: string, payload: CreateCreditBillPayload) =>
  apiRequest<ApiCreditBill>('/credit-bills', { method: 'POST', body: JSON.stringify(payload) }, token);

export const deleteCustomerCreditBillRequest = (token: string, id: string) =>
  apiRequest<{ id: string }>(`/credit-bills/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);

export const recordManualCreditBillPaymentRequest = (token: string, id: string, payload: { amount: number; paymentDate?: string; method: 'CASH' | 'UPI' }) =>
  apiRequest<ApiCreditBill>(`/credit-bills/${encodeURIComponent(id)}/payments`, { method: 'POST', body: JSON.stringify(payload) }, token);

export const cancelSaleCreditBillRequest = (token: string, id: string, payload: { reason: string; refundMode: 'PENDING' | 'NOW'; actualPayments: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER' }>; refunds: Array<{ amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string; originalPaymentId?: string }>; actualReceivedConfirmed: boolean }) =>
  apiRequest<ApiCreditBill>(`/credit-bills/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify(payload) }, token);

export const settleCreditBillRefundRequest = (token: string, id: string, payload: { amount: number; method: 'CASH' | 'UPI' | 'BANK' | 'OTHER'; reference?: string; idempotencyKey: string; originalPaymentId?: string }) =>
  apiRequest<ApiCreditBill>(`/credit-bills/${encodeURIComponent(id)}/refunds`, { method: 'POST', body: JSON.stringify(payload) }, token);

export const getCouponsRequest = async (
  token: string,
  type: CouponFilter,
  page = 1,
  limit = 100,
): Promise<ApiPage<ApiCoupon>> => {
  const query = new URLSearchParams({ type, page: String(page), limit: String(limit) });
  const response = await requestEnvelope<ApiCoupon[]>(`/coupons?${query.toString()}`, {}, token);
  return { data: response.data || [], meta: response.meta };
};

export async function getAllCouponsRequest(token: string, type: CouponFilter): Promise<ApiCoupon[]> {
  const coupons: ApiCoupon[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const result = await getCouponsRequest(token, type, page);
    coupons.push(...result.data);
    totalPages = result.meta?.totalPages ?? page;
    page += 1;
  } while (page <= totalPages && page <= 100);
  return coupons;
}

export const getCouponRequest = (token: string, id: string) =>
  apiRequest<ApiCoupon>(`/coupons/${encodeURIComponent(id)}`, {}, token);

export const getCouponRedemptionsRequest = (token: string) =>
  apiRequest<ApiCouponRedemption[]>('/coupons/redemptions', {}, token);

export const createCouponRequest = (token: string, payload: CouponPayload) =>
  apiRequest<ApiCoupon>('/coupons', {
    method: 'POST',
    body: JSON.stringify({ ...payload, code: payload.code.trim().toUpperCase() }),
  }, token);

export const updateCouponRequest = (token: string, id: string, payload: Partial<CouponPayload>) =>
  apiRequest<ApiCoupon>(`/coupons/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...payload,
      ...(payload.code !== undefined ? { code: payload.code.trim().toUpperCase() } : {}),
    }),
  }, token);

export const deleteCouponRequest = (token: string, id: string) =>
  apiRequest<void>(`/coupons/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);

export const createPurchaseRequest = (token: string, payload: CreatePurchasePayload) =>
  apiRequest<ApiPurchase>('/purchases', { method: 'POST', body: JSON.stringify(payload) }, token);

const PURCHASE_CANCELLATION_REQUEST_TIMEOUT_MS = 30_000;

export const cancelPurchaseRequest = (
  token: string,
  purchaseId: string,
  payload: { idempotencyKey: string; previewToken: string; reason: string; paymentGroupDecisions: SupplierPaymentGroupDecision[]; refundNow: SupplierRefundLinePayload[]; refundPending: Array<{ originalPaymentId: string; amount: number }>; refundDate?: string },
) => apiRequest<ApiPurchaseCancellation>(
  `/purchases/${encodeURIComponent(purchaseId)}/cancel`,
  { method: 'POST', body: JSON.stringify(payload) },
  token,
  PURCHASE_CANCELLATION_REQUEST_TIMEOUT_MS,
);

export const previewPurchaseCancellationRequest = (
  token: string,
  purchaseId: string,
  payload: { reason: string; paymentGroupDecisions: SupplierPaymentGroupDecision[]; refundNow: SupplierRefundLinePayload[]; refundPending: Array<{ originalPaymentId: string; amount: number }>; refundDate?: string },
) => apiRequest<ApiPurchaseCancellationPreview>(
  `/purchases/${encodeURIComponent(purchaseId)}/cancel-preview`,
  { method: 'POST', body: JSON.stringify(payload) },
  token,
  PURCHASE_CANCELLATION_REQUEST_TIMEOUT_MS,
);

export const settleSupplierRefundRequest = (
  token: string,
  purchaseId: string,
  payload: { idempotencyKey: string; settledAt?: string; refunds: SupplierRefundLinePayload[] },
) => apiRequest<{ id: string; amount: string; pendingAmount: string; replayed: boolean }>(
  `/purchases/${encodeURIComponent(purchaseId)}/refunds/settlements`,
  { method: 'POST', body: JSON.stringify(payload) },
  token,
);

export const createSupplierPaymentRequest = (
  token: string,
  payload: {
    idempotencyKey: string;
    supplierId: string;
    purchaseId: string;
    paymentDate?: string;
    notes?: string;
    receiptNumber?: string;
    amount?: number;
    method?: SupplierPaymentMethod;
    tenders?: Array<{ method: 'CASH' | 'UPI'; amount: number }>;
  },
) => apiRequest('/supplier-payments', { method: 'POST', body: JSON.stringify(payload) }, token);


export function loginRequest(email: string, password: string) {
  return apiRequest<AuthSession>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export const logoutRequest = () =>
  apiRequest<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
