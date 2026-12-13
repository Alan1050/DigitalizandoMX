import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { orders, expireMarketplaceOrderReservation } from '../backend/src/routes/orders.ts';

function encode(value) {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) } };
}
function decode(value) {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if (value.mapValue) return Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, decode(item)]));
  if (value.arrayValue) return (value.arrayValue.values ?? []).map(decode);
  return undefined;
}
const wireFields = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
const decodeFields = (data) => Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [key, decode(value)]));

function harness() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const docs = new Map([
    ['businesses/biz-a', { ownerId: 'owner-a', name: 'Negocio A', status: 'published' }],
    ['businesses/biz-b', { ownerId: 'owner-b', name: 'Negocio B', status: 'published' }],
    ['products/prod-a', { businessId: 'biz-a', name: 'Producto A', status: 'published', unitPrice: 10, stock: 4, reservedStock: 0, available: true }],
    ['products/prod-b', { businessId: 'biz-b', name: 'Producto B', status: 'published', unitPrice: 25.5, stock: 2, reservedStock: 0, available: true }],
  ]);
  let transaction = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'test-token', expires_in: 3600 });
    const raw = decodeURIComponent(url.pathname.split('/documents')[1] ?? '').replace(/^\//, '');
    if (raw === ':beginTransaction') return Response.json({ transaction: `tx-${++transaction}` });
    if (raw === ':rollback') return Response.json({});
    if (raw === ':batchGet') {
      const request = JSON.parse(String(init.body));
      const rows = request.documents.map((name) => {
        const path = name.split('/documents/')[1];
        const data = docs.get(path);
        return data ? { found: { name, fields: wireFields(data) } } : { missing: name };
      });
      return new Response(rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
    }
    if (raw === ':commit') {
      const request = JSON.parse(String(init.body));
      for (const write of request.writes) {
        const path = write.update.name.split('/documents/')[1];
        if (write.currentDocument?.exists === false && docs.has(path)) return Response.json({ error: { message: 'exists' } }, { status: 409 });
      }
      for (const write of request.writes) {
        const path = write.update.name.split('/documents/')[1];
        const previous = docs.get(path) ?? {};
        const next = { ...previous };
        const fields = decodeFields(write.update.fields);
        for (const [key, value] of Object.entries(fields)) if (!write.updateMask?.fieldPaths || write.updateMask.fieldPaths.includes(key)) next[key] = value;
        docs.set(path, next);
      }
      return Response.json({ writeResults: [] });
    }
    if (raw.endsWith(':runQuery')) {
      const query = JSON.parse(String(init.body)).structuredQuery;
      const collection = query.from[0].collectionId;
      const filters = query.where?.compositeFilter?.filters ?? [query.where].filter(Boolean);
      const matching = [...docs.entries()].filter(([path, data]) => path.split('/')[0] === collection && filters.every((filter) => {
        const field = filter.fieldFilter.field.fieldPath;
        const expected = decode(filter.fieldFilter.value);
        return data[field] === expected;
      })).slice(0, query.limit ?? 100);
      return Response.json(matching.map(([path, data]) => ({ document: { name: `projects/orders-test/databases/(default)/documents/${path}`, fields: wireFields(data) } })));
    }
    const path = raw.split('?')[0];
    const doc = docs.get(path);
    return doc ? Response.json({ name: `projects/orders-test/databases/(default)/documents/${path}`, fields: wireFields(doc) }) : new Response('', { status: 404 });
  };
  return {
    docs,
    env: { APP_ENV: 'development', FIREBASE_PROJECT_ID: 'orders-test', FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'worker@orders-test.iam.gserviceaccount.com', private_key: privateKey }) },
    restore() { globalThis.fetch = originalFetch; },
  };
}
const contact = { fullName: 'Cliente de prueba', phone: '6671234567', email: 'cliente@example.mx', deliveryMethod: 'pickup' };
function checkoutRequest(items, key = 'checkout-test-key-00001', extra = {}) {
  return new Request('https://worker.test/api/orders', { method: 'POST', headers: { 'Idempotency-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ items, contact, ...extra }) });
}

test('crea pedidos separados por negocio; ignora precios, totales y businessId del navegador', async () => {
  const db = harness();
  try {
    const response = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 2, unitPrice: 0.01 }, { productId: 'prod-b', quantity: 1, unitPrice: 0.01 }], undefined, { businessId: 'biz-a', ownerId: 'attacker', total: 0.01 }), db.env, { sub: 'customer-a' });
    const result = await response.json();
    assert.equal(response.status, 201, JSON.stringify(result));
    assert.equal(result.data.length, 2);
    const orderA = result.data.find((order) => order.businessId === 'biz-a');
    const orderB = result.data.find((order) => order.businessId === 'biz-b');
    assert.equal(orderA.totalMinor, 2000);
    assert.equal(orderB.totalMinor, 2550);
    assert.equal(db.docs.get('products/prod-a').reservedStock, 2);
    assert.equal(db.docs.get('products/prod-b').reservedStock, 1);
    assert.equal(orderA.paymentStatus, 'unpaid');
    assert.equal(db.docs.get(`inventoryReservations/${orderA.reservationId}`).businessId, 'biz-a');
    assert.equal(db.docs.get(`inventoryReservations/${orderB.reservationId}`).businessId, 'biz-b');
    assert.ok([...db.docs.keys()].some((path) => path.startsWith('auditLogs/order_created_')));
  } finally { db.restore(); }
});

