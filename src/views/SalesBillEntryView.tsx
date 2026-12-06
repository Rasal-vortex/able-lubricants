import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, LoaderCircle, Plus, Printer, UserRoundPlus, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { CartItem } from "../types";
import { formatCurrency } from "../utils/currency";
import { normalizeCouponCode } from "../utils/coupons";
import { NumericTextInput } from "../components/ui/NumericTextInput";
import { getUnitPricingLabel } from "../utils/unitLabels";
import {
  quantityEntryScale,
  quantityEntryUnitLabel,
  quantityEntryUsesWholeNumbers,
  SMALL_QUANTITY_UNITS_PER_BASE_UNIT,
  type LiquidQuantityEntryUnit,
} from "../utils/saleQuantityDisplay";
import {
  isUnitQuantityInputValid,
  isUnitQuantityValid,
} from "../utils/unitQuantity";

const isWeightProduct = (product?: { unitMeasurementType?: string }) =>
  product?.unitMeasurementType === "WEIGHT";
const isLiquidProduct = (product?: { unitMeasurementType?: string }) =>
  product?.unitMeasurementType === "LIQUID";

type ThermalReceipt = {
  invoiceNumber: string;
  dateTime: string;
  customerName: string;
  paymentMode: string;
  items: Array<{ name: string; quantity: string; lineTotal: number }>;
  subtotal: number;
  billDiscount: number;
  couponCode?: string;
  couponDiscount: number;
  total: number;
  payments: Array<{ method: string; amount: number }>;
  balanceDue: number;
};

