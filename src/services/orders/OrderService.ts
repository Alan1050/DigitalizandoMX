import type {
  CartItem,
  CustomerContactInfo,
  DirectoryBusiness,
  MarketplaceOrder,
  MarketplaceOrderStatus,
  OrderLineItem,
  PaymentContext,
  PaymentTransactionStatus,
} from '../../types';
import {
  isPaymentCancellable,
  isProductPurchasable,
  resolveProductUnitPrice,
} from '../../utils/commerce';
import { defaultPaymentService } from '../payments/PaymentService';

const ORDERS_STORAGE_KEY = 'digitalizandomx-orders-v2';

export class OrderValidationError extends Error {
  readonly code:
    | 'EMPTY_ITEMS'
    | 'BUSINESS_NOT_FOUND'
    | 'UNAVAILABLE_PRODUCT'
    | 'INSUFFICIENT_STOCK'
    | 'PRICE_MISMATCH'
    | 'INVALID_CONTACT';
  readonly outdatedItems?: {
    productId: string;
    productName: string;
    cartUnitPrice: number;
    catalogUnitPrice: number;
  }[];

  constructor(
    code: OrderValidationError['code'],
    message: string,
    outdatedItems?: OrderValidationError['outdatedItems']
  ) {
    super(message);
    this.code = code;
    this.outdatedItems = outdatedItems;
  }
}

export function loadPersistedOrders(): MarketplaceOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarketplaceOrder[]) : [];
  } catch {
    return [];
  }
}

export function persistOrders(orders: MarketplaceOrder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // Ignore storage quota limitations cleanly
  }
}

export function mapPaymentToOrderStatus(
  paymentStatus: PaymentTransactionStatus
): MarketplaceOrderStatus {
  switch (paymentStatus) {
    case 'paid':
      return 'confirmed';
    case 'cancelled':
    case 'failed':
      return 'cancelled';
    case 'expired':
      return 'expired';
    case 'processing':
      return 'awaiting_confirmation';
    default:
      return 'pending_payment';
  }
}

export function validateAuthoritativeOrderInput(
  businessId: string,
  cartItems: CartItem[],
  businesses: DirectoryBusiness[],
  contact: CustomerContactInfo
): {
  business: DirectoryBusiness;
  orderItems: OrderLineItem[];
  subtotal: number;
  additionalCosts: number;
  total: number;
} {
  if (!cartItems || cartItems.length === 0) {
    throw new OrderValidationError(
      'EMPTY_ITEMS',
      'No hay productos para confirmar en este pedido.'
    );
  }

  const business = businesses.find((b) => b.id === businessId);
  if (!business) {
    throw new OrderValidationError(
      'BUSINESS_NOT_FOUND',
      'El establecimiento ya no está disponible en el directorio.'
    );
  }

  if (!contact.fullName.trim() || !contact.phone.trim() || !contact.email.trim()) {
    throw new OrderValidationError(
      'INVALID_CONTACT',
      'Completa nombre, teléfono y correo electrónico de contacto.'
    );
  }

  if (contact.deliveryMethod === 'local_delivery' && !contact.address?.trim()) {
    throw new OrderValidationError(
      'INVALID_CONTACT',
      'Ingresa la dirección para entrega local.'
    );
  }

  const outdatedItems: NonNullable<OrderValidationError['outdatedItems']> = [];
  const orderItems: OrderLineItem[] = [];
  let subtotal = 0;

  for (const line of cartItems) {
    if (line.businessId !== businessId) {
      throw new OrderValidationError(
        'UNAVAILABLE_PRODUCT',
        'Cada pedido debe incluir productos de un solo establecimiento.'
      );
    }

    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new OrderValidationError(
        'INSUFFICIENT_STOCK',
        `Cantidad inválida para ${line.productName}.`
      );
    }

    const catalogProduct = business.products.find((p) => p.id === line.productId);
    if (!catalogProduct) {
      throw new OrderValidationError(
        'UNAVAILABLE_PRODUCT',
        `${line.productName} ya no está disponible en ${business.name}.`
      );
    }

    const status = isProductPurchasable(catalogProduct);
    if (!status.purchasable) {
      throw new OrderValidationError(
        'UNAVAILABLE_PRODUCT',
        `${catalogProduct.name}: ${status.reason ?? 'No disponible'}.`
      );
    }

    if (
      typeof catalogProduct.stock === 'number' &&
      line.quantity > catalogProduct.stock
    ) {
      throw new OrderValidationError(
        'INSUFFICIENT_STOCK',
        `Solo hay ${catalogProduct.stock} unidades disponibles de ${catalogProduct.name}.`
      );
    }

    const authoritativeUnitPrice = resolveProductUnitPrice(
      catalogProduct,
      line.selectedVariants
    );
    if (authoritativeUnitPrice === null) {
      throw new OrderValidationError(
        'UNAVAILABLE_PRODUCT',
        `No fue posible validar el precio de ${catalogProduct.name}.`
      );
    }

    if (Math.abs(authoritativeUnitPrice - line.unitPrice) >= 0.01) {
      outdatedItems.push({
        productId: catalogProduct.id,
        productName: catalogProduct.name,
        cartUnitPrice: line.unitPrice,
        catalogUnitPrice: authoritativeUnitPrice,
      });
    }

    const lineSubtotal = Math.round(authoritativeUnitPrice * line.quantity * 100) / 100;
    subtotal = Math.round((subtotal + lineSubtotal) * 100) / 100;

    orderItems.push({
      productId: catalogProduct.id,
      productName: catalogProduct.name,
      productImage: catalogProduct.image,
      selectedVariants: line.selectedVariants,
      quantity: line.quantity,
      unitPrice: authoritativeUnitPrice,
      subtotal: lineSubtotal,
    });
  }

  if (outdatedItems.length > 0) {
    throw new OrderValidationError(
      'PRICE_MISMATCH',
      'Uno o más precios cambiaron respecto al catálogo vigente. Actualiza el resumen antes de confirmar.',
      outdatedItems
    );
  }

  const additionalCosts = 0;
  const total = Math.round((subtotal + additionalCosts) * 100) / 100;

  return { business, orderItems, subtotal, additionalCosts, total };
}

