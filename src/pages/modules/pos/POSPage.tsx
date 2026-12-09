import React from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  QrCode,
  Banknote,
  ShoppingBag,
  Package,
  History,
  RefreshCw,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  MediaImage,
  Modal,
  Select,
  Table,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  useToast,
} from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import { defaultPaymentService } from '../../../services/payments/PaymentService';
import type {
  POSCartItem,
  POSPaymentChannel,
  POSProduct,
  PaymentIntentSnapshot,
} from '../../../types';
import {
  PAYMENT_UI_STATE_META,
  TRANSACTION_STATUS_LABELS,
  isPaymentCancellable,
} from '../../../utils/commerce';
import { formatMXN } from '../../../utils/format';

const POS_CATEGORIES = [
  'Todos',
  'Bebidas',
  'Alimentos',
  'Panadería',
  'Grano y Retail',
] as const;

type POSTab = 'pos' | 'inventory' | 'history';
type CheckoutStep = 'cart' | 'method' | 'pey_qr' | 'manual_counter';

const POSPage = () => {
  const {
    user,
    posProducts,
    addPOSProduct,
    updatePOSProductStock,
    posHistory,
    addPOSSaleDraft,
    updatePOSSaleRecord,
  } = useApp();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = React.useState<POSTab>('pos');
  const [search, setSearch] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState<string>('Todos');
  const [cart, setCart] = React.useState<POSCartItem[]>([]);
  const [discountPct, setDiscountPct] = React.useState<number>(0);
  const [checkoutStep, setCheckoutStep] = React.useState<CheckoutStep>('cart');
  const [currentFolio, setCurrentFolio] = React.useState<string>('');
  const [activeSaleId, setActiveSaleId] = React.useState<string | null>(null);
  const [activePayment, setActivePayment] = React.useState<PaymentIntentSnapshot | null>(null);
  const [isInitiatingQr, setIsInitiatingQr] = React.useState(false);
  const [isCheckingQr, setIsCheckingQr] = React.useState(false);
  const [isMobileCartOpen, setIsMobileCartOpen] = React.useState(false);

  // Add Product Modal state
  const [isProductModalOpen, setIsProductModalOpen] = React.useState(false);
  const [newSku, setNewSku] = React.useState('');
  const [newName, setNewName] = React.useState('');
  const [newCategory, setNewCategory] = React.useState<POSProduct['category']>('Bebidas');
  const [newPrice, setNewPrice] = React.useState('');
  const [newStock, setNewStock] = React.useState('20');
  const [newMinStock, setNewMinStock] = React.useState('5');

  const filteredProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return posProducts.filter((p) => {
      const matchesCat = selectedCategory === 'Todos' || p.category === selectedCategory;
      const matchesQuery =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [posProducts, selectedCategory, search]);

  const addToCart = (product: POSProduct) => {
    if (product.stock <= 0) {
      showToast({
        variant: 'warning',
        title: 'Sin existencias',
        description: `${product.name} no tiene inventario disponible.`,
      });
      return;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          showToast({
            variant: 'warning',
            title: 'Tope de inventario',
            description: `Solo hay ${product.stock} unidades registradas de ${product.name}.`,
          });
          return prev;
        }
        return prev.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [...prev, { ...product, qty: 1 }];
    });
  };

  const updateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const nextQty = item.qty + delta;
          if (nextQty <= 0) return null;
          if (nextQty > item.stock) return item;
          return { ...item, qty: nextQty };
        })
        .filter((item): item is POSCartItem => item !== null)
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  // Recalculate totals strictly against active posProducts prices
  const verifiedCart = cart.map((line) => {
    const authoritative = posProducts.find((p) => p.id === line.id);
    const unitPrice = authoritative ? authoritative.price : line.price;
    return { ...line, price: unitPrice };
  });

  const grossSubtotal = verifiedCart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const discountAmount = Number(((grossSubtotal * discountPct) / 100).toFixed(2));
  const total = Math.max(0, Number((grossSubtotal - discountAmount).toFixed(2)));
  const subtotalNeto = Number((total / 1.16).toFixed(2));
  const ivaAmount = Number((total - subtotalNeto).toFixed(2));
  const totalItems = verifiedCart.reduce((sum, item) => sum + item.qty, 0);

  const startCheckout = () => {
    const nextNum = 101 + posHistory.length;
    setCurrentFolio(`POS-${nextNum}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`);
    setActivePayment(null);
    setActiveSaleId(null);
    setCheckoutStep('method');
  };

  const handleInitiatePeyQr = async () => {
    if (cart.length === 0 || isInitiatingQr) return;
    setIsInitiatingQr(true);
    try {
      const saleId = `POS-SALE-${Date.now()}`;
      const idempotencyKey = `POS-IDEMP-${currentFolio}-${Date.now()}`;

      // POS context automatically resolves to QR de Pey ('pey_qr')
      const payment = await defaultPaymentService.initiatePayment({
        context: 'pos_in_person',
        referenceId: saleId,
        referenceNumber: currentFolio,
        businessId: user.businessName || 'pos-local',
        businessName: user.businessName || 'Negocio local',
        amount: total,
        idempotencyKey,
      });

      const uiMeta = PAYMENT_UI_STATE_META[payment.uiState];

      addPOSSaleDraft({
        id: saleId,
        folio: currentFolio,
        createdAt: new Date().toLocaleString('es-MX'),
        itemsCount: totalItems,
        subtotal: subtotalNeto,
        discount: discountAmount,
        iva: ivaAmount,
        total,
        channel: 'pey_qr',
        paymentFlow: payment.flow,
        paymentStatus: payment.status,
        paymentReference: payment.externalReference,
        statusLabel: uiMeta.label,
      });

      setActiveSaleId(saleId);
      setActivePayment(payment);
      setCheckoutStep('pey_qr');
    } finally {
      setIsInitiatingQr(false);
    }
  };

  const handleCheckQrStatus = async () => {
    if (!activeSaleId || !activePayment || isCheckingQr) return;
    setIsCheckingQr(true);
    try {
      const updated = await defaultPaymentService.refreshPaymentStatus({
        referenceId: activeSaleId,
        flow: 'pey_qr',
        externalReference: activePayment.externalReference,
        fallbackSnapshot: activePayment,
      });
      setActivePayment(updated);
      const uiMeta = PAYMENT_UI_STATE_META[updated.uiState];
      updatePOSSaleRecord(activeSaleId, {
        paymentStatus: updated.status,
        paymentReference: updated.externalReference,
        statusLabel: uiMeta.label,
      });
      showToast({
        variant: updated.integrationConfigured ? 'info' : 'warning',
        title: uiMeta.label,
        description: updated.statusMessage,
      });
    } finally {
      setIsCheckingQr(false);
    }
  };

  const handleCancelQrCharge = async () => {
    if (!activeSaleId || !activePayment) return;
    try {
      const updated = await defaultPaymentService.cancelPayment({
        referenceId: activeSaleId,
        flow: 'pey_qr',
        currentStatus: activePayment.status,
        externalReference: activePayment.externalReference,
        fallbackSnapshot: activePayment,
      });
      setActivePayment(updated);
      updatePOSSaleRecord(activeSaleId, {
        paymentStatus: 'cancelled',
        statusLabel: 'Pago cancelado',
      });
      showToast({
        variant: 'info',
        title: 'Cobro QR cancelado',
        description: `La solicitud ${currentFolio} fue cancelada sin cobro.`,
      });
    } catch (err) {
      showToast({
        variant: 'danger',
        title: 'No se pudo cancelar',
        description: err instanceof Error ? err.message : 'Operación no permitida.',
      });
    }
  };

  const saveManualCounterRecord = () => {
    const saleId = `POS-SALE-${Date.now()}`;
    const channel: POSPaymentChannel = 'manual_counter';
    addPOSSaleDraft({
      id: saleId,
      folio: currentFolio,
      createdAt: new Date().toLocaleString('es-MX'),
      itemsCount: totalItems,
      subtotal: subtotalNeto,
      discount: discountAmount,
      iva: ivaAmount,
      total,
      channel,
      paymentStatus: 'pending',
      statusLabel: 'Registro de mostrador pendiente de conciliación',
    });
    setCart([]);
    setDiscountPct(0);
    setCheckoutStep('cart');
    setIsMobileCartOpen(false);
    showToast({
      variant: 'info',
      title: 'Registro guardado en sesión',
      description: `${currentFolio} quedó anotado en el historial local de mostrador.`,
    });
  };

  const resetPosOrder = () => {
    setCart([]);
    setDiscountPct(0);
    setActivePayment(null);
    setActiveSaleId(null);
    setCheckoutStep('cart');
    setIsMobileCartOpen(false);
  };

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(newPrice);
    const stock = Number(newStock);
    const minStock = Number(newMinStock);
    if (!newName.trim() || Number.isNaN(price) || price <= 0) {
      showToast({
        variant: 'danger',
        title: 'Datos inválidos',
        description: 'Ingresa un nombre y un precio mayor a cero.',
      });
      return;
    }

    addPOSProduct({
      id: `prod-${Date.now()}`,
      sku: newSku.trim() || `SKU-${Math.floor(100 + Math.random() * 900)}`,
      name: newName.trim(),
      category: newCategory,
      price,
      stock: Number.isNaN(stock) ? 0 : stock,
      minStock: Number.isNaN(minStock) ? 5 : minStock,
      active: true,
      image: '',
    });

    setIsProductModalOpen(false);
    setNewSku('');
    setNewName('');
    setNewPrice('');
    showToast({
      variant: 'success',
      title: 'Producto agregado al catálogo POS',
      description: `${newName.trim()} ya está disponible en el mostrador.`,
    });
  };

  const renderCartPanel = () => (
    <Card padding="none" className="flex flex-col h-full overflow-hidden">
      <div className="px-5 py-4 bg-rail text-rail-fg border-b border-rail-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <ShoppingBag className="w-4 h-4 text-cyan" />
          <div>
            <h2 className="font-display text-sm font-bold">Orden de mostrador</h2>
            <p className="text-[11px] text-rail-muted">
              {checkoutStep === 'cart' ? 'Agrega productos del catálogo' : `Folio ${currentFolio}`}
            </p>
          </div>
        </div>
        <Badge variant="neutral" className="bg-white/10 text-rail-fg border-rail-border">
          {totalItems} art.
        </Badge>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {checkoutStep === 'cart' && (
          <>
            {verifiedCart.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-ink-muted">
                <ShoppingBag className="w-8 h-8 mx-auto text-ink-subtle" />
                <p className="text-sm font-medium text-ink">Tu orden está vacía</p>
                <p className="text-xs">
                  Selecciona artículos de tu catálogo para iniciar una venta presencial.
                </p>
              </div>
            ) : (
              verifiedCart.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-canvas border border-border"
                >
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-surface-subtle shrink-0">
                    <MediaImage
                      src={item.image}
                      alt={item.name}
                      fallbackLabel={item.sku}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {item.name}
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {formatMXN(item.price)} c/u
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.id, -1)}
                      aria-label={`Disminuir cantidad de ${item.name}`}
                      className="w-8 h-8 rounded-lg bg-surface border border-border flex items-center justify-center hover:bg-surface-subtle cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.id, 1)}
                      aria-label={`Aumentar cantidad de ${item.name}`}
                      className="w-8 h-8 rounded-lg bg-surface border border-border flex items-center justify-center hover:bg-surface-subtle cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      aria-label={`Quitar ${item.name}`}
                      className="w-8 h-8 rounded-lg text-ink-muted hover:text-danger flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {checkoutStep === 'method' && (
          <div className="space-y-3">
            <Alert variant="info">
              Los cobros electrónicos presenciales desde el POS utilizan automáticamente el flujo QR de Pey.
            </Alert>

            <button
              type="button"
              disabled={isInitiatingQr}
              onClick={handleInitiatePeyQr}
              className="w-full p-4 rounded-xl border border-brand/40 bg-brand-soft/40 hover:border-brand text-left flex items-start gap-3 transition-colors cursor-pointer disabled:opacity-60"
            >
              <div className="w-10 h-10 rounded-lg bg-brand-solid text-brand-fg flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-ink">
                  {isInitiatingQr ? 'Preparando QR de Pey...' : 'Cobrar con QR de Pey'}
                </div>
                <div className="text-xs text-ink-muted mt-0.5">
                  Cobro presencial sin comisiones por enlace: muestra el código QR oficial de Pey al cliente en mostrador.
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCheckoutStep('manual_counter')}
              className="w-full p-4 rounded-xl border border-border bg-canvas hover:border-brand text-left flex items-start gap-3 transition-colors cursor-pointer"
            >
              <div className="w-10 h-10 rounded-lg bg-surface-subtle text-ink flex items-center justify-center shrink-0">
                <Banknote className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-ink">
                  Registro manual de mostrador
                </div>
                <div className="text-xs text-ink-muted mt-0.5">
                  Anota el resumen para cobro en efectivo o terminal bancaria externa.
                </div>
              </div>
            </button>
          </div>
        )}

        {checkoutStep === 'pey_qr' && activePayment && (
          <div className="space-y-4 text-center">
            {(() => {
              const uiMeta = PAYMENT_UI_STATE_META[activePayment.uiState];
              const canCancel = isPaymentCancellable(activePayment.status);
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      Estado ({TRANSACTION_STATUS_LABELS[activePayment.status]})
                    </span>
                    <Badge variant={uiMeta.badgeVariant}>{uiMeta.label}</Badge>
                  </div>

                  <div>
                    <p className="text-xs text-ink-muted">Importe presencial en mostrador</p>
                    <p className="font-display text-2xl font-bold text-ink tabular-nums mt-0.5">
                      {formatMXN(total)}
                    </p>
                  </div>

                  {activePayment.integrationConfigured &&
                  (activePayment.qrImageUrl || activePayment.qrPayload) ? (
                    <div className="p-4 rounded-xl border border-border bg-white">
                      {activePayment.qrImageUrl && (
                        <img
                          src={activePayment.qrImageUrl}
                          alt={`QR de Pey folio ${currentFolio}`}
                          className="w-44 h-44 mx-auto"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-border-strong bg-surface-subtle/50 p-5 space-y-2.5">
                      <div className="w-12 h-12 rounded-xl bg-brand-soft text-brand mx-auto flex items-center justify-center">
                        <QrCode className="w-6 h-6" />
                      </div>
                      <div className="text-xs font-bold text-ink">
                        El cobro presencial mediante QR de Pey está pendiente de habilitación
                      </div>
                      <p className="text-[11px] text-ink-muted leading-relaxed">
                        Espacio reservado para el código QR oficial devuelto por Pey cuando se conecte la API en el backend. Esta venta no se marcará como pagada hasta recibir confirmación oficial.
                      </p>
                    </div>
                  )}

                  <div className="rounded-lg bg-canvas border border-border p-3 text-left text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Comercio:</span>
                      <span className="font-semibold text-ink">
                        {user.businessName || 'Negocio local'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Folio:</span>
                      <span className="font-mono text-ink">{currentFolio}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Ref. externa Pey:</span>
                      <span className="font-mono text-ink">
                        {activePayment.externalReference ?? 'Pendiente'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    <Button
                      variant="outline"
                      isLoading={isCheckingQr}
                      leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                      onClick={handleCheckQrStatus}
                    >
                      Verificar estado con Pey
                    </Button>
                    {canCancel && (
                      <Button
                        variant="ghost"
                        leftIcon={<XCircle className="w-3.5 h-3.5 text-danger" />}
                        onClick={handleCancelQrCharge}
                        className="text-danger hover:bg-danger-soft"
                      >
                        Cancelar solicitud QR
                      </Button>
                    )}
                    <Button variant="secondary" onClick={resetPosOrder}>
                      Limpiar mostrador para nueva orden
                    </Button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {checkoutStep === 'manual_counter' && (
          <div className="space-y-4">
            <Badge variant="neutral">Registro manual de mostrador</Badge>
            <div className="rounded-xl bg-canvas border border-border p-4 space-y-2 text-xs">
              <div className="font-semibold text-ink mb-2">Detalle de orden {currentFolio}</div>
              {verifiedCart.map((item) => (
                <div key={item.id} className="flex justify-between text-ink-muted">
                  <span>
                    {item.qty}x {item.name}
                  </span>
                  <span className="tabular-nums text-ink">
                    {formatMXN(item.price * item.qty)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <Button variant="brand" onClick={saveManualCounterRecord}>
                Guardar registro en historial local
              </Button>
              <Button variant="outline" onClick={() => setCheckoutStep('method')}>
                Regresar
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Totals & Checkout Footer */}
      <div className="p-4 border-t border-border bg-canvas/70 space-y-3 shrink-0">
        {checkoutStep === 'cart' && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-ink-muted">Descuento aplicado</span>
            <div className="flex gap-1">
              {[0, 5, 10, 15].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setDiscountPct(pct)}
                  className={`px-2 py-1 rounded text-xs font-medium border cursor-pointer ${
                    discountPct === pct
                      ? 'bg-primary text-primary-fg border-primary'
                      : 'bg-surface text-ink-muted border-border hover:text-ink'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between text-ink-muted">
            <span>Subtotal (sin IVA)</span>
            <span className="tabular-nums">{formatMXN(subtotalNeto)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-accent font-medium">
              <span>Descuento ({discountPct}%)</span>
              <span className="tabular-nums">-{formatMXN(discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-ink-muted">
            <span>IVA incluido (16%)</span>
            <span className="tabular-nums">{formatMXN(ivaAmount)}</span>
          </div>
          <div className="flex justify-between text-base font-bold text-ink pt-2 border-t border-border">
            <span>Total</span>
            <span className="tabular-nums">{formatMXN(total)}</span>
          </div>
        </div>

        {checkoutStep === 'cart' ? (
          <Button
            variant="brand"
            size="lg"
            className="w-full"
            disabled={verifiedCart.length === 0}
            onClick={startCheckout}
          >
            Cobrar con QR de Pey ({formatMXN(total)})
          </Button>
        ) : (
          checkoutStep === 'method' && (
            <Button
              variant="outline"
              size="md"
              className="w-full"
              onClick={() => setCheckoutStep('cart')}
            >
              Editar productos del carrito
            </Button>
          )
        )}
      </div>
    </Card>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              Sistema Punto de Venta (POS)
            </h1>
            <Badge variant="neutral">Cobro QR con Pey</Badge>
          </div>
          <p className="text-sm text-ink-muted mt-1">
            Mostrador táctil, control de existencias y cobros presenciales preparados para QR de Pey.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { id: 'pos', label: 'Mostrador', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
            {
              id: 'inventory',
              label: 'Productos e inventario',
              count: posProducts.length,
              icon: <Package className="w-3.5 h-3.5" />,
            },
            {
              id: 'history',
              label: 'Historial',
              count: posHistory.length,
              icon: <History className="w-3.5 h-3.5" />,
            },
          ]}
        />
      </div>

      {/* TAB 1: Mostrador POS */}
      {activeTab === 'pos' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 xl:col-span-8 space-y-4">
            <Card padding="md" className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1">
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar producto o SKU..."
                    leftIcon={<Search className="w-4 h-4" />}
                    aria-label="Buscar producto POS"
                  />
                </div>
                <Button
                  variant="outline"
                  size="md"
                  leftIcon={<Plus className="w-4 h-4" />}
                  onClick={() => setIsProductModalOpen(true)}
                >
                  Nuevo producto
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {POS_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-primary text-primary-fg border-primary'
                        : 'bg-canvas text-ink-muted border-border hover:text-ink'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </Card>

            {posProducts.length === 0 ? (
              <EmptyState
                icon={<Package className="w-5 h-5" />}
                title="Tu catálogo POS está vacío"
                description="Agrega tus productos reales con precio y existencias para iniciar ventas en mostrador."
                action={
                  <Button
                    variant="brand"
                    size="sm"
                    leftIcon={<Plus className="w-4 h-4" />}
                    onClick={() => setIsProductModalOpen(true)}
                  >
                    Agregar primer producto
                  </Button>
                }
              />
            ) : filteredProducts.length === 0 ? (
              <EmptyState
                icon={<Package className="w-5 h-5" />}
                title="No hay productos que coincidan"
                description="Prueba con otro término de búsqueda o cambia la categoría."
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 pb-20 lg:pb-0">
                {filteredProducts.map((product) => {
                  const lowStock = product.stock <= product.minStock;
                  const outOfStock = product.stock <= 0;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(product)}
                      className="text-left bg-surface rounded-xl border border-border p-3 hover:border-brand active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex flex-col justify-between gap-2.5 min-h-[180px]"
                    >
                      <div>
                        <div className="aspect-[4/3] rounded-lg overflow-hidden bg-surface-subtle mb-2.5 relative">
                          <MediaImage
                            src={product.image}
                            alt={product.name}
                            fallbackLabel={product.sku}
                            className="w-full h-full object-cover"
                          />
                          {lowStock && (
                            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-warning-soft text-warning text-[10px] font-semibold">
                              Stock: {product.stock}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-ink-subtle">
                          {product.sku}
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-ink line-clamp-2 mt-0.5">
                          {product.name}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-border">
                        <span className="font-display text-sm font-bold text-brand tabular-nums">
                          {formatMXN(product.price)}
                        </span>
                        <span className="text-[11px] text-ink-muted">
                          {outOfStock ? 'Agotado' : `${product.stock} disp.`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-4 lg:h-[calc(100vh-11rem)]">
            {renderCartPanel()}
          </div>

          <div className="lg:hidden fixed bottom-3 left-3 right-3 z-30">
            <button
              type="button"
              onClick={() => setIsMobileCartOpen(true)}
              className="w-full bg-rail text-rail-fg border border-rail-border rounded-xl px-4 py-3.5 shadow-lg flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5 text-cyan" />
                <span className="text-sm font-semibold">
                  Ver orden ({totalItems} artículos)
                </span>
              </div>
              <span className="font-display text-base font-bold tabular-nums">
                {formatMXN(total)}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Products & Inventory */}
      {activeTab === 'inventory' && (
        <Card padding="none">
          <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Catálogo e inventario del negocio
              </h2>
              <p className="text-xs text-ink-muted">
                Administra tus productos, precios unitarios y existencias en mostrador
              </p>
            </div>
            <Button
              variant="brand"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => setIsProductModalOpen(true)}
            >
              Agregar producto
            </Button>
          </div>

          {posProducts.length === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={<Package className="w-5 h-5" />}
                title="Sin productos registrados en inventario"
                description="Registra tu primer producto para empezar a operar en el POS."
                action={
                  <Button variant="brand" size="sm" onClick={() => setIsProductModalOpen(true)}>
                    Agregar producto
                  </Button>
                }
              />
            </div>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>SKU</TableHeaderCell>
                  <TableHeaderCell>Producto</TableHeaderCell>
                  <TableHeaderCell>Categoría</TableHeaderCell>
                  <TableHeaderCell>Precio</TableHeaderCell>
                  <TableHeaderCell>Existencias</TableHeaderCell>
                  <TableHeaderCell>Estado</TableHeaderCell>
                </TableRow>
              </TableHead>
              <tbody>
                {posProducts.map((p) => {
                  const isLow = p.stock <= p.minStock;
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs text-ink-muted">
                        {p.sku}
                      </TableCell>
                      <TableCell className="font-medium text-ink">{p.name}</TableCell>
                      <TableCell>
                        <Badge variant="neutral">{p.category}</Badge>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">
                        {formatMXN(p.price)}
                      </TableCell>
                      <TableCell>
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updatePOSProductStock(p.id, p.stock - 1)}
                            aria-label={`Restar inventario de ${p.name}`}
                            className="w-7 h-7 rounded border border-border hover:bg-surface-subtle flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center font-mono text-xs font-bold">
                            {p.stock}
                          </span>
                          <button
                            type="button"
                            onClick={() => updatePOSProductStock(p.id, p.stock + 1)}
                            aria-label={`Sumar inventario de ${p.name}`}
                            className="w-7 h-7 rounded border border-border hover:bg-surface-subtle flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </TableCell>
                      <TableCell>
                        {isLow ? (
                          <Badge variant="warning">
                            <AlertTriangle className="w-3 h-3" />
                            Stock bajo (mín. {p.minStock})
                          </Badge>
                        ) : (
                          <Badge variant="success">Disponible</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {/* TAB 3: POS Sales History */}
      {activeTab === 'history' && (
        <Card padding="none">
          <div className="p-5 border-b border-border">
            <h2 className="font-display text-base font-bold text-ink">
              Historial de ventas y solicitudes POS
            </h2>
            <p className="text-xs text-ink-muted">
              Registro de cobros QR con Pey y órdenes presenciales generadas en mostrador.
            </p>
          </div>
          {posHistory.length === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={<History className="w-5 h-5" />}
                title="Aún no hay ventas registradas en el POS"
                description="Las solicitudes QR de Pey y registros de mostrador aparecerán aquí."
              />
            </div>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Folio</TableHeaderCell>
                  <TableHeaderCell>Fecha</TableHeaderCell>
                  <TableHeaderCell>Artículos</TableHeaderCell>
                  <TableHeaderCell>Estado del cobro</TableHeaderCell>
                  <TableHeaderCell className="text-right">Total</TableHeaderCell>
                </TableRow>
              </TableHead>
              <tbody>
                {posHistory.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      {item.folio}
                    </TableCell>
                    <TableCell className="text-xs text-ink-muted">
                      {item.createdAt}
                    </TableCell>
                    <TableCell className="tabular-nums">{item.itemsCount}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          item.paymentStatus === 'paid'
                            ? 'success'
                            : item.paymentStatus === 'cancelled' ||
                              item.paymentStatus === 'failed'
                            ? 'danger'
                            : 'warning'
                        }
                      >
                        {item.statusLabel}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatMXN(item.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {/* Mobile Cart Drawer Modal */}
      <Modal
        open={isMobileCartOpen}
        onClose={() => setIsMobileCartOpen(false)}
        title="Orden actual"
        size="md"
      >
        <div className="h-[70vh]">{renderCartPanel()}</div>
      </Modal>

      {/* New Product Modal */}
      <Modal
        open={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        title="Nuevo producto en catálogo POS"
        description="Registra el producto con su precio unitario y existencias iniciales."
      >
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Código SKU"
              value={newSku}
              onChange={(e) => setNewSku(e.target.value)}
              placeholder="Ej. BEB-010"
            />
            <Select
              label="Categoría"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as POSProduct['category'])}
            >
              {POS_CATEGORIES.filter((c) => c !== 'Todos').map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </div>
          <Input
            label="Nombre del producto"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ej. Café en grano 500 g"
            required
          />
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Precio (MXN)"
              type="number"
              min="1"
              step="0.5"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="65.00"
              required
            />
            <Input
              label="Stock inicial"
              type="number"
              min="0"
              value={newStock}
              onChange={(e) => setNewStock(e.target.value)}
            />
            <Input
              label="Stock mínimo"
              type="number"
              min="1"
              value={newMinStock}
              onChange={(e) => setNewMinStock(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsProductModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="brand">
              Agregar producto
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default POSPage;
