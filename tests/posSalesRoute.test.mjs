import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { posSales } from '../backend/src/routes/posSales.ts';

const encodeValue = (input) => typeof input === 'string' ? { stringValue: input }
  : typeof input === 'boolean' ? { booleanValue: input }
    : typeof input === 'number' ? (Number.isInteger(input) ? { integerValue: String(input) } : { doubleValue: input })
      : Array.isArray(input) ? { arrayValue: { values: input.map(encodeValue) } }
        : { mapValue: { fields: Object.fromEntries(Object.entries(input).map(([key, item]) => [key, encodeValue(item)])) } };
const fields = (record) => Object.fromEntries(Object.entries(record).map(([key, item]) => [key, encodeValue(item)]));

function harness(uid = 'owner-a') {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const documents = new Map([
    ['businesses/biz-a', { name: 'projects/pos-test/databases/(default)/documents/businesses/biz-a', fields: fields({ ownerId: uid, status: 'draft', enabledSystems: ['pos'] }) }],
    ['products/product-a', { name: 'projects/pos-test/databases/(default)/documents/products/product-a', fields: fields({ businessId: 'biz-a', name: 'Café', sku: 'CF-1', unitPrice: 25, stock: 5, minStock: 1, status: 'draft' }) }],
  ]);
  let commits = 0;
  let txSequence = 0;
  let failNextRequest = false;
  let lastQuery;
  let lastCommit;
  let queryFailure;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
    if (failNextRequest) { failNextRequest = false; return new Response('', { status: 503 }); }
    const path = decodeURIComponent(url.pathname.split('/documents')[1] ?? '').replace(/^\//, '');
    if (path === ':beginTransaction') return Response.json({ transaction: `tx-${++txSequence}` });
    if (path === ':rollback') return Response.json({});
    if (path === ':batchGet') {
      const body = JSON.parse(String(init.body));
      const rows = body.documents.map((name) => {
        const resourcePrefix = 'projects/pos-test/databases/(default)/documents/';
        const key = name.slice(resourcePrefix.length);
        const document = documents.get(key);
        return document ? { found: document } : { missing: name };
      });
      return new Response(rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
    }
    if (path === ':runQuery') {
      lastQuery = { url: url.toString(), method: init.method, body: JSON.parse(String(init.body)) };
      return queryFailure ? Response.json(queryFailure.body, { status: queryFailure.status }) : new Response('[]', { status: 200 });
    }
    if (path === ':commit') {
      commits++;
      const body = JSON.parse(String(init.body));
      lastCommit = body;
      for (const write of body.writes) {
        const resourcePrefix = 'projects/pos-test/databases/(default)/documents/';
        assert.ok(write.update.name.startsWith(resourcePrefix), 'Firestore write names must be canonical resource names, not REST URLs.');
        const parts = write.update.name.slice(resourcePrefix.length).split('/');
        const key = `${parts[0]}/${parts[1]}`;
        const existing = documents.get(key);
        if (write.currentDocument?.exists === false && existing) return new Response('', { status: 409 });
        const nextFields = { ...(existing?.fields ?? {}) };
        for (const [field, encoded] of Object.entries(write.update.fields)) {
          if (!write.updateMask?.fieldPaths || write.updateMask.fieldPaths.includes(field)) nextFields[field] = encoded;
        }
        documents.set(key, { name: write.update.name, fields: nextFields });
      }
      return Response.json({ writeResults: [] });
    }
    if (init.method === 'POST') return new Response('[]', { status: 200 });
    const doc = documents.get(path);
    return doc ? Response.json(doc) : new Response('', { status: 404 });
  };

  return {
    env: { FIREBASE_PROJECT_ID: 'pos-test', FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'worker@pos-test.iam.gserviceaccount.com', private_key: privateKey }) },
    documents,
    get commits() { return commits; },
    get lastQuery() { return lastQuery; },
    get lastCommit() { return lastCommit; },
    failQuery(status, body) { queryFailure = { status, body }; },
    failNextRequest() { failNextRequest = true; },
    restore() { globalThis.fetch = originalFetch; },
  };
}

function request(idempotencyKey, overrides = {}) {
  return new Request('https://worker.test/api/businesses/biz-a/pos/sales', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ productId: 'product-a', quantity: 2 }], discountPercent: 0, paymentMethod: 'cash', ...overrides }),
  });
}

