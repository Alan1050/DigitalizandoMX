import type { AuthClaims, Env } from '../types.ts';
import { FirestoreAdmin, FirestoreAdminError, type FirestoreRecord } from '../services/firestoreAdmin.ts';
import { PosError } from '../services/posDomain.ts';

const ORDERS = 'orders';
const RESERVATIONS = 'inventoryReservations';
const PRODUCTS = 'products';
const BUSINESSES = 'businesses';
const NOTIFICATIONS = 'notifications';
const AUDIT = 'auditLogs';
const RESERVATION_TTL_MS = 15 * 60 * 1000;

type ItemRequest = { productId: string; quantity: number; selectedVariants?: unknown[] };
type Contact = { fullName: string; phone: string; email: string; deliveryMethod: 'pickup' | 'local_delivery'; address?: string; notes?: string };
function json(status: number, body: Record<string, unknown>) { return Response.json(body, { status }); }
function fail(status: number, code: string, message: string) { return json(status, { error: { code, message } }); }
function clean(value: unknown, max: number) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function isId(value: string) { return /^[A-Za-z0-9_-]{1,150}$/.test(value); }
function hashHex(value: string) { return crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)).then((buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('')); }

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 64 * 1024) throw new PosError(413, 'REQUEST_TOO_LARGE', 'La solicitud excede el tamaño permitido.');
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch { throw new PosError(400, 'INVALID_JSON', 'Envía un objeto JSON válido.'); }
}

function validateContact(value: unknown): Contact {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PosError(400, 'INVALID_CONTACT', 'Completa los datos de contacto.');
  const raw = value as Record<string, unknown>;
  if (raw.deliveryMethod !== 'pickup' && raw.deliveryMethod !== 'local_delivery') throw new PosError(400, 'INVALID_CONTACT', 'Selecciona una modalidad de entrega válida.');
  const contact: Contact = {
    fullName: clean(raw.fullName, 120), phone: clean(raw.phone, 40), email: clean(raw.email, 254).toLowerCase(),
    deliveryMethod: raw.deliveryMethod,
    ...(raw.deliveryMethod === 'local_delivery' ? { address: clean(raw.address, 500) } : {}),
    ...(raw.notes ? { notes: clean(raw.notes, 1000) } : {}),
  };
  if (contact.fullName.length < 2 || contact.phone.length < 7 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new PosError(400, 'INVALID_CONTACT', 'Verifica nombre, teléfono y correo electrónico.');
  if (contact.deliveryMethod === 'local_delivery' && !contact.address) throw new PosError(400, 'INVALID_CONTACT', 'Ingresa la dirección de entrega.');
  return contact;
}

function normalizeItems(value: unknown): ItemRequest[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new PosError(400, 'INVALID_ITEMS', 'El pedido debe incluir entre 1 y 100 productos.');
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new PosError(400, 'INVALID_ITEMS', 'Hay un producto inválido en el pedido.');
    const item = entry as Record<string, unknown>;
    const productId = clean(item.productId, 150);
    if (!isId(productId) || !Number.isInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 999) throw new PosError(400, 'INVALID_ITEMS', 'El producto o la cantidad no son válidos.');
    const selectedVariants = Array.isArray(item.selectedVariants) ? item.selectedVariants : [];
    if (selectedVariants.length > 20) throw new PosError(400, 'INVALID_VARIANTS', 'La selección de variantes no es válida.');
    return { productId, quantity: Number(item.quantity), selectedVariants };
  });
}

