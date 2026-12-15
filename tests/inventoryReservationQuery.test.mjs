import test from 'node:test';
import assert from 'node:assert/strict';
import { FirestoreAdmin } from '../backend/src/services/firestoreAdmin.ts';

test('consulta solamente reservas activas vencidas con orden y límite acotados', async () => {
  const previousFetch = globalThis.fetch;
  let query;
  let url;
  globalThis.fetch = async (_input, init = {}) => {
    url = String(_input);
    query = JSON.parse(String(init.body)).structuredQuery;
    return Response.json([]);
  };
  try {
    const store = new FirestoreAdmin({
      APP_ENV: 'development', FIREBASE_PROJECT_ID: 'demo-digitalizandomx',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {},
    });
    const dueDate = '2026-12-10T12:00:00.000Z';
    assert.deepEqual(await store.queryExpiredReservations(dueDate, 10), []);
    assert.equal(query.from[0].collectionId, 'inventoryReservations');
    assert.equal(query.where.compositeFilter.filters[0].fieldFilter.field.fieldPath, 'status');
    assert.equal(query.where.compositeFilter.filters[0].fieldFilter.value.stringValue, 'active');
    assert.equal(query.where.compositeFilter.filters[1].fieldFilter.field.fieldPath, 'expiresAt');
    assert.equal(query.where.compositeFilter.filters[1].fieldFilter.op, 'LESS_THAN_OR_EQUAL');
    assert.deepEqual(query.orderBy, [{ field: { fieldPath: 'expiresAt' }, direction: 'ASCENDING' }]);
    assert.equal(query.limit, 10);
    assert.equal(url, 'http://127.0.0.1:8080/v1/projects/demo-digitalizandomx/databases/(default)/documents:runQuery');
  } finally { globalThis.fetch = previousFetch; }
});

test('limita el tamaño máximo de la pasada del worker', async () => {
  const previousFetch = globalThis.fetch;
  let query;
  globalThis.fetch = async (_input, init = {}) => {
    query = JSON.parse(String(init.body)).structuredQuery;
    return Response.json([]);
  };
  try {
    const store = new FirestoreAdmin({ APP_ENV: 'development', FIREBASE_PROJECT_ID: 'demo-digitalizandomx', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {} });
    await store.queryExpiredReservations('2026-12-10T12:00:00.000Z', 5000);
    assert.equal(query.limit, 200);
  } finally { globalThis.fetch = previousFetch; }
});

test('consulta ambos estados de reserva Pey inciertos por antigüedad sin incluir expiración ni mutación', async () => {
  const previousFetch = globalThis.fetch;
  const queries = [];
  globalThis.fetch = async (_input, init = {}) => {
    queries.push(JSON.parse(String(init.body)).structuredQuery);
    return Response.json([]);
  };
  try {
    const store = new FirestoreAdmin({ APP_ENV: 'development', FIREBASE_PROJECT_ID: 'demo-digitalizandomx', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {} });
    const before = '2026-12-12T12:00:00.000Z';
    assert.deepEqual(await store.queryStalePeyReservations(before, 900), []);
    assert.equal(queries.length, 2);
    assert.deepEqual(queries.map((query) => query.where.compositeFilter.filters[0].fieldFilter.value.stringValue).sort(), ['provider_creation_in_flight', 'provider_result_unknown']);
    for (const query of queries) {
      assert.equal(query.from[0].collectionId, 'inventoryReservations');
      assert.equal(query.where.compositeFilter.filters[1].fieldFilter.field.fieldPath, 'updatedAt');
      assert.equal(query.where.compositeFilter.filters[1].fieldFilter.op, 'LESS_THAN_OR_EQUAL');
      assert.equal(query.orderBy[0].field.fieldPath, 'updatedAt');
      assert.equal(query.limit, 100);
    }
  } finally { globalThis.fetch = previousFetch; }
});

test('FirestoreAdmin uses the Emulator owner token only for the isolated local demo project', async () => {
  const previousFetch = globalThis.fetch;
  let authorization;
  globalThis.fetch = async (_input, init = {}) => {
    authorization = new Headers(init.headers).get('Authorization');
    return Response.json({ name: 'projects/demo-digitalizandomx/databases/(default)/documents/businesses/shop-a', fields: { name: { stringValue: 'Test' } } });
  };
  try {
    const store = new FirestoreAdmin({ APP_ENV: 'development', FIREBASE_PROJECT_ID: 'demo-digitalizandomx', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {} });
    await store.get('businesses', 'shop-a');
    assert.equal(authorization, 'Bearer owner');
  } finally { globalThis.fetch = previousFetch; }
});

