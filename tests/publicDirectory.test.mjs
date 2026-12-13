import test from 'node:test';
import assert from 'node:assert/strict';
import { publicDirectory } from '../backend/src/routes/publicDirectory.ts';

const stringValue = (stringValue) => ({ stringValue });
const integerValue = (integerValue) => ({ integerValue: String(integerValue) });
const record = (name, fields) => ({ name: `projects/demo-digitalizandomx/databases/(default)/documents/${name}`, fields });

test('public directory includes only products of valid published businesses and projects safe fields', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init = {}) => {
    const { structuredQuery } = JSON.parse(String(init.body));
    const collectionId = structuredQuery.from[0].collectionId;
    const docs = collectionId === 'businesses' ? [
      record('businesses/published', {
        name: stringValue('Negocio demo'), categoryId: stringValue('cafeterias'), city: stringValue('Tepic'),
        status: stringValue('published'), ownerId: stringValue('private-owner'), bankAccountId: stringValue('private-beneficiary'),
      }),
    ] : [
      record('products/visible', {
        businessId: stringValue('published'), name: stringValue('Visible'), status: stringValue('published'),
        stock: integerValue(8), reservedStock: integerValue(3), unitPrice: integerValue(25), cost: integerValue(8),
      }),
      record('products/hidden-business', {
        businessId: stringValue('draft-business'), name: stringValue('Debe quedar fuera'), status: stringValue('published'),
        stock: integerValue(4), reservedStock: integerValue(0), unitPrice: integerValue(60),
      }),
    ];
    return new Response(JSON.stringify(docs.map((document) => ({ document }))), { status: 200 });
  };

  try {
    const response = await publicDirectory(new Request('http://worker.local/api/directory'), {
      APP_ENV: 'development', FIREBASE_PROJECT_ID: 'demo-digitalizandomx',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', CORS_ALLOWED_ORIGINS: '', MEDIA_BUCKET: {},
    });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.businesses.length, 1);
    assert.equal(data.businesses[0].ownerId, undefined);
    assert.equal(data.businesses[0].bankAccountId, undefined);
    assert.equal(data.businesses[0].productCount, 1);
    assert.equal(data.products.length, 1);
    assert.equal(data.products[0].businessId, 'published');
    assert.equal(data.products[0].availableStock, 5);
    assert.equal(data.products[0].reservedStock, undefined);
    assert.equal(data.products[0].cost, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