function authoritativePrice(product: FirestoreRecord, selected: unknown[]) {
  const base = Number(product.unitPrice ?? product.price);
  if (!Number.isFinite(base) || base <= 0 || base > 1_000_000) throw new PosError(409, 'INVALID_CATALOG_PRICE', 'Un producto tiene un precio no válido.');
  const groups = Array.isArray(product.variants) ? product.variants as Record<string, unknown>[] : [];
  const chosen = selected.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PosError(400, 'INVALID_VARIANTS', 'Una variante seleccionada no es válida.');
    const selection = value as Record<string, unknown>;
    const group = groups.find((row) => row.id === selection.groupId);
    const options = Array.isArray(group?.options) ? group.options as Record<string, unknown>[] : [];
    const option = options.find((row) => row.id === selection.optionId);
    if (!group || !option) throw new PosError(409, 'VARIANT_UNAVAILABLE', 'Una variante seleccionada ya no está disponible.');
    return { groupId: String(group.id), groupName: clean(group.name, 100), optionId: String(option.id), optionLabel: clean(option.label, 100), priceDelta: Number(option.priceDelta ?? 0) };
  });
  if (new Set(chosen.map((item) => item.groupId)).size !== chosen.length) throw new PosError(400, 'INVALID_VARIANTS', 'Solo se permite una opción por grupo de variantes.');
  for (const group of groups) {
    if (group.required === true && !chosen.some((item) => item.groupId === group.id)) throw new PosError(409, 'VARIANT_REQUIRED', 'Selecciona las opciones requeridas del producto.');
  }
  const delta = chosen.reduce((sum, item) => sum + item.priceDelta, 0);
  const amount = Math.round((base + delta) * 100);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new PosError(409, 'INVALID_CATALOG_PRICE', 'El precio calculado no es válido.');
  return { unitPriceMinor: amount, variants: chosen };
}

function publicOrder(order: FirestoreRecord) {
  const { idempotencyKeyHash, requestFingerprint, ...visible } = order;
  void idempotencyKeyHash; void requestFingerprint;
  return visible;
}

