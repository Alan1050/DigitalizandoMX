import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Receipt } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState } from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { listCustomerOrders } from '../../services/orders/MarketplaceOrdersApi';
import type { PersistedMarketplaceOrder } from '../../types';
import { formatMXN } from '../../utils/format';

export default function CustomerOrdersPage() {
  const [orders, setOrders] = React.useState<PersistedMarketplaceOrder[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  React.useEffect(() => { void listCustomerOrders().then(setOrders).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'No se pudo consultar el historial.')).finally(() => setLoading(false)); }, []);
  return <div className="min-h-screen bg-canvas text-ink flex flex-col"><MarketplaceHeader searchQuery="" onSearchChange={() => {}} hideMobileSearch /><main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-5">
    <Link to="/" className="inline-flex items-center gap-2 text-sm text-ink-muted"><ArrowLeft className="h-4 w-4" /> Directorio</Link><h1 className="font-display text-2xl font-bold">Mis pedidos</h1>
    {error && <Alert variant="danger" title="Error al consultar el historial">{error}</Alert>}
    {loading ? <Card padding="lg" className="text-center">Cargando historial…</Card> : !orders.length ? <Card padding="lg" className="py-12"><EmptyState icon={<Receipt className="h-6 w-6" />} title="Aún no tienes pedidos" description="Los pedidos realizados desde el directorio aparecerán aquí." action={<Link to="/"><Button variant="brand">Explorar el directorio</Button></Link>} /></Card> : <div className="space-y-3">{orders.map((order) => <Link key={order.id} to={`/pedido/${order.id}`} className="block"><Card padding="md" className="flex flex-wrap items-center justify-between gap-3 hover:border-brand"><div><div className="font-semibold">{order.businessName} · {order.orderNumber}</div><div className="text-xs text-ink-muted mt-1">{new Date(order.createdAt).toLocaleString('es-MX')} · {order.items.length} líneas</div></div><div className="flex items-center gap-2"><Badge variant="neutral">{order.orderStatus}</Badge><Badge variant={order.paymentStatus === 'paid' ? 'success' : 'warning'}>{order.paymentStatus}</Badge><strong>{formatMXN(order.totalMinor / 100)}</strong></div></Card></Link>)}</div>}
  </main></div>;
}