export async function createOrderWithPeyPreparation(params: {
  businessId: string;
  cartItems: CartItem[];
  businesses: DirectoryBusiness[];
  existingOrders: MarketplaceOrder[];
  contact: CustomerContactInfo;
  idempotencyKey: string;
  context?: PaymentContext;
}): Promise<{ order: MarketplaceOrder; isDuplicate: boolean }> {
  const existing = params.existingOrders.find(
    (o) => o.idempotencyKey === params.idempotencyKey
  );
  if (existing) {
    return { order: existing, isDuplicate: true };
  }

  const { business, orderItems, subtotal, additionalCosts, total } =
    validateAuthoritativeOrderInput(
      params.businessId,
      params.cartItems,
      params.businesses,
      params.contact
    );

  const paymentContext: PaymentContext = params.context ?? 'web_checkout';
  const flow = defaultPaymentService.resolveFlow(paymentContext);

  const now = new Date();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const orderId = `ORD-${now.getTime()}-${suffix}`;
  const orderNumber = `DMX-${String(params.existingOrders.length + 101).padStart(4, '0')}-${suffix}`;

  const paymentDetails = await defaultPaymentService.initiatePayment({
    context: paymentContext,
    referenceId: orderId,
    referenceNumber: orderNumber,
    businessId: business.id,
    businessName: business.name,
    amount: total,
    idempotencyKey: params.idempotencyKey,
    customerEmail: params.contact.email.trim(),
  });

  const finalOrder: MarketplaceOrder = {
    id: orderId,
    orderNumber,
    idempotencyKey: params.idempotencyKey,
    businessId: business.id,
    businessName: business.name,
    businessCity: business.city,
    items: orderItems,
    subtotal,
    additionalCosts,
    total,
    currency: 'MXN',
    contact: {
      ...params.contact,
      fullName: params.contact.fullName.trim(),
      phone: params.contact.phone.trim(),
      email: params.contact.email.trim(),
      address: params.contact.address?.trim() || undefined,
      notes: params.contact.notes?.trim() || undefined,
    },
    createdAt: now.toISOString(),
    paymentProvider: 'pey',
    paymentFlow: flow,
    paymentDetails,
    paymentStatus: paymentDetails.status,
    paymentReference: paymentDetails.paymentReference,
    orderStatus: mapPaymentToOrderStatus(paymentDetails.status),
  };

  return { order: finalOrder, isDuplicate: false };
}

export async function refreshOrderPayment(
  order: MarketplaceOrder
): Promise<MarketplaceOrder> {
  const paymentDetails = await defaultPaymentService.refreshPaymentStatus({
    referenceId: order.id,
    flow: order.paymentFlow,
    externalReference: order.paymentDetails.externalReference ?? order.paymentReference,
    fallbackSnapshot: order.paymentDetails,
  });

  return {
    ...order,
    paymentDetails,
    paymentStatus: paymentDetails.status,
    paymentReference: paymentDetails.paymentReference ?? order.paymentReference,
    orderStatus: mapPaymentToOrderStatus(paymentDetails.status),
  };
}

export async function cancelOrderAndPayment(
  order: MarketplaceOrder
): Promise<MarketplaceOrder> {
  if (!isPaymentCancellable(order.paymentStatus)) {
    throw new Error('Este pedido ya no admite cancelación.');
  }

  const paymentDetails = await defaultPaymentService.cancelPayment({
    referenceId: order.id,
    flow: order.paymentFlow,
    currentStatus: order.paymentStatus,
    externalReference: order.paymentDetails.externalReference ?? order.paymentReference,
    fallbackSnapshot: order.paymentDetails,
  });

  return {
    ...order,
    paymentDetails,
    paymentStatus: paymentDetails.status,
    orderStatus: mapPaymentToOrderStatus(paymentDetails.status),
  };
}
