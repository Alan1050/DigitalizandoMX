import React from 'react';
import { ClipboardList, RefreshCw, Store } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState } from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import { listBusinessOrders, updateBusinessOrder } from '../../../services/orders/MarketplaceOrdersApi';
import type { PersistedMarketplaceOrder } from '../../../types';
import { formatMXN } from '../../../utils/format';

const labels: Record<PersistedMarketplaceOrder['orderStatus'], string> = { pending: 'Pendiente', accepted: 'Aceptado', preparing: 'En preparación', ready: 'Listo', out_for_delivery: 'En camino', delivered: 'Entregado', cancelled: 'Cancelado' };
const money = (minor: number) => formatMXN(minor / 100);

export default function OrdersPage() {
  const { activeBusiness } = useApp();
  const [orders, setOrders] = React.useState<PersistedMarketplaceOrder[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState('');
  const [error, setError] = React.useState('');
  const load = React.useCallback(async () => {
    if (!activeBusiness) return;
    setLoading(true); setError('');
    try { setOrders(await listBusinessOrders(activeBusiness.businessId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron consultar los pedidos.'); }
    finally { setLoading(false); }
  }, [activeBusiness]);
  React.useEffect(() => {
    if (!activeBusiness) return;
    let cancelled = false;
    void listBusinessOrders(activeBusiness.businessId).then((records) => { if (!cancelled) setOrders(records); })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudieron consultar los pedidos.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeBusiness]);
  const transition = async (order: PersistedMarketplaceOrder, next: PersistedMarketplaceOrder['orderStatus']) => {
    if (!activeBusiness) return;
    setBusyId(order.id); setError('');
    try { const updated = await updateBusinessOrder(activeBusiness.businessId, order.id, next); setOrders((current) => current.map((item) => item.id === updated.id ? updated : item)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el pedido.'); }
    finally { setBusyId(''); }
  };

  return <div className="space-y-6">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"><div><h1 className="font-display text-2xl sm:text-3xl font-bold">Pedidos del directorio</h1><p className="text-sm text-ink-muted mt-1">Pedidos persistidos de {activeBusiness?.name}; cada pedido pertenece a un solo negocio.</p></div><div className="flex items-center gap-2"><Badge variant="neutral">{activeBusiness?.name}</Badge><Button variant="outline" size="sm" onClick={() => void load()} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>Actualizar</Button></div></div>
    <Alert variant="warning" title="Pagos aún no habilitados">Los pedidos se guardan como no pagados y reservan existencias por 15 minutos. No se pueden preparar ni entregar hasta que un pago quede confirmado por un proveedor.</Alert>
    {error && <Alert variant="danger" title="Error al consultar pedidos">{error}</Alert>}
    {loading ? <Card padding="lg" className="text-center text-sm text-ink-muted">Cargando pedidos persistentes…</Card> : !orders.length ? <Card padding="lg" className="py-12"><EmptyState icon={<ClipboardList className="h-6 w-6" />} title="Aún no hay pedidos" description="Los pedidos confirmados desde el checkout aparecerán aquí." /></Card> : <div className="space-y-4">{orders.map((order) => <Card key={order.id} padding="lg" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-border/70 pb-3"><div><div className="flex flex-wrap gap-2 items-center"><strong className="font-display">{order.orderNumber}</strong><Badge variant={order.paymentStatus === 'paid' ? 'success' : 'warning'}>Pago: {order.paymentStatus}</Badge><Badge variant="neutral">{labels[order.orderStatus]}</Badge></div><div className="mt-1 text-xs text-ink-muted flex gap-2"><span className="inline-flex items-center gap-1"><Store className="h-3 w-3" />{order.businessName}</span><span>{new Date(order.createdAt).toLocaleString('es-MX')}</span></div></div><div className="text-left sm:text-right"><div className="text-xs text-ink-muted">Total del negocio</div><strong>{money(order.totalMinor)}</strong></div></div>
      <div className="grid md:grid-cols-2 gap-4 text-sm"><div><h3 className="font-semibold mb-2">Productos</h3><ul className="space-y-1 text-ink-muted">{order.items.map((item, i) => <li key={`${item.productId}-${i}`} className="flex justify-between gap-3"><span>{item.quantity} × {item.productName}</span><span>{money(item.subtotalMinor)}</span></li>)}</ul></div><div className="text-xs text-ink-muted"><h3 className="font-semibold text-ink mb-2">Comprador</h3><div>{order.contact.fullName}</div><div>{order.contact.phone} · {order.contact.email}</div><div className="mt-2">Entrega: {order.contact.deliveryMethod === 'pickup' ? 'Recolección' : order.contact.address}</div></div></div>
      {order.paymentStatus === 'unpaid' && ['pending', 'accepted'].includes(order.orderStatus) && <div className="flex gap-2">{order.orderStatus === 'pending' && <Button size="sm" variant="brand" isLoading={busyId === order.id} onClick={() => void transition(order, 'accepted')}>Aceptar pedido</Button>}<Button size="sm" variant="outline" isLoading={busyId === order.id} onClick={() => void transition(order, 'cancelled')}>{order.orderStatus === 'pending' ? 'Rechazar pedido' : 'Cancelar pedido'}</Button></div>}
    </Card>)}</div>}
  </div>;
}