test('registra venta e inventario en un commit; la repetición idempotente no los duplica', async () => {
  const db = harness();
  try {
    const claims = { sub: 'owner-a' };
    const first = await posSales(request('request-key-0001'), db.env, claims, 'biz-a');
    assert.equal(first.status, 201);
    const sale = (await first.json()).data;
    assert.equal(sale.total, 50);
    assert.equal(db.documents.get('products/product-a').fields.stock.integerValue, '3');
    assert.equal(db.documents.get(`posSales/${sale.saleId}`).fields.paymentStatus.stringValue, 'paid');
    assert.ok(db.lastCommit.writes.every((write) => write.update.name.startsWith('projects/pos-test/databases/(default)/documents/')));
    assert.ok(db.lastCommit.writes.every((write) => !write.update.name.startsWith('https://')));
    const movement = [...db.documents.entries()].find(([key]) => key.startsWith('inventoryMovements/'))?.[1];
    assert.equal(movement.fields.quantityDelta.integerValue, '-2');
    assert.equal([...db.documents.keys()].filter((key) => key.startsWith('posSaleEvents/')).length, 1);
    assert.equal(db.commits, 1);

    const retry = await posSales(request('request-key-0001'), db.env, claims, 'biz-a');
    assert.equal(retry.status, 200);
    assert.equal((await retry.json()).duplicate, true);
    assert.equal(db.documents.get('products/product-a').fields.stock.integerValue, '3');
    assert.equal(db.commits, 1);

    const reused = await posSales(request('request-key-0001', { paymentMethod: 'external_terminal' }), db.env, claims, 'biz-a');
    assert.equal(reused.status, 409);
    assert.equal(db.commits, 1);
  } finally { db.restore(); }
});

test('rechaza existencias insuficientes sin crear venta ni movimiento', async () => {
  const db = harness();
  try {
    const result = await posSales(request('request-key-0004', { items: [{ productId: 'product-a', quantity: 6 }] }), db.env, { sub: 'owner-a' }, 'biz-a');
    assert.equal(result.status, 409);
    assert.equal(db.commits, 0);
    assert.equal(db.documents.get('products/product-a').fields.stock.integerValue, '5');
  } finally { db.restore(); }
});

test('devuelve error de persistencia ante una falla de Firestore, sin afirmar éxito', async () => {
  const db = harness();
  const originalError = console.error;
  console.error = () => undefined;
  try {
    db.failNextRequest();
    const result = await posSales(request('request-key-0006'), db.env, { sub: 'owner-a' }, 'biz-a');
    assert.equal(result.status, 503);
    assert.equal(db.commits, 0);
    assert.equal([...db.documents.keys()].filter((key) => key.startsWith('posSales/')).length, 0);
  } finally { db.restore(); console.error = originalError; }
});

test('explica la falta del secreto de servicio sin revelar datos privados', async () => {
  const originalError = console.error;
  console.error = () => undefined;
  try {
    const result = await posSales(new Request('https://worker.test/api/businesses/biz-a/pos/sales'), {
      APP_ENV: 'development', FIREBASE_PROJECT_ID: 'pos-test', CORS_ALLOWED_ORIGINS: '',
    }, { sub: 'owner-a' }, 'biz-a');
    assert.equal(result.status, 503);
    const body = await result.json();
    assert.equal(body.error.code, 'FIREBASE_SERVICE_ACCOUNT_MISSING');
    assert.match(body.error.message, /FIREBASE_SERVICE_ACCOUNT_JSON/);
  } finally { console.error = originalError; }
});

test('envía a Firestore una consulta estructurada con colección, filtros, orden y límite esperados', async () => {
  const db = harness();
  try {
    const response = await posSales(new Request('https://worker.test/api/businesses/biz-a/pos/sales?startDate=2026-12-01&endDate=2026-12-08&limit=10'), db.env, { sub: 'owner-a' }, 'biz-a');
    assert.equal(response.status, 200);
    assert.equal(db.lastQuery.method, 'POST');
    assert.match(db.lastQuery.url, /\/documents:runQuery$/);
    assert.deepEqual(db.lastQuery.body, {
      structuredQuery: {
        from: [{ collectionId: 'posSales' }],
        where: { compositeFilter: { op: 'AND', filters: [
          { fieldFilter: { field: { fieldPath: 'businessId' }, op: 'EQUAL', value: { stringValue: 'biz-a' } } },
          { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: '2026-12-01T00:00:00.000Z' } } },
          { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'LESS_THAN', value: { timestampValue: '2026-12-09T00:00:00.000Z' } } },
        ] } },
        orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
        limit: 10,
      },
    });
  } finally { db.restore(); }
});

