import React from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Link2,
  ExternalLink,
  RefreshCw,
  XCircle,
  Store,
  Clock,
  ShieldAlert,
  Receipt,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  useToast,
} from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { useApp } from '../../store/AppContext';
import { getPaymentFlowLabel } from '../../services/payments/PaymentContextResolver';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_UI_STATE_META,
  TRANSACTION_STATUS_LABELS,
  isPaymentCancellable,
} from '../../utils/commerce';
import { formatMXN } from '../../utils/format';

const OrderPaymentPage = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const { showToast } = useToast();
  const {
    orders,
    refreshMarketplaceOrderPayment,
    cancelMarketplaceOrder,
  } = useApp();

  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isCancelling, setIsCancelling] = React.useState(false);

  const order = orders.find((o) => o.id === orderId);

  const handleCheckStatus = async () => {
    if (!order || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const updated = await refreshMarketplaceOrderPayment(order.id);
      if (updated) {
        const meta = PAYMENT_UI_STATE_META[updated.paymentDetails.uiState];
        showToast({
          variant: updated.paymentDetails.integrationConfigured ? 'info' : 'warning',
          title: meta.label,
          description: updated.paymentDetails.statusMessage,
        });
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!order || isCancelling) return;
    setIsCancelling(true);
    try {
      await cancelMarketplaceOrder(order.id);
      showToast({
        variant: 'info',
        title: 'Pedido cancelado',
        description: `El pedido ${order.orderNumber} fue cancelado antes de completarse el pago.`,
      });
    } catch (err) {
      showToast({
        variant: 'danger',
        title: 'No se pudo cancelar',
        description: err instanceof Error ? err.message : 'Operación no permitida.',
      });
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketplaceHeader searchQuery="" onSearchChange={() => {}} hideMobileSearch />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al directorio
          </Link>
          <Link to="/app/orders" className="text-xs font-medium text-brand hover:underline">
            Ver pedidos en panel del negocio
          </Link>
        </div>

        {!order ? (
          <Card padding="lg" className="py-12">
            <EmptyState
              icon={<Receipt className="w-6 h-6" />}
              title="Pedido no encontrado"
              description="No encontramos ese identificador de pedido en esta sesión."
              action={
                <Link to="/">
                  <Button variant="brand">Explorar el directorio</Button>
                </Link>
              }
            />
          </Card>
        ) : (
          (() => {
            const uiMeta = PAYMENT_UI_STATE_META[order.paymentDetails.uiState];
            const canCancel = isPaymentCancellable(order.paymentStatus);
            const flowLabel = getPaymentFlowLabel(order.paymentFlow);

            return (
              <div className="grid lg:grid-cols-12 gap-7 items-start">
                {/* Left 7 Columns: Flow A — Pey Payment Link Screen */}
                <div className="lg:col-span-7 space-y-5">
                  <Card padding="lg" className="space-y-6 rounded-2xl">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-border/70">
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-brand">
                          Método de pago: {flowLabel}
                        </div>
                        <h1 className="font-display text-xl sm:text-2xl font-bold text-ink">
                          {order.businessName}
                        </h1>
                        <div className="text-xs text-ink-muted tabular-nums">
                          Pedido <strong className="text-ink">{order.orderNumber}</strong> ·{' '}
                          {order.businessCity}
                        </div>
                      </div>

                      <div className="text-left sm:text-right">
                        <div className="text-[11px] text-ink-muted">Importe total</div>
                        <div className="font-display text-2xl font-extrabold text-brand tabular-nums">
                          {formatMXN(order.total)}
                        </div>
                      </div>
                    </div>

                    {/* Visual State Banner (supports all 8 official states) */}
                    <div className="rounded-xl bg-surface-subtle/60 border border-border/70 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          Estado del cobro ({TRANSACTION_STATUS_LABELS[order.paymentStatus]})
                        </span>
                        <Badge variant={uiMeta.badgeVariant}>{uiMeta.label}</Badge>
                      </div>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {order.paymentDetails.statusMessage || uiMeta.description}
                      </p>
                    </div>

                    {/* Payment Link Slot (Real URL only when Pey API responds; never fabricated) */}
                    {order.paymentDetails.integrationConfigured &&
                    order.paymentDetails.paymentUrl ? (
                      <div className="rounded-2xl border border-brand/30 bg-brand-soft/30 p-6 space-y-4">
                        <div className="flex items-start gap-3">
                          <div className="w-11 h-11 rounded-xl bg-brand-solid text-brand-fg flex items-center justify-center shrink-0">
                            <Link2 className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="font-display text-sm font-bold text-ink">
                              Enlace oficial de pago listo
                            </div>
                            <p className="text-xs text-ink-muted mt-0.5">
                              Ábrelo para completar el cobro en la pasarela segura de Pey. Al regresar, el sistema verificará el estado oficial desde el servidor.
                            </p>
                          </div>
                        </div>
                        <a
                          href={order.paymentDetails.paymentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block"
                        >
                          <Button
                            variant="brand"
                            size="lg"
                            className="w-full rounded-xl"
                            rightIcon={<ExternalLink className="w-4 h-4" />}
                          >
                            Ir al enlace de pago de Pey
                          </Button>
                        </a>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-border-strong bg-surface-subtle/40 p-6 sm:p-8 text-center space-y-3">
                        <div className="w-14 h-14 rounded-2xl bg-brand-soft text-brand mx-auto flex items-center justify-center">
                          <Link2 className="w-7 h-7" />
                        </div>
                        <div className="space-y-1.5 max-w-md mx-auto">
                          <div className="font-display text-base font-bold text-ink">
                            El servicio de pagos con Pey todavía no está habilitado
                          </div>
                          <p className="text-xs text-ink-muted leading-relaxed">
                            Cuando la API oficial de Pey esté conectada desde el backend, este espacio mostrará el enlace directo de pago para completar la compra. El pedido permanece en estado pendiente sin marcarse como pagado.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Internal & External Transaction References */}
                    <dl className="grid sm:grid-cols-2 gap-3 text-xs rounded-xl border border-border/70 p-4 bg-surface">
                      <div>
                        <dt className="text-ink-subtle">Referencia externa Pey</dt>
                        <dd className="font-semibold text-ink mt-0.5 tabular-nums break-all">
                          {order.paymentDetails.externalReference ??
                            order.paymentReference ??
                            'Pendiente de asignación por Pey'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-subtle">Estado del pedido</dt>
                        <dd className="font-semibold text-ink mt-0.5">
                          {ORDER_STATUS_LABELS[order.orderStatus]}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-subtle">Identificador interno</dt>
                        <dd className="font-medium text-ink-muted mt-0.5 tabular-nums break-all">
                          {order.id}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-subtle">Última actualización</dt>
                        <dd className="font-medium text-ink-muted mt-0.5 tabular-nums">
                          {new Date(order.paymentDetails.updatedAt).toLocaleString('es-MX')}
                        </dd>
                      </div>
                    </dl>

                    {/* Action Controls */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                      <Button
                        variant="outline"
                        onClick={handleCheckStatus}
                        isLoading={isRefreshing}
                        leftIcon={<RefreshCw className="w-4 h-4" />}
                        className="rounded-xl"
                      >
                        Verificar estado del pago
                      </Button>

                      {canCancel && (
                        <Button
                          variant="ghost"
                          onClick={handleCancelOrder}
                          isLoading={isCancelling}
                          leftIcon={<XCircle className="w-4 h-4 text-danger" />}
                          className="text-danger hover:bg-danger-soft rounded-xl"
                        >
                          Cancelar pedido
                        </Button>
                      )}
                    </div>
                  </Card>

                  <Alert variant="info" title="Validación financiera en backend">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      Ninguna redirección del navegador ni acción visual se considera confirmación de pago. El pedido solo pasará a confirmado tras validación oficial de Pey en el servidor.
                    </span>
                  </Alert>
                </div>

                {/* Right 5 Columns: Order Receipt Breakdown */}
                <aside className="lg:col-span-5 space-y-5">
                  <Card padding="lg" className="space-y-4 rounded-2xl">
                    <div className="flex items-center gap-2 pb-3 border-b border-border/70">
                      <Store className="w-4 h-4 text-brand shrink-0" />
                      <h2 className="font-display text-base font-bold text-ink">
                        Detalle del pedido
                      </h2>
                    </div>

                    <div className="divide-y divide-border/60">
                      {order.items.map((item, idx) => (
                        <div
                          key={`${item.productId}-${idx}`}
                          className="py-2.5 flex justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-ink">
                              {item.quantity} × {item.productName}
                            </div>
                            {item.selectedVariants.length > 0 && (
                              <div className="text-[11px] text-ink-muted">
                                {item.selectedVariants.map((v) => v.optionLabel).join(' · ')}
                              </div>
                            )}
                            <div className="text-[11px] text-ink-subtle tabular-nums">
                              {formatMXN(item.unitPrice)} c/u
                            </div>
                          </div>
                          <span className="font-bold text-ink tabular-nums shrink-0">
                            {formatMXN(item.subtotal)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-border/70 space-y-1 text-xs">
                      <div className="flex justify-between text-ink-muted">
                        <span>Subtotal</span>
                        <span className="tabular-nums">{formatMXN(order.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-ink-muted">
                        <span>Costos adicionales</span>
                        <span className="tabular-nums">{formatMXN(order.additionalCosts)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-ink pt-1.5 border-t border-border/50">
                        <span>Total</span>
                        <span className="text-brand tabular-nums">{formatMXN(order.total)}</span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border/70 space-y-1.5 text-xs">
                      <div className="font-semibold text-ink">Datos de contacto</div>
                      <div className="text-ink-muted">{order.contact.fullName}</div>
                      <div className="text-ink-muted tabular-nums">
                        {order.contact.phone} · {order.contact.email}
                      </div>
                      <div className="text-ink-muted">
                        Entrega:{' '}
                        {order.contact.deliveryMethod === 'pickup'
                          ? 'Recolección en establecimiento'
                          : `Envío local — ${order.contact.address}`}
                      </div>
                      {order.contact.notes && (
                        <div className="text-ink-subtle italic">Nota: {order.contact.notes}</div>
                      )}
                    </div>

                    <div className="pt-2 text-[11px] text-ink-subtle flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Creado el {new Date(order.createdAt).toLocaleString('es-MX')}</span>
                    </div>
                  </Card>
                </aside>
              </div>
            );
          })()
        )}
      </main>
    </div>
  );
};

export default OrderPaymentPage;