test('FirestoreAdmin refuses Emulator configuration outside the demo project or development', async () => {
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({}); };
  try {
    for (const env of [
      { APP_ENV: 'production', FIREBASE_PROJECT_ID: 'demo-digitalizandomx' },
      { APP_ENV: 'development', FIREBASE_PROJECT_ID: 'digitalizandomx-202fe' },
    ]) {
      const store = new FirestoreAdmin({ ...env, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {} });
      await assert.rejects(store.get('businesses', 'shop-a'), /requires APP_ENV=development/);
    }
    assert.equal(called, false);
  } finally { globalThis.fetch = previousFetch; }
});

test('FirestoreAdmin reads documents inside transactions through batchGet JSON body', async () => {
  const previousFetch = globalThis.fetch;
  let calledUrl;
  let calledInit;
  globalThis.fetch = async (input, init = {}) => {
    calledUrl = String(input);
    calledInit = init;
    return new Response(`${JSON.stringify({ found: { name: 'projects/demo-digitalizandomx/databases/(default)/documents/products/product-a', fields: { stock: { integerValue: '4' } } } })}\n`, { status: 200 });
  };
  try {
    const store = new FirestoreAdmin({ APP_ENV: 'development', FIREBASE_PROJECT_ID: 'demo-digitalizandomx', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {} });
    const result = await store.get('products', 'product-a', 'opaque-transaction');
    assert.equal(calledUrl, 'http://127.0.0.1:8080/v1/projects/demo-digitalizandomx/databases/(default)/documents:batchGet');
    assert.equal(calledInit.method, 'POST');
    assert.deepEqual(JSON.parse(calledInit.body), {
      documents: ['projects/demo-digitalizandomx/databases/(default)/documents/products/product-a'],
      transaction: 'opaque-transaction',
    });
    assert.equal(new Headers(calledInit.headers).get('Authorization'), 'Bearer owner');
    assert.equal(result.stock, 4);
  } finally { globalThis.fetch = previousFetch; }
});

// Verifica el manejo de errores HTTP de Firestore usando únicamente mocks.
async function assertFirestoreHttpError(response, expected) {
  const previousFetch = globalThis.fetch;

  globalThis.fetch = async () => response;

  try {
    const store = new FirestoreAdmin({
      APP_ENV: 'development',
      FIREBASE_PROJECT_ID: 'demo-digitalizandomx',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      CORS_ALLOWED_ORIGINS: '',
      MEDIA_BUCKET: {},
    });

    await assert.rejects(
      store.get('businesses', 'shop-a'),
      (error) => {
        assert.equal(error.code, expected.code);
        assert.equal(error.status, expected.status);
        assert.equal(error.providerCode, expected.providerCode);
        return true;
      },
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

test('FirestoreAdmin detects an existing document reservation', async () => {
  await assertFirestoreHttpError(
    Response.json(
      {
        error: {
          code: 409,
          status: 'ALREADY_EXISTS',
          message: 'Document already exists.',
        },
      },
      { status: 409 },
    ),
    {
      code: 'FIRESTORE_DOCUMENT_ALREADY_EXISTS',
      status: 409,
      providerCode: 'ALREADY_EXISTS',
    },
  );
});

test('FirestoreAdmin detects a failed write precondition', async () => {
  await assertFirestoreHttpError(
    Response.json(
      {
        error: {
          code: 400,
          status: 'FAILED_PRECONDITION',
          message: 'The write precondition was not met.',
        },
      },
      { status: 400 },
    ),
    {
      code: 'FIRESTORE_PRECONDITION_FAILED',
      status: 409,
      providerCode: 'FAILED_PRECONDITION',
    },
  );
});

test('FirestoreAdmin detects concurrent transaction conflicts', async () => {
  await assertFirestoreHttpError(
    Response.json(
      {
        error: {
          code: 409,
          status: 'ABORTED',
          message: 'Transaction was aborted.',
        },
      },
      { status: 409 },
    ),
    {
      code: 'FIRESTORE_CONCURRENT_MODIFICATION',
      status: 409,
      providerCode: 'ABORTED',
    },
  );
});

test('FirestoreAdmin preserves composite index error classification', async () => {
  await assertFirestoreHttpError(
    Response.json(
      {
        error: {
          code: 400,
          status: 'FAILED_PRECONDITION',
          message: 'The query requires an index.',
        },
      },
      { status: 400 },
    ),
    {
      code: 'FIRESTORE_INDEX_REQUIRED',
      status: 503,
      providerCode: 'FAILED_PRECONDITION',
    },
  );
});
