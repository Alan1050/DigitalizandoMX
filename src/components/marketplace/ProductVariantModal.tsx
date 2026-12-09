import React from 'react';
import { Minus, Plus, ShoppingBag, Check } from 'lucide-react';
import { Button, MediaImage, Modal, useToast } from '../ui';
import { useApp } from '../../store/AppContext';
import type {
  BusinessProductItem,
  DirectoryBusiness,
  SelectedVariantOption,
} from '../../types';
import { isProductPurchasable, resolveProductUnitPrice } from '../../utils/commerce';
import { formatMXN } from '../../utils/format';
import { cn } from '../../utils/cn';

interface ProductVariantModalProps {
  open: boolean;
  onClose: () => void;
  business: Pick<DirectoryBusiness, 'id' | 'name' | 'city'>;
  product: BusinessProductItem | null;
}

export function ProductVariantModal({
  open,
  onClose,
  business,
  product,
}: ProductVariantModalProps) {
  const { addToCart, setIsCartOpen } = useApp();
  const { showToast } = useToast();

  const [selectedMap, setSelectedMap] = React.useState<Record<string, string>>({});
  const [quantity, setQuantity] = React.useState(1);

  if (!product) return null;

  const selectedVariants: SelectedVariantOption[] = (product.variants ?? []).flatMap(
    (group) => {
      const optionId = selectedMap[group.id] ?? group.options[0]?.id;
      const option = group.options.find((o) => o.id === optionId);
      if (!option) return [];
      return [
        {
          groupId: group.id,
          groupName: group.name,
          optionId: option.id,
          optionLabel: option.label,
          priceDelta: option.priceDelta ?? 0,
        },
      ];
    }
  );

  const unitPrice = resolveProductUnitPrice(product, selectedVariants);
  const purchasable = isProductPurchasable(product);
  const maxStock = typeof product.stock === 'number' ? product.stock : undefined;
  const lineTotal = unitPrice !== null ? Math.round(unitPrice * quantity * 100) / 100 : null;

  const handleConfirmAdd = () => {
    const res = addToCart(business.id, product, selectedVariants, quantity);
    if (!res.ok) {
      showToast({
        variant: 'warning',
        title: 'No se pudo agregar',
        description: res.error ?? 'Verifica disponibilidad y opciones.',
      });
      return;
    }

    onClose();
    showToast({
      variant: 'success',
      title: 'Agregado al carrito',
      description: `${quantity} × ${product.name} (${business.name}).`,
      actionLabel: 'Ver carrito',
      onAction: () => setIsCartOpen(true),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product.name}
      description={`${business.name} · Elige las opciones antes de agregar`}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="brand"
            disabled={!purchasable.purchasable || unitPrice === null}
            onClick={handleConfirmAdd}
            leftIcon={<Check className="w-4 h-4" />}
          >
            {lineTotal !== null
              ? `Agregar · ${formatMXN(lineTotal)}`
              : 'No disponible'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-20 h-20 rounded-xl bg-surface-subtle overflow-hidden shrink-0 border border-border/70">
            {product.image ? (
              <MediaImage
                src={product.image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                <ShoppingBag className="w-6 h-6" />
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="text-xs text-ink-muted">{product.category}</div>
            <p className="text-xs text-ink-muted leading-relaxed">{product.description}</p>
            {unitPrice !== null && (
              <div className="text-sm font-bold text-brand tabular-nums pt-0.5">
                {formatMXN(unitPrice)} c/u
              </div>
            )}
          </div>
        </div>

        {(product.variants ?? []).map((group) => (
          <div key={group.id} className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-ink">
              <span>{group.name}</span>
              {group.required !== false && (
                <span className="text-[11px] font-normal text-ink-subtle">Requerido</span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {group.options.map((opt) => {
                const selected = (selectedMap[group.id] ?? group.options[0]?.id) === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setSelectedMap((prev) => ({ ...prev, [group.id]: opt.id }))
                    }
                    className={cn(
                      'px-3 py-2.5 rounded-xl border text-left text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer',
                      selected
                        ? 'bg-brand-soft/75 border-brand text-ink'
                        : 'bg-surface border-border text-ink-muted hover:border-border-strong hover:text-ink'
                    )}
                  >
                    <span>{opt.label}</span>
                    {typeof opt.priceDelta === 'number' && opt.priceDelta !== 0 && (
                      <span className="text-[11px] font-semibold text-brand tabular-nums">
                        +{formatMXN(opt.priceDelta)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* Quantity selector */}
        <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-ink">Cantidad</div>
            {typeof maxStock === 'number' && (
              <div className="text-[11px] text-ink-muted">
                Disponibles: {maxStock} unidades
              </div>
            )}
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-subtle/50 p-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              aria-label="Disminuir cantidad"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink hover:bg-surface disabled:opacity-40 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-8 text-center text-sm font-semibold tabular-nums text-ink">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() =>
                setQuantity((q) =>
                  typeof maxStock === 'number' ? Math.min(maxStock, q + 1) : q + 1
                )
              }
              disabled={typeof maxStock === 'number' && quantity >= maxStock}
              aria-label="Aumentar cantidad"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink hover:bg-surface disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