test('traduce los errores HTTP 400 originales de Firestore en diagnóstico claro', async () => {
  const db = harness();
  try {
    db.failQuery(400, [{ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Invalid structuredQuery: unexpected filter field.' } }]);
    const invalid = await posSales(new Request('https://worker.test/api/businesses/biz-a/pos/sales'), db.env, { sub: 'owner-a' }, 'biz-a');
    assert.equal(invalid.status, 503);
    const invalidBody = await invalid.json();
    assert.equal(invalidBody.error.code, 'FIRESTORE_INVALID_QUERY');
    assert.match(invalidBody.error.message, /unexpected filter field/);

    db.failQuery(400, [{ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Document name is malformed at index 0.' } }]);
    const malformedResource = await posSales(new Request('https://worker.test/api/businesses/biz-a/pos/sales'), db.env, { sub: 'owner-a' }, 'biz-a');
    assert.equal((await malformedResource.json()).error.code, 'FIRESTORE_INVALID_QUERY');

    db.failQuery(400, [{ error: { code: 400, status: 'FAILED_PRECONDITION', message: 'The query requires an index.' } }]);
    const missingIndex = await posSales(new Request('https://worker.test/api/businesses/biz-a/pos/sales'), db.env, { sub: 'owner-a' }, 'biz-a');
    assert.equal((await missingIndex.json()).error.code, 'FIRESTORE_INDEX_REQUIRED');
  } finally { db.restore(); }
});

test('rechaza otro propietario y conserva el hecho financiero al registrar reversa comercial', async () => {
  const db = harness();
  try {
    const denied = await posSales(request('request-key-0002'), db.env, { sub: 'owner-b' }, 'biz-a');
    assert.equal(denied.status, 403);
    assert.equal(db.commits, 0);

    const created = await posSales(request('request-key-0003'), db.env, { sub: 'owner-a' }, 'biz-a');
    const sale = (await created.json()).data;
    const reversal = await posSales(new Request('https://worker.test/refund', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Cliente devolvió el producto', refundMethod: 'cash' }) }), db.env, { sub: 'owner-a' }, 'biz-a', sale.saleId, 'refund');
    assert.equal(reversal.status, 200, await reversal.clone().text());
    const reversedSale = (await reversal.json()).data;
    assert.equal(reversedSale.status, 'completed');
    assert.equal(reversedSale.paymentStatus, 'paid');
    assert.equal(reversedSale.commercialReversalStatus, 'returned');
    assert.equal(reversedSale.refundStatus, 'requested');
    assert.equal(reversedSale.inventoryApplied, true, 'conserva el hecho histórico de que el inventario original fue descontado');
    assert.equal(db.documents.get('products/product-a').fields.stock.integerValue, '5');

    const repeated = await posSales(new Request('https://worker.test/refund', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Cliente devolvió el producto', refundMethod: 'cash' }) }), db.env, { sub: 'owner-a' }, 'biz-a', sale.saleId, 'refund');
    assert.equal(repeated.status, 409);
    assert.equal(db.documents.get('products/product-a').fields.stock.integerValue, '5');

    const evidence = await posSales(new Request('https://worker.test/refund-evidence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 50, externalReference: 'BANK-REF-1234' }) }), db.env, { sub: 'owner-a' }, 'biz-a', sale.saleId, 'refund-evidence');
    assert.equal(evidence.status, 200);
    const evidencedSale = (await evidence.json()).data;
    assert.equal(evidencedSale.paymentStatus, 'paid');
    assert.equal(evidencedSale.refundStatus, 'evidence_submitted');
    assert.equal(evidencedSale.refundedAt, undefined, 'el sistema no declara devolución bancaria confirmada');
    const evidenceEvent = db.documents.get(`posSaleEvents/refund_evidence_${sale.saleId}`);
    assert.equal(evidenceEvent.fields.verificationStatus.stringValue, 'unverified');
    const evidenceRetry = await posSales(new Request('https://worker.test/refund-evidence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 50, externalReference: 'BANK-REF-1234' }) }), db.env, { sub: 'owner-a' }, 'biz-a', sale.saleId, 'refund-evidence');
    assert.equal(evidenceRetry.status, 200);
    assert.equal((await evidenceRetry.json()).duplicate, true);
    const alteredEvidence = await posSales(new Request('https://worker.test/refund-evidence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 50, externalReference: 'BANK-REF-OTHER' }) }), db.env, { sub: 'owner-a' }, 'biz-a', sale.saleId, 'refund-evidence');
    assert.equal(alteredEvidence.status, 409, 'la evidencia original no se sobrescribe');

    const secondCreated = await posSales(request('request-key-0005'), db.env, { sub: 'owner-a' }, 'biz-a');
    const secondSale = (await secondCreated.json()).data;
    const cancelled = await posSales(new Request('https://worker.test/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'Venta capturada por error' }) }), db.env, { sub: 'owner-a' }, 'biz-a', secondSale.saleId, 'cancel');
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).data.paymentStatus, 'paid');
    assert.equal(db.documents.get(`posSales/${secondSale.saleId}`).fields.commercialReversalStatus.stringValue, 'cancelled');
    assert.equal(db.documents.get('products/product-a').fields.stock.integerValue, '5');
  } finally { db.restore(); }
});

