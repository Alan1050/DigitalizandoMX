import type { AuthClaims, Env } from '../types.ts';
import { FirestoreAdmin, FirestoreAdminError } from '../services/firestoreAdmin.ts';
import { calculateSale, normalizePaymentMethod, normalizeSaleLines, PosError } from '../services/posDomain.ts';

const SALES = 'posSales';
const EVENTS = 'posSaleEvents';
const PRODUCTS = 'products';
const MOVEMENTS = 'inventoryMovements';
const BUSINESS = 'businesses';

function json(status: number, body: Record<string, unknown>) { return Response.json(body, { status }); }
function hashToHex(buffer: ArrayBuffer) { return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join(''); }
async function digest(value: string) { return hashToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))); }
function error(status: number, code: string, message: string) { return json(status, { error: { code, message } }); }
function normalizeDate(value: string | null, upper = false): string | undefined {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new PosError(400, 'INVALID_DATE', 'Las fechas deben tener formato YYYY-MM-DD.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new PosError(400, 'INVALID_DATE', 'La fecha no es válida.');
  if (upper) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}
function cleanString(value: unknown, max = 240) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function publicSale(sale: Record<string, unknown>) {
  const { id, idempotencyKeyHash, requestFingerprint, ...visible } = sale;
  void id; void idempotencyKeyHash; void requestFingerprint;
  return visible;
}
function saleEnvelope(sale: Record<string, unknown>, duplicate = false) { return json(duplicate ? 200 : 201, { data: publicSale(sale), duplicate }); }
async function readJsonObject(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  let text: string;
  try { text = await request.text(); }
  catch { throw new PosError(400, 'INVALID_JSON', 'El cuerpo de la solicitud no pudo leerse.'); }
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw new PosError(413, 'REQUEST_TOO_LARGE', 'La solicitud POS excede el tamaño permitido.');
  try {
    const value = JSON.parse(text) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value as Record<string, unknown>;
  } catch { throw new PosError(400, 'INVALID_JSON', 'El cuerpo de la solicitud debe ser un objeto JSON válido.'); }
}

function assertBusinessAllowed(business: Record<string, unknown> | undefined, uid: string) {
  if (!business) throw new PosError(404, 'BUSINESS_NOT_FOUND', 'El negocio no existe.');
  if (business.ownerId !== uid) throw new PosError(403, 'BUSINESS_FORBIDDEN', 'No tienes permiso para operar este negocio.');
  const systems = Array.isArray(business.enabledSystems) ? business.enabledSystems : [];
  if (!systems.includes('pos')) throw new PosError(403, 'POS_NOT_ENABLED', 'El Punto de Venta no está habilitado para este negocio.');
  if (business.status === 'suspended' || business.status === 'deleted') throw new PosError(409, 'BUSINESS_INACTIVE', 'El negocio no permite operaciones POS.');
  return business;
}
async function authorizeBusiness(store: FirestoreAdmin, businessId: string, uid: string) {
  return assertBusinessAllowed(await store.get(BUSINESS, businessId), uid);
}

async function readDuplicate(store: FirestoreAdmin, saleId: string, fingerprint: string, uid: string, businessId: string) {
  const previous = await store.get(SALES, saleId);
  if (!previous) return undefined;
  if (previous.businessId !== businessId || previous.createdBy !== uid || previous.requestFingerprint !== fingerprint) throw new PosError(409, 'IDEMPOTENCY_KEY_REUSED', 'La clave de idempotencia ya se utilizó para otra operación.');
  return previous;
}

async function createSale(request: Request, store: FirestoreAdmin, uid: string, businessId: string, attempt = 0) {
  const retryRequest = request.clone();
  const key = request.headers.get('Idempotency-Key')?.trim() ?? '';
  if (key.length < 12 || key.length > 128) throw new PosError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Envía una clave de idempotencia de 12 a 128 caracteres.');
  const body = await readJsonObject(request, 64 * 1024);
  const requested = normalizeSaleLines(body.items);
  const paymentMethod = normalizePaymentMethod(body.paymentMethod);
  const discountPercent = Number(body.discountPercent ?? 0);
  if (![0, 5, 10, 15].includes(discountPercent)) throw new PosError(400, 'INVALID_DISCOUNT', 'El descuento debe ser 0, 5, 10 o 15 por ciento.');
  const canonical = JSON.stringify({ requested: [...requested].sort((a, b) => a.productId.localeCompare(b.productId)), paymentMethod, discountPercent });
  const idempotencyHash = await digest(`${businessId}:${key}`);
  const requestFingerprint = await digest(canonical);
  const saleId = idempotencyHash;
  await authorizeBusiness(store, businessId, uid);
  const old = await readDuplicate(store, saleId, requestFingerprint, uid, businessId);
  if (old) return saleEnvelope(old, true);
  const transaction = await store.beginTransaction();
  try {
    assertBusinessAllowed(await store.get(BUSINESS, businessId, transaction), uid);
    const duplicateInTransaction = await store.get(SALES, saleId, transaction);
    if (duplicateInTransaction) {
      await store.rollback(transaction);
      const duplicate = await readDuplicate(store, saleId, requestFingerprint, uid, businessId);
      if (duplicate) return saleEnvelope(duplicate, true);
      throw new PosError(409, 'IDEMPOTENCY_CONFLICT', 'La operación ya fue procesada con datos distintos.');
    }
    const productSnapshots = await Promise.all(requested.map((line) => store.get(PRODUCTS, line.productId, transaction)));
    const priceLines = requested.map((line, index) => {
      const product = productSnapshots[index];
      if (!product || product.businessId !== businessId || product.archived === true || product.available === false || product.active === false) throw new PosError(409, 'PRODUCT_UNAVAILABLE', 'Un producto ya no está disponible en este negocio.');
      const stock = Number(product.stock ?? 0);
      const reservedStock = Number(product.reservedStock ?? 0);
      if (!Number.isInteger(stock) || !Number.isInteger(reservedStock) || reservedStock < 0 || stock - reservedStock < line.quantity) throw new PosError(409, 'INSUFFICIENT_STOCK', `Existencias disponibles insuficientes para ${String(product.name ?? 'el producto')}.`);
      const unitPrice = Number(product.unitPrice ?? product.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1_000_000) throw new PosError(409, 'INVALID_CATALOG_PRICE', 'Un producto tiene un precio no válido.');
      return { ...line, sku: cleanString(product.sku, 80), name: cleanString(product.name, 180), unitPrice, stock };
    });
    const totals = calculateSale(priceLines, discountPercent);
    const createdAt = new Date().toISOString();
    const folio = `POS-${createdAt.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const sale = {
      saleId,
      folio,
      businessId,
      createdBy: uid,
      createdAt,
      updatedAt: createdAt,
      paymentConfirmedAt: createdAt,
      paymentConfirmedBy: uid,
      status: 'completed',
      paymentMethod,
      paymentStatus: 'paid',
      items: totals.items.map((item) => ({
        productId: item.productId, sku: item.sku, name: item.name, quantity: item.quantity,
        unitPrice: item.unitPrice, lineSubtotal: item.lineSubtotal,
        lineDiscount: item.lineDiscount, lineTotal: item.lineTotal,
      })),
      subtotal: totals.subtotal,
      discountPercent: totals.discountPercent,
      discount: totals.discount,
      tax: totals.tax,
      taxRate: totals.taxRate,
      total: totals.total,
      currency: totals.currency,
      inventoryApplied: true,
      idempotencyKeyHash: idempotencyHash,
      requestFingerprint,
    };
    const writes: Record<string, unknown>[] = [
      store.writeDocument(SALES, saleId, { ...sale, createdAt: new Date(createdAt), updatedAt: new Date(createdAt), paymentConfirmedAt: new Date(createdAt) }, { exists: false }),
      store.writeDocument(EVENTS, `sale_${saleId}`, { eventId: `sale_${saleId}`, saleId, businessId, actorId: uid, type: 'sale_completed', reason: 'Venta registrada en POS', amount: totals.total, createdAt: new Date(createdAt) }, { exists: false }),
    ];
    for (const [index, line] of totals.items.entries()) {
      const current = productSnapshots[index]!;
      const stock = Number(current.stock ?? 0);
      const movementId = `sale_${saleId.slice(0, 32)}_${(await digest(line.productId)).slice(0, 12)}`;
      const productFields = { stock: stock - line.quantity, lastMovementId: movementId, updatedAt: new Date(createdAt) };
      writes.push(store.writeDocument(PRODUCTS, line.productId, productFields, undefined, ['stock', 'lastMovementId', 'updatedAt']));
      writes.push(store.writeDocument(MOVEMENTS, movementId, {
        movementId, businessId, productId: line.productId, actorId: uid, type: 'sale',
        oldStock: stock, newStock: stock - line.quantity, quantityDelta: -line.quantity,
        reason: `Venta POS ${folio}`, saleId, createdAt: new Date(createdAt),
      }, { exists: false }));
    }
    await store.commit(transaction, writes);
    return saleEnvelope(sale);
  } catch (cause) {
    await store.rollback(transaction);
    if (cause instanceof PosError) throw cause;
    const status = typeof cause === 'object' && cause !== null && 'status' in cause ? Number(cause.status) : 0;
    if (status === 409 || status === 400) {
      const duplicate = await readDuplicate(store, saleId, requestFingerprint, uid, businessId);
      if (duplicate) return saleEnvelope(duplicate, true);
    }
    if (cause instanceof FirestoreAdminError && cause.code === 'FIRESTORE_CONCURRENT_MODIFICATION' && attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 25 * (2 ** attempt) + Math.random() * 40));
      return createSale(retryRequest, store, uid, businessId, attempt + 1);
    }
    throw cause;
  }
}

async function reverseSale(store: FirestoreAdmin, uid: string, businessId: string, saleId: string, body: Record<string, unknown>, kind: 'cancel' | 'refund' | 'refund-evidence') {
  const reason = cleanString(body.reason, 300);
  if (kind !== 'refund-evidence' && reason.length < 5) throw new PosError(400, 'REASON_REQUIRED', 'Describe el motivo con al menos cinco caracteres.');
  if (kind === 'refund' && body.refundMethod !== 'cash' && body.refundMethod !== 'external_terminal') throw new PosError(400, 'INVALID_REFUND_METHOD', 'Selecciona el medio previsto para solicitar la devolución.');
  await authorizeBusiness(store, businessId, uid);
  const transaction = await store.beginTransaction();
  try {
    assertBusinessAllowed(await store.get(BUSINESS, businessId, transaction), uid);
    const sale = await store.get(SALES, saleId, transaction);
    if (!sale || sale.businessId !== businessId) throw new PosError(404, 'SALE_NOT_FOUND', 'No se encontró la venta en este negocio.');
    if (sale.status !== 'completed' || sale.paymentStatus !== 'paid' || sale.inventoryApplied !== true) throw new PosError(409, 'SALE_NOT_REVERSIBLE', 'La venta original no está en un estado que permita esta operación.');
    if (kind === 'refund-evidence') {
      if (sale.refundStatus !== 'requested' && sale.refundStatus !== 'evidence_submitted') throw new PosError(409, 'REFUND_NOT_AWAITING_EVIDENCE', 'No existe una solicitud de devolución pendiente de evidencia.');
      const externalReference = cleanString(body.externalReference, 100);
      const amount = Number(body.amount);
      const amountMinor = Math.round(amount * 100);
      if (externalReference.length < 4 || !Number.isFinite(amount) || amountMinor !== Number(sale.refundAmountMinor)) throw new PosError(400, 'INVALID_REFUND_EVIDENCE', 'Registra una referencia externa y el importe exacto de la devolución solicitada.');
      const now = new Date().toISOString();
      const eventId = `refund_evidence_${saleId}`;
      const existingEvidence = await store.get(EVENTS, eventId, transaction);
      if (existingEvidence) {
        if (existingEvidence.actorId !== uid || existingEvidence.externalReference !== externalReference || Number(existingEvidence.amountMinor) !== amountMinor) {
          throw new PosError(409, 'REFUND_EVIDENCE_ALREADY_RECORDED', 'Ya existe evidencia registrada para esta solicitud; no se puede sobrescribir.');
        }
        await store.rollback(transaction);
        return json(200, { data: publicSale(sale), duplicate: true });
      }
      if (sale.refundStatus === 'evidence_submitted') throw new PosError(409, 'REFUND_EVIDENCE_INTEGRITY_ERROR', 'La solicitud indica evidencia previa pero no se encontró su evento de auditoría.');
      await store.commit(transaction, [
        store.writeDocument(SALES, saleId, { refundStatus: 'evidence_submitted', refundEvidenceSubmittedAt: now, updatedAt: new Date(now) }, undefined, ['refundStatus', 'refundEvidenceSubmittedAt', 'updatedAt']),
        store.writeDocument(EVENTS, eventId, { eventId, saleId, businessId, actorId: uid, type: 'refund_evidence_submitted', verificationStatus: 'unverified', externalReference, amountMinor, createdAt: new Date(now) }, { exists: false }),
      ]);
      return json(200, { data: publicSale({ ...sale, refundStatus: 'evidence_submitted', refundEvidenceSubmittedAt: now }) });
    }
    if (sale.commercialReversalStatus) throw new PosError(409, 'SALE_ALREADY_REVERSED', 'La venta ya tiene una reversa comercial registrada.');
    const items = Array.isArray(sale.items) ? sale.items as Record<string, unknown>[] : [];
    const products = await Promise.all(items.map((item) => store.get(PRODUCTS, String(item.productId), transaction)));
    const now = new Date().toISOString();
    const eventId = `${kind}_${saleId}`;
    const refundAmountMinor = kind === 'refund' ? Math.round(Number(sale.total) * 100) : 0;
    const writes: Record<string, unknown>[] = [
      store.writeDocument(SALES, saleId, {
        // Preserve original sale/payment state: a local action cannot prove an
        // external refund or alter the historical payment record.
        commercialReversalStatus: kind === 'cancel' ? 'cancelled' : 'returned',
        refundStatus: kind === 'refund' ? 'requested' : 'not_requested',
        inventoryRestocked: true,
        reversalReason: reason, reversedBy: uid, reversedAt: now,
        ...(kind === 'refund' ? { refundMethod: body.refundMethod, refundAmountMinor } : {}),
        updatedAt: new Date(now),
      }, undefined, ['commercialReversalStatus', 'refundStatus', 'inventoryRestocked', 'reversalReason', 'reversedBy', 'reversedAt', ...(kind === 'refund' ? ['refundMethod', 'refundAmountMinor'] : []), 'updatedAt']),
      store.writeDocument(EVENTS, eventId, { eventId, saleId, businessId, actorId: uid, type: kind === 'cancel' ? 'commercial_sale_cancelled' : 'refund_requested', reason, amountMinor: Math.round(Number(sale.total) * 100), ...(kind === 'refund' ? { intendedMethod: body.refundMethod, refundStatus: 'requested' } : {}), createdAt: new Date(now) }, { exists: false }),
    ];
    for (const [index, item] of items.entries()) {
      const product = products[index];
      if (!product || product.businessId !== businessId) throw new PosError(409, 'PRODUCT_MISSING', 'No se puede revertir inventario porque falta un producto de la venta.');
      const quantity = Number(item.quantity);
      const stock = Number(product.stock ?? 0);
      if (!Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(stock) || stock < 0) throw new PosError(409, 'INVALID_INVENTORY_STATE', 'No se pudo validar la existencia para revertir la venta.');
      const movementId = `${kind}_${saleId.slice(0, 28)}_${(await digest(String(item.productId))).slice(0, 12)}`;
      writes.push(store.writeDocument(PRODUCTS, String(item.productId), { stock: stock + quantity, lastMovementId: movementId, updatedAt: new Date(now) }, undefined, ['stock', 'lastMovementId', 'updatedAt']));
      writes.push(store.writeDocument(MOVEMENTS, movementId, {
        movementId, businessId, productId: String(item.productId), actorId: uid, type: kind === 'cancel' ? 'sale_cancel_return' : 'sale_return',
        oldStock: stock, newStock: stock + quantity, quantityDelta: quantity,
        reason: `${kind === 'cancel' ? 'Cancelación comercial' : 'Devolución comercial'} POS ${sale.folio}: ${reason}`, saleId, createdAt: new Date(now),
      }, { exists: false }));
    }
    await store.commit(transaction, writes);
    return json(200, { data: publicSale({ ...sale, commercialReversalStatus: kind === 'cancel' ? 'cancelled' : 'returned', refundStatus: kind === 'refund' ? 'requested' : 'not_requested', inventoryRestocked: true, reversalReason: reason, reversedBy: uid, reversedAt: now, ...(kind === 'refund' ? { refundMethod: body.refundMethod, refundAmountMinor } : {}) }) });
  } catch (cause) {
    await store.rollback(transaction);
    throw cause;
  }
}

export async function posSales(request: Request, env: Env, claims: AuthClaims, businessId: string, saleId?: string, action?: 'cancel' | 'refund' | 'refund-evidence') {
  try {
    if (!businessId || !/^[A-Za-z0-9_-]{1,150}$/.test(businessId)) throw new PosError(400, 'INVALID_BUSINESS_ID', 'El identificador de negocio no es válido.');
    const store = new FirestoreAdmin(env);
    if (request.method === 'POST' && !saleId) return await createSale(request, store, claims.sub, businessId);
    if (request.method === 'GET' && !saleId) {
      await authorizeBusiness(store, businessId, claims.sub);
      const url = new URL(request.url);
      const limit = Number(url.searchParams.get('limit') ?? 50);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, 'INVALID_LIMIT', 'limit debe estar entre 1 y 100.');
      const startAt = normalizeDate(url.searchParams.get('startDate'));
      const endAt = normalizeDate(url.searchParams.get('endDate'), true);
      if (startAt && endAt && startAt >= endAt) throw new PosError(400, 'INVALID_DATE_RANGE', 'El rango de fechas no es válido.');
      return json(200, { data: (await store.query(SALES, businessId, { limit, startAt, endAt })).map(publicSale) });
    }
    if (request.method === 'GET' && saleId) {
      await authorizeBusiness(store, businessId, claims.sub);
      const sale = await store.get(SALES, saleId);
      if (!sale || sale.businessId !== businessId) throw new PosError(404, 'SALE_NOT_FOUND', 'No se encontró la venta en este negocio.');
      const events = await store.query(EVENTS, businessId, { limit: 100, saleId });
      return json(200, { data: { ...publicSale(sale), events } });
    }
    if (request.method === 'POST' && saleId && action) {
      const body = await readJsonObject(request, 8 * 1024);
      return await reverseSale(store, claims.sub, businessId, saleId, body, action);
    }
    return error(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
  } catch (cause) {
    if (cause instanceof PosError) return error(cause.status, cause.code, cause.message);
    if (cause instanceof FirestoreAdminError) {
      console.error('POS Firestore configuration/operation error', { code: cause.code, status: cause.status });
      return error(cause.status, cause.code, cause.message);
    }
    const status = typeof cause === 'object' && cause !== null && 'status' in cause ? Number(cause.status) : 0;
    console.error('POS operation failed', { status: status || 'storage_or_network_error' });
    if (status === 409) return error(409, 'CONCURRENT_MODIFICATION', 'Los datos cambiaron durante la operación. Actualiza el POS e inténtalo de nuevo con la misma solicitud.');
    return error(503, 'POS_STORAGE_UNAVAILABLE', 'No se pudo completar la operación del POS. Revisa la conexión e inténtalo de nuevo.');
  }
}