const escapeReceiptHtml = (value: string | number) => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/\"/g, "&quot;")
  .replace(/'/g, "&#39;");

const printThermalReceipt = (receipt: ThermalReceipt) => {
  const printWindow = window.open("", "_blank", "width=400,height=760");
  if (!printWindow) {
    return false;
  }

  const itemRows = receipt.items.map((item) => `<tr>
    <td class="item"><strong>${escapeReceiptHtml(item.name)}</strong><small>${escapeReceiptHtml(item.quantity)}</small></td>
    <td class="amount">${escapeReceiptHtml(formatCurrency(item.lineTotal))}</td>
  </tr>`).join("");
  const paymentRows = receipt.payments.length
    ? receipt.payments.map((payment) => `<div class="line"><span>${escapeReceiptHtml(payment.method)}</span><span>${escapeReceiptHtml(formatCurrency(payment.amount))}</span></div>`).join("")
    : `<div class="line"><span>Credit</span><span>${escapeReceiptHtml(formatCurrency(receipt.balanceDue))}</span></div>`;
  const wrappedItemLines = receipt.items.reduce((lines, item) => lines + Math.max(0, Math.ceil(item.name.length / 34) - 1), 0);
  const receiptHeightMm = Math.ceil(
    55 + receipt.items.length * 9 + wrappedItemLines * 4 + receipt.payments.length * 5 +
    (receipt.billDiscount > 0 ? 5 : 0) + (receipt.couponDiscount > 0 ? 5 : 0) +
    (receipt.balanceDue > 0 ? 6 : 0),
  );

  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Able Lubes Receipt ${escapeReceiptHtml(receipt.invoiceNumber)}</title>
    <style>
      @page { size: 80mm ${receiptHeightMm}mm; margin: 0; }
      * { box-sizing: border-box; }
      html, body { width: 80mm; margin: 0; padding: 0; color: #111; background: #fff; font: 10px/1.35 Arial, Helvetica, sans-serif; }
      body { padding: 3mm; }
      .receipt { width: 74mm; margin: 0 auto; }
      header { text-align: center; padding-bottom: 2.5mm; border-bottom: 1px dashed #555; }
      header h1 { margin: 0; font-size: 16px; letter-spacing: .04em; }
      header p { margin: 1mm 0 0; font-size: 9px; }
      .meta { padding: 2.5mm 0; border-bottom: 1px dashed #555; }
      .line { display: flex; justify-content: space-between; gap: 2mm; margin: 1mm 0; }
      .meta .line span:first-child { color: #444; }
      table { width: 100%; margin: 2mm 0; border-collapse: collapse; }
      th, td { padding: 1.5mm 0; border-bottom: 1px dotted #999; text-align: left; vertical-align: top; }
      th:last-child, .amount { text-align: right; white-space: nowrap; }
      .item small { display: block; margin-top: .5mm; color: #444; font-size: 9px; }
      .summary { padding-top: 1.5mm; border-top: 1px dashed #555; }
      .total { margin-top: 2mm; padding: 2mm 0; border-top: 1px solid #111; border-bottom: 1px solid #111; font-size: 13px; font-weight: 700; }
      .due { margin-top: 2mm; font-weight: 700; }
      footer { margin-top: 4mm; padding-top: 2mm; border-top: 1px dashed #555; text-align: center; font-size: 9px; }
      @media screen { body { margin: 12px auto; box-shadow: 0 1px 8px #bbb; } }
    </style></head><body><main class="receipt">
      <header><h1>ABLE LUBES</h1><p>SALES RECEIPT</p></header>
      <section class="meta">
        <div class="line"><span>Invoice</span><strong>${escapeReceiptHtml(receipt.invoiceNumber)}</strong></div>
        <div class="line"><span>Date</span><span>${escapeReceiptHtml(receipt.dateTime)}</span></div>
        ${receipt.customerName && receipt.customerName !== "Walk-in Customer" ? `<div class="line"><span>Customer</span><span>${escapeReceiptHtml(receipt.customerName)}</span></div>` : ""}
      </section>
      <table><thead><tr><th>Product / Qty</th><th class="amount">Amount</th></tr></thead><tbody>${itemRows}</tbody></table>
      <section class="summary">
        <div class="line"><span>Subtotal</span><span>${escapeReceiptHtml(formatCurrency(receipt.subtotal))}</span></div>
        ${receipt.billDiscount > 0 ? `<div class="line"><span>Bill discount</span><span>−${escapeReceiptHtml(formatCurrency(receipt.billDiscount))}</span></div>` : ""}
        ${receipt.couponDiscount > 0 ? `<div class="line"><span>Coupon${receipt.couponCode ? ` (${escapeReceiptHtml(receipt.couponCode)})` : ""}</span><span>−${escapeReceiptHtml(formatCurrency(receipt.couponDiscount))}</span></div>` : ""}
        <div class="line total"><span>Total</span><span>${escapeReceiptHtml(formatCurrency(receipt.total))}</span></div>
        <p><strong>Payment: ${escapeReceiptHtml(receipt.paymentMode)}</strong></p>${paymentRows}
        ${receipt.balanceDue > 0 ? `<div class="line due"><span>Balance due</span><span>${escapeReceiptHtml(formatCurrency(receipt.balanceDue))}</span></div>` : ""}
      </section>
      <footer>Thank you for shopping with us.</footer>
    </main><script>window.addEventListener('load', () => setTimeout(() => { window.focus(); window.print(); }, 250));</script></body></html>`);
  printWindow.document.close();
  return true;
};

export const SalesBillEntryView: React.FC = () => {
  const { products, customers, addCustomer, addSale, showToast } =
    useApp();

  const [billNumber, setBillNumber] = useState(
    () => `SB-${Date.now().toString().slice(-6)}`,
  );
  const [billDate, setBillDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [customerName, setCustomerName] = useState("");
  const [customerType, setCustomerType] = useState<"walkin" | "registered">(
    "walkin",
  );
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerAddress, setNewCustomerAddress] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Scanner & Fast Entry
  const [stockWarning, setStockWarning] = useState("");
  const [activeProductRowId, setActiveProductRowId] = useState<string | null>(null);
  const [productSearchQuery, setProductSearchQuery] = useState("");
  const [activeProductOptionIndex, setActiveProductOptionIndex] = useState(-1);
  const [productDropdownPosition, setProductDropdownPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const firstProductSelectRef = useRef<HTMLInputElement>(null);
  const activeProductInputRef = useRef<HTMLInputElement | null>(null);

  // Cart Items
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [selectedSellingPriceByRow, setSelectedSellingPriceByRow] = useState<Record<string, string>>({});
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>(
    {},
  );
  const [liquidQuantityEntryUnits, setLiquidQuantityEntryUnits] = useState<Record<string, LiquidQuantityEntryUnit>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  const getLiquidEntryUnit = (rowId: string): LiquidQuantityEntryUnit =>
    liquidQuantityEntryUnits[rowId] ?? "L";
  const getEntryScale = (product: { unitMeasurementType?: string } | undefined, rowId: string) =>
    quantityEntryScale(product?.unitMeasurementType, getLiquidEntryUnit(rowId));
  const getEntryUnitLabel = (product: { unitMeasurementType?: string; unit?: string; unitName?: string } | undefined, rowId: string) =>
    quantityEntryUnitLabel(product?.unitMeasurementType, getLiquidEntryUnit(rowId), product?.unitName || product?.unit || "unit");

  // Discounts & Coupons
  const [billDiscount, setBillDiscount] = useState(0);
  const [couponCode, setCouponCode] = useState("");
  const [couponPrice, setCouponPrice] = useState("");
  const [couponEnabled, setCouponEnabled] = useState(false);

  // Payment Method
  const [paymentMode, setPaymentMode] = useState<
    "Cash" | "Credit" | "UPI" | "Split"
  >("Cash");
  const [splitAmounts, setSplitAmounts] = useState({
    cash: "",
    upi: "",
    coupon: "",
    credit: "",
    storeCredit: "",
  });
  const [upiRef, setUpiRef] = useState("");
  const [creditDueDate, setCreditDueDate] = useState(() => {
    const due = new Date();
    due.setDate(due.getDate() + 14);
    return due.toISOString().slice(0, 10);
  });
  const [savingSale, setSavingSale] = useState(false);
  const saleIdempotencyKey = useRef(crypto.randomUUID());
  const [lastCompletedReceipt, setLastCompletedReceipt] = useState<ThermalReceipt | null>(null);
  const selectedCartItems = cartItems.filter((item) => item.productId);
  const selectedCustomer = customers.find((customer) => customer.name === customerName);

  useEffect(() => {
    if (selectedCustomer && Number(selectedCustomer.availableStoreCredit) > 0) return;
    setSplitAmounts((current) => current.storeCredit ? { ...current, storeCredit: "" } : current);
  }, [selectedCustomer?.id, selectedCustomer?.availableStoreCredit]);

  // Recalculations
  const grossSubtotal = selectedCartItems.reduce(
    (acc, item) => acc + Math.round((item.quantity * item.price + Number.EPSILON) * 100) / 100,
    0,
  );

  const remainingBeforeCoupon = Math.max(0, grossSubtotal - billDiscount);
  const enteredCouponPrice = couponPrice.trim() ? Number(couponPrice) : 0;
  const couponDiscount = couponEnabled && Number.isFinite(enteredCouponPrice)
    ? enteredCouponPrice
    : 0;
  const finalTotal = Math.round(Math.max(0, remainingBeforeCoupon - couponDiscount) * 100) / 100;
  const splitTenderTotal = Math.round((
    Number(splitAmounts.cash || 0) +
    Number(splitAmounts.upi || 0) +
    Number(splitAmounts.coupon || 0) +
    Number(splitAmounts.credit || 0) +
    Number(splitAmounts.storeCredit || 0)
  ) * 100) / 100;
  const splitTenderDifference = Math.round((splitTenderTotal - finalTotal) * 100) / 100;
  const splitTenderValid = paymentMode !== "Split" || splitTenderDifference === 0;
  const manualDiscountInvalid = billDiscount < 0 || billDiscount > grossSubtotal;
  const quantityTotals = cartItems.reduce((totals, item) => {
    if (!item.productId) return totals;
    const product = products.find((entry) => entry.id === item.productId);
    if (!product) return totals;
    const isWeight = isWeightProduct(product);
    const unitLabel = isWeight
      ? "kg"
      : product.unitMeasurementType === "LIQUID"
        ? product.unit || product.unitName || "L"
        : product.unit.match(/\(([^)]+)\)/)?.[1] || product.unitName || product.unit || "unit";
    const key = product.unitId || unitLabel.toLowerCase();
    const existing = totals.get(key);
    totals.set(key, { label: unitLabel, quantity: (existing?.quantity || 0) + item.quantity });
    return totals;
  }, new Map<string, { label: string; quantity: number }>());
  const totalQuantitySummary = Array.from(quantityTotals.values())
    .map(({ label, quantity }) => `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(quantity)} ${label}`)
    .join(" · ");
  // Keyboard shortcut listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        handleCompleteSale();
      }
      if (e.key === "F2") {
        e.preventDefault();
        firstProductSelectRef.current?.focus();
      }
      if (e.key === "F4") {
        e.preventDefault();
        const nextMode = paymentMode === "Cash"
          ? "Credit"
          : paymentMode === "Credit"
            ? "UPI"
            : paymentMode === "UPI" ? "Split" : "Cash";
        setPaymentMode(nextMode);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    cartItems,
    finalTotal,
    paymentMode,
    customerName,
    billNumber,
    savingSale,
  ]);

  const createBlankCartItem = (): CartItem => ({
    id: `cart-${Date.now()}-${Math.random()}`,
    name: "",
    sku: "",
    tax: 0,
    quantity: 1,
    price: 0,
  });

  const addBlankCartItem = () => {
    setLastCompletedReceipt(null);
    setCartItems((previous) => [...previous, createBlankCartItem()]);
  };

  type InventoryBatch = (typeof products)[number]["batches"][number];
  const getBatchPriceGroups = (product: (typeof products)[number], rowId: string) => {
    const groups = new Map<string, { key: string; sellingPrice: number; available: number; batches: Array<{ batch: InventoryBatch; available: number }> }>();
    for (const batch of product.batches || []) {
      const otherQuantity = cartItems
        .filter((entry) => entry.id !== rowId && entry.inventoryBatchId === batch.id)
        .reduce((sum, entry) => sum + entry.quantity, 0);
      const available = Math.max(0, batch.remainingQuantity - otherQuantity);
      if (available <= 0) continue;
      const key = String(Number(batch.sellingRate));
      const group = groups.get(key) || { key, sellingPrice: Number(batch.sellingRate), available: 0, batches: [] };
      group.available += available;
      group.batches.push({ batch, available });
      groups.set(key, group);
    }
    return Array.from(groups.values())
      .map((group) => ({
        ...group,
        batches: group.batches.sort((left, right) =>
          new Date(left.batch.receivedAt).getTime() - new Date(right.batch.receivedAt).getTime()
          || left.batch.id.localeCompare(right.batch.id),
        ),
      }))
      .sort((left, right) => left.sellingPrice - right.sellingPrice);
  };

  const handleSelectCartProduct = (rowId: string, productId: string) => {
    const row = cartItems.find((item) => item.id === rowId);
    if (!productId) return;
    const product = products.find((entry) => entry.id === productId && entry.status === "Active");
    if (!product) return;
    const otherQuantity = cartItems
      .filter((item) => item.id !== rowId && item.productId === product.id)
      .reduce((sum, item) => sum + item.quantity, 0);
    const requestedQuantity = row?.productId && row.productId !== product.id ? 1 : row?.quantity ?? 1;
    const stockQuantity = Math.round((product.batches || []).reduce((sum, batch) => sum + batch.remainingQuantity, 0) * SMALL_QUANTITY_UNITS_PER_BASE_UNIT) / SMALL_QUANTITY_UNITS_PER_BASE_UNIT;
    const requestedTotal = Math.round((otherQuantity + requestedQuantity) * SMALL_QUANTITY_UNITS_PER_BASE_UNIT) / SMALL_QUANTITY_UNITS_PER_BASE_UNIT;
    if (requestedTotal > Math.min(product.quantity, stockQuantity)) {
      const message = `Only ${Math.min(product.quantity, stockQuantity)} ${product.unit || "units"} of ${product.name} are available in batches.`;
      setStockWarning(message);
      showToast(message, "error");
      return;
    }
    const priceGroups = getBatchPriceGroups(product, rowId);
    const defaultPriceGroup = priceGroups.length === 1 ? priceGroups[0] : undefined;
    setLastCompletedReceipt(null);
    const selectedItem: CartItem = {
      id: row?.id || `cart-${Date.now()}-${Math.random()}`,
      productId: product.id,
      name: product.name,
      sku: product.sku,
      tax: 0,
      quantity: requestedQuantity,
      price: defaultPriceGroup?.sellingPrice ?? 0,
    };
    setCartItems((previous) => {
      const nextItems = row
        ? previous.map((item) => item.id === rowId ? selectedItem : item)
        : [...previous, selectedItem];
      return nextItems.some((item) => !item.productId)
        ? nextItems
        : [...nextItems, createBlankCartItem()];
    });
    setSelectedSellingPriceByRow((previous) => ({ ...previous, [selectedItem.id]: defaultPriceGroup?.key || "" }));
    setLiquidQuantityEntryUnits((previous) => ({ ...previous, [selectedItem.id]: "L" }));
    setQuantityDrafts((previous) => { const next = { ...previous }; delete next[rowId]; return next; });
    setPriceDrafts((previous) => { const next = { ...previous }; delete next[rowId]; return next; });
    setStockWarning("");
    setActiveProductRowId(null);
    setProductSearchQuery("");
    setActiveProductOptionIndex(-1);
    setProductDropdownPosition(null);
  };

  const updateProductDropdownPosition = (input: HTMLInputElement) => {
    const rect = input.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, openAbove ? spaceAbove : spaceBelow));
    setProductDropdownPosition({
      top: openAbove ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      width: Math.min(rect.width, window.innerWidth - 16),
      maxHeight,
    });
  };

  const openProductSelector = (rowId: string, input: HTMLInputElement) => {
    activeProductInputRef.current = input;
    setActiveProductRowId(rowId);
    setProductSearchQuery("");
    setActiveProductOptionIndex(-1);
    updateProductDropdownPosition(input);
  };

  useEffect(() => {
    if (activeProductRowId === null) return;
    const reposition = () => {
      if (activeProductInputRef.current) updateProductDropdownPosition(activeProductInputRef.current);
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [activeProductRowId]);

  const renderProductSelector = (rowId: string, selectedProductId?: string) => {
    const selectedProduct = products.find((product) => product.id === selectedProductId);
    const isOpen = activeProductRowId === rowId;
    const matchingProducts = products.filter((product) => {
      if (product.status !== "Active") return false;
      const query = productSearchQuery.trim().toLowerCase();
      return !query || product.name.toLowerCase().includes(query) || product.sku.toLowerCase().includes(query) || product.brand.toLowerCase().includes(query);
    });
    return (
      <div className="relative min-w-[230px]" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setActiveProductRowId(null);
          setProductSearchQuery("");
        }
      }}>
        <input
          ref={(element) => {
            if (rowId === (cartItems[0]?.id || "")) firstProductSelectRef.current = element;
            if (isOpen) activeProductInputRef.current = element;
          }}
          type="text"
          role="combobox"
          aria-label={`Select or search product for item ${rowId ? cartItems.findIndex((item) => item.id === rowId) + 1 : 1}`}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          autoComplete="off"
          value={isOpen ? productSearchQuery : selectedProduct?.name || ""}
          placeholder="Select or search product"
          onFocus={(event) => openProductSelector(rowId, event.currentTarget)}
          onClick={(event) => {
            if (event.currentTarget.getAttribute("aria-expanded") !== "true") {
              openProductSelector(rowId, event.currentTarget);
            }
          }}
          onChange={(event) => { setActiveProductRowId(rowId); setProductSearchQuery(event.target.value); setActiveProductOptionIndex(-1); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setActiveProductOptionIndex((current) => event.key === "ArrowDown"
                ? current >= matchingProducts.length - 1 ? 0 : current + 1
                : current <= 0 ? matchingProducts.length - 1 : current - 1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              const choice = matchingProducts[activeProductOptionIndex >= 0 ? activeProductOptionIndex : 0];
              if (choice) handleSelectCartProduct(rowId, choice.id);
            } else if (event.key === "Escape") {
              setActiveProductRowId(null);
              setProductSearchQuery("");
            }
          }}
          className="h-10 w-full rounded-lg border border-[#dedbd6] bg-[#faf9f7] px-3 pr-8 text-sm font-medium text-[#272727] outline-none placeholder:font-normal placeholder:text-[#89847b] focus:border-[#c58a00] focus:bg-white"
        />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#68645e]" aria-hidden="true">▾</span>
        {isOpen && productDropdownPosition && createPortal(<div role="listbox" className="fixed z-[9999] overflow-y-auto rounded-lg border border-[#e5ded1] bg-white py-1 shadow-xl" style={{ top: productDropdownPosition.top, left: productDropdownPosition.left, width: productDropdownPosition.width, maxHeight: productDropdownPosition.maxHeight }}>
          {matchingProducts.map((product, index) => {
            const otherQuantity = cartItems.filter((item) => item.id !== rowId && item.productId === product.id).reduce((sum, item) => sum + item.quantity, 0);
            const batchQuantity = (product.batches || []).reduce((sum, batch) => sum + batch.remainingQuantity, 0);
            const available = Math.max(0, Math.round((Math.min(product.quantity, batchQuantity) - otherQuantity) * SMALL_QUANTITY_UNITS_PER_BASE_UNIT) / SMALL_QUANTITY_UNITS_PER_BASE_UNIT);
            const disabled = available <= 0 && selectedProductId !== product.id;
            return <button key={product.id} type="button" role="option" aria-selected={activeProductOptionIndex === index} disabled={disabled} onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActiveProductOptionIndex(index)} onClick={() => handleSelectCartProduct(rowId, product.id)} className={`flex w-full items-center justify-between gap-3 border-b border-[#f0ede7] px-3 py-2 text-left last:border-b-0 ${disabled ? "cursor-not-allowed opacity-50" : activeProductOptionIndex === index ? "bg-[#fff1c9]" : "hover:bg-[#faf8f4]"}`}>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold text-[#272727]">{product.name}</span><span className="block truncate text-xs text-[#77736d]">{[product.brand, product.sku, product.unitName || product.unit].filter(Boolean).join(" · ")}</span></span>
              <span className="shrink-0 text-right"><span className="block text-sm font-semibold text-[#272727]">{formatCurrency(product.sellingPrice)}</span><span className="block text-[11px] text-[#77736d]">{disabled ? "Out of stock" : `${available} available`}</span></span>
            </button>;
          })}
          {!matchingProducts.length && <p className="px-3 py-4 text-center text-sm text-[#77736d]">No products found.</p>}
        </div>, document.body)}
      </div>
    );
  };

  const getCartBatchAvailability = (item: CartItem) => {
    const product = products.find((entry) => entry.id === item.productId);
    if (product) {
      const groups = getBatchPriceGroups(product, item.id);
      const selectedKey = selectedSellingPriceByRow[item.id] || (groups.length === 1 ? groups[0].key : "");
      const group = groups.find((entry) => entry.key === selectedKey);
      if (!group) return 0;
      const otherQuantity = cartItems
        .filter((entry) => entry.id !== item.id && entry.productId === product.id)
        .filter((entry) => {
          const otherKey = selectedSellingPriceByRow[entry.id]
            || (entry.inventoryBatchId
              ? String(Number(product.batches.find((batch) => batch.id === entry.inventoryBatchId)?.sellingRate))
              : groups.length === 1 ? groups[0].key : "");
          return otherKey === group.key;
        })
        .reduce((sum, entry) => sum + entry.quantity, 0);
      return Math.max(0, group.available - otherQuantity);
    }
    return 0;
  };

  const cartStockErrorsByRow = (() => {
    const errors: Record<string, string> = {};
    const quantitiesByProduct = new Map<string, { product: (typeof products)[number]; quantity: number; rowIds: string[] }>();
    const quantitiesByPriceGroup = new Map<string, { product: (typeof products)[number]; price: number; quantity: number; available: number; rowIds: string[] }>();

    for (const item of selectedCartItems) {
      const product = products.find((entry) => entry.id === item.productId);
      if (!product) continue;

      const rawDraft = quantityDrafts[item.id];
      const gramEntry = isWeightProduct(product);
      const scale = getEntryScale(product, item.id);
      const wholeEntry = quantityEntryUsesWholeNumbers(product.unitMeasurementType, getLiquidEntryUnit(item.id));
      const validDraft = rawDraft !== undefined && (wholeEntry
        ? /^\d+$/.test(rawDraft)
        : isUnitQuantityInputValid(rawDraft, product.unitAllowsDecimals));
      const requested = validDraft
        ? Number(rawDraft) / scale
        : item.quantity;
      if (rawDraft !== undefined && (!validDraft || requested <= 0)) {
        errors[item.id] = wholeEntry
          ? `Enter ${gramEntry ? "grams" : "millilitres"} as a whole number greater than zero.`
          : product.unitAllowsDecimals
            ? "Enter a quantity greater than zero with up to 3 decimal places."
            : "Enter a positive whole-number quantity.";
      }
      const requestedQuantity = Number.isFinite(requested) && requested > 0 ? requested : item.quantity;

      const productRequest = quantitiesByProduct.get(product.id) || {
        product,
        quantity: 0,
        rowIds: [],
      };
      productRequest.quantity += requestedQuantity;
      productRequest.rowIds.push(item.id);
      quantitiesByProduct.set(product.id, productRequest);

      const groups = getBatchPriceGroups(product, item.id);
      const priceKey = selectedSellingPriceByRow[item.id] || (groups.length === 1 ? groups[0].key : "");
      if (!priceKey) continue;
      const price = Number(priceKey);
      const groupStock = product.batches
        .filter((batch) => String(Number(batch.sellingRate)) === priceKey)
        .reduce((sum, batch) => sum + batch.remainingQuantity, 0);
      const key = `${product.id}:${priceKey}`;
      const groupRequest = quantitiesByPriceGroup.get(key) || {
        product,
        price,
        quantity: 0,
        available: groupStock,
        rowIds: [],
      };
      groupRequest.quantity += requestedQuantity;
      groupRequest.rowIds.push(item.id);
      quantitiesByPriceGroup.set(key, groupRequest);
    }

    for (const { product, quantity, rowIds } of quantitiesByProduct.values()) {
      const available = Math.min(
        product.quantity,
        product.batches.reduce((sum, batch) => sum + batch.remainingQuantity, 0),
      );
      if (quantity > available) {
        const formattedAvailable = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(available);
        for (const rowId of rowIds) {
          errors[rowId] = `Only ${formattedAvailable} ${product.unit || "units"} of ${product.name} are available.`;
        }
      }
    }

    for (const { product, price, quantity, available, rowIds } of quantitiesByPriceGroup.values()) {
      if (quantity > available) {
        const formattedAvailable = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(available);
        for (const rowId of rowIds) {
          errors[rowId] = `Only ${formattedAvailable} ${product.unit || "units"} of ${product.name} are available at ${formatCurrency(price)}.`;
        }
      }
    }
    return errors;
  })();
  const hasCartStockError = Object.keys(cartStockErrorsByRow).length > 0;
  const hasInvalidQuantityDraft = selectedCartItems.some((item) => {
    const draft = quantityDrafts[item.id];
    if (draft === undefined) return false;
    const product = products.find((entry) => entry.id === item.productId);
    if (!product) return true;
    const scale = getEntryScale(product, item.id);
    const wholeEntry = quantityEntryUsesWholeNumbers(product.unitMeasurementType, getLiquidEntryUnit(item.id));
    const valid = wholeEntry
      ? /^\d+$/.test(draft)
      : isUnitQuantityInputValid(draft, product.unitAllowsDecimals);
    const quantity = Number(draft) / scale;
    return !draft || !valid || !Number.isFinite(quantity) || quantity <= 0;
  });

  const handleSelectSellingPrice = (item: CartItem, priceKey: string) => {
    const product = products.find((entry) => entry.id === item.productId);
    const group = product ? getBatchPriceGroups(product, item.id).find((entry) => entry.key === priceKey) : undefined;
    if (!group) return;
    setSelectedSellingPriceByRow((previous) => ({ ...previous, [item.id]: group.key }));
    setCartItems((previous) => previous.map((entry) => {
      if (entry.id !== item.id) return entry;
      const next = { ...entry, price: group.sellingPrice };
      delete next.inventoryBatchId;
      return next;
    }));
    setPriceDrafts((previous) => { const next = { ...previous }; delete next[item.id]; return next; });
    setStockWarning("");
  };

  const handleAddCustomer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = newCustomerName.trim();
    if (!cleanName || savingCustomer) return;
    setSavingCustomer(true);
    try {
      await addCustomer({
        name: cleanName,
        phone: newCustomerPhone.replace(/\D/g, ""),
        address: newCustomerAddress.trim(),
      });
      setCustomerName(cleanName);
      setCustomerType("registered");
      setSplitAmounts((current) => ({ ...current, storeCredit: "" }));
      setCustomerModalOpen(false);
      setNewCustomerName("");
      setNewCustomerPhone("");
      setNewCustomerAddress("");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to add the customer.", "error");
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleCustomerModalKeyDown = (
    event: React.KeyboardEvent<HTMLFormElement>,
  ) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const controls = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>(
          '[data-customer-nav="true"]:not([disabled])',
        ),
      );
      const currentIndex = controls.indexOf(target);
      if (currentIndex < 0) return;
      event.preventDefault();
      const nextIndex = Math.max(
        0,
        Math.min(controls.length - 1, currentIndex + (event.key === "ArrowDown" ? 1 : -1)),
      );
      controls[nextIndex]?.focus();
      return;
    }

    if (event.key === "Enter" && target instanceof HTMLInputElement) {
      event.preventDefault();
      if (!savingCustomer) event.currentTarget.requestSubmit();
    }
  };

  const handleCompleteSale = async () => {
    if (savingSale) return;
    if (manualDiscountInvalid) {
      showToast("Discount cannot exceed the product subtotal.", "error");
      return;
    }
    if (selectedCartItems.length === 0) {
      showToast("Cannot complete sale with an empty cart.", "error");
      return;
    }
    if (hasCartStockError) {
      showToast(Object.values(cartStockErrorsByRow)[0], "error");
      return;
    }
    const unresolvedPriceItem = selectedCartItems.find((item) => {
      const product = products.find((entry) => entry.id === item.productId);
      const groups = product ? getBatchPriceGroups(product, item.id) : [];
      const selectedKey = selectedSellingPriceByRow[item.id] || (groups.length === 1 ? groups[0].key : "");
      return !groups.some((group) => group.key === selectedKey);
    });
    if (unresolvedPriceItem) {
      showToast("Select a selling price for each product line before completing the sale.", "error");
      return;
    }
    const batchQuantities = new Map<string, number>();
    const allocationsByRow = new Map<string, Array<{ batchId: string; quantity: number }>>();
    for (const item of selectedCartItems) {
      const product = products.find((entry) => entry.id === item.productId)!;
      const groups = getBatchPriceGroups(product, item.id);
      const selectedKey = selectedSellingPriceByRow[item.id] || (groups.length === 1 ? groups[0].key : "");
      const group = groups.find((entry) => entry.key === selectedKey)!;
      let remaining = item.quantity;
      const allocations: Array<{ batchId: string; quantity: number }> = [];
      for (const { batch, available } of group.batches) {
        const remainingBatchQuantity = Math.max(0, batch.remainingQuantity - (batchQuantities.get(batch.id) || 0));
        const allocation = Math.min(remaining, available, remainingBatchQuantity);
        if (allocation > 0) {
          batchQuantities.set(batch.id, (batchQuantities.get(batch.id) || 0) + allocation);
          allocations.push({ batchId: batch.id, quantity: allocation });
        }
        remaining = Math.round((remaining - allocation) * SMALL_QUANTITY_UNITS_PER_BASE_UNIT) / SMALL_QUANTITY_UNITS_PER_BASE_UNIT;
        if (remaining <= 0) break;
      }
      if (remaining > 0) {
        showToast(`Only ${group.available} ${product.unit || "units"} of ${item.name} are available at ${formatCurrency(group.sellingPrice)}.`, "error");
        return;
      }
      allocationsByRow.set(item.id, allocations);
    }
    const overdrawnBatchId = Array.from(batchQuantities.entries()).find(([batchId, quantity]) => {
      const batch = products.flatMap((product) => product.batches).find((entry) => entry.id === batchId);
      return !batch || quantity > batch.remainingQuantity;
    })?.[0];
    if (overdrawnBatchId) {
      const batch = products.flatMap((product) => product.batches).find((entry) => entry.id === overdrawnBatchId);
      const item = selectedCartItems.find((entry) => products.find((product) => product.id === entry.productId)?.batches.some((candidate) => candidate.id === overdrawnBatchId));
      showToast(`Available stock changed while billing ${item?.name || batch?.label || "this product"}. Please review the quantity.`, "error");
      return;
    }
    const invalidPriceDraft = selectedCartItems.some((item) => {
      const draft = priceDrafts[item.id];
      return draft !== undefined && !/^\d+(?:\.\d{1,2})?$/.test(draft);
    });
    if (invalidPriceDraft || selectedCartItems.some((item) => !Number.isFinite(item.price) || item.price < 0)) {
      showToast("Enter a valid non-negative price with up to two decimal places for each product.", "error");
      return;
    }
    const invalidQuantityDraft = selectedCartItems.some((item) => {
      const draft = quantityDrafts[item.id];
      if (draft === undefined) return false;
      const product = products.find((entry) => entry.id === item.productId);
      const allowsDecimals = product?.unitAllowsDecimals ?? false;
      const wholeEntry = quantityEntryUsesWholeNumbers(product?.unitMeasurementType, getLiquidEntryUnit(item.id));
      const scale = getEntryScale(product, item.id);
      const enteredQuantity = Number(draft);
      const quantity = enteredQuantity / scale;
      return (
        !draft ||
        (wholeEntry ? !/^\d+$/.test(draft) : !isUnitQuantityInputValid(draft, allowsDecimals)) ||
        quantity <= 0 ||
        quantity > getCartBatchAvailability(item)
      );
    });
    if (invalidQuantityDraft) {
      showToast(
        "Review the sale quantities; one or more entries are invalid or exceed stock.",
        "error",
      );
      return;
    }

    if (
      (paymentMode === "Credit" ||
        (paymentMode === "Split" && Number(splitAmounts.credit || 0) > 0)) &&
      (customerType !== "registered" || !customerName)
    ) {
      showToast(
        "Choose a registered customer before creating a credit bill.",
        "error",
      );
      return;
    }
    if (customerType === "registered" && !customerName) {
      showToast("Choose a registered customer for this sale.", "error");
      return;
    }
    const normalizedCouponCode = normalizeCouponCode(couponCode);
    const couponCodeProvided = normalizedCouponCode.length > 0;
    const couponPriceProvided = couponPrice.trim().length > 0;
    if (couponCodeProvided !== couponPriceProvided) {
      showToast(
        "Enter both the coupon code and its amount, or leave both blank.",
        "error",
      );
      return;
    }
    if (
      couponPriceProvided &&
      (!Number.isFinite(enteredCouponPrice) || enteredCouponPrice <= 0)
    ) {
      showToast("Coupon amount must be greater than zero.", "error");
      return;
    }
    if (normalizedCouponCode.length > 80) {
      showToast("Coupon codes can be at most 80 characters.", "error");
      return;
    }
    if (couponPriceProvided && enteredCouponPrice > remainingBeforeCoupon) {
      showToast(
        "Coupon discount cannot exceed the remaining sale value.",
        "error",
      );
      return;
    }
    if (!splitTenderValid) {
      showToast(
        splitTenderDifference < 0
          ? `Payment is short by ${formatCurrency(Math.abs(splitTenderDifference))}.`
          : `Payment exceeds the bill by ${formatCurrency(splitTenderDifference)}.`,
        "error",
      );
      return;
    }
    const storeCreditAmount = Number(splitAmounts.storeCredit || 0);
    if (!Number.isFinite(storeCreditAmount) || storeCreditAmount < 0 || !Number.isInteger(storeCreditAmount)) {
      showToast("Store credit must be a whole rupee amount of zero or more.", "error");
      return;
    }
    if (storeCreditAmount > (selectedCustomer?.availableStoreCredit || 0)) {
      showToast("Store credit entered exceeds the customer's available balance.", "error");
      return;
    }
    if (storeCreditAmount > 0 && !selectedCustomer) {
      showToast("Select a customer to use store credit.", "error");
      return;
    }
    if (paymentMode === "Split" && storeCreditAmount > 0) {
      const otherTenderTotal =
        Number(splitAmounts.cash || 0) +
        Number(splitAmounts.upi || 0) +
        Number(splitAmounts.coupon || 0) +
        Number(splitAmounts.credit || 0);
      const remainingAfterOtherTenders = Math.max(0, finalTotal - otherTenderTotal);
      if (storeCreditAmount > remainingAfterOtherTenders) {
        showToast("Store credit cannot exceed the bill amount left after the other payment methods.", "error");
        return;
      }
    }
    if (
      paymentMode === "Split" &&
      Math.abs(splitTenderTotal - finalTotal) > 0.01
    ) {
      showToast(
        "The split payment amounts must add up to the bill total.",
        "error",
      );
      return;
    }
    const splitCouponAmount = Number(splitAmounts.coupon || 0);
    const itemNames = selectedCartItems
      .map((item) => {
        const product = products.find((entry) => entry.id === item.productId);
        const scale = getEntryScale(product, item.id);
        const unitLabel = getEntryUnitLabel(product, item.id);
        const quantity = scale === 1 ? item.quantity : Math.round(item.quantity * scale);
        return `${item.name} (×${quantity} ${unitLabel})`;
      })
      .join(", ");
    const createdAt = new Date();
    const saleTime = createdAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const receiptDateTime = new Date(`${billDate}T${createdAt.toTimeString().slice(0, 8)}`)
      .toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    const receiptPayments = paymentMode === "Split"
      ? [
          { method: "Cash", amount: Number(splitAmounts.cash || 0) },
          { method: "UPI", amount: Number(splitAmounts.upi || 0) },
          { method: "Coupon", amount: Number(splitAmounts.coupon || 0) },
          { method: "Store credit", amount: Number(splitAmounts.storeCredit || 0) },
        ].filter((payment) => payment.amount > 0)
      : paymentMode === "Credit" ? [] : [{ method: paymentMode, amount: finalTotal }];
    const paymentTenders = paymentMode === "Split"
      ? [
          { method: "CASH" as const, amount: Number(splitAmounts.cash || 0) },
          { method: "UPI" as const, amount: Number(splitAmounts.upi || 0), ...(upiRef.trim() ? { notes: `UPI reference: ${upiRef.trim()}` } : {}) },
          { method: "COUPON" as const, amount: Number(splitAmounts.coupon || 0) },
          { method: "STORE_CREDIT" as const, amount: Number(splitAmounts.storeCredit || 0) },
          { method: "CREDIT" as const, amount: Number(splitAmounts.credit || 0) },
        ].filter((tender) => tender.amount > 0)
      : paymentMode === "Credit"
        ? [{ method: "CREDIT" as const, amount: finalTotal }]
        : [{
            method: paymentMode.toUpperCase() as "CASH" | "UPI",
            amount: finalTotal,
            ...(paymentMode === "UPI" && upiRef.trim() ? { notes: `UPI reference: ${upiRef.trim()}` } : {}),
          }];
    const receiptItems = selectedCartItems.map((item) => {
      const product = products.find((entry) => entry.id === item.productId);
      const scale = getEntryScale(product, item.id);
      const unitLabel = getEntryUnitLabel(product, item.id);
      const displayedQuantity = scale === 1 ? item.quantity : Math.round(item.quantity * scale);
      const quantity = `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: scale === 1 ? 3 : 0 }).format(displayedQuantity)} ${unitLabel}`.trim();
      return {
        name: item.name,
        quantity,
        lineTotal: item.quantity * item.price,
      };
    });

    setSavingSale(true);
    try {
      const savedSale = await addSale({
        idempotencyKey: saleIdempotencyKey.current,
        billNumber,
        date: billDate,
        dateTime: `${billDate} ${saleTime}`,
        customerName: customerName.trim() || "Walk-in Customer",
        customerType: customerName.trim() ? "registered" : "walkin",
        itemsCount: selectedCartItems.length,
        itemsList: itemNames,
        paymentMode,
        paymentTenders,
        upiRef:
          paymentMode === "UPI" && upiRef.trim() ? upiRef.trim() : undefined,
        amount: finalTotal,
        billTotal: finalTotal,
        subtotal: grossSubtotal,
        ...(couponCodeProvided
          ? {
              couponCode: normalizedCouponCode,
              couponPrice: enteredCouponPrice,
            }
          : {}),
        discountAmount: billDiscount,
        billDiscountAmount: billDiscount,
        cashReceived: paymentMode === "Cash" ? finalTotal : undefined,
        changeGiven: paymentMode === "Cash" ? 0 : undefined,
        creditDueDate:
          paymentMode === "Credit" ||
          (paymentMode === "Split" && Number(splitAmounts.credit || 0) > 0)
            ? creditDueDate
            : undefined,
        lineItems: selectedCartItems.flatMap((item) => {
          const product = products.find(
            (entry) => entry.id === item.productId,
          )!;
          const line = (inventoryBatchId: string, quantity: number) => ({
            productId: product.id,
            inventoryBatchId,
            name: product.name,
            sku: product.sku,
            unit: product.unit,
            quantity,
            ...(getEntryScale(product, item.id) > 1
              ? {
                  displayQuantity: Math.round(quantity * getEntryScale(product, item.id)),
                  displayUnitName: isWeightProduct(product) ? "Gram" : "Millilitre",
                  displayUnitSymbol: isWeightProduct(product) ? "g" : "ml",
                }
              : {}),
            sellingPrice: item.price,
            purchaseRate: product.purchaseRate,
            tax: 0,
          });
          return (allocationsByRow.get(item.id) || []).map(({ batchId, quantity }) => line(batchId, quantity));
        }),
      });

      if (savedSale) {
        const receiptTotal = Number(savedSale.totalAmount) || finalTotal;
        const paidAmount = receiptPayments.reduce((sum, payment) => sum + payment.amount, 0);
        setLastCompletedReceipt({
          invoiceNumber: savedSale.invoiceNumber || billNumber,
          dateTime: receiptDateTime,
          customerName: customerName.trim() || "Walk-in Customer",
          paymentMode,
          items: receiptItems,
          subtotal: grossSubtotal,
          billDiscount,
          couponCode: couponCodeProvided ? normalizedCouponCode : undefined,
          couponDiscount,
          total: receiptTotal,
          payments: receiptPayments,
          balanceDue: Math.max(0, receiptTotal - paidAmount),
        });
        setBillNumber(`SB-${Date.now().toString().slice(-6)}`);
        setBillDate(new Date().toISOString().slice(0, 10));
        setCartItems([]);
        setSelectedSellingPriceByRow({});
        setBillDiscount(0);
        setSplitAmounts({ cash: "", upi: "", coupon: "", credit: "", storeCredit: "" });
        setPriceDrafts({});
        setCouponCode("");
        setCouponPrice("");
        setCouponEnabled(false);
        setUpiRef("");
        saleIdempotencyKey.current = crypto.randomUUID();
      }
    } finally {
      setSavingSale(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-3">
      <section className="rounded-2xl border border-[#e9e3d9] bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.3fr_1fr]">
          <div className="min-w-0">
            <label htmlFor="customer-search" className="mb-1 block text-sm font-semibold text-[#272727]">Customer</label>
            <div className="flex min-w-0 gap-2">
              <select id="customer-search" className="h-11 min-w-0 flex-1 rounded-lg border border-[#dedbd6] bg-[#faf9f7] px-3 text-sm text-[#272727] outline-none focus:border-[#c58a00]" value={customerName} onChange={(event) => { setCustomerName(event.target.value); setCustomerType(event.target.value ? "registered" : "walkin"); setSplitAmounts((current) => ({ ...current, storeCredit: "" })); }}>
                <option value="">Walk-in / no customer</option>
                {customers.map((customer) => <option key={customer.id} value={customer.name}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ""}</option>)}
              </select>
              <button type="button" onClick={() => setCustomerModalOpen(true)} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[#e9d6a6] bg-[#fff1c9] px-3 text-sm font-semibold text-[#493819] transition hover:bg-[#ffe4a0]" aria-label="Add customer"><Plus size={16} /><span>Add customer</span></button>
            </div>
          </div>
          <label htmlFor="bill-date" className="flex flex-col gap-1 text-sm font-semibold text-[#272727]">Date
            <span className="flex h-11 items-center gap-2 rounded-lg border border-[#dedbd6] bg-[#faf9f7] px-3 text-sm font-semibold text-[#272727]">
              <CalendarDays size={18} className="shrink-0 text-[#493819]" aria-hidden="true" />
              <input id="bill-date" type="date" value={billDate} onChange={(event) => setBillDate(event.target.value)} className="min-w-0 flex-1 bg-transparent outline-none" />
            </span>
          </label>
        </div>
      </section>

        {/* Invoice item rows */}
        <section className="relative z-10 overflow-visible rounded-2xl border border-[#e9e3d9] bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee8df] px-4 py-3">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-[#171717]">Invoice items</h2>
              <span className="rounded-full bg-[#fff7e7] px-3 py-1 font-mono text-xs font-semibold text-[#9a6700]">{cartItems.filter((item) => item.productId).length} items</span>
            </div>
            <button type="button" disabled={cartItems.length === 0} className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-[#a12626] transition hover:bg-red-50 disabled:opacity-40" onClick={() => { setCartItems([]); setSelectedSellingPriceByRow({}); setLastCompletedReceipt(null); showToast("Cart cleared", "info"); }}>
              <span className="material-symbols-outlined text-[17px]">delete_sweep</span>Clear cart
            </button>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[980px] text-left">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                  <th className="py-2 px-space-md w-10 text-center">#</th>
                  <th className="py-2 px-space-md min-w-[230px]">Product</th>
                  <th className="py-2 px-space-sm">Brand</th>
                  <th className="py-2 px-space-sm w-36 text-center">Qty</th>
                  <th className="py-2 px-space-sm w-24 text-center">Unit</th>
                  <th className="py-2 px-space-sm w-28 text-right">Price</th>
                  <th className="py-2 px-space-md w-28 text-right">Total</th>
                  <th className="py-2 px-space-sm w-12 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {cartItems.map((item, index) => {
                  const net = item.quantity * item.price;
                  const product = products.find(
                    (entry) => entry.id === item.productId,
                  );
                  const batchPriceGroups = product ? getBatchPriceGroups(product, item.id) : [];
                  const selectedPriceGroupKey = selectedSellingPriceByRow[item.id] ?? (batchPriceGroups.length === 1 ? batchPriceGroups[0].key : "");
                  const selectedPriceGroup = batchPriceGroups.find((group) => group.key === selectedPriceGroupKey);
                  const maximumCartQuantity = getCartBatchAvailability(item);
                  const allowsDecimals = product?.unitAllowsDecimals ?? false;
                  const quantityScale = getEntryScale(product, item.id);
                  const wholeEntry = quantityEntryUsesWholeNumbers(product?.unitMeasurementType, getLiquidEntryUnit(item.id));
                  const minimumInputQuantity = wholeEntry ? 1 : allowsDecimals ? 0.001 : 1;
                  const minimumQuantity = minimumInputQuantity / quantityScale;
                  const quantityIncrement = (wholeEntry ? 1 : allowsDecimals ? 0.1 : 1) / quantityScale;
                  const displayUnit = getEntryUnitLabel(product, item.id);
                  const priceUnitLabel = getUnitPricingLabel(product);
                  const inputQuantity =
                    quantityDrafts[item.id] ?? String(quantityScale > 1 ? Math.round(item.quantity * quantityScale) : item.quantity);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-surface-container-low transition-colors"
                    >
                      <td className="py-2 px-space-md text-center font-data-mono-sm text-data-mono-sm text-on-surface-variant">
                        {String(index + 1).padStart(2, "0")}
                      </td>
                      <td className="py-2 px-space-md">
                        <div className="space-y-1.5">
                          {renderProductSelector(item.id, item.productId)}
                          {product && batchPriceGroups.length > 0 && (
                            <div className="space-y-1.5">
                              {batchPriceGroups.length > 1 ? (
                                <select
                                  aria-label={`Selling price group for ${item.name}`}
                                  value={selectedPriceGroupKey}
                                  onChange={(event) => handleSelectSellingPrice(item, event.target.value)}
                                  className="h-8 w-full rounded-md border border-[#dedbd6] bg-white px-2 text-xs text-[#37342f] outline-none focus:border-[#c58a00]"
                                >
                                  <option value="">Select selling price</option>
                                  {batchPriceGroups.map((group) => <option key={group.key} value={group.key}>
                                    {formatCurrency(group.sellingPrice)} selling price · {group.available} available
                                  </option>)}
                                </select>
                              ) : selectedPriceGroup ? (
                                <div className="rounded-md bg-[#fff8e7] px-2 py-1 text-xs text-[#765000]">
                                  {formatCurrency(selectedPriceGroup.sellingPrice)} selling price · {selectedPriceGroup.available} available
                                </div>
                              ) : null}
                            </div>
                          )}
                          {product && batchPriceGroups.length === 0 && (
                            <span className="block text-xs text-[#a12626]">No available stock batches</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-space-sm">
                        <span className="rounded bg-surface-container-high px-2 py-1 text-xs text-on-surface-variant">
                          {product?.brand || "—"}
                        </span>
                      </td>
                      <td className="py-2 px-space-sm">
                        <div className="flex items-center justify-center gap-1 rounded-lg border border-[#dedbd6] bg-[#faf9f7] p-1">
                          <button
                            type="button"
                            disabled={!product}
                            className="flex h-7 w-7 items-center justify-center rounded bg-white text-on-surface transition-colors hover:bg-surface-container-high disabled:opacity-40"
                            onClick={() => {
                              setQuantityDrafts((previous) => {
                                const next = { ...previous };
                                delete next[item.id];
                                return next;
                              });
                              setCartItems((prev) =>
                                prev.map((it) =>
                                  it.id === item.id
                                    ? {
                                        ...it,
                                        quantity: Math.max(
                                          minimumQuantity,
                                          Math.round((it.quantity - quantityIncrement) * SMALL_QUANTITY_UNITS_PER_BASE_UNIT) / SMALL_QUANTITY_UNITS_PER_BASE_UNIT,
                                        ),
                                      }
                                    : it,
                                ),
                              );
                            }}
                          >
                            -
                          </button>
                          <NumericTextInput
                            disabled={!product}
                            maxDecimals={wholeEntry ? 0 : allowsDecimals ? 3 : 0}
                            aria-label={`Quantity in ${displayUnit}`}
                            className="w-16 text-center font-data-mono-md text-data-mono-md bg-transparent text-on-surface focus:outline-none"
                            value={inputQuantity}
                            onValueChange={(raw) => {
                              setQuantityDrafts((previous) => ({
                                ...previous,
                                [item.id]: raw,
                              }));
                              const entered = Number(raw);
                              const requested = entered / quantityScale;
                              const validInput = wholeEntry
                                ? /^\d+$/.test(raw)
                                : isUnitQuantityInputValid(raw, allowsDecimals);
                              if (!raw || !validInput) {
                                return;
                              }
                              const maximum = maximumCartQuantity;
                              if (
                                requested < minimumQuantity ||
                                requested > maximum
                              ) {
                                setStockWarning("");
                              } else {
                                setStockWarning("");
                                setCartItems((prev) =>
                                  prev.map((it) =>
                                    it.id === item.id
                                      ? { ...it, quantity: requested }
                                      : it,
                                  ),
                                );
                              }
                            }}
                            onBlur={() => {
                              const raw = quantityDrafts[item.id];
                              if (raw === undefined) return;
                              const entered = Number(raw);
                              const requested = entered / quantityScale;
                              const validInput = wholeEntry
                                ? /^\d+$/.test(raw)
                                : isUnitQuantityInputValid(raw, allowsDecimals);
                              if (
                                !raw ||
                                !validInput ||
                                requested < minimumQuantity ||
                                requested > maximumCartQuantity
                              ) {
                                return;
                              } else {
                                setCartItems((previous) =>
                                  previous.map((it) =>
                                    it.id === item.id
                                      ? { ...it, quantity: requested }
                                      : it,
                                  ),
                                );
                                setQuantityDrafts((previous) => {
                                  const next = { ...previous };
                                  delete next[item.id];
                                  return next;
                                });
                              }
                            }}
                          />
                          <button
                            type="button"
                            aria-label={`Increase ${item.name} quantity`}
                            title={
                              item.quantity >= maximumCartQuantity
                                ? "Maximum available stock reached"
                                : "Increase quantity"
                            }
                            disabled={!product}
                            className="flex h-7 w-7 items-center justify-center rounded bg-white text-on-surface transition-colors hover:bg-surface-container-high disabled:opacity-40"
                            onClick={() => {
                              setQuantityDrafts((previous) => {
                                const next = { ...previous };
                                delete next[item.id];
                                return next;
                              });
                              if (
                                product &&
                                item.quantity >= maximumCartQuantity
                              ) {
                                const message = `Only ${maximumCartQuantity} ${product.unit || "units"} are available in the selected batch.`;
                                setStockWarning(message);
                                showToast(message, "error");
                                return;
                              }
                              setCartItems((prev) =>
                                prev.map((it) =>
                                  it.id === item.id
                                    ? {
                                        ...it,
                                        quantity: Math.min(
                                          maximumCartQuantity ??
                                            it.quantity + quantityIncrement,
                                          Math.round(
                                            (it.quantity + quantityIncrement) *
                                              SMALL_QUANTITY_UNITS_PER_BASE_UNIT,
                                          ) / SMALL_QUANTITY_UNITS_PER_BASE_UNIT,
                                        ),
                                      }
                                    : it,
                                ),
                              );
                              setStockWarning("");
                            }}
                          >
                            +
                          </button>
                        </div>
                        {isLiquidProduct(product) && (
                          <select
                            aria-label={`Quantity unit for ${item.name}`}
                            value={getLiquidEntryUnit(item.id)}
                            onChange={(event) => {
                              setLiquidQuantityEntryUnits((previous) => ({ ...previous, [item.id]: event.target.value as LiquidQuantityEntryUnit }));
                              setQuantityDrafts((previous) => { const next = { ...previous }; delete next[item.id]; return next; });
                            }}
                            className="mt-1 h-6 w-full rounded border border-[#dedbd6] bg-white px-1 text-center text-[11px] text-[#68645e] outline-none focus:border-[#c58a00]"
                          >
                            <option value="L">Litres (L)</option>
                            <option value="ml">Millilitres (ml)</option>
                          </select>
                        )}
                        {cartStockErrorsByRow[item.id] && (
                          <p role="alert" className="mt-1 max-w-48 text-xs text-error">
                            {cartStockErrorsByRow[item.id]}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2 text-center text-xs font-medium text-[#68645e]">{product ? displayUnit : "—"}</td>
                      <td className="py-2 px-space-sm text-right">
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!product}
                          aria-label={`Selling price for ${item.name}`}
                          className="w-20 text-right font-data-mono-md text-data-mono-md bg-surface-container-low px-1.5 py-0.5 rounded text-on-surface focus:outline-none focus:bg-surface-container-lowest border border-outline-variant/30"
                          value={priceDrafts[item.id] ?? String(item.price)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!/^\d*(?:\.\d{0,2})?$/.test(raw)) return;
                            setPriceDrafts((previous) => ({ ...previous, [item.id]: raw }));
                            if (raw && raw !== ".") {
                              const val = Number(raw);
                              setCartItems((prev) => prev.map((it) => it.id === item.id ? { ...it, price: val } : it));
                            }
                          }}
                          onBlur={() => {
                            const raw = priceDrafts[item.id];
                            if (raw === undefined) return;
                            if (/^\d+(?:\.\d{1,2})?$/.test(raw)) {
                              const val = Number(raw);
                              setCartItems((prev) => prev.map((it) => it.id === item.id ? { ...it, price: val } : it));
                            }
                            setPriceDrafts((previous) => {
                              const next = { ...previous };
                              delete next[item.id];
                              return next;
                            });
                          }}
                        />
                        {priceUnitLabel && <span className="block text-[10px] text-[#77736d]">per {priceUnitLabel}</span>}
                      </td>
                      <td className="py-2 px-space-md text-right font-data-mono-md text-data-mono-md font-semibold text-on-surface">
                        {formatCurrency(net)}
                      </td>
                      <td className="py-2 px-space-sm text-center">
                        <button
                          type="button"
                          className="text-outline hover:text-error transition-colors p-1 rounded"
                          onClick={() =>
                            {
                              setCartItems((prev) => prev.filter((it) => it.id !== item.id));
                              setSelectedSellingPriceByRow((previous) => { const next = { ...previous }; delete next[item.id]; return next; });
                            }
                          }
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            delete
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {cartItems.length === 0 && (
                  <tr>
                    <td className="px-3 py-2 text-center text-sm text-[#77736d]">1</td>
                    <td className="px-3 py-2">
                      {renderProductSelector("")}
                    </td>
                    <td className="px-3 py-2 text-center text-[#77736d]">—</td><td className="px-3 py-2 text-center text-[#77736d]">—</td><td className="px-3 py-2 text-center text-[#77736d]">—</td><td className="px-3 py-2 text-right text-[#77736d]">—</td><td className="px-3 py-2 text-right font-semibold">₹0</td><td className="px-3 py-2 text-center text-[#77736d]">—</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {stockWarning && (
            <p
              role="alert"
              className="mx-4 mt-2 rounded-md bg-error-container/40 px-3 py-2 text-sm text-error"
            >
              {stockWarning}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eee8df] px-4 py-3">
            <button type="button" onClick={addBlankCartItem} className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#e9d6a6] bg-white px-4 text-sm font-semibold text-[#493819] transition hover:bg-[#fff7e7]"><Plus size={17} aria-hidden="true" />Add another item</button>
            <p className="text-sm text-[#68645e]">Total quantity: <strong className="text-[#272727]">{totalQuantitySummary || "0"}</strong></p>
          </div>
        </section>

      {/* Bill summary and checkout stay at the top of the right column. */}
      <div className="contents">
        <section className="grid grid-cols-1 gap-4 rounded-2xl border border-[#e9e3d9] bg-white p-4 shadow-sm lg:grid-cols-2">
          <div className="order-2 lg:order-2">
            <span className="font-title-md text-title-md font-semibold text-on-surface block mb-2">
              Summary
            </span>
            <div className="bg-surface-container-low p-space-sm rounded-lg flex flex-col gap-space-xs font-body-md text-body-md border border-outline-variant/20">
              <div className="flex items-center justify-between py-1 text-on-surface-variant">
                <span>Subtotal</span>
                <span className="font-data-mono-md text-data-mono-md text-on-surface">
                  {formatCurrency(grossSubtotal)}
                </span>
              </div>
              <label
                className="flex items-center justify-between gap-3 py-1 text-sm text-on-surface-variant"
                htmlFor="bill-discount"
              >
                <span>Discount (₹)</span>
                <NumericTextInput
                  id="bill-discount"
                  maxDecimals={0}
                  min="0"
                  max={grossSubtotal}
                  value={billDiscount ? String(billDiscount) : ""}
                  placeholder="0"
                  onValueChange={(value) => {
                    setBillDiscount(
                      Math.min(
                        grossSubtotal,
                        Math.max(0, Number(value) || 0),
                      ),
                    );
                  }}
                  className="h-9 w-32 rounded-md border border-outline-variant/30 bg-surface-container-lowest px-2 text-right text-base font-semibold text-on-surface outline-none focus:border-primary"
                />
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={couponEnabled}
                aria-controls={couponEnabled ? "sale-coupon-fields" : undefined}
                onClick={() => {
                  const enabled = !couponEnabled;
                  setCouponEnabled(enabled);
                  if (!enabled) {
                    setCouponCode("");
                    setCouponPrice("");
                  }
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-outline-variant/25 bg-surface-container-lowest px-3 py-2 text-left shadow-sm transition hover:shadow-md"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary">
                    confirmation_number
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-on-surface">
                      Coupon discount
                    </span>
                    <span className="block text-[11px] text-on-surface-variant">
                      {couponEnabled
                        ? "Enter a code and amount"
                        : "Add a coupon code"}
                    </span>
                  </span>
                </span>
                <span
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${couponEnabled ? "bg-[#c88b00]" : "bg-[#c7c4be]"}`}
                  aria-hidden="true"
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${couponEnabled ? "translate-x-[18px]" : "translate-x-0.5"}`}
                  />
                </span>
              </button>

              {couponEnabled && (
                <div
                  id="sale-coupon-fields"
                  className="rounded-lg border border-[#eee5d4] bg-white p-3 shadow-[0_4px_14px_rgba(37,27,12,.08)] animate-in fade-in slide-in-from-top-1 duration-150"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className="flex flex-col gap-1 text-xs text-on-surface-variant"
                      htmlFor="sale-coupon-code"
                    >
                      Coupon code
                      <input
                        id="sale-coupon-code"
                        value={couponCode}
                        onChange={(event) =>
                          setCouponCode(normalizeCouponCode(event.target.value))
                        }
                        maxLength={80}
                        placeholder="coupon code"
                        className="h-8 min-w-0 rounded border border-outline-variant/30 px-2 font-mono uppercase text-on-surface outline-none focus:border-primary"
                      />
                    </label>
                    <label
                      className="flex flex-col gap-1 text-xs text-on-surface-variant"
                      htmlFor="sale-coupon-price"
                    >
                      Amount (₹)
                      <input
                        id="sale-coupon-price"
                        type="number"
                        min="1"
                        step="1"
                        value={couponPrice}
                        onChange={(event) => {
                          if (/^\d*$/.test(event.target.value))
                            setCouponPrice(event.target.value);
                        }}
                        placeholder="0"
                        className="h-8 min-w-0 rounded border border-outline-variant/30 px-2 text-right text-on-surface outline-none focus:border-primary"
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-[11px] leading-4 text-on-surface-variant">
                    Enter the coupon code and discount amount.
                  </p>
                </div>
              )}

              {couponDiscount > 0 && (
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>Coupon discount</span>
                  <span className="font-data-mono-md text-data-mono-md text-on-surface">
                    −{formatCurrency(couponDiscount)}
                  </span>
                </div>
              )}

              {couponEnabled &&
                couponPrice.trim() &&
                (!Number.isFinite(enteredCouponPrice) ||
                  enteredCouponPrice <= 0) && (
                  <p role="alert" className="text-xs text-error">
                    Enter an amount greater than zero.
                  </p>
                )}
              {couponEnabled &&
                couponPrice.trim() &&
                enteredCouponPrice > remainingBeforeCoupon && (
                  <p role="alert" className="text-xs text-error">
                    Coupon discount cannot exceed the remaining sale value.
                  </p>
                )}

              <div className="h-px bg-surface-container-high my-1"></div>

              {/* Grand Total */}
              <div className="flex items-baseline justify-between pt-1">
                <span className="text-[17px] font-extrabold tracking-wide text-on-surface uppercase sm:text-[19px]">
                  Final Bill Total
                </span>
                <span className="text-[40px] font-extrabold tracking-tight text-[#171717] font-data-mono-lg leading-none sm:text-[44px]">
                  {formatCurrency(finalTotal)}
                </span>
              </div>
            </div>
          </div>

          <div className="order-1 flex flex-col gap-3 lg:order-1">
          {/* Select how the customer pays */}
          <div>
            <label className="font-label-md text-on-surface block mb-1.5">
              Payment Method
            </label>
            <div className="grid grid-cols-2 gap-1 bg-surface-container-low p-1 rounded-lg border border-outline-variant/20 sm:grid-cols-4">
              {(["Cash", "Credit", "UPI", "Split"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setPaymentMode(mode);
                  }}
                  className={`py-1.5 px-2 rounded font-label-md text-label-md font-semibold flex items-center justify-center gap-1 transition-all ${
                    paymentMode === mode
                      ? "bg-primary-container text-on-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {mode === "Cash"
                      ? "payments"
                      : mode === "Credit"
                        ? "account_balance_wallet"
                        : mode === "UPI"
                          ? "qr_code_scanner"
                          : "payments"}
                  </span>
                  <span>{mode}</span>
                </button>
              ))}
            </div>
          </div>

          {paymentMode === "Split" && (
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-outline-variant/20 bg-surface-container-low p-3">
              {(["cash", "upi", "coupon", "credit"] as const).map((mode) => (
                <label
                  key={mode}
                  className="text-xs font-semibold text-on-surface-variant"
                >
                  {mode === "coupon" ? "Coupon amount (₹)" : `${mode.toUpperCase()} amount (₹)`}
                  <NumericTextInput
                    maxDecimals={0}
                    value={splitAmounts[mode]}
                    onValueChange={(value) => setSplitAmounts((current) => ({ ...current, [mode]: value }))}
                    className="mt-1 h-11 w-full rounded border border-outline-variant/30 bg-white px-2 text-right text-lg font-semibold text-on-surface"
                  />
                </label>
              ))}
              {selectedCustomer && Number(selectedCustomer.availableStoreCredit) > 0 && (
                <label className="text-xs font-semibold text-on-surface-variant">
                  Store Credit · Available {formatCurrency(Number(selectedCustomer.availableStoreCredit))} (₹)
                  <NumericTextInput
                    min={0}
                    maxDecimals={0}
                    value={splitAmounts.storeCredit}
                    onValueChange={(value) => setSplitAmounts((current) => ({ ...current, storeCredit: value }))}
                    className="mt-1 h-11 w-full rounded border border-outline-variant/30 bg-white px-2 text-right text-lg font-semibold text-on-surface"
                  />
                </label>
              )}
              {Number(splitAmounts.credit || 0) > 0 &&
                (customerType !== "registered" || !customerName) && (
                <p className="col-span-2 text-xs text-on-surface-variant">
                  Select a registered customer above. The Credit amount will be
                  added to their balance.
                </p>
              )}
              {Number(splitAmounts.storeCredit || 0) > 0 &&
                (customerType !== "registered" || !selectedCustomer) && (
                  <p className="col-span-2 text-xs text-red-700">Select a registered customer to use store credit.</p>
                )}
              <p className={`col-span-2 text-sm ${splitTenderValid ? "text-on-surface-variant" : "text-red-700"}`} role={splitTenderValid ? undefined : "alert"}>
                Entered: <span className="text-base font-semibold">{formatCurrency(splitTenderTotal)} / {formatCurrency(finalTotal)}</span>
                {!splitTenderValid && <span className="ml-2 font-semibold">{splitTenderDifference < 0 ? `Remaining ${formatCurrency(Math.abs(splitTenderDifference))}` : `Over by ${formatCurrency(splitTenderDifference)}`}</span>}
              </p>
            </div>
          )}

          {/* Payment Details Subpanel */}
          {paymentMode === "Credit" && (
            <div className="rounded-lg border border-outline-variant/20 bg-surface-container-low px-3 py-2">
              {!customerName ? (
                <p role="status" className="text-sm text-on-surface-variant">
                  Select a registered customer to create this credit sale.
                </p>
              ) : (
                <p className="text-sm text-on-surface-variant">
                  {formatCurrency(finalTotal)} will be added to{" "}
                  <strong className="text-on-surface">{customerName}</strong>’s credit balance.
                </p>
              )}
            </div>
          )}

          {paymentMode === "UPI" && (
            <div className="flex flex-col gap-space-xs bg-surface-container-low p-space-sm rounded-lg border border-outline-variant/20">
              <div className="flex flex-col">
                <label className="font-label-sm text-label-sm text-on-surface-variant mb-1">
                  UPI transaction reference (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 428901849129"
                  className="h-8 px-2 bg-surface-container-lowest rounded font-data-mono-md text-data-mono-md text-on-surface placeholder:text-outline focus:outline-none border border-outline-variant/30"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                />
              </div>
            </div>
          )}
          </div>

          {/* Action Buttons */}
          <div className="order-3 pt-1 lg:col-start-2 lg:row-start-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={savingSale || !lastCompletedReceipt || cartItems.length > 0}
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[#e9d6a6] bg-white text-sm font-semibold text-[#493819] transition hover:bg-[#fff7e7] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => {
                  if (lastCompletedReceipt && !printThermalReceipt(lastCompletedReceipt)) {
                    showToast("Allow pop-ups to print the thermal receipt.", "error");
                  }
                }}
              >
                <Printer size={18} aria-hidden="true" />
                <span>Print receipt</span>
              </button>
            <button
              type="button"
              disabled={savingSale || selectedCartItems.length === 0 || manualDiscountInvalid || !splitTenderValid || hasCartStockError || hasInvalidQuantityDraft}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#ffc21a] text-base font-bold text-[#171717] shadow-sm transition hover:bg-[#ffb900] disabled:cursor-not-allowed disabled:opacity-50"
              onClick={handleCompleteSale}
            >
              {savingSale ? (
                <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
              ) : (
                <span className="material-symbols-outlined text-[20px]">check_circle</span>
              )}
              <span>{savingSale ? "Saving sale…" : "Complete sale"}</span>
            </button>
            </div>
          </div>
        </section>
      </div>
      {customerModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4 animate-in fade-in duration-150"
          onClick={() => { if (!savingCustomer) setCustomerModalOpen(false); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="billing-add-customer-title"
            onSubmit={handleAddCustomer}
            onKeyDown={handleCustomerModalKeyDown}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container-lowest shadow-2xl animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-outline-variant/20 bg-surface-container-low px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-container text-primary"><UserRoundPlus size={20} /></span>
                <h2 id="billing-add-customer-title" className="text-lg font-semibold text-on-surface">Add customer</h2>
              </div>
              <button type="button" aria-label="Close" disabled={savingCustomer} onClick={() => setCustomerModalOpen(false)} className="rounded-lg p-2 text-on-surface-variant transition hover:bg-surface-container-high disabled:opacity-50"><X size={18} /></button>
            </div>
            <div className="grid gap-4 p-5">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-on-surface-variant">Customer name
                <input data-customer-nav="true" required autoFocus value={newCustomerName} onChange={(event) => setNewCustomerName(event.target.value)} className="h-11 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-on-surface outline-none focus:border-primary focus:bg-white" placeholder="Business or person name" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-on-surface-variant">Phone number <span className="font-normal">(optional)</span>
                <input data-customer-nav="true" type="text" inputMode="numeric" pattern="[0-9]*" value={newCustomerPhone} onChange={(event) => setNewCustomerPhone(event.target.value.replace(/\D/g, ""))} onPaste={(event) => { event.preventDefault(); setNewCustomerPhone(event.clipboardData.getData("text").replace(/\D/g, "")); }} className="h-11 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-on-surface outline-none focus:border-primary focus:bg-white" placeholder="Digits only" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-on-surface-variant">Address
                <input data-customer-nav="true" required value={newCustomerAddress} onChange={(event) => setNewCustomerAddress(event.target.value)} className="h-11 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-on-surface outline-none focus:border-primary focus:bg-white" placeholder="Customer address" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-outline-variant/20 bg-surface-container-low px-5 py-4">
              <button type="button" disabled={savingCustomer} onClick={() => setCustomerModalOpen(false)} className="h-10 rounded-lg border border-outline-variant/30 bg-white px-4 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-low disabled:opacity-50">Cancel</button>
              <button data-customer-nav="true" type="submit" disabled={savingCustomer} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary-container px-4 text-sm font-semibold text-on-surface shadow-sm transition-colors hover:bg-primary disabled:opacity-60">
                {savingCustomer ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
                {savingCustomer ? "Saving…" : "Save customer"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