test('reintento idempotente devuelve los pedidos previos y no vuelve a reservar inventario', async () => {
  const db = harness();
  try {
    const request = () => checkoutRequest([{ productId: 'prod-a', quantity: 2 }]);
    const first = await orders(request(), db.env, { sub: 'customer-a' });
    const second = await orders(request(), db.env, { sub: 'customer-a' });
    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).duplicate, true);
    assert.equal(db.docs.get('products/prod-a').reservedStock, 2);
  } finally { db.restore(); }
});

test('rechaza reutilizar clave con otro cuerpo, stock insuficiente y producto no publicado', async () => {
  const db = harness();
  try {
    await orders(checkoutRequest([{ productId: 'prod-a', quantity: 1 }]), db.env, { sub: 'customer-a' });
    const changed = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 2 }]), db.env, { sub: 'customer-a' });
    assert.equal(changed.status, 409);
    const exhausted = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 9 }], 'checkout-insufficient-key-1'), db.env, { sub: 'customer-b' });
    assert.equal(exhausted.status, 409);
    db.docs.set('products/prod-a', { ...db.docs.get('products/prod-a'), status: 'draft' });
    const draft = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 1 }], 'checkout-draft-key-00001'), db.env, { sub: 'customer-c' });
    assert.equal(draft.status, 409);
  } finally { db.restore(); }
});

test('historial y detalle aíslan pedidos; cancelación libera reserva una sola vez y vencimiento libera stock', async () => {
  const db = harness();
  try {
    const created = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 2 }]), db.env, { sub: 'customer-a' });
    const order = (await created.json()).data[0];
    assert.ok(order.id, JSON.stringify(order));
    assert.equal((await orders(new Request('https://worker.test/api/orders', { method: 'GET' }), db.env, { sub: 'customer-b' })).status, 200);
    const forbidden = await orders(new Request(`https://worker.test/api/orders/${order.id}`, { method: 'GET' }), db.env, { sub: 'customer-b' }, order.id);
    assert.equal(forbidden.status, 403);
    const merchantForbidden = await orders(new Request('https://worker.test/api/businesses/biz-a/orders', { method: 'GET' }), db.env, { sub: 'owner-b' }, undefined, 'biz-a');
    assert.equal(merchantForbidden.status, 403);
    const merchantList = await orders(new Request('https://worker.test/api/businesses/biz-a/orders', { method: 'GET' }), db.env, { sub: 'owner-a' }, undefined, 'biz-a');
    assert.equal((await merchantList.json()).data.length, 1);
    const canceled = await orders(new Request(`https://worker.test/api/orders/${order.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel' }) }), db.env, { sub: 'customer-a' }, order.id);
    assert.equal(canceled.status, 200);
    assert.equal(db.docs.get('products/prod-a').reservedStock, 0);
    await orders(new Request(`https://worker.test/api/orders/${order.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel' }) }), db.env, { sub: 'customer-a' }, order.id);
    assert.equal(db.docs.get('products/prod-a').reservedStock, 0);

    const created2 = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 1 }], 'checkout-expiry-key-00001'), db.env, { sub: 'customer-a' });
    const expiredOrder = (await created2.json()).data[0];
    const reservationPath = `inventoryReservations/${expiredOrder.reservationId}`;
    db.docs.set(reservationPath, { ...db.docs.get(reservationPath), expiresAt: new Date(Date.now() - 1000).toISOString() });
    db.docs.set(`orders/${expiredOrder.id}`, { ...db.docs.get(`orders/${expiredOrder.id}`), reservationExpiresAt: new Date(Date.now() - 1000).toISOString() });
    assert.equal(await expireMarketplaceOrderReservation(db.env, expiredOrder.id), true);
    assert.equal(db.docs.get('products/prod-a').reservedStock, 0);
    assert.equal(db.docs.get(`orders/${expiredOrder.id}`).paymentStatus, 'expired');
  } finally { db.restore(); }
});

test('no reserva dos veces las últimas existencias y no permite cancelar un pedido con pago en proceso', async () => {
  const db = harness();
  try {
    db.docs.set('products/prod-a', { ...db.docs.get('products/prod-a'), stock: 1 });
    const created = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 1 }], 'checkout-last-unit-key-001'), db.env, { sub: 'customer-a' });
    assert.equal(created.status, 201);
    const second = await orders(checkoutRequest([{ productId: 'prod-a', quantity: 1 }], 'checkout-last-unit-key-002'), db.env, { sub: 'customer-b' });
    assert.equal(second.status, 409);
    const order = (await created.json()).data[0];
    db.docs.set(`orders/${order.id}`, { ...db.docs.get(`orders/${order.id}`), paymentStatus: 'pending' });
    const cancel = await orders(new Request(`https://worker.test/api/orders/${order.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel' }) }), db.env, { sub: 'customer-a' }, order.id);
    assert.equal(cancel.status, 409);
    assert.equal(db.docs.get('products/prod-a').reservedStock, 1);
  } finally { db.restore(); }
});
