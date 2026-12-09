import React from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  X,
  ShoppingCart,
  Minus,
  Plus,
  Trash2,
  Store,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { Alert, Badge, Button, EmptyState, MediaImage, useToast } from '../ui';
import { useApp } from '../../store/AppContext';
import { formatMXN } from '../../utils/format';
import { PAYMENT_UI_STATE_META } from '../../utils/commerce';

export function CartDrawer() {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const { showToast } = useToast();
  const {
    isCartOpen,
    setIsCartOpen,
    cartGroups,
    cartTotalItems,
    cartTotalAmount,
    orders,
    updateCartQuantity,
    removeFromCart,
    syncCartPricesForBusiness,
    clearBusinessCart,
  } = useApp();

  const closeBtnRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isCartOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(() => closeBtnRef.current?.focus({ preventScroll: true }));

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsCartOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isCartOpen, setIsCartOpen]);

  if (typeof document === 'undefined') return null;

  const backdropVariants = {
    hidden: { opacity: 0, pointerEvents: 'none' as const },
    visible: {
      opacity: 1,
      pointerEvents: 'auto' as const,
      transition: { duration: shouldReduceMotion ? 0.08 : 0.22 },
    },
    exit: {
      opacity: 0,
      pointerEvents: 'none' as const,
      transition: { duration: shouldReduceMotion ? 0.08 : 0.16 },
    },
  };

  const panelVariants = shouldReduceMotion
    ? {
        hidden: { opacity: 0, pointerEvents: 'none' as const },
        visible: { opacity: 1, pointerEvents: 'auto' as const, transition: { duration: 0.08 } },
        exit: { opacity: 0, pointerEvents: 'none' as const, transition: { duration: 0.08 } },
      }
    : {
        hidden: { x: '100%', opacity: 0.8, pointerEvents: 'none' as const },
        visible: {
          x: 0,
          opacity: 1,
          pointerEvents: 'auto' as const,
          transition: { duration: 0.26, ease: [0.16, 1, 0.3, 1] as const },
        },
        exit: {
          x: '100%',
          opacity: 0.75,
          pointerEvents: 'none' as const,
          transition: { duration: 0.2, ease: [0.4, 0, 1, 1] as const },
        },
      };

  const handleCheckoutBusiness = (businessId: string) => {
    setIsCartOpen(false);
    navigate(`/checkout?negocio=${encodeURIComponent(businessId)}`);
  };

  return createPortal(
    <AnimatePresence>
      {isCartOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <motion.div
            aria-hidden="true"
            initial="hidden"
            animate="visible"
            exit="exit"
            variants={backdropVariants}
            onClick={() => setIsCartOpen(false)}
            className="fixed inset-0 bg-[#060919]/55 backdrop-blur-[2px]"
          />

          <motion.aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Carrito de compras"
            initial="hidden"
            animate="visible"
            exit="exit"
            variants={panelVariants}
            className="fixed inset-y-0 right-0 w-full max-w-[440px] bg-surface border-l border-border shadow-2xl flex flex-col will-change-[transform,opacity]"
          >
            <div className="h-[3px] w-full bg-brand-gradient shrink-0" aria-hidden="true" />

            {/* Header */}
            <div className="px-5 h-[69px] border-b border-border/80 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-ink truncate">
                    Tu carrito ({cartTotalItems})
                  </h2>
                  <p className="text-[11px] text-ink-muted truncate">
                    {cartGroups.length === 0
                      ? 'Sin productos agregados'
                      : `${cartGroups.length} ${
                          cartGroups.length === 1 ? 'establecimiento' : 'establecimientos'
                        }`}
                  </p>
                </div>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setIsCartOpen(false)}
                aria-label="Cerrar carrito"
                className="w-10 h-10 rounded-xl inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
              {cartGroups.length === 0 ? (
                <div className="py-12">
                  <EmptyState
                    icon={<ShoppingCart className="w-6 h-6" />}
                    title="Tu carrito está vacío"
                    description="Agrega productos desde el Directorio o dentro del perfil de cada establecimiento."
                    action={
                      <Button
                        variant="brand"
                        onClick={() => {
                          setIsCartOpen(false);
                          navigate('/');
                        }}
                      >
                        Explorar productos
                      </Button>
                    }
                  />
                </div>
              ) : (
                <>
                  {cartGroups.length > 1 && (
                    <Alert variant="info" title="Pedidos separados por establecimiento">
                      En DigitalizandoMX cada negocio gestiona su propio pedido y cobro mediante enlace de Pey. Puedes completar cada orden de forma independiente sin perder los demás artículos.
                    </Alert>
                  )}

                  {cartGroups.map((group) => {
                    const blockedByIssue = group.hasUnavailableItems || group.hasStockIssues;
                    return (
                      <section
                        key={group.businessId}
                        className="rounded-2xl border border-border bg-surface-subtle/35 overflow-hidden"
                      >
                        {/* Business Group Header */}
                        <div className="px-4 py-3 bg-surface-subtle/70 border-b border-border/70 flex items-center justify-between gap-2">
                          <Link
                            to={`/negocio/${group.businessId}`}
                            onClick={() => setIsCartOpen(false)}
                            className="inline-flex items-center gap-2 min-w-0 hover:text-brand transition-colors"
                          >
                            <Store className="w-4 h-4 text-brand shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-ink truncate">
                                {group.businessName}
                              </div>
                              <div className="text-[11px] text-ink-muted truncate">
                                {group.businessCity} · {group.totalUnits}{' '}
                                {group.totalUnits === 1 ? 'artículo' : 'artículos'}
                              </div>
                            </div>
                          </Link>
                          <button
                            type="button"
                            onClick={() => clearBusinessCart(group.businessId)}
                            className="text-[11px] font-medium text-ink-muted hover:text-danger transition-colors cursor-pointer shrink-0"
                          >
                            Vaciar
                          </button>
                        </div>

                        {/* Notices inside business group */}
                        {(group.hasUnavailableItems || group.hasPriceChanges || group.hasStockIssues) && (
                          <div className="px-4 pt-3 space-y-2">
                            {group.hasPriceChanges && (
                              <div className="rounded-xl border border-warning/40 bg-warning-soft/60 px-3 py-2 text-xs text-ink flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
                                  <span>Precio actualizado en catálogo</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => syncCartPricesForBusiness(group.businessId)}
                                  className="inline-flex items-center gap-1 font-semibold text-brand hover:underline cursor-pointer shrink-0"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  Sincronizar
                                </button>
                              </div>
                            )}

                            {(group.hasUnavailableItems || group.hasStockIssues) && (
                              <div className="rounded-xl border border-danger/40 bg-danger-soft/70 px-3 py-2 text-xs text-danger">
                                Ajusta o retira los productos marcados antes de continuar con este pedido.
                              </div>
                            )}
                          </div>
                        )}

                        {/* Lines */}
                        <div className="divide-y divide-border/60 px-4">
                          {group.items.map((item) => (
                            <div key={item.lineKey} className="py-3.5 flex gap-3">
                              <div className="w-16 h-16 rounded-xl bg-surface-subtle border border-border/60 overflow-hidden shrink-0">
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

                              <div className="flex-1 min-w-0 space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-ink line-clamp-2">
                                      {item.productName}
                                    </div>
                                    {item.selectedVariants.length > 0 && (
                                      <div className="text-[11px] text-ink-muted truncate mt-0.5">
                                        {item.selectedVariants
                                          .map((v) => v.optionLabel)
                                          .join(' · ')}
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => removeFromCart(item.lineKey)}
                                    aria-label={`Eliminar ${item.productName}`}
                                    className="text-ink-subtle hover:text-danger transition-colors cursor-pointer p-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="text-ink-muted tabular-nums">
                                    {formatMXN(item.effectiveUnitPrice)} c/u
                                    {item.priceChanged && (
                                      <span className="line-through text-ink-subtle ml-1.5">
                                        {formatMXN(item.unitPrice)}
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-bold text-ink tabular-nums">
                                    {formatMXN(item.lineSubtotal)}
                                  </span>
                                </div>

                                {!item.available && (
                                  <div className="text-[11px] font-medium text-danger">
                                    {item.unavailableReason || 'Sin disponibilidad'}
                                  </div>
                                )}

                                {item.exceedsStock && typeof item.maxAllowedQuantity === 'number' && (
                                  <div className="text-[11px] font-medium text-danger">
                                    Máximo disponible: {item.maxAllowedQuantity} unidades
                                  </div>
                                )}

                                {/* Quantity Stepper */}
                                <div className="flex items-center justify-between pt-0.5">
                                  <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface p-0.5">
                                    <button
                                      type="button"
                                      disabled={item.quantity <= 1}
                                      onClick={() =>
                                        updateCartQuantity(item.lineKey, item.quantity - 1)
                                      }
                                      aria-label={`Disminuir cantidad de ${item.productName}`}
                                      className="w-6 h-6 rounded inline-flex items-center justify-center text-ink hover:bg-surface-subtle disabled:opacity-40 cursor-pointer"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="w-6 text-center text-xs font-semibold tabular-nums">
                                      {item.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={
                                        !item.available ||
                                        (typeof item.maxAllowedQuantity === 'number' &&
                                          item.quantity >= item.maxAllowedQuantity)
                                      }
                                      onClick={() => {
                                        const res = updateCartQuantity(
                                          item.lineKey,
                                          item.quantity + 1
                                        );
                                        if (!res.ok) {
                                          showToast({
                                            variant: 'warning',
                                            title: 'Límite de stock',
                                            description: res.error ?? 'Sin existencias adicionales.',
                                          });
                                        }
                                      }}
                                      aria-label={`Aumentar cantidad de ${item.productName}`}
                                      className="w-6 h-6 rounded inline-flex items-center justify-center text-ink hover:bg-surface-subtle disabled:opacity-40 cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>

                                  {typeof item.maxAllowedQuantity === 'number' && (
                                    <span className="text-[10px] text-ink-subtle tabular-nums">
                                      Stock: {item.maxAllowedQuantity}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Group Subtotal, Fees & Per-Business Checkout Action */}
                        <div className="p-4 bg-surface border-t border-border/70 space-y-3">
                          <div className="space-y-1 text-xs">
                            <div className="flex justify-between text-ink-muted">
                              <span>Subtotal</span>
                              <span className="tabular-nums">{formatMXN(group.subtotal)}</span>
                            </div>
                            <div className="flex justify-between text-ink-muted">
                              <span>Costos adicionales</span>
                              <span className="tabular-nums">
                                {group.additionalCosts > 0
                                  ? formatMXN(group.additionalCosts)
                                  : '$0.00 MXN'}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm font-bold text-ink pt-1 border-t border-border/50">
                              <span>Total a pagar</span>
                              <span className="text-brand tabular-nums">
                                {formatMXN(group.total)}
                              </span>
                            </div>
                          </div>

                          <Button
                            variant="brand"
                            className="w-full h-11 rounded-xl"
                            disabled={blockedByIssue}
                            rightIcon={<ArrowRight className="w-4 h-4" />}
                            onClick={() => handleCheckoutBusiness(group.businessId)}
                          >
                            Continuar con la compra
                          </Button>
                        </div>
                      </section>
                    );
                  })}
                </>
              )}

              {orders.length > 0 && (
                <section className="pt-4 border-t border-border/70 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-ink">
                    <span>Pedidos recientes ({orders.length})</span>
                    <Link
                      to="/app/orders"
                      onClick={() => setIsCartOpen(false)}
                      className="text-[11px] font-medium text-brand hover:underline"
                    >
                      Ver todos
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {orders.slice(0, 3).map((ord) => {
                      const meta = PAYMENT_UI_STATE_META[ord.paymentDetails.uiState];
                      return (
                        <Link
                          key={ord.id}
                          to={`/pedido/${ord.id}`}
                          onClick={() => setIsCartOpen(false)}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-border/70 bg-surface hover:border-border-strong transition-colors text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-ink truncate">
                              {ord.orderNumber} · {ord.businessName}
                            </div>
                            <div className="text-[11px] text-ink-muted tabular-nums">
                              {formatMXN(ord.total)}
                            </div>
                          </div>
                          <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Footer Total Across Cart */}
            {cartGroups.length > 0 && (
              <div className="px-5 py-4 border-t border-border bg-surface-subtle/40 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <div className="text-[11px] text-ink-muted">
                    Total general en carrito ({cartTotalItems}{' '}
                    {cartTotalItems === 1 ? 'artículo' : 'artículos'})
                  </div>
                  <div className="font-display text-base font-bold text-ink tabular-nums">
                    {formatMXN(cartTotalAmount)}
                  </div>
                </div>
                <Badge variant="neutral">Enlace de pago Pey</Badge>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
