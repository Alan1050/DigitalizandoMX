export interface RequestedSaleLine { productId: string; quantity: number }
export interface PricedSaleLine extends RequestedSaleLine {
  sku: string;
  name: string;
  unitPrice: number;
  lineSubtotal: number;
  lineDiscount: number;
  lineTotal: number;
}
export type PosPaymentMethod = 'cash' | 'external_terminal';

export function normalizeSaleLines(value: unknown): RequestedSaleLine[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) throw new PosError(400, 'INVALID_ITEMS', 'La venta debe incluir de 1 a 50 productos.');
  const quantities = new Map<string, number>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') throw new PosError(400, 'INVALID_ITEM', 'Uno de los productos no es válido.');
    const line = entry as Record<string, unknown>;
    if (typeof line.productId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/.test(line.productId)) throw new PosError(400, 'INVALID_PRODUCT_ID', 'El identificador de producto no es válido.');
    if (!Number.isInteger(line.quantity) || Number(line.quantity) < 1 || Number(line.quantity) > 1000) throw new PosError(400, 'INVALID_QUANTITY', 'La cantidad debe ser un entero entre 1 y 1000.');
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + Number(line.quantity));
  }
  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}

export function calculateSale(lines: Omit<PricedSaleLine, 'lineSubtotal' | 'lineDiscount' | 'lineTotal'>[], discountPercent: unknown) {
  if (![0, 5, 10, 15].includes(Number(discountPercent))) throw new PosError(400, 'INVALID_DISCOUNT', 'El descuento debe ser 0, 5, 10 o 15 por ciento.');
  const rate = Number(discountPercent);
  const items = lines.map((line) => {
    const cents = Math.round(line.unitPrice * 100);
    const lineSubtotalCents = cents * line.quantity;
    const lineDiscountCents = Math.round(lineSubtotalCents * rate / 100);
    return {
      ...line,
      unitPrice: cents / 100,
      lineSubtotal: lineSubtotalCents / 100,
      lineDiscount: lineDiscountCents / 100,
      lineTotal: (lineSubtotalCents - lineDiscountCents) / 100,
    };
  });
  const subtotalCents = items.reduce((sum, item) => sum + Math.round(item.lineSubtotal * 100), 0);
  const discountCents = items.reduce((sum, item) => sum + Math.round(item.lineDiscount * 100), 0);
  const totalCents = subtotalCents - discountCents;
  // POS prices are currently tax-inclusive at the existing 16% calculation.
  const taxCents = totalCents - Math.round(totalCents / 1.16);
  return {
    items,
    subtotal: subtotalCents / 100,
    discount: discountCents / 100,
    tax: taxCents / 100,
    taxRate: 0.16,
    total: totalCents / 100,
    discountPercent: rate,
    currency: 'MXN' as const,
  };
}

export class PosError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

export function normalizePaymentMethod(value: unknown): PosPaymentMethod {
  if (value === 'cash' || value === 'external_terminal') return value;
  throw new PosError(400, 'INVALID_PAYMENT_METHOD', 'El método de pago debe ser efectivo o terminal externa.');
}
