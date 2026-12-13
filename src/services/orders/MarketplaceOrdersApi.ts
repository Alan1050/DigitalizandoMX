import { apiRequest } from '../api/client';
import type { CartItem, CustomerContactInfo, PersistedMarketplaceOrder } from '../../types';

type Envelope<T> = { data: T; duplicate?: boolean };

export async function createMarketplaceOrders(input: { items: Pick<CartItem, 'productId' | 'quantity' | 'selectedVariants'>[]; contact: CustomerContactInfo; idempotencyKey: string }) {
  return apiRequest<Envelope<PersistedMarketplaceOrder[]>>('/api/orders', {
    method: 'POST',
    headers: { 'Idempotency-Key': input.idempotencyKey },
    body: JSON.stringify({ items: input.items, contact: input.contact }),
  });
}

export async function listCustomerOrders() {
  const response = await apiRequest<Envelope<PersistedMarketplaceOrder[]>>('/api/orders?limit=100');
  return response.data;
}

export async function getCustomerOrder(orderId: string) {
  const response = await apiRequest<Envelope<PersistedMarketplaceOrder>>(`/api/orders/${encodeURIComponent(orderId)}`);
  return response.data;
}

export async function cancelCustomerOrder(orderId: string) {
  const response = await apiRequest<Envelope<PersistedMarketplaceOrder>>(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: 'POST', body: JSON.stringify({ action: 'cancel' }),
  });
  return response.data;
}

export async function listBusinessOrders(businessId: string) {
  const response = await apiRequest<Envelope<PersistedMarketplaceOrder[]>>(`/api/businesses/${encodeURIComponent(businessId)}/orders?limit=100`);
  return response.data;
}

export async function updateBusinessOrder(businessId: string, orderId: string, orderStatus: PersistedMarketplaceOrder['orderStatus']) {
  const response = await apiRequest<Envelope<PersistedMarketplaceOrder>>(`/api/businesses/${encodeURIComponent(businessId)}/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH', body: JSON.stringify({ orderStatus }),
  });
  return response.data;
}
