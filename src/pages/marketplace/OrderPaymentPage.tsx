import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Receipt, Store } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, useToast } from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { cancelCustomerOrder, getCustomerOrder } from '../../services/orders/MarketplaceOrdersApi';
import type { PersistedMarketplaceOrder } from '../../types';
import { formatMXN } from '../../utils/format';

const amount = (minor: number) => formatMXN(minor / 100);
export default function OrderPaymentPage() {
  const { orderId = '' } = useParams<{ orderId: string }>();
  const { showToast } = useToast();
  const [order, setOrder] = React.useState<PersistedMarketplaceOrder>();
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [cancelling, setCancelling] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    void getCustomerOrder(orderId).then((record) => { if (!cancelled) setOrder(record); })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el pedido.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [orderId]);
  const cancel = async () => {
    if (!order) return;
    setCancelling(true);
    try { setOrder(await cancelCustomerOrder(order.id)); showToast({ variant: 'success', title: 'Pedido cancelado', description: 'La reserva de inventario se liberó si seguía activa.' }); }
    catch (cause) { showToast({ variant: 'danger', title: 'No se pudo cancelar', description: cause instanceof Error ? cause.message : 'Intenta nuevamente.' }); }
    finally { setCancelling(false); }
  };

  return <div className="min-h-screen bg-canvas text-ink flex flex-col"><MarketplaceHeader searchQuery="" onSearchChange={() => {}} hideMobileSearch /><main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-5">
    <div className="flex flex-wrap justify-between gap-3"><Link to="/" className="inline-flex items-center gap-2 text-sm text-ink-muted"><ArrowLeft className="h-4 w-4" /> Directorio</Link><Link to="/mis-pedidos" className="text-sm text-brand underline">Historial de pedidos</Link></div>
    {loading ? <Card padding="lg" className="text-center">Consultando pedido…</Card> : error ? <Alert variant="danger" title="No se pudo cargar el pedido">{error}</Alert> : !order ? <Card padding="lg" className="py-12"><EmptyState icon={<Receipt className="h-6 w-6" />} title="Pedido no encontrado" description="Verifica la sesión y el identificador del pedido." /></Card> : <>
      <Card padding="lg" className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="font-display text-2xl font-bold">Pedido {order.orderNumber}</h1><p className="mt-1 text-xs text-ink-muted">{new Date(order.createdAt).toLocaleString('es-MX')} · {order.businessName}</p></div><div className="flex gap-2"><Badge variant="neutral">Pedido: {order.orderStatus}</Badge><Badge variant={order.paymentStatus === 'paid' ? 'success' : 'warning'}>Pago: {order.paymentStatus}</Badge></div></div>
        <Alert variant="warning" title="Pago aún no habilitado">El pedido está guardado, pero no se generó un QR ni un enlace. No se considera pagado hasta recibir confirmación verificable de un proveedor.</Alert>
        <div className="rounded-xl border border-border p-4"><div className="flex items-center gap-2 font-semibold"><Store className="h-4 w-4 text-brand" />{order.businessName}</div><div className="divide-y divide-border/70 mt-3">{order.items.map((item, index) => <div key={`${item.productId}-${index}`} className="py-3 flex justify-between gap-4 text-sm"><span>{item.quantity} × {item.productName}</span><span>{amount(item.subtotalMinor)}</span></div>)}</div><div className="flex justify-between border-t border-border pt-3 font-bold"><span>Total de este negocio</span><span>{amount(order.totalMinor)}</span></div></div>
        <div className="grid sm:grid-cols-2 gap-3 text-sm"><div><div className="text-xs text-ink-muted">Comprador</div><div>{order.contact.fullName}</div><div>{order.contact.email} · {order.contact.phone}</div></div><div><div className="text-xs text-ink-muted">Entrega</div><div>{order.contact.deliveryMethod === 'pickup' ? 'Recolección en el negocio' : order.contact.address}</div></div></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><span className="inline-flex items-center gap-2 text-xs text-ink-muted"><Clock className="h-4 w-4" />Reserva hasta {new Date(order.reservationExpiresAt).toLocaleString('es-MX')}</span>{order.paymentStatus === 'unpaid' && ['pending', 'accepted'].includes(order.orderStatus) && <Button variant="outline" isLoading={cancelling} onClick={() => void cancel()}>Cancelar pedido</Button>}</div>
      </Card>
    </>}
  </main></div>;
}
