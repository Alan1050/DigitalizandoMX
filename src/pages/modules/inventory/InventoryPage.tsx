import React from 'react';
import { Boxes, Plus, RefreshCw } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Input } from '../../../components/ui';
import { RequireBusinessSystem } from '../../../components/systems/RequireBusinessSystem';
import { createInventoryProduct, adjustInventoryStock, listBusinessRecords, listInventoryMovements, updateBusinessRecord } from '../../../services/firestore/businessSystems';
import { COLLECTIONS } from '../../../services/firestore/collections';
import { useApp } from '../../../store/AppContext';

interface ProductRecord { id: string; name: string; sku?: string; unitPrice?: number; stock?: number; reservedStock?: number; minStock?: number; archived?: boolean }
interface MovementRecord { id: string; productId: string; quantityDelta: number; oldStock: number; newStock: number; reason: string; createdAt?: { toDate?: () => Date } }

export default function InventoryPage() {
  const { activeBusiness } = useApp();
  const [products, setProducts] = React.useState<ProductRecord[]>([]);
  const [movements, setMovements] = React.useState<MovementRecord[]>([]);
  const [name, setName] = React.useState('');
  const [sku, setSku] = React.useState('');
  const [unitPrice, setUnitPrice] = React.useState('');
  const [minStock, setMinStock] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const load = React.useCallback(async () => {
    if (!activeBusiness) return;
    setLoading(true); setError('');
    try {
      const [nextProducts, nextMovements] = await Promise.all([
        listBusinessRecords<ProductRecord>(COLLECTIONS.products, activeBusiness.businessId),
        listInventoryMovements(activeBusiness.businessId),
      ]);
      setProducts(nextProducts); setMovements(nextMovements as MovementRecord[]);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo consultar el inventario.'); }
    finally { setLoading(false); }
  }, [activeBusiness]);
  React.useEffect(() => {
    if (!activeBusiness) return;
    let cancelled = false;
    listBusinessRecords<ProductRecord>(COLLECTIONS.products, activeBusiness.businessId)
      .then((items) => { if (!cancelled) setProducts(items); })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el inventario.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeBusiness]);

  const addProduct = async (event: React.FormEvent) => {
    event.preventDefault(); if (!activeBusiness) return;
    const price = Number(unitPrice);
    const minimum = Number(minStock || 0);
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(minimum) || minimum < 0) { setError('Revisa el precio y el stock mínimo.'); return; }
    setSaving(true); setError('');
    try {
      await createInventoryProduct(activeBusiness.businessId, { name: name.trim(), sku: sku.trim(), unitPrice: price, minStock: minimum, category: 'Sin categoría' });
      setName(''); setSku(''); setUnitPrice(''); setMinStock(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo crear el producto.'); }
    finally { setSaving(false); }
  };

  const adjust = async (product: ProductRecord, quantityDelta: number) => {
    if (!activeBusiness) return;
    const reason = window.prompt(quantityDelta > 0 ? 'Motivo de la entrada' : 'Motivo de la salida');
    if (!reason?.trim()) return;
    try { await adjustInventoryStock({ businessId: activeBusiness.businessId, productId: product.id, quantityDelta, reason }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo ajustar la existencia.'); }
  };
  const archiveProduct = async (product: ProductRecord) => {
    if (!activeBusiness) return;
    try { await updateBusinessRecord(COLLECTIONS.products, product.id, activeBusiness.businessId, { archived: true }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo archivar el producto.'); }
  };

  return <RequireBusinessSystem system="inventory"><div className="mx-auto max-w-5xl space-y-6">
    <header><h1 className="font-display text-2xl font-bold text-ink">Inventario</h1><p className="mt-1 text-sm text-ink-muted">Productos y movimientos del negocio {activeBusiness?.name}. Los ajustes se registran con usuario, hora y motivo.</p></header>
    {error && <Alert variant="danger" title="No se completó la operación">{error}</Alert>}
    <Card><h2 className="font-display font-bold text-ink">Registrar producto</h2><form onSubmit={(event) => void addProduct(event)} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Input label="Producto" required value={name} onChange={(event) => setName(event.target.value)} />
      <Input label="SKU" value={sku} onChange={(event) => setSku(event.target.value)} />
      <Input label="Precio unitario (MXN)" type="number" min="0" step="0.01" required value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} />
      <Input label="Stock mínimo" type="number" min="0" step="1" value={minStock} onChange={(event) => setMinStock(event.target.value)} />
      <div className="lg:col-span-4"><Button type="submit" variant="brand" isLoading={saving} leftIcon={<Plus className="h-4 w-4" />}>Guardar producto</Button></div>
    </form></Card>
    <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="font-display text-lg font-bold text-ink">Existencias</h2><Button variant="ghost" size="sm" onClick={() => void load()} leftIcon={<RefreshCw className="h-4 w-4" />}>Actualizar</Button></div>
      {loading ? <p className="py-8 text-center text-sm text-ink-muted">Cargando inventario…</p> : products.filter((product) => !product.archived).length === 0 ? <EmptyState icon={<Boxes className="h-5 w-5" />} title="Aún no hay productos" description="Registra el catálogo de este negocio para comenzar a controlar sus existencias." /> : <div className="grid gap-3">{products.filter((product) => !product.archived).map((product) => { const reserved = Number(product.reservedStock ?? 0); const available = Number(product.stock ?? 0) - reserved; return <Card key={product.id} padding="md"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-semibold text-ink">{product.name}</h3><p className="text-xs text-ink-muted">SKU {product.sku || '—'} · ${Number(product.unitPrice ?? 0).toFixed(2)} · Stock mínimo {product.minStock ?? 0}</p><p className="mt-1 text-sm font-semibold text-ink">Existencias: {product.stock ?? 0}{reserved > 0 ? ` · Reservadas: ${reserved} · Disponibles: ${Math.max(0, available)}` : ''}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => void adjust(product, -1)} disabled={available <= 0}>Registrar salida</Button><Button variant="brand" size="sm" onClick={() => void adjust(product, 1)}>Registrar entrada</Button><Button variant="ghost" size="sm" onClick={() => void archiveProduct(product)}>Archivar</Button></div></div></Card>; })}</div>}
    </section>
    <section className="space-y-3"><h2 className="font-display text-lg font-bold text-ink">Movimientos recientes</h2>{movements.length === 0 ? <EmptyState icon={<RefreshCw className="h-5 w-5" />} title="Sin movimientos" description="Las entradas y salidas que registres aparecerán aquí con su motivo y responsable." /> : <div className="grid gap-2">{movements.map((movement) => { const product = products.find((item) => item.id === movement.productId); return <Card key={movement.id} padding="md"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium text-ink">{product?.name ?? 'Producto'} · {movement.quantityDelta > 0 ? '+' : ''}{movement.quantityDelta}</p><p className="text-xs text-ink-muted">{movement.reason} · {movement.oldStock} → {movement.newStock}</p></div><time className="text-xs text-ink-muted">{movement.createdAt?.toDate?.().toLocaleString('es-MX') ?? 'Registrado'}</time></div></Card>; })}</div>}</section>
  </div></RequireBusinessSystem>;
}