async function createOrders(request: Request, store: FirestoreAdmin, uid: string, attempt = 0) {
  const retryRequest = request.clone();
  const key = request.headers.get('Idempotency-Key')?.trim() ?? '';
  if (key.length < 12 || key.length > 128) throw new PosError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Envía una clave de idempotencia de 12 a 128 caracteres.');
  const body = await readBody(request);
  const items = normalizeItems(body.items);
  const contact = validateContact(body.contact);
  // The browser may send neither business IDs nor prices/totals. Product ownership
  // determines merchant grouping after authoritative reads from Firestore.
  const canonical = JSON.stringify({ items: [...items].sort((a, b) => `${a.productId}:${JSON.stringify(a.selectedVariants)}`.localeCompare(`${b.productId}:${JSON.stringify(b.selectedVariants)}`)), contact });
  const [keyHash, fingerprint] = await Promise.all([hashHex(`${uid}:${key}`), hashHex(canonical)]);
  const checkoutId = `checkout_${keyHash}`;
  const now = new Date();
  const transaction = await store.beginTransaction();
  try {
    const previous = await store.get(ORDERS, checkoutId, transaction);
    if (previous) {
      if (previous.customerId !== uid || previous.requestFingerprint !== fingerprint) throw new PosError(409, 'IDEMPOTENCY_KEY_REUSED', 'La clave de idempotencia ya se usó con datos distintos.');
      const childIds = Array.isArray(previous.orderIds) ? previous.orderIds as string[] : [];
      const children = await Promise.all(childIds.map((id) => store.get(ORDERS, id, transaction)));
      if (children.some((child) => !child || child.recordType !== 'merchant' || child.customerId !== uid)) throw new PosError(409, 'CHECKOUT_INTEGRITY_ERROR', 'No se pudo recuperar el conjunto de pedidos existente.');
      await store.rollback(transaction);
      return json(200, { data: children.map((child) => publicOrder(child!)), duplicate: true });
    }

    const productIds = [...new Set(items.map((item) => item.productId))];
    const products = await Promise.all(productIds.map((id) => store.get('products', id, transaction)));
    const productById = new Map(productIds.map((id, index) => [id, products[index]]));
    const groups = new Map<string, { businessId: string; lines: Record<string, unknown>[]; quantities: Map<string, number>; subtotalMinor: number }>();
    for (const item of items) {
      const product = productById.get(item.productId);
      const businessId = typeof product?.businessId === 'string' ? product.businessId : '';
      if (!product || !isId(businessId) || product.archived === true || product.available === false || product.active === false || product.status !== 'published') throw new PosError(409, 'PRODUCT_UNAVAILABLE', 'Un producto ya no está publicado o disponible.');
      const pricing = authoritativePrice(product, item.selectedVariants ?? []);
      const group = groups.get(businessId) ?? { businessId, lines: [], quantities: new Map<string, number>(), subtotalMinor: 0 };
      const lineTotal = pricing.unitPriceMinor * item.quantity;
      if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(group.subtotalMinor + lineTotal)) throw new PosError(400, 'ORDER_TOTAL_INVALID', 'El importe del pedido excede el límite permitido.');
      group.subtotalMinor += lineTotal;
      group.quantities.set(item.productId, (group.quantities.get(item.productId) ?? 0) + item.quantity);
      group.lines.push({ productId: item.productId, productName: clean(product.name, 180), ...(typeof product.image === 'string' ? { productImage: product.image } : {}), selectedVariants: pricing.variants, quantity: item.quantity, unitPriceMinor: pricing.unitPriceMinor, subtotalMinor: lineTotal });
      groups.set(businessId, group);
    }
    if (groups.size > 20) throw new PosError(400, 'TOO_MANY_BUSINESSES', 'El carrito supera el máximo de 20 negocios por confirmación.');
    const businessIds = [...groups.keys()].sort();
    const businessSnapshots = await Promise.all(businessIds.map((id) => store.get(BUSINESSES, id, transaction)));
    const businessById = new Map(businessIds.map((id, index) => [id, businessSnapshots[index]]));
    const orderIds = await Promise.all(businessIds.map(async (businessId) => `order_${(await hashHex(`${checkoutId}:${businessId}`)).slice(0, 56)}`));
    const reservationIds = orderIds.map((id) => `checkout_${id.slice(6)}`);
    const [existingOrders, existingReservations] = await Promise.all([
      Promise.all(orderIds.map((id) => store.get(ORDERS, id, transaction))),
      Promise.all(reservationIds.map((id) => store.get(RESERVATIONS, id, transaction))),
    ]);
    if (existingOrders.some(Boolean) || existingReservations.some(Boolean)) throw new PosError(409, 'ORDER_ID_CONFLICT', 'La operación ya existe y requiere revisión. No vuelvas a enviar otro cobro.');

    for (const businessId of businessIds) {
      const business = businessById.get(businessId);
      if (!business || business.status !== 'published' || typeof business.ownerId !== 'string' || !business.ownerId || business.onlineOrderingEnabled === false || business.acceptsOrders === false) throw new PosError(409, 'BUSINESS_NOT_SELLING', 'Un establecimiento ya no acepta pedidos del directorio.');
      const group = groups.get(businessId)!;
      for (const [productId, quantity] of group.quantities) {
        const product = productById.get(productId)!;
        if (product.businessId !== businessId) throw new PosError(409, 'PRODUCT_BUSINESS_MISMATCH', 'El catálogo contiene una asociación de negocio inválida.');
        const stock = Number(product.stock);
        const reserved = Number(product.reservedStock ?? 0);
        if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(reserved) || reserved < 0 || stock - reserved < quantity) throw new PosError(409, 'INSUFFICIENT_STOCK', `Existencias disponibles insuficientes para ${clean(product.name, 180) || 'un producto'}.`);
      }
    }

    const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
    const childOrders: FirestoreRecord[] = [];
    const writes: Record<string, unknown>[] = [];
    for (const [index, businessId] of businessIds.entries()) {
      const business = businessById.get(businessId)!;
      const group = groups.get(businessId)!;
      const orderId = orderIds[index]!;
      const reservationId = reservationIds[index]!;
      const orderNumber = `DMX-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${orderId.slice(-6).toUpperCase()}`;
      const order: FirestoreRecord = {
        orderId, recordType: 'merchant', checkoutId, idempotencyKeyHash: keyHash, requestFingerprint: fingerprint,
        orderNumber, customerId: uid, businessId, businessName: clean(business.name, 180), ownerId: String(business.ownerId),
        items: group.lines, subtotalMinor: group.subtotalMinor, discountMinor: 0, taxMinor: 0, totalMinor: group.subtotalMinor,
        currency: 'MXN', contact, orderStatus: 'pending', paymentStatus: 'unpaid', reservationId,
        reservationExpiresAt: expiresAt.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString(),
      };
      childOrders.push({ ...order, id: orderId });
      writes.push(store.writeDocument(ORDERS, orderId, order, { exists: false }));
      writes.push(store.writeDocument(RESERVATIONS, reservationId, {
        reservationId, reservationType: 'marketplace_order', orderId, checkoutId, businessId,
        ownerId: String(business.ownerId), customerId: uid, status: 'active', expiresAt, createdAt: now, updatedAt: now,
        items: [...group.quantities].map(([productId, quantity]) => ({ productId, quantity })),
      }, { exists: false }));
      for (const [productId, quantity] of group.quantities) {
        const product = productById.get(productId)!;
        writes.push(store.writeDocument(PRODUCTS, productId, { reservedStock: Number(product.reservedStock ?? 0) + quantity, updatedAt: now }, undefined, ['reservedStock', 'updatedAt']));
      }
      const merchantNotificationId = (await hashHex(`order-received:${orderId}:${business.ownerId}`)).slice(0, 60);
      writes.push(store.writeDocument(NOTIFICATIONS, merchantNotificationId, { userId: String(business.ownerId), type: 'marketplace_order_received', title: 'Nuevo pedido recibido', description: `Pedido ${orderNumber} pendiente de pago.`, orderId, businessId, read: false, createdAt: now }, { exists: false }));
      writes.push(store.writeDocument(AUDIT, `order_created_${orderId}`, { eventId: `order_created_${orderId}`, type: 'marketplace_order_created', orderId, checkoutId, businessId, actorId: uid, createdAt: now }, { exists: false }));
    }
    const anchor = { recordType: 'checkout', checkoutId, customerId: uid, orderIds, idempotencyKeyHash: keyHash, requestFingerprint: fingerprint, status: 'created', createdAt: now.toISOString(), updatedAt: now.toISOString() };
    writes.push(store.writeDocument(ORDERS, checkoutId, anchor, { exists: false }));
    writes.push(store.writeDocument(NOTIFICATIONS, `checkout_${keyHash.slice(0, 58)}`, { userId: uid, type: 'marketplace_order_created', title: 'Pedidos creados', description: `Se crearon ${orderIds.length} pedidos. El pago está pendiente de habilitación.`, checkoutId, read: false, createdAt: now }, { exists: false }));
    await store.commit(transaction, writes);
    return json(201, { data: childOrders, duplicate: false });
  } catch (cause) {
    await store.rollback(transaction);
    if (cause instanceof PosError) throw cause;
    if (cause instanceof FirestoreAdminError && cause.status === 409) {
      const prior = await store.get(ORDERS, checkoutId);
      if (prior?.requestFingerprint === fingerprint) {
        const ids = Array.isArray(prior.orderIds) ? prior.orderIds as string[] : [];
        const children = await Promise.all(ids.map((id) => store.get(ORDERS, id)));
        if (children.every((child) => child?.recordType === 'merchant' && child.customerId === uid)) return json(200, { data: children.map((child) => publicOrder(child!)), duplicate: true });
      }
      // Firestore can abort both transactions that race on the same product in
      // the Emulator. Retry with a fresh transaction so one request observes
      // the committed reservation and returns the authoritative stock result.
      if (attempt < 4) {
        await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt) + Math.random() * 40));
        return createOrders(retryRequest, store, uid, attempt + 1);
      }
      throw new PosError(409, 'ORDER_CONCURRENT_RETRY', 'El pedido se está procesando. Reintenta con la misma clave de idempotencia.');
    }
    throw cause;
  }
}

