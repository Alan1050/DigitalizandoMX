import { apiRequest } from '../api/client';

export type PosPaymentMethod = 'cash' | 'external_terminal';
export interface PosSaleItem {
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  lineDiscount: number;
  lineTotal: number;
}
export interface PosSale {
  saleId: string;
  folio: string;
  businessId: string;
  createdBy: string;
  createdAt: string;
  status: 'completed' | 'cancelled' | 'refunded' | 'pending_payment';
  paymentMethod: PosPaymentMethod | 'pey_qr';
  paymentStatus: 'paid' | 'pending' | 'cancelled' | 'refunded';
  items: PosSaleItem[];
  subtotal: number;
  discountPercent: number;
  discount: number;
  tax: number;
  taxRate: number;
  total: number;
  currency: 'MXN';
  /** Original payment facts stay unchanged; these are a separate commercial ledger. */
  commercialReversalStatus?: 'cancelled' | 'returned';
  inventoryRestocked?: boolean;
  refundStatus?: 'not_requested' | 'requested' | 'evidence_submitted' | 'confirmed';
  refundAmountMinor?: number;
  refundEvidenceSubmittedAt?: string;
  reversalReason?: string;
  refundMethod?: PosPaymentMethod;
}
interface Envelope<T> { data: T; duplicate?: boolean }

export async function createPosSale(businessId: string, idempotencyKey: string, data: { items: { productId: string; quantity: number }[]; discountPercent: number; paymentMethod: PosPaymentMethod }) {
  return apiRequest<Envelope<PosSale>>(`/api/businesses/${encodeURIComponent(businessId)}/pos/sales`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(data),
  });
}

export async function listPosSales(businessId: string, filters: { startDate?: string; endDate?: string; limit?: number } = {}) {
  const params = new URLSearchParams();
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.limit) params.set('limit', String(filters.limit));
  const suffix = params.size ? `?${params.toString()}` : '';
  return apiRequest<Envelope<PosSale[]>>(`/api/businesses/${encodeURIComponent(businessId)}/pos/sales${suffix}`);
}

export async function getPosSale(businessId: string, saleId: string) {
  return apiRequest<Envelope<PosSale & { events?: Record<string, unknown>[] }>>(`/api/businesses/${encodeURIComponent(businessId)}/pos/sales/${encodeURIComponent(saleId)}`);
}

export async function reversePosSale(businessId: string, saleId: string, action: 'cancel' | 'refund', reason: string, refundMethod?: PosPaymentMethod) {
  return apiRequest<Envelope<PosSale>>(`/api/businesses/${encodeURIComponent(businessId)}/pos/sales/${encodeURIComponent(saleId)}/${action}`, {
    method: 'POST',
    body: JSON.stringify({ reason, ...(refundMethod ? { refundMethod } : {}) }),
  });
}

export async function submitPosRefundEvidence(businessId: string, saleId: string, amount: number, externalReference: string) {
  return apiRequest<Envelope<PosSale>>(`/api/businesses/${encodeURIComponent(businessId)}/pos/sales/${encodeURIComponent(saleId)}/refund-evidence`, {
    method: 'POST', body: JSON.stringify({ amount, externalReference }),
  });
}
