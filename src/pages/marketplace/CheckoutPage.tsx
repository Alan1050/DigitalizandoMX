import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
  ShoppingCart,
  Store,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  MediaImage,
  Textarea,
  useToast,
} from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { useApp } from '../../store/AppContext';
import { OrderValidationError } from '../../services/orders/OrderService';
import { formatMXN } from '../../utils/format';
import { cn } from '../../utils/cn';

const createIdempotencyKey = () =>
  `IDEMP-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

const CheckoutPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const {
    user,
    isAuthenticated,
    cartGroups,
    syncCartPricesForBusiness,
    removeFromCart,
    submitMarketplaceOrder,
  } = useApp();

  const paramBiz = searchParams.get('negocio');
  const activeGroup =
    cartGroups.find((g) => g.businessId === paramBiz) ?? cartGroups[0];

  const [fullName, setFullName] = React.useState(
    isAuthenticated ? `${user.firstName} ${user.lastName}`.trim() : ''
  );
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState(isAuthenticated ? user.email : '');
  const [deliveryMethod, setDeliveryMethod] = React.useState<'pickup' | 'local_delivery'>('pickup');
  const [address, setAddress] = React.useState('');
  const [notes, setNotes] = React.useState('');

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = React.useState(createIdempotencyKey);

  const selectBusinessGroup = (businessId: string) => {
    setSubmitError(null);
    setIdempotencyKey(createIdempotencyKey());
    setSearchParams({ negocio: businessId });
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || isSubmitting) return;

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const { order } = await submitMarketplaceOrder({
        businessId: activeGroup.businessId,
        idempotencyKey,
        context: 'web_checkout',
        contact: {
          fullName,
          phone,
          email,
          deliveryMethod,
          address: deliveryMethod === 'local_delivery' ? address : undefined,
          notes,
        },
      });

      showToast({
        variant: 'success',
        title: `Pedido ${order.orderNumber} generado`,
        description: 'Continuando al resumen de pago mediante enlace de Pey.',
      });
      navigate(`/pedido/${order.id}`);
    } catch (err) {
      if (err instanceof OrderValidationError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('No fue posible confirmar el pedido. Intenta nuevamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketplaceHeader searchQuery="" onSearchChange={() => {}} hideMobileSearch />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Seguir explorando el directorio
            </Link>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink mt-2">
              Confirmación de pedido
            </h1>
            <p className="text-sm text-ink-muted mt-0.5">
              Revisa tus productos, proporciona tus datos de contacto y prepara tu enlace de pago con Pey.
            </p>
          </div>
          <Badge variant="neutral">Pago por enlace · Pey</Badge>
        </div>

        {!activeGroup ? (
          <Card padding="lg" className="py-12">
            <EmptyState
              icon={<ShoppingCart className="w-6 h-6" />}
              title="No hay productos pendientes en tu carrito"
              description="Explora los negocios y agrega artículos antes de confirmar un pedido."
              action={
                <Link to="/">
                  <Button variant="brand">Explorar el directorio</Button>
                </Link>
              }
            />
          </Card>
        ) : (
          <>
            {/* Multi-business selector when user has items from 2+ businesses */}
            {cartGroups.length > 1 && (
              <Alert variant="info" title="Tienes pedidos pendientes en varios establecimientos">
                <p className="mb-3">
                  El pago de varios negocios en una sola operación no está habilitado: cada establecimiento genera su propio pedido y enlace de pago con Pey. Selecciona cuál deseas completar ahora; los demás artículos permanecerán en tu carrito.
                </p>
                <div className="flex flex-wrap gap-2">
                  {cartGroups.map((g) => (
                    <button
                      key={g.businessId}
                      type="button"
                      onClick={() => selectBusinessGroup(g.businessId)}
                      className={cn(
                        'px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                        g.businessId === activeGroup.businessId
                          ? 'bg-primary text-primary-fg border-primary'
                          : 'bg-surface border-border text-ink hover:border-border-strong'
                      )}
                    >
                      {g.businessName} · {formatMXN(g.total)}
                    </button>
                  ))}
                </div>
              </Alert>
            )}

            {/* Stale price or availability warnings */}
            {activeGroup.hasPriceChanges && (
              <Alert variant="warning" title="Actualización de precios detectada">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span>
                    Uno o más artículos cambiaron de precio en el catálogo vigente. Sincroniza los precios actualizados antes de confirmar tu pedido.
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => syncCartPricesForBusiness(activeGroup.businessId)}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                    className="shrink-0"
                  >
                    Aceptar precios actualizados
                  </Button>
                </div>
              </Alert>
            )}

            {(activeGroup.hasUnavailableItems || activeGroup.hasStockIssues) && (
              <Alert variant="danger" title="Productos sin disponibilidad suficiente">
                Retira o ajusta las cantidades de los artículos marcados antes de continuar.
              </Alert>
            )}

            {submitError && (
              <Alert variant="danger" title="No se pudo confirmar el pedido">
                {submitError}
              </Alert>
            )}

            <div className="grid lg:grid-cols-12 gap-7 items-start">
              {/* Left 7 Columns: Contact & Delivery Form */}
              <form onSubmit={handleConfirmOrder} className="lg:col-span-7 space-y-6">
                <Card padding="lg" className="space-y-5 rounded-2xl">
                  <div className="pb-3 border-b border-border/70 flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-ink">
                      1. Datos de contacto del comprador
                    </h2>
                    <span className="text-xs text-ink-subtle">* Obligatorio</span>
                  </div>

                  <Input
                    label="Nombre completo *"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. María Fernanda López"
                    required
                  />

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Teléfono / WhatsApp *"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+52 33 0000 0000"
                      required
                    />
                    <Input
                      label="Correo electrónico *"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="correo@ejemplo.mx"
                      required
                    />
                  </div>
                </Card>

                <Card padding="lg" className="space-y-5 rounded-2xl">
                  <div className="pb-3 border-b border-border/70">
                    <h2 className="font-display text-lg font-bold text-ink">
                      2. Entrega y observaciones
                    </h2>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('pickup')}
                      className={cn(
                        'p-3.5 rounded-xl border text-left transition-colors cursor-pointer',
                        deliveryMethod === 'pickup'
                          ? 'bg-brand-soft/70 border-brand text-ink'
                          : 'bg-surface border-border text-ink-muted hover:text-ink'
                      )}
                    >
                      <div className="text-xs font-bold text-ink">Recolección en sucursal</div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Recoge directo en {activeGroup.businessCity}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('local_delivery')}
                      className={cn(
                        'p-3.5 rounded-xl border text-left transition-colors cursor-pointer',
                        deliveryMethod === 'local_delivery'
                          ? 'bg-brand-soft/70 border-brand text-ink'
                          : 'bg-surface border-border text-ink-muted hover:text-ink'
                      )}
                    >
                      <div className="text-xs font-bold text-ink">Envío local a domicilio</div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Coordinado con el establecimiento
                      </div>
                    </button>
                  </div>

                  {deliveryMethod === 'local_delivery' && (
                    <Input
                      label="Dirección de entrega *"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Calle, número, colonia y referencias"
                      required
                    />
                  )}

                  <Textarea
                    label="Notas para el negocio (opcional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Horario preferido, indicaciones especiales o datos de facturación..."
                  />
                </Card>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-xs text-ink-muted">
                    <ShieldCheck className="w-4 h-4 text-brand shrink-0" />
                    <span>Precios y disponibilidad validados al confirmar</span>
                  </div>
                  <Button
                    type="submit"
                    variant="brand"
                    size="lg"
                    isLoading={isSubmitting}
                    disabled={
                      activeGroup.hasUnavailableItems ||
                      activeGroup.hasStockIssues ||
                      activeGroup.hasPriceChanges
                    }
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    className="rounded-xl px-6 h-11"
                  >
                    Confirmar pedido y preparar pago Pey
                  </Button>
                </div>
              </form>

              {/* Right 5 Columns: Order Summary */}
              <aside className="lg:col-span-5 lg:sticky lg:top-24">
                <Card padding="lg" className="space-y-4 rounded-2xl">
                  <div className="flex items-center gap-2.5 pb-3 border-b border-border/70">
                    <div className="w-9 h-9 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
                      <Store className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink truncate">
                        {activeGroup.businessName}
                      </div>
                      <div className="text-xs text-ink-muted truncate">
                        {activeGroup.businessCity} · {activeGroup.totalUnits} unidades
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-border/60">
                    {activeGroup.items.map((item) => (
                      <div key={item.lineKey} className="py-3 flex gap-3 items-start">
                        <div className="w-12 h-12 rounded-lg bg-surface-subtle overflow-hidden shrink-0 border border-border/50">
                          {item.productImage ? (
                            <MediaImage
                              src={item.productImage}
                              alt={item.productName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                              <Store className="w-4 h-4" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold text-ink line-clamp-2">
                            {item.quantity} × {item.productName}
                          </div>
                          {item.selectedVariants.length > 0 && (
                            <div className="text-[11px] text-ink-muted truncate">
                              {item.selectedVariants.map((v) => v.optionLabel).join(' · ')}
                            </div>
                          )}
                          <div className="text-[11px] text-ink-muted mt-0.5 tabular-nums">
                            {formatMXN(item.effectiveUnitPrice)} c/u
                            {item.priceChanged && (
                              <span className="ml-1.5 text-warning font-semibold">
                                (antes {formatMXN(item.unitPrice)})
                              </span>
                            )}
                          </div>
                          {!item.available && (
                            <div className="text-[11px] text-danger font-medium mt-0.5 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              {item.unavailableReason}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <div className="text-xs font-bold text-ink tabular-nums">
                            {formatMXN(item.lineSubtotal)}
                          </div>
                          {(!item.available || item.exceedsStock) && (
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.lineKey)}
                              className="inline-flex items-center gap-1 text-[11px] text-danger hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Quitar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-border/80 space-y-1.5 text-xs">
                    <div className="flex justify-between text-ink-muted">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{formatMXN(activeGroup.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-ink-muted">
                      <span>Costos adicionales</span>
                      <span className="tabular-nums">
                        {formatMXN(activeGroup.additionalCosts)}
                      </span>
                    </div>
                    <div className="flex justify-between text-base font-bold text-ink pt-2 border-t border-border/60">
                      <span>Total a pagar</span>
                      <span className="text-brand tabular-nums">
                        {formatMXN(activeGroup.total)}
                      </span>
                    </div>
                  </div>
                </Card>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default CheckoutPage;
