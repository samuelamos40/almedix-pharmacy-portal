import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CreditCard,
  Banknote,
  Building2,
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  Printer,
  X,
  User,
} from 'lucide-react';
import { usePharmacy } from '../../context/PharmacyContext';
import { useAuth } from '../../context/AuthContext';
import { DrugItem, Order, OrderItem, PaymentMethod } from '../../types/pharmacy';
import { formatCurrency } from '../../utils/formatters';

interface PosCartLine {
  drug: DrugItem;
  quantity: number;
}

export const WalkInPos: React.FC = () => {
  const { user } = useAuth();
  const {
    drugs,
    orders,
    placeOrder,
    offlinePosQueueCount,
    isSyncingOfflinePos,
    syncOfflinePosQueue,
  } = usePharmacy();

  const [searchTerm, setSearchTerm] = useState('');
  const [posCart, setPosCart] = useState<PosCartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [posReference, setPosReference] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [completedReceipt, setCompletedReceipt] = useState<Order | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const filteredDrugs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return drugs.slice(0, 24);
    return drugs
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.genericName.toLowerCase().includes(q) ||
          d.sku.toLowerCase().includes(q) ||
          d.brand.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [drugs, searchTerm]);

  const posSubtotal = posCart.reduce(
    (sum, line) => sum + line.drug.sellingPrice * line.quantity,
    0
  );

  // Today's Walk-In Reconciliation Totals
  const todayStats = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todaysPos = orders.filter(
      (o) =>
        o.salesChannel === 'in_store' &&
        (o.orderDate || '').startsWith(todayPrefix)
    );
    const sumBy = (method: PaymentMethod) =>
      todaysPos
        .filter((o) => o.paymentMethod === method)
        .reduce((s, o) => s + (o.totalAmount || 0), 0);

    return {
      count: todaysPos.length,
      total: todaysPos.reduce((s, o) => s + (o.totalAmount || 0), 0),
      cash: sumBy('Cash'),
      posMachine: sumBy('POS Machine'),
      transfer: sumBy('Direct Bank Transfer'),
    };
  }, [orders]);

  const addToPosCart = (drug: DrugItem) => {
    if (drug.stockLevel <= 0) return;
    setPosCart((prev) => {
      const existing = prev.find((l) => l.drug.id === drug.id);
      if (existing) {
        if (existing.quantity >= drug.stockLevel) return prev;
        return prev.map((l) =>
          l.drug.id === drug.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { drug, quantity: 1 }];
    });
  };

  const updateLineQty = (drugId: string, delta: number) => {
    setPosCart((prev) =>
      prev
        .map((l) => {
          if (l.drug.id !== drugId) return l;
          const next = l.quantity + delta;
          if (next <= 0) return null;
          if (next > l.drug.stockLevel) return l;
          return { ...l, quantity: next };
        })
        .filter(Boolean) as PosCartLine[]
    );
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = searchTerm.trim().toLowerCase();
    if (!q) return;
    const exactSku = drugs.find((d) => d.sku.toLowerCase() === q);
    if (exactSku && exactSku.stockLevel > 0) {
      addToPosCart(exactSku);
      setSearchTerm('');
      return;
    }
    if (filteredDrugs.length === 1 && filteredDrugs[0].stockLevel > 0) {
      addToPosCart(filteredDrugs[0]);
      setSearchTerm('');
    }
  };

  const handleCompleteSale = async () => {
    if (posCart.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const items: OrderItem[] = posCart.map((line) => ({
        drugId: line.drug.id,
        drugName: line.drug.name,
        dosageForm: line.drug.dosageForm,
        strength: line.drug.strength,
        unitPrice: line.drug.sellingPrice,
        quantity: line.quantity,
        lineTotal: line.drug.sellingPrice * line.quantity,
        requiresPrescription: line.drug.requiresPrescription,
      }));

      const savedOrder = await placeOrder({
        customerName: customerName.trim() || 'Walk-In Customer',
        customerPhone: customerPhone.trim() || 'N/A',
        customerEmail: 'walkin@almedixnigeria.com',
        deliveryAddress: 'In-Store Counter Sale (Bida HQ)',
        deliveryCity: 'Bida',
        orderStatus: 'Delivered',
        paymentStatus: 'Paid',
        paymentMethod,
        salesChannel: 'in_store',
        soldByName: user?.name || 'Counter Pharmacist',
        posReference:
          paymentMethod === 'POS Machine' && posReference.trim()
            ? posReference.trim()
            : undefined,
        items,
        subtotal: posSubtotal,
        deliveryFee: 0,
        totalAmount: posSubtotal,
      });

      setCompletedReceipt(savedOrder);
      setPosCart([]);
      setPosReference('');
      setCustomerName('');
      setCustomerPhone('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Connection / Offline Sync Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Walk-In Counter POS
          </h2>
          <p className="text-xs text-slate-500">
            Record in-store cash, POS machine, and transfer sales. Stock syncs live with the website and Power BI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              isOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5" />
                <span>Online · Live Sync</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline Mode · Queuing Locally</span>
              </>
            )}
          </span>

          {offlinePosQueueCount > 0 && (
            <button
              type="button"
              onClick={() => syncOfflinePosQueue()}
              disabled={!isOnline || isSyncingOfflinePos}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncingOfflinePos ? 'animate-spin' : ''}`}
              />
              <span>
                Sync {offlinePosQueueCount} Offline Sale
                {offlinePosQueueCount > 1 ? 's' : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Today's Counter Reconciliation Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">
            Today&apos;s Walk-In Sales ({todayStats.count})
          </p>
          <p className="text-lg font-bold text-slate-900 mt-0.5">
            {formatCurrency(todayStats.total)}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Cash Drawer</p>
          <p className="text-lg font-bold text-emerald-700 mt-0.5">
            {formatCurrency(todayStats.cash)}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">POS Machine</p>
          <p className="text-lg font-bold text-blue-700 mt-0.5">
            {formatCurrency(todayStats.posMachine)}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Bank Transfer</p>
          <p className="text-lg font-bold text-purple-700 mt-0.5">
            {formatCurrency(todayStats.transfer)}
          </p>
        </div>
      </div>

      {/* Main 2-Column POS Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Product Search & Grid */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Scan barcode or search drug name, generic, or SKU (press Enter to add)..."
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
            {filteredDrugs.map((drug) => {
              const outOfStock = drug.stockLevel <= 0;
              return (
                <button
                  key={drug.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToPosCart(drug)}
                  className={`text-left p-3 rounded-lg border transition-all flex flex-col justify-between gap-2 ${
                    outOfStock
                      ? 'bg-slate-50 border-slate-200 opacity-50 cursor-not-allowed'
                      : 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-xs text-slate-900 line-clamp-1">
                        {drug.name}
                      </p>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {drug.sku}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-1">
                      {drug.dosageForm} · {drug.strength}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-sm font-bold text-blue-700">
                      {formatCurrency(drug.sellingPrice)}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        outOfStock
                          ? 'bg-rose-100 text-rose-700'
                          : drug.stockLevel <= drug.minStockLevel
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {outOfStock ? 'Out of Stock' : `Stock: ${drug.stockLevel}`}
                    </span>
                  </div>
                </button>
              );
            })}
            {filteredDrugs.length === 0 && (
              <div className="col-span-full py-10 text-center text-xs text-slate-400">
                No matching medications found.
              </div>
            )}
          </div>
        </div>

        {/* Right: Counter Checkout */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-blue-700" />
              <h3 className="font-bold text-sm text-slate-900">Counter Basket</h3>
            </div>
            {posCart.length > 0 && (
              <button
                type="button"
                onClick={() => setPosCart([])}
                className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>

          {/* Cart Items */}
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {posCart.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Tap any medication on the left to add it to this counter sale.
              </p>
            ) : (
              posCart.map((line) => (
                <div
                  key={line.drug.id}
                  className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {line.drug.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatCurrency(line.drug.sellingPrice)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateLineQty(line.drug.id, -1)}
                      className="w-6 h-6 rounded bg-white border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateLineQty(line.drug.id, 1)}
                      className="w-6 h-6 rounded bg-white border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPosCart((prev) =>
                          prev.filter((l) => l.drug.id !== line.drug.id)
                        )
                      }
                      className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Optional Customer Info */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Customer Name (optional)
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Walk-In Customer"
                  className="w-full pl-8 pr-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Phone (optional)
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="080..."
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Payment Method */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="block text-[11px] font-semibold text-slate-700">
              Payment Method
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'Cash', label: 'Cash', icon: Banknote },
                  { id: 'POS Machine', label: 'POS Machine', icon: CreditCard },
                  {
                    id: 'Direct Bank Transfer',
                    label: 'Transfer',
                    icon: Building2,
                  },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`p-2 rounded-lg border text-xs font-semibold flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-600 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'POS Machine' && (
              <input
                type="text"
                value={posReference}
                onChange={(e) => setPosReference(e.target.value)}
                placeholder="Optional POS Slip RRN / Reference (e.g. Moniepoint Ref)"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            )}
          </div>

          {/* Total & Complete Button */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                Total Due
              </span>
              <span className="text-xl font-bold text-slate-900">
                {formatCurrency(posSubtotal)}
              </span>
            </div>

            <button
              type="button"
              disabled={posCart.length === 0 || isSubmitting}
              onClick={handleCompleteSale}
              className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Recording Sale...'
                  : isOnline
                  ? 'Complete Walk-In Sale'
                  : 'Save Offline Sale'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable Receipt Modal */}
      {completedReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="w-5 h-5" />
                <h3 className="font-bold text-sm">Sale Recorded</h3>
              </div>
              <button
                type="button"
                onClick={() => setCompletedReceipt(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border-t border-b border-dashed border-slate-300 py-3 space-y-2 text-xs font-mono">
              <div className="text-center">
                <p className="font-bold text-sm text-slate-900">
                  AL-MEDIX AND SONS LTD
                </p>
                <p className="text-[11px] text-slate-500">
                  Poly Junction, Inec Road, Bida
                </p>
                <p className="text-[11px] text-slate-500">
                  Receipt: {completedReceipt.orderNumber}
                </p>
              </div>

              <div className="pt-2 space-y-1">
                {completedReceipt.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.quantity}x {item.drugName}
                    </span>
                    <span className="shrink-0">
                      {formatCurrency(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-slate-300 pt-2 flex justify-between font-bold text-slate-900">
                <span>TOTAL ({completedReceipt.paymentMethod})</span>
                <span>{formatCurrency(completedReceipt.totalAmount)}</span>
              </div>
              <p className="text-[10px] text-slate-500 pt-1">
                Served by: {completedReceipt.soldByName || 'Pharmacist'}
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 px-3 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setCompletedReceipt(null)}
                className="flex-1 py-2 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                New Sale
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