async function releaseReservation(store: FirestoreAdmin, orderId: string, uid: string, actorType: 'customer' | 'merchant', finalOrderStatus: 'cancelled' | 'expired') {
  const reservationId = `checkout_${orderId.slice(6)}`;
  const transaction = await store.beginTransaction();
  try {
    const [order, reservation] = await Promise.all([store.get(ORDERS, orderId, transaction), store.get(RESERVATIONS, reservationId, transaction)]);
    if (!order || order.recordType !== 'merchant') throw new PosError(404, 'ORDER_NOT_FOUND', 'No se encontró el pedido.');
    if ((actorType === 'customer' && order.customerId !== uid) || (actorType === 'merchant' && order.ownerId !== uid)) throw new PosError(403, 'ORDER_FORBIDDEN', 'No tienes permiso para actualizar este pedido.');
    if (order.orderStatus === 'cancelled' || order.paymentStatus === 'expired') { await store.rollback(transaction); return order; }
    if (!['pending', 'accepted'].includes(String(order.orderStatus))) throw new PosError(409, 'ORDER_NOT_CANCELLABLE', 'El estado comercial actual no permite cancelar este pedido.');
    if (['paid', 'pending', 'partially_paid', 'overpaid', 'late_payment_review'].includes(String(order.paymentStatus))) throw new PosError(409, 'PAYMENT_RECONCILIATION_REQUIRED', 'El pedido tiene un pago o cobro en proceso que requiere conciliación; no se liberó el inventario.');
    if (!reservation || reservation.status !== 'active') {
      const patch = { orderStatus: 'cancelled', paymentStatus: finalOrderStatus === 'expired' ? 'expired' : order.paymentStatus, updatedAt: new Date().toISOString() };
      await store.commit(transaction, [store.writeDocument(ORDERS, orderId, patch, undefined, ['orderStatus', 'paymentStatus', 'updatedAt'])]);
      return { ...order, ...patch };
    }
    const items = Array.isArray(reservation.items) ? reservation.items as Record<string, unknown>[] : [];
    const products = await Promise.all(items.map((item) => store.get(PRODUCTS, String(item.productId), transaction)));
    const now = new Date();
    const paymentStatus = finalOrderStatus === 'expired' ? 'expired' : 'unpaid';
    const writes: Record<string, unknown>[] = [
      store.writeDocument(RESERVATIONS, reservationId, { status: finalOrderStatus, releasedAt: now, updatedAt: now }, undefined, ['status', 'releasedAt', 'updatedAt']),
      store.writeDocument(ORDERS, orderId, { orderStatus: 'cancelled', paymentStatus, updatedAt: now.toISOString() }, undefined, ['orderStatus', 'paymentStatus', 'updatedAt']),
      store.writeDocument(AUDIT, `order_${finalOrderStatus}_${orderId}`, { eventId: `order_${finalOrderStatus}_${orderId}`, type: `marketplace_order_${finalOrderStatus}`, orderId, businessId: order.businessId, actorId: uid, actorType, createdAt: now }, { exists: false }),
    ];
    for (const [index, item] of items.entries()) {
      const product = products[index]; const quantity = Number(item.quantity); const reserved = Number(product?.reservedStock ?? 0);
      if (!product || product.businessId !== order.businessId || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(reserved) || reserved < quantity) throw new PosError(409, 'RESERVATION_INTEGRITY_ERROR', 'No se pudo liberar la reserva de forma segura.');
      writes.push(store.writeDocument(PRODUCTS, String(item.productId), { reservedStock: reserved - quantity, updatedAt: now }, undefined, ['reservedStock', 'updatedAt']));
    }
    const notificationId = (await hashHex(`order-${finalOrderStatus}:${orderId}:${order.customerId}`)).slice(0, 60);
    writes.push(store.writeDocument(NOTIFICATIONS, notificationId, { userId: String(order.customerId), type: `marketplace_order_${finalOrderStatus}`, title: finalOrderStatus === 'expired' ? 'Reserva de pedido expirada' : 'Pedido cancelado', description: `El pedido ${String(order.orderNumber)} fue ${finalOrderStatus === 'expired' ? 'liberado al expirar' : 'cancelado'}.`, orderId, businessId: order.businessId, read: false, createdAt: now }, { exists: false }));
    await store.commit(transaction, writes);
    return { ...order, orderStatus: 'cancelled', paymentStatus, updatedAt: now.toISOString() };
  } catch (error) { await store.rollback(transaction); throw error; }
}

