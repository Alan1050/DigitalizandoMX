import React from 'react';
import { Link } from 'react-router-dom';
import { Check, Minus, Plus, ShoppingBag, SlidersHorizontal } from 'lucide-react';
import { Badge, Button, MediaImage, useToast } from '../ui';
import { useApp } from '../../store/AppContext';
import type { BusinessProductItem, DirectoryBusiness } from '../../types';
import {
  buildCartLineKey,
  isProductPurchasable,
  resolveProductBasePrice,
} from '../../utils/commerce';
import { formatMXN } from '../../utils/format';
import { cn } from '../../utils/cn';
import { ProductVariantModal } from './ProductVariantModal';

interface ProductCardProps {
  business: Pick<DirectoryBusiness, 'id' | 'name' | 'city'>;
  product: BusinessProductItem;
  showBusinessLink?: boolean;
  isPreview?: boolean;
}

export function ProductCard({
  business,
  product,
  showBusinessLink = false,
  isPreview = false,
}: ProductCardProps) {
  const {
    cartItems,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    setIsCartOpen,
  } = useApp();
  const { showToast } = useToast();

  const [justAdded, setJustAdded] = React.useState(false);
  const [isVariantOpen, setIsVariantOpen] = React.useState(false);

  const hasVariants = Boolean(product.variants && product.variants.length > 0);
  const purchasable = isProductPurchasable(product);
  const numericBasePrice = resolveProductBasePrice(product);

  const matchingCartLines = cartItems.filter(
    (item) => item.businessId === business.id && item.productId === product.id
  );
  const totalInCart = matchingCartLines.reduce((sum, item) => sum + item.quantity, 0);
  const baseLineKey = buildCartLineKey(business.id, product.id, []);
  const singleBaseLine =
    !hasVariants ? matchingCartLines.find((item) => item.lineKey === baseLineKey) : undefined;

  const triggerAddedFeedback = () => {
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
  };

  const handleAddClick = () => {
    if (isPreview || !purchasable.purchasable) return;

    if (hasVariants) {
      setIsVariantOpen(true);
      return;
    }

    const res = addToCart(business.id, product, [], 1);
    if (!res.ok) {
      showToast({
        variant: 'warning',
        title: 'No se pudo agregar',
        description: res.error ?? 'Revisa disponibilidad e inventario.',
      });
      return;
    }

    triggerAddedFeedback();
    showToast({
      variant: 'success',
      title: 'Producto agregado',
      description: `${product.name} se añadió al carrito.`,
      actionLabel: 'Ver carrito',
      onAction: () => setIsCartOpen(true),
    });
  };

  const handleDecrease = () => {
    if (!singleBaseLine) return;
    if (singleBaseLine.quantity <= 1) {
      removeFromCart(singleBaseLine.lineKey);
      return;
    }
    updateCartQuantity(singleBaseLine.lineKey, singleBaseLine.quantity - 1);
  };

  const handleIncrease = () => {
    if (!singleBaseLine) return;
    const res = updateCartQuantity(singleBaseLine.lineKey, singleBaseLine.quantity + 1);
    if (!res.ok) {
      showToast({
        variant: 'warning',
        title: 'Límite de inventario',
        description: res.error ?? 'No hay más unidades disponibles.',
      });
    }
  };

  return (
    <>
      <article
        className={cn(
          'flex flex-col justify-between rounded-2xl border border-border/80 bg-surface p-3.5 sm:p-4 transition-all duration-200',
          purchasable.purchasable ? 'hover:border-border-strong' : 'opacity-80'
        )}
      >
        <div className="space-y-3">
          {/* Product Thumbnail */}
          <div className="relative aspect-[16/10] rounded-xl bg-surface-subtle overflow-hidden border border-border/40">
            {product.image ? (
              <MediaImage
                src={product.image}
                alt={product.name}
                fallbackLabel={product.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-ink-subtle">
                <ShoppingBag className="w-6 h-6 opacity-60" />
                <span className="text-[11px] font-medium">{product.category}</span>
              </div>
            )}

            {totalInCart > 0 && (
              <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-brand-solid text-brand-fg text-[11px] font-semibold shadow-xs tabular-nums">
                {totalInCart} en carrito
              </span>
            )}

            {!purchasable.purchasable && (
              <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-surface/95 text-ink-muted text-[11px] font-semibold border border-border">
                Sin disponibilidad
              </span>
            )}
          </div>

          {/* Meta & Price */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-ink-subtle truncate">
                {product.category}
                {typeof product.stock === 'number' && purchasable.purchasable
                  ? ` · ${product.stock} disp.`
                  : ''}
              </span>
              <span className="font-display text-sm font-bold text-brand tabular-nums shrink-0">
                {numericBasePrice !== null
                  ? formatMXN(numericBasePrice)
                  : product.price || 'Consultar'}
              </span>
            </div>

            <h3 className="font-display text-sm sm:text-base font-semibold text-ink leading-snug line-clamp-2">
              {product.name}
            </h3>

            {showBusinessLink && (
              <Link
                to={`/negocio/${business.id}`}
                className="inline-block text-xs font-medium text-brand hover:underline truncate max-w-full"
              >
                {business.name} · {business.city}
              </Link>
            )}

            <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
              {product.description}
            </p>
          </div>
        </div>

        {/* Direct Add Action Zone */}
        <div className="pt-4 mt-3 border-t border-border/60 flex items-center justify-between gap-2">
          {!purchasable.purchasable ? (
            <Button variant="secondary" size="sm" disabled className="w-full rounded-xl">
              {product.available === false || product.stock === 0
                ? 'Agotado'
                : 'Sin precio en línea'}
            </Button>
          ) : singleBaseLine ? (
            <div className="flex items-center justify-between w-full gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-subtle/60 p-0.5">
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={isPreview}
                  aria-label={`Disminuir ${product.name}`}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-ink hover:bg-surface transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-xs font-bold tabular-nums text-ink">
                  {singleBaseLine.quantity}
                </span>
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={
                    isPreview ||
                    (typeof product.stock === 'number' &&
                      singleBaseLine.quantity >= product.stock)
                  }
                  aria-label={`Aumentar ${product.name}`}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-ink hover:bg-surface disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCartOpen(true)}
                disabled={isPreview}
                className="rounded-xl text-xs"
              >
                Ver carrito
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between w-full gap-2">
              {hasVariants ? (
                <Badge variant="neutral" className="gap-1">
                  <SlidersHorizontal className="w-3 h-3" />
                  Opciones
                </Badge>
              ) : (
                <span className="text-[11px] text-ink-subtle">Entrega / recolección</span>
              )}
              <Button
                variant={justAdded ? 'primary' : 'brand'}
                size="sm"
                disabled={isPreview}
                onClick={handleAddClick}
                leftIcon={
                  justAdded ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )
                }
                className={cn(
                  'rounded-xl px-4 transition-transform active:scale-95',
                  hasVariants && !totalInCart && 'ml-auto'
                )}
              >
                {justAdded ? 'Agregado' : hasVariants && totalInCart > 0 ? 'Agregar otra' : 'Agregar'}
              </Button>
            </div>
          )}
        </div>
      </article>

      {hasVariants && isVariantOpen && (
        <ProductVariantModal
          key={`${business.id}-${product.id}`}
          open={isVariantOpen}
          onClose={() => setIsVariantOpen(false)}
          business={business}
          product={product}
        />
      )}
    </>
  );
}
