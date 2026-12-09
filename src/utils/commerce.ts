import type {
  BusinessCartGroup,
  BusinessProductItem,
  CartItem,
  DirectoryBusiness,
  MarketplaceOrderStatus,
  PaymentTransactionStatus,
  PaymentUIState,
  SelectedVariantOption,
  ValidatedCartItem,
} from '../types';

/**
 * Parse a display MXN price string (e.g. "$245 MXN", "$1,250.50 MXN") into a strict finite number.
 * Returns null for ranges ("Desde $900"), quotes ("Cotización"), or invalid/non-positive values.
 */
export function parseProductMXNPrice(priceText?: string): number | null {
  if (!priceText) return null;
  const trimmed = priceText.trim();
  if (!trimmed) return null;
  if (/(desde|cotiz|consultar|aprox|según|a partir)/i.test(trimmed)) {
    return null;
  }
  const match = trimmed.match(/\$?\s*([\d,]+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const normalized = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(normalized) || normalized <= 0) return null;
  return Math.round(normalized * 100) / 100;
}

export function resolveProductBasePrice(product: BusinessProductItem): number | null {
  if (typeof product.unitPrice === 'number') {
    return Number.isFinite(product.unitPrice) && product.unitPrice > 0
      ? Math.round(product.unitPrice * 100) / 100
      : null;
  }
  return parseProductMXNPrice(product.price);
}

export function resolveProductUnitPrice(
  product: BusinessProductItem,
  selectedVariants: SelectedVariantOption[] = []
): number | null {
  const base = resolveProductBasePrice(product);
  if (base === null) return null;

  let deltaSum = 0;
  if (product.variants && product.variants.length > 0) {
    for (const sel of selectedVariants) {
      const group = product.variants.find((g) => g.id === sel.groupId);
      const option = group?.options.find((o) => o.id === sel.optionId);
      if (!group || !option) {
        return null;
      }
      deltaSum += option.priceDelta ?? 0;
    }
  }

  const finalPrice = Math.round((base + deltaSum) * 100) / 100;
  return Number.isFinite(finalPrice) && finalPrice > 0 ? finalPrice : null;
}

export function isProductPurchasable(product: BusinessProductItem): {
  purchasable: boolean;
  reason?: string;
} {
  if (product.available === false) {
    return { purchasable: false, reason: 'Sin disponibilidad en este momento' };
  }
  if (typeof product.stock === 'number' && product.stock <= 0) {
    return { purchasable: false, reason: 'Inventario agotado' };
  }
  if (resolveProductBasePrice(product) === null) {
    return { purchasable: false, reason: 'Precio no disponible para compra directa' };
  }
  return { purchasable: true };
}

export function buildCartLineKey(
  businessId: string,
  productId: string,
  selectedVariants: SelectedVariantOption[] = []
): string {
  const variantSig = [...selectedVariants]
    .sort((a, b) => a.groupId.localeCompare(b.groupId))
    .map((v) => `${v.groupId}:${v.optionId}`)
    .join('|');
  return `${businessId}::${productId}::${variantSig || 'base'}`;
}

export function validateAndGroupCart(
  cartItems: CartItem[],
  businesses: DirectoryBusiness[]
): BusinessCartGroup[] {
  const groupsMap = new Map<string, BusinessCartGroup>();

  for (const item of cartItems) {
    const biz = businesses.find((b) => b.id === item.businessId);
    const prod = biz?.products.find((p) => p.id === item.productId);

    let available: boolean;
    let unavailableReason: string | undefined;
    let currentUnitPrice: number | null = null;
    let maxAllowedQuantity: number | undefined;

    if (!biz || !prod) {
      available = false;
      unavailableReason = 'El producto ya no se encuentra en el catálogo.';
    } else {
      const status = isProductPurchasable(prod);
      available = status.purchasable;
      unavailableReason = status.reason;
      currentUnitPrice = resolveProductUnitPrice(prod, item.selectedVariants);
      if (available && currentUnitPrice === null) {
        available = false;
        unavailableReason = 'Opciones o precio sin vigencia.';
      }
      if (typeof prod.stock === 'number') {
        maxAllowedQuantity = prod.stock;
      }
    }

    const effectiveUnitPrice = currentUnitPrice ?? item.unitPrice;
    const priceChanged =
      currentUnitPrice !== null && Math.abs(currentUnitPrice - item.unitPrice) >= 0.01;
    const exceedsStock =
      typeof maxAllowedQuantity === 'number' && item.quantity > maxAllowedQuantity;
    const lineSubtotal = Math.round(effectiveUnitPrice * item.quantity * 100) / 100;

    const validated: ValidatedCartItem = {
      ...item,
      available,
      unavailableReason,
      currentUnitPrice,
      priceChanged,
      effectiveUnitPrice,
      lineSubtotal,
      exceedsStock,
      maxAllowedQuantity,
    };

    const existing = groupsMap.get(item.businessId);
    if (!existing) {
      groupsMap.set(item.businessId, {
        businessId: item.businessId,
        businessName: biz?.name ?? item.businessName,
        businessCity: biz?.city ?? item.businessCity,
        items: [validated],
        totalUnits: item.quantity,
        subtotal: lineSubtotal,
        additionalCosts: 0,
        total: lineSubtotal,
        hasUnavailableItems: !available,
        hasPriceChanges: priceChanged,
        hasStockIssues: exceedsStock,
      });
    } else {
      existing.items.push(validated);
      existing.totalUnits += item.quantity;
      existing.subtotal = Math.round((existing.subtotal + lineSubtotal) * 100) / 100;
      existing.total = Math.round((existing.subtotal + existing.additionalCosts) * 100) / 100;
      existing.hasUnavailableItems = existing.hasUnavailableItems || !available;
      existing.hasPriceChanges = existing.hasPriceChanges || priceChanged;
      existing.hasStockIssues = existing.hasStockIssues || exceedsStock;
    }
  }

  return Array.from(groupsMap.values());
}

export const PAYMENT_UI_STATE_META: Record<
  PaymentUIState,
  {
    label: string;
    badgeVariant: 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger';
    description: string;
  }
> = {
  not_enabled: {
    label: 'Pago no habilitado',
    badgeVariant: 'warning',
    description:
      'El servicio de cobros con Pey aún no cuenta con credenciales activas en este entorno.',
  },
  preparing: {
    label: 'Preparando cobro',
    badgeVariant: 'info',
    description: 'Preparando solicitud de cobro segura con el proveedor Pey.',
  },
  awaiting_payment: {
    label: 'Esperando pago',
    badgeVariant: 'info',
    description: 'Solicitud emitida por Pey en espera de confirmación oficial.',
  },
  confirmed: {
    label: 'Pago confirmado',
    badgeVariant: 'success',
    description: 'Transacción confirmada de forma oficial por la pasarela Pey en el servidor.',
  },
  rejected: {
    label: 'Pago rechazado',
    badgeVariant: 'danger',
    description: 'El cobro fue rechazado por el método de pago o el proveedor.',
  },
  cancelled: {
    label: 'Pago cancelado',
    badgeVariant: 'neutral',
    description: 'La solicitud de cobro fue cancelada antes de confirmarse.',
  },
  expired: {
    label: 'Solicitud expirada',
    badgeVariant: 'warning',
    description: 'La vigencia de la solicitud de cobro con Pey ha concluido.',
  },
  provider_error: {
    label: 'Error de conexión con el proveedor',
    badgeVariant: 'danger',
    description: 'No fue posible establecer comunicación con el proveedor de pagos Pey.',
  },
};

export const PAYMENT_STATUS_META = PAYMENT_UI_STATE_META;

export const TRANSACTION_STATUS_LABELS: Record<PaymentTransactionStatus, string> = {
  pending: 'Pendiente',
  processing: 'En proceso',
  paid: 'Pagado',
  failed: 'Fallido',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

export const ORDER_STATUS_LABELS: Record<MarketplaceOrderStatus, string> = {
  pending_payment: 'Pendiente de pago',
  awaiting_confirmation: 'Esperando confirmación',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
  expired: 'Expirado',
};

export function isPaymentCancellable(status: PaymentTransactionStatus): boolean {
  return status === 'pending' || status === 'processing';
}
