import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShieldCheck, ShoppingCart, Store, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, Input, MediaImage, Textarea, useToast } from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { useApp } from '../../store/AppContext';
import { ApiRequestError } from '../../services/api/client';
import { formatMXN } from '../../utils/format';

function createIdempotencyKey() { return `checkout-${crypto.randomUUID()}`; }
function checkoutKey() {
  try {
    const existing = sessionStorage.getItem('dmx_checkout_idempotency_key');
    if (existing) return existing;
    const next = createIdempotencyKey();
    sessionStorage.setItem('dmx_checkout_idempotency_key', next);
    return next;
  } catch { return createIdempotencyKey(); }
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user, isAuthenticated, cartGroups, cartItems, removeFromCart, submitMarketplaceOrder } = useApp();
  const [fullName, setFullName] = React.useState(isAuthenticated ? `${user.firstName} ${user.lastName}`.trim() : '');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState(isAuthenticated ? user.email : '');
  const [deliveryMethod, setDeliveryMethod] = React.useState<'pickup' | 'local_delivery'>('pickup');
  const [address, setAddress] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitError, setSubmitError] = React.useState('');
  const [idempotencyKey] = React.useState(checkoutKey);
  const hasIssues = cartGroups.some((group) => group.hasUnavailableItems || group.hasStockIssues || group.hasPriceChanges);

  const handleConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cartItems.length || isSubmitting) return;
    setIsSubmitting(true); setSubmitError('');
    try {
      const result = await submitMarketplaceOrder({
        idempotencyKey,
        contact: { fullName, phone, email, deliveryMethod, ...(deliveryMethod === 'local_delivery' ? { address } : {}), notes },
      });
      showToast({ variant: 'success', title: `${result.orders.length} pedido${result.orders.length === 1 ? '' : 's'} creado${result.orders.length === 1 ? '' : 's'}`, description: 'Quedaron guardados y con inventario reservado. El pago sigue pendiente de habilitación.' });
      try { sessionStorage.removeItem('dmx_checkout_idempotency_key'); } catch { /* session storage is optional; server idempotency remains authoritative */ }
      navigate('/mis-pedidos');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No fue posible crear los pedidos.';
      setSubmitError(error instanceof ApiRequestError && error.code === 'INSUFFICIENT_STOCK' ? `${message} Actualiza el carrito y vuelve a intentarlo.` : message);
    } finally { setIsSubmitting(false); }
  };

  const total = cartGroups.reduce((sum, group) => sum + group.total, 0);
  const units = cartGroups.reduce((sum, group) => sum + group.totalUnits, 0);

  return <div className="min-h-screen bg-canvas text-ink flex flex-col">
    <MarketplaceHeader searchQuery="" onSearchChange={() => {}} hideMobileSearch />
    <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-6">
      <div>
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Seguir explorando</Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="font-display text-2xl sm:text-3xl font-bold">Confirmación de pedido</h1><p className="text-sm text-ink-muted mt-1">Cada negocio recibirá un pedido separado. Los importes finales se calculan en el servidor.</p></div>
          <Badge variant="neutral">Pago pendiente de habilitación</Badge>
        </div>
      </div>
      {!cartGroups.length ? <Card padding="lg" className="py-12"><EmptyState icon={<ShoppingCart className="w-6 h-6" />} title="Tu carrito está vacío" description="Explora el directorio y agrega productos para continuar." action={<Link to="/"><Button variant="brand">Explorar negocios</Button></Link>} /></Card> : <>
        <Alert variant="warning" title="Los pedidos se guardarán; los cobros todavía no están habilitados">Pey no está habilitado para estos pedidos. No se generará enlace ni se marcarán como pagados. La reserva de inventario vence en 15 minutos si no se completa un flujo de pago autorizado.</Alert>
        {hasIssues && <Alert variant="danger" title="Revisa disponibilidad y precios">Hay artículos sin disponibilidad o con cambios en el catálogo. Regresa al carrito y actualízalo antes de confirmar.</Alert>}
        {submitError && <Alert variant="danger" title="No se pudieron crear los pedidos">{submitError}</Alert>}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={(event) => void handleConfirm(event)} className="lg:col-span-7 space-y-5">
            <Card padding="lg" className="space-y-4 rounded-2xl">
              <h2 className="font-display text-lg font-bold border-b border-border/70 pb-3">Datos de contacto</h2>
              <Input label="Nombre completo *" value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} />
              <div className="grid sm:grid-cols-2 gap-4"><Input label="Teléfono *" value={phone} onChange={(event) => setPhone(event.target.value)} required /><Input label="Correo electrónico *" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            </Card>
            <Card padding="lg" className="space-y-4 rounded-2xl">
              <h2 className="font-display text-lg font-bold border-b border-border/70 pb-3">Entrega y observaciones</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {(['pickup', 'local_delivery'] as const).map((method) => <button key={method} type="button" onClick={() => setDeliveryMethod(method)} className={`p-3.5 rounded-xl border text-left ${deliveryMethod === method ? 'bg-brand-soft/70 border-brand' : 'bg-surface border-border'}`}><span className="block text-xs font-bold">{method === 'pickup' ? 'Recolección' : 'Entrega local'}</span><span className="text-[11px] text-ink-muted">{method === 'pickup' ? 'Coordina la recolección con cada negocio.' : 'Confirma disponibilidad con cada negocio.'}</span></button>)}
              </div>
              {deliveryMethod === 'local_delivery' && <Input label="Dirección de entrega *" value={address} onChange={(event) => setAddress(event.target.value)} required />}
              <Textarea label="Notas (opcional)" value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"><span className="inline-flex items-center gap-2 text-xs text-ink-muted"><ShieldCheck className="w-4 h-4 text-brand" /> Precios e inventario se validan en backend</span><Button type="submit" variant="brand" size="lg" isLoading={isSubmitting} disabled={hasIssues || !isAuthenticated} rightIcon={<ArrowRight className="w-4 h-4" />}>{isAuthenticated ? 'Crear pedidos pendientes' : 'Inicia sesión para continuar'}</Button></div>
            {!isAuthenticated && <Link className="text-sm text-brand underline" to="/login?returnTo=%2Fcheckout">Iniciar sesión</Link>}
          </form>
          <aside className="lg:col-span-5 space-y-4">
            {cartGroups.map((group) => <Card key={group.businessId} padding="lg" className="space-y-3 rounded-2xl">
              <div className="flex items-center gap-2.5 pb-2 border-b border-border/70"><Store className="w-4 h-4 text-brand" /><div className="min-w-0"><div className="text-sm font-bold truncate">{group.businessName}</div><div className="text-xs text-ink-muted">{group.businessCity} · {group.totalUnits} unidades</div></div></div>
              {group.items.map((item) => <div key={item.lineKey} className="py-2 flex gap-3 items-center border-b border-border/50 last:border-0">
                <div className="w-11 h-11 rounded-lg bg-surface-subtle overflow-hidden shrink-0">{item.productImage && <MediaImage src={item.productImage} alt={item.productName} className="w-full h-full object-cover" />}</div>
                <div className="min-w-0 flex-1"><div className="text-xs font-semibold">{item.quantity} × {item.productName}</div>{item.selectedVariants.length > 0 && <div className="text-[11px] text-ink-muted">{item.selectedVariants.map((variant) => variant.optionLabel).join(' · ')}</div>}<div className="text-xs text-ink-muted">{formatMXN(item.effectiveUnitPrice)} c/u</div></div>
                <div className="text-right text-xs font-semibold">{formatMXN(item.lineSubtotal)}<button type="button" aria-label={`Quitar ${item.productName}`} onClick={() => removeFromCart(item.lineKey)} className="block mt-1 text-danger text-[11px] underline"><Trash2 className="inline h-3 w-3" /> Quitar</button></div>
              </div>)}
              <div className="flex justify-between text-sm font-bold pt-2"><span>Subtotal del negocio</span><span>{formatMXN(group.total)}</span></div>
            </Card>)}
            <Card padding="lg" className="flex justify-between font-display text-lg font-bold"><span>Total · {units} unidades</span><span className="text-brand">{formatMXN(total)}</span></Card>
          </aside>
        </div>
      </>}
    </main>
  </div>;
}
