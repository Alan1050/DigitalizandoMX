import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ExternalLink, Store, ShieldCheck } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
} from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import { getPaymentFlowLabel } from '../../../services/payments/PaymentContextResolver';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_UI_STATE_META,
} from '../../../utils/commerce';
import { formatMXN } from '../../../utils/format';

const OrdersPage = () => {
  const { user, orders } = useApp();
  const [scope, setScope] = React.useState<'all' | 'mine'>('all');

  const filteredOrders = React.useMemo(() => {
    if (scope === 'all') return orders;
    const normalizedUserBiz = user.businessName.trim().toLowerCase();
    if (!normalizedUserBiz) return orders;
    return orders.filter((o) =>
      o.businessName.toLowerCase().includes(normalizedUserBiz)
    );
  }, [orders, scope, user.businessName]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Pedidos del Marketplace
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Seguimiento de órdenes asociadas a cada establecimiento y estado de cobro con Pey.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-border gap-1">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              scope === 'all'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Todos ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setScope('mine')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              scope === 'mine'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Mi negocio{user.businessName ? ` (${user.businessName})` : ''}
          </button>
        </div>
      </div>

      <Alert variant="info" title="Estado de la integración con Pey">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Los pedidos permanecen pendientes hasta recibir confirmación oficial desde la API de Pey en el servidor. Ninguna orden se marca como pagada por acciones del navegador.
        </span>
      </Alert>

      {filteredOrders.length === 0 ? (
        <Card padding="lg" className="py-12">
          <EmptyState
            icon={<ClipboardList className="w-6 h-6" />}
            title="Aún no hay pedidos registrados"
            description="Cuando un comprador agregue productos al carrito y confirme una orden en el Directorio, aparecerá aquí."
            action={
              <Link to="/">
                <Button variant="brand">Ir al directorio comercial</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const uiMeta = PAYMENT_UI_STATE_META[order.paymentDetails.uiState];
            return (
              <Card key={order.id} padding="lg" className="space-y-4 rounded-2xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/70">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-ink tabular-nums">
                        {order.orderNumber}
                      </span>
                      <Badge variant={uiMeta.badgeVariant}>{uiMeta.label}</Badge>
                      <Badge variant="neutral">
                        Pedido: {ORDER_STATUS_LABELS[order.orderStatus]}
                      </Badge>
                    </div>
                    <div className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-medium text-ink">
                        <Store className="w-3.5 h-3.5 text-brand" />
                        {order.businessName}
                      </span>
                      <span>·</span>
                      <span>{getPaymentFlowLabel(order.paymentFlow)}</span>
                      <span>·</span>
                      <span>{new Date(order.createdAt).toLocaleString('es-MX')}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-left sm:text-right">
                      <div className="text-[11px] text-ink-subtle">Total</div>
                      <div className="font-display text-lg font-bold text-brand tabular-nums">
                        {formatMXN(order.total)}
                      </div>
                    </div>
                    <Link to={`/pedido/${order.id}`}>
                      <Button
                        variant="outline"
                        size="sm"
                        rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      >
                        Detalle de pago
                      </Button>
                    </Link>
                  </div>
                </div>

                <div className="grid md:grid-cols-12 gap-4 text-xs">
                  <div className="md:col-span-7 space-y-1.5">
                    <div className="font-semibold text-ink">Artículos ({order.items.length})</div>
                    <ul className="space-y-1 text-ink-muted">
                      {order.items.map((item, i) => (
                        <li key={`${item.productId}-${i}`} className="flex justify-between gap-2">
                          <span>
                            {item.quantity} × {item.productName}
                            {item.selectedVariants.length > 0 &&
                              ` (${item.selectedVariants.map((v) => v.optionLabel).join(', ')})`}
                          </span>
                          <span className="font-medium text-ink tabular-nums shrink-0">
                            {formatMXN(item.subtotal)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="md:col-span-5 space-y-1 border-t md:border-t-0 md:border-l border-border/60 pt-3 md:pt-0 md:pl-4">
                    <div className="font-semibold text-ink">Comprador</div>
                    <div className="text-ink-muted">{order.contact.fullName}</div>
                    <div className="text-ink-muted tabular-nums">
                      {order.contact.phone} · {order.contact.email}
                    </div>
                    <div className="text-ink-subtle">
                      Referencia Pey:{' '}
                      {order.paymentDetails.externalReference ??
                        order.paymentReference ??
                        'Pendiente'}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OrdersPage;