export async function expireMarketplaceOrderReservation(env: Env, orderId: string) {
  const store = new FirestoreAdmin(env);
  const order = await store.get(ORDERS, orderId);
  if (!order || order.recordType !== 'merchant' || !['unpaid', 'pending'].includes(String(order.paymentStatus))) return false;
  const expiry = Date.parse(String(order.reservationExpiresAt ?? ''));
  if (!Number.isFinite(expiry) || expiry > Date.now()) return false;
  await releaseReservation(store, orderId, String(order.customerId), 'customer', 'expired');
  return true;
}

async function orderRoute(request: Request, env: Env, claims: AuthClaims, orderId: string) {
  const store = new FirestoreAdmin(env);
  if (!isId(orderId)) return fail(400, 'INVALID_ORDER_ID', 'El identificador del pedido no es válido.');
  const order = await store.get(ORDERS, orderId);
  if (!order || order.recordType !== 'merchant') return fail(404, 'ORDER_NOT_FOUND', 'No se encontró el pedido.');
  if (request.method === 'GET') return order.customerId === claims.sub ? json(200, { data: publicOrder(order) }) : fail(403, 'ORDER_FORBIDDEN', 'No tienes permiso para consultar este pedido.');
  if (request.method === 'POST') {
    const body = await readBody(request);
    if (body.action !== 'cancel') throw new PosError(400, 'INVALID_ACTION', 'La acción no es válida.');
    const cancelled = await releaseReservation(store, orderId, claims.sub, 'customer', 'cancelled');
    return json(200, { data: publicOrder(cancelled) });
  }
  return fail(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
}

async function businessOrders(request: Request, env: Env, claims: AuthClaims, businessId: string, orderId?: string) {
  if (!isId(businessId)) return fail(400, 'INVALID_BUSINESS_ID', 'El identificador del negocio no es válido.');
  const store = new FirestoreAdmin(env);
  const business = await store.get(BUSINESSES, businessId);
  if (!business) return fail(404, 'BUSINESS_NOT_FOUND', 'El negocio no existe.');
  if (business.ownerId !== claims.sub) return fail(403, 'BUSINESS_FORBIDDEN', 'No tienes permiso para consultar pedidos de este negocio.');
  if (orderId) {
    const order = await store.get(ORDERS, orderId);
    if (!order || order.recordType !== 'merchant' || order.businessId !== businessId) return fail(404, 'ORDER_NOT_FOUND', 'No se encontró el pedido en este negocio.');
    if (request.method === 'GET') return json(200, { data: publicOrder(order) });
    if (request.method !== 'PATCH') return fail(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
    const body = await readBody(request);
    const next = body.orderStatus;
    const transitions: Record<string, string[]> = { pending: ['accepted', 'cancelled'], accepted: ['preparing', 'cancelled'], preparing: ['ready'], ready: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'] };
    if (typeof next !== 'string' || !transitions[String(order.orderStatus)]?.includes(next)) throw new PosError(409, 'INVALID_ORDER_TRANSITION', 'El pedido no permite ese cambio de estado.');
    if (['preparing', 'ready', 'out_for_delivery', 'delivered'].includes(next) && order.paymentStatus !== 'paid') throw new PosError(409, 'ORDER_UNPAID', 'El pedido no puede prepararse o entregarse mientras el pago no esté confirmado.');
    if (next === 'cancelled') {
      const cancelled = await releaseReservation(store, orderId, claims.sub, 'merchant', 'cancelled');
      return json(200, { data: publicOrder(cancelled) });
    }
    const now = new Date();
    const transaction = await store.beginTransaction();
    try {
      const current = await store.get(ORDERS, orderId, transaction);
      if (!current || current.businessId !== businessId || current.ownerId !== claims.sub || current.orderStatus !== order.orderStatus) throw new PosError(409, 'ORDER_CHANGED', 'El pedido cambió; actualiza la pantalla e inténtalo otra vez.');
      const updated = { orderStatus: next, updatedAt: now.toISOString(), statusUpdatedBy: claims.sub };
      const notificationId = (await hashHex(`order-status:${orderId}:${next}`)).slice(0, 60);
      await store.commit(transaction, [
        store.writeDocument(ORDERS, orderId, updated, undefined, ['orderStatus', 'updatedAt', 'statusUpdatedBy']),
        store.writeDocument(NOTIFICATIONS, notificationId, { userId: String(order.customerId), type: `marketplace_order_${next}`, title: `Pedido ${String(order.orderNumber)} actualizado`, description: `El negocio actualizó el estado a ${next}.`, orderId, businessId, read: false, createdAt: now }, { exists: false }),
        store.writeDocument(AUDIT, `order_status_${orderId}_${next}`, { eventId: `order_status_${orderId}_${next}`, type: 'marketplace_order_status_changed', orderId, businessId, actorId: claims.sub, from: order.orderStatus, to: next, createdAt: now }, { exists: false }),
      ]);
      return json(200, { data: publicOrder({ ...order, ...updated }) });
    } catch (error) { await store.rollback(transaction); throw error; }
  }
  if (request.method !== 'GET') return fail(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
  const url = new URL(request.url); const limit = Number(url.searchParams.get('limit') ?? 50);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, 'INVALID_LIMIT', 'limit debe estar entre 1 y 100.');
  const rows = await store.queryOrders('businessId', businessId, limit);
  return json(200, { data: rows.filter((row) => row.ownerId === claims.sub).map(publicOrder) });
}

export async function orders(request: Request, env: Env, claims: AuthClaims, orderId?: string, businessId?: string, businessOrderId?: string) {
  try {
    if (request.method === 'POST' && !orderId && !businessId) return await createOrders(request, new FirestoreAdmin(env), claims.sub);
    if (businessId) return await businessOrders(request, env, claims, businessId, businessOrderId);
    if (orderId) return await orderRoute(request, env, claims, orderId);
    if (request.method === 'GET') {
      const url = new URL(request.url); const limit = Number(url.searchParams.get('limit') ?? 50);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, 'INVALID_LIMIT', 'limit debe estar entre 1 y 100.');
      const rows = await new FirestoreAdmin(env).queryOrders('customerId', claims.sub, limit);
      return json(200, { data: rows.filter((row) => row.customerId === claims.sub).map(publicOrder) });
    }
    return fail(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
  } catch (error) {
    if (error instanceof PosError) return fail(error.status, error.code, error.message);
    const status = error instanceof FirestoreAdminError ? error.status : 503;
    const code = error instanceof FirestoreAdminError ? error.code : 'ORDER_SERVICE_UNAVAILABLE';
    return fail(status, code, status >= 500 ? 'No fue posible completar la operación de pedidos. Intenta nuevamente.' : error instanceof Error ? error.message : 'La operación de pedidos falló.');
  }
}

export async function expireDueMarketplaceOrders(env: Env, reservations: FirestoreRecord[]) {
  let released = 0;
  for (const reservation of reservations) {
    const orderId = typeof reservation.orderId === 'string' ? reservation.orderId : '';
    if (!orderId || reservation.reservationType !== 'marketplace_order') continue;
    if (await expireMarketplaceOrderReservation(env, orderId)) released++;
  }
  return released;
}
