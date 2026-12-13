import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { applyActionCode, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, getAuth, sendEmailVerification } from 'firebase/auth';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import worker from '../backend/src/index.ts';
import { expireMarketplaceOrderReservation } from '../backend/src/routes/orders.ts';
import { expireDueInventoryReservations } from '../backend/src/routes/peyPayments.ts';
import { seedDemo } from '../scripts/seed-demo.mjs';

const PROJECT_ID = 'demo-digitalizandomx';
const AUTH_HOST = '127.0.0.1:9099';
const FIRESTORE_HOST = '127.0.0.1:8080';
const rulesText = await (await import('node:fs/promises')).readFile('firestore.rules', 'utf8');
const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: { host: '127.0.0.1', port: 8080, rules: rulesText },
});
const createdApps = [];
const createdUsers = [];
const workerEnv = {
  APP_ENV: 'development',
  FIREBASE_PROJECT_ID: PROJECT_ID,
  FIRESTORE_EMULATOR_HOST: FIRESTORE_HOST,
  FIREBASE_AUTH_EMULATOR_ENABLED: 'true',
  FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST,
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
  PEY_ENABLED: 'false',
  PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED: 'false',
  MEDIA_BUCKET: {},
};

async function newUser(label, { verified = true } = {}) {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'demo-api-key', authDomain: `${PROJECT_ID}.firebaseapp.com` }, `worker-emulator-${label}-${crypto.randomUUID()}`);
  createdApps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const credential = await createUserWithEmailAndPassword(auth, `worker-${label}-${crypto.randomUUID()}@example.test`, `Test-${crypto.randomUUID()}!a1`);
  createdUsers.push(credential.user);
  let token = await credential.user.getIdToken(true);
  if (verified) {
    await sendEmailVerification(credential.user);
    const response = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/oobCodes`);
    assert.equal(response.ok, true);
    const { oobCodes } = await response.json();
    const verification = oobCodes.find((entry) => entry.email === credential.user.email && entry.requestType === 'VERIFY_EMAIL');
    assert.ok(verification?.oobCode, 'Auth Emulator debe exponer el código generado localmente.');
    await applyActionCode(auth, verification.oobCode);
    await credential.user.reload();
    assert.equal(credential.user.emailVerified, true);
    token = await credential.user.getIdToken(true);
  }
  return { uid: credential.user.uid, token };
}

async function seed(businessId, ownerId, productId, stock) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `businesses/${businessId}`), {
      ownerId, name: `Sandbox ${businessId}`, status: 'published', enabledSystems: ['pos'],
      acceptsOrders: true, onlineOrderingEnabled: true,
    });
    await setDoc(doc(db, `products/${productId}`), {
      businessId, name: `Product ${productId}`, status: 'published', available: true,
      active: true, unitPrice: 12.5, price: 12.5, stock, reservedStock: 0,
    });
  });
}

async function read(path) {
  let result;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    result = (await getDoc(doc(context.firestore(), path))).data();
  });
  return result;
}

async function call(path, { token, method = 'GET', body, idempotencyKey, origin = 'http://localhost:5173' }) {
  const headers = { Authorization: `Bearer ${token}`, Origin: origin };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const request = new Request(`http://worker.local${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const response = await worker.fetch(request, workerEnv);
  return { response, json: await response.json() };
}

async function makeOrder(token, productId, key) {
  return call('/api/orders', {
    token,
    method: 'POST',
    idempotencyKey: key,
    body: {
      items: [{ productId, quantity: 1, unitPrice: 0.01, businessId: 'attacker-supplied' }],
      contact: { fullName: 'Test customer', phone: '5551234567', email: 'customer@example.test', deliveryMethod: 'pickup' },
      total: 0.01,
    },
  });
}

test('Worker HTTP handler uses Auth and Firestore Emulators for persisted checkout, idempotency, ownership and reservations', async (t) => {
  await testEnv.clearFirestore();
  const owner = await newUser('owner');
  const customerA = await newUser('customer-a');
  const customerB = await newUser('customer-b');
  const unverified = await newUser('unverified', { verified: false });
  const businessId = `emu-business-${crypto.randomUUID()}`;
  const productId = `emu-product-${crypto.randomUUID()}`;
  await seed(businessId, owner.uid, productId, 1);

  try {
    await t.test('unverified email is blocked in the Worker and invalid tokens are unauthorized', async () => {
      const denied = await makeOrder(unverified.token, productId, `unverified-${crypto.randomUUID()}`);
      assert.equal(denied.response.status, 403);
      assert.equal(denied.json.error.code, 'EMAIL_NOT_VERIFIED');
      const invalid = await call('/api/orders', { token: 'invalid.token.value', method: 'GET' });
      assert.equal(invalid.response.status, 401);
      assert.equal(invalid.json.error.code, 'UNAUTHORIZED');
    });

  await t.test('registration consents are written by Worker once and cannot be forged by extra client fields', async () => {
    const body = { acceptTerms: true, acceptPrivacy: true };
    const saved = await call('/api/account/consents', { token: unverified.token, method: 'POST', body });
    assert.equal(saved.response.status, 201, JSON.stringify(saved.json));
    assert.equal(saved.json.data.recorded, true);
    const duplicate = await call('/api/account/consents', { token: unverified.token, method: 'POST', body });
    assert.equal(duplicate.response.status, 200);
    assert.equal(duplicate.json.data.duplicate, true);
    const forged = await call('/api/account/consents', { token: unverified.token, method: 'POST', body: { ...body, userId: owner.uid, documentVersion: 'client-chosen' } });
    assert.equal(forged.response.status, 400);
    let records = [];
    await testEnv.withSecurityRulesDisabled(async (context) => {
      records = (await getDocs(collection(context.firestore(), 'consentEvents'))).docs.map((snapshot) => snapshot.data());
    });
    assert.equal(records.length, 2);
    assert.ok(records.every((item) => item.userId === unverified.uid && item.action === 'accepted' && item.acceptedAt));
    assert.deepEqual(new Set(records.map((item) => item.documentType)), new Set(['terms', 'privacy']));
  });

    await t.test('checkout creates persisted order and reservation, recalculates price, and idempotent retry does not reserve twice', async () => {
      const key = `checkout-key-${crypto.randomUUID()}`;
      const first = await makeOrder(customerA.token, productId, key);
      assert.equal(first.response.status, 201, JSON.stringify(first.json));
      const order = first.json.data[0];
      assert.equal(order.ownerId, owner.uid);
      assert.equal(order.totalMinor, 1250);
      assert.equal(order.items[0].unitPriceMinor, 1250);
      assert.equal(order.paymentStatus, 'unpaid');
      const duplicate = await makeOrder(customerA.token, productId, key);
      assert.equal(duplicate.response.status, 200, JSON.stringify(duplicate.json));
      assert.equal(duplicate.json.duplicate, true);
      assert.equal(duplicate.json.data[0].id, order.id);
      const savedOrder = await read(`orders/${order.id}`);
      const reservation = await read(`inventoryReservations/${savedOrder.reservationId}`);
      const savedProduct = await read(`products/${productId}`);
      assert.equal(savedOrder.orderStatus, 'pending');
      assert.equal(reservation.status, 'active');
      assert.equal(savedProduct.reservedStock, 1);
    });

    await t.test('two authenticated customers contend for last unit; only one order reserves stock', async () => {
      const concurrentBusiness = `emu-business-${crypto.randomUUID()}`;
      const concurrentProduct = `emu-product-${crypto.randomUUID()}`;
      await seed(concurrentBusiness, owner.uid, concurrentProduct, 1);
      const attempts = await Promise.all([
        makeOrder(customerA.token, concurrentProduct, `concurrent-a-${crypto.randomUUID()}`),
        makeOrder(customerB.token, concurrentProduct, `concurrent-b-${crypto.randomUUID()}`),
      ]);
      const success = attempts.filter((item) => item.response.status === 201);
      assert.equal(success.length, 1, JSON.stringify(attempts.map((item) => ({ status: item.response.status, body: item.json }))));
      assert.ok(attempts.every((item) => [201, 409].includes(item.response.status)));
      const savedProduct = await read(`products/${concurrentProduct}`);
      assert.equal(savedProduct.stock, 1);
      assert.equal(savedProduct.reservedStock, 1);
    });

    await t.test('same idempotency key submitted concurrently creates one order and one reservation', async () => {
      const repeatBusiness = `emu-business-${crypto.randomUUID()}`;
      const repeatProduct = `emu-product-${crypto.randomUUID()}`;
      await seed(repeatBusiness, owner.uid, repeatProduct, 3);
      const key = `same-key-${crypto.randomUUID()}`;
      const attempts = await Promise.all([
        makeOrder(customerA.token, repeatProduct, key),
        makeOrder(customerA.token, repeatProduct, key),
      ]);
      assert.ok(attempts.every((item) => [200, 201].includes(item.response.status)), JSON.stringify(attempts.map((item) => ({ status: item.response.status, body: item.json }))));
      assert.equal(attempts.filter((item) => item.response.status === 201).length, 1);
      assert.equal(attempts.filter((item) => item.json.duplicate === true).length, 1);
      assert.equal((await read(`products/${repeatProduct}`)).reservedStock, 1);
    });

    await t.test('checkout separates businesses into independent orders and reservations', async () => {
      const businessA = `emu-business-${crypto.randomUUID()}`;
      const businessB = `emu-business-${crypto.randomUUID()}`;
      const productA = `emu-product-${crypto.randomUUID()}`;
      const productB = `emu-product-${crypto.randomUUID()}`;
      const ownerB = await newUser('owner-b');
      await seed(businessA, owner.uid, productA, 2);
      await seed(businessB, ownerB.uid, productB, 4);
      const result = await call('/api/orders', {
        token: customerA.token,
        method: 'POST',
        idempotencyKey: `multi-business-${crypto.randomUUID()}`,
        body: {
          items: [{ productId: productA, quantity: 1 }, { productId: productB, quantity: 2 }],
          contact: { fullName: 'Test customer', phone: '5551234567', email: 'customer@example.test', deliveryMethod: 'pickup' },
        },
      });
      assert.equal(result.response.status, 201, JSON.stringify(result.json));
      assert.equal(result.json.data.length, 2);
      assert.deepEqual(new Set(result.json.data.map((order) => order.businessId)), new Set([businessA, businessB]));
      assert.deepEqual(result.json.data.map((order) => order.totalMinor).sort((a, b) => a - b), [1250, 2500]);
      assert.equal((await read(`products/${productA}`)).reservedStock, 1);
      assert.equal((await read(`products/${productB}`)).reservedStock, 2);
    });

    await t.test('cancellation retries release a reservation once and do not change inventory on duplicate calls', async () => {
      const cancelBusiness = `emu-business-${crypto.randomUUID()}`;
      const cancelProduct = `emu-product-${crypto.randomUUID()}`;
      await seed(cancelBusiness, owner.uid, cancelProduct, 2);
      const placed = await makeOrder(customerA.token, cancelProduct, `cancel-${crypto.randomUUID()}`);
      assert.equal(placed.response.status, 201, JSON.stringify(placed.json));
      const order = placed.json.data[0];
      const cancel = () => call(`/api/orders/${order.id}`, { token: customerA.token, method: 'POST', body: { action: 'cancel' } });
      const concurrent = await Promise.all([cancel(), cancel()]);
      assert.ok(concurrent.every((item) => [200, 409].includes(item.response.status)), JSON.stringify(concurrent.map((item) => ({ status: item.response.status, body: item.json }))));
      assert.equal((await cancel()).response.status, 200);
      const reservation = await read(`inventoryReservations/${order.reservationId}`);
      assert.equal(reservation.status, 'cancelled');
      assert.equal((await read(`products/${cancelProduct}`)).reservedStock, 0);
    });

    await t.test('payment pending or paid blocks cancellation without releasing reserved stock', async () => {
      for (const paymentStatus of ['pending', 'paid']) {
        const protectedBusiness = `emu-business-${crypto.randomUUID()}`;
        const protectedProduct = `emu-product-${crypto.randomUUID()}`;
        await seed(protectedBusiness, owner.uid, protectedProduct, 2);
        const placed = await makeOrder(customerA.token, protectedProduct, `protected-${paymentStatus}-${crypto.randomUUID()}`);
        assert.equal(placed.response.status, 201, JSON.stringify(placed.json));
        const order = placed.json.data[0];
        await testEnv.withSecurityRulesDisabled(async (context) => {
          await updateDoc(doc(context.firestore(), `orders/${order.id}`), { paymentStatus });
        });
        const cancelled = await call(`/api/orders/${order.id}`, { token: customerA.token, method: 'POST', body: { action: 'cancel' } });
        assert.equal(cancelled.response.status, 409, JSON.stringify(cancelled.json));
        assert.equal((await read(`inventoryReservations/${order.reservationId}`)).status, 'active');
        assert.equal((await read(`products/${protectedProduct}`)).reservedStock, 1);
      }
    });

    await t.test('cancel and expiration racing over the same reservation release stock at most once', async () => {
      const raceBusiness = `emu-business-${crypto.randomUUID()}`;
      const raceProduct = `emu-product-${crypto.randomUUID()}`;
      await seed(raceBusiness, owner.uid, raceProduct, 1);
      const placed = await makeOrder(customerA.token, raceProduct, `cancel-expire-${crypto.randomUUID()}`);
      assert.equal(placed.response.status, 201, JSON.stringify(placed.json));
      const order = placed.json.data[0];
      const past = new Date(Date.now() - 60_000);
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await updateDoc(doc(db, `orders/${order.id}`), { reservationExpiresAt: past.toISOString() });
        await updateDoc(doc(db, `inventoryReservations/${order.reservationId}`), { expiresAt: past });
      });
      const results = await Promise.allSettled([
        call(`/api/orders/${order.id}`, { token: customerA.token, method: 'POST', body: { action: 'cancel' } }),
        expireMarketplaceOrderReservation(workerEnv, order.id),
      ]);
      assert.ok(results.some((item) => item.status === 'fulfilled'));
      const retry = await expireMarketplaceOrderReservation(workerEnv, order.id).catch(() => false);
      assert.ok(typeof retry === 'boolean');
      const savedProduct = await read(`products/${raceProduct}`);
      const reservation = await read(`inventoryReservations/${order.reservationId}`);
      assert.equal(savedProduct.reservedStock, 0);
      assert.ok(['cancelled', 'expired'].includes(reservation.status));
    });

    await t.test('one POS sale decrements shared stock exactly once; a concurrent second sale fails', async () => {
      const posBusiness = `emu-business-${crypto.randomUUID()}`;
      const posProduct = `emu-product-${crypto.randomUUID()}`;
      await seed(posBusiness, owner.uid, posProduct, 1);
      const sell = (key) => call(`/api/businesses/${posBusiness}/pos/sales`, {
        token: owner.token,
        method: 'POST',
        idempotencyKey: key,
        body: { items: [{ productId: posProduct, quantity: 1 }], paymentMethod: 'cash', discountPercent: 0 },
      });
      const attempts = await Promise.all([sell(`pos-a-${crypto.randomUUID()}`), sell(`pos-b-${crypto.randomUUID()}`)]);
      const success = attempts.filter((item) => item.response.status === 201);
      assert.equal(success.length, 1, JSON.stringify(attempts.map((item) => ({ status: item.response.status, body: item.json }))));
      assert.ok(attempts.every((item) => [201, 409].includes(item.response.status)));
      const saleId = success[0].json.data.saleId;
      const sale = await read(`posSales/${saleId}`);
      const savedProduct = await read(`products/${posProduct}`);
      assert.equal(sale.businessId, posBusiness);
      assert.equal(sale.createdBy, owner.uid);
      assert.equal(sale.paymentStatus, 'paid');
      assert.equal(savedProduct.stock, 0);
      assert.equal(savedProduct.reservedStock, 0);

      const refundRequested = await call(`/api/businesses/${posBusiness}/pos/sales/${saleId}/refund`, {
        token: owner.token, method: 'POST',
        body: { reason: 'Devolución solicitada por cliente', refundMethod: 'cash' },
      });
      assert.equal(refundRequested.response.status, 200, JSON.stringify(refundRequested.json));
      assert.equal(refundRequested.json.data.status, 'completed');
      assert.equal(refundRequested.json.data.paymentStatus, 'paid');
      assert.equal(refundRequested.json.data.refundStatus, 'requested');
      assert.equal((await read(`products/${posProduct}`)).stock, 1);
      assert.equal((await read(`posSaleEvents/refund_${saleId}`)).type, 'refund_requested');
      const duplicateRefund = await call(`/api/businesses/${posBusiness}/pos/sales/${saleId}/refund`, {
        token: owner.token, method: 'POST',
        body: { reason: 'Devolución solicitada por cliente', refundMethod: 'cash' },
      });
      assert.equal(duplicateRefund.response.status, 409);
      assert.equal((await read(`products/${posProduct}`)).stock, 1, 'el retry no repone inventario dos veces');

      const evidence = await call(`/api/businesses/${posBusiness}/pos/sales/${saleId}/refund-evidence`, {
        token: owner.token, method: 'POST', body: { amount: 12.5, externalReference: 'LOCAL-REF-1234' },
      });
      assert.equal(evidence.response.status, 200, JSON.stringify(evidence.json));
      assert.equal(evidence.json.data.paymentStatus, 'paid');
      assert.equal(evidence.json.data.refundStatus, 'evidence_submitted');
      assert.equal((await read(`posSaleEvents/refund_evidence_${saleId}`)).verificationStatus, 'unverified');
      const evidenceRetry = await call(`/api/businesses/${posBusiness}/pos/sales/${saleId}/refund-evidence`, {
        token: owner.token, method: 'POST', body: { amount: 12.5, externalReference: 'LOCAL-REF-1234' },
      });
      assert.equal(evidenceRetry.response.status, 200);
      assert.equal(evidenceRetry.json.duplicate, true);
      assert.equal((await read(`posSales/${saleId}`)).paymentStatus, 'paid', 'evidencia de operador no confirma devolución bancaria');
    });

    await t.test('uncertain Pey hold remains reserved after its local expiry and appears in stale-operation monitoring', async () => {
      const uncertainBusiness = `emu-business-${crypto.randomUUID()}`;
      const uncertainProduct = `emu-product-${crypto.randomUUID()}`;
      const paymentId = `emu-payment-${crypto.randomUUID()}`;
      await seed(uncertainBusiness, owner.uid, uncertainProduct, 1);
      const past = new Date(Date.now() - 60 * 60_000);
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await updateDoc(doc(db, `products/${uncertainProduct}`), { reservedStock: 1 });
        await setDoc(doc(db, `payments/${paymentId}`), {
          paymentId, businessId: uncertainBusiness, ownerId: owner.uid, provider: 'pey', flow: 'pey_qr',
          status: 'processing', fulfillmentStatus: 'provider_result_unknown', providerCreationState: 'result_unknown',
          qrOperationState: 'result_unknown', providerCorrelationId: paymentId, expectedAmountMinor: 1250,
          receivedAmountMinor: 0, createdAt: past.toISOString(), updatedAt: past.toISOString(),
        });
        await setDoc(doc(db, `inventoryReservations/${paymentId}`), {
          reservationId: paymentId, paymentId, businessId: uncertainBusiness, ownerId: owner.uid,
          provider: 'pey', status: 'provider_result_unknown', expiresAt: past, createdAt: past, updatedAt: past,
          items: [{ productId: uncertainProduct, quantity: 1 }],
        });
      });
      const sweep = await expireDueInventoryReservations(workerEnv);
      assert.equal(sweep.uncertainty?.staleCount, 1);
      assert.equal(sweep.uncertainty?.missingProviderReferenceCount, 1);
      assert.equal((await read(`inventoryReservations/${paymentId}`)).status, 'provider_result_unknown');
      assert.equal((await read(`products/${uncertainProduct}`)).reservedStock, 1);
      assert.equal((await read(`payments/${paymentId}`)).status, 'processing');
    });

    await t.test('unauthorized owner cannot read or operate another business through Worker endpoints', async () => {
      const forbidden = await call(`/api/businesses/${businessId}/pos/sales`, { token: customerA.token });
      assert.equal(forbidden.response.status, 403);
      const businessOrders = await call(`/api/businesses/${businessId}/orders`, { token: customerA.token });
      assert.equal(businessOrders.response.status, 403);
    });
  } finally {
    await testEnv.clearFirestore();
  }
});

test('public directory reads published Firestore data through Worker and returns a privacy-safe projection', async () => {
  await testEnv.clearFirestore();
  const businessId = `directory-${crypto.randomUUID()}`;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `businesses/${businessId}`), {
      ownerId: 'private-owner-uid', name: 'Directorio Emulator', categoryId: 'cafeterias', categoryLabel: 'Cafetería',
      city: 'Tepic', status: 'published', bankAccountId: 'private-account', privateNotes: 'do not expose',
    });
    await setDoc(doc(db, `businesses/hidden-${businessId}`), {
      ownerId: 'private-owner-uid', name: 'No publicado', categoryId: 'cafeterias', city: 'Tepic', status: 'draft',
    });
    await setDoc(doc(db, `products/${businessId}-product`), {
      businessId, name: 'Producto público', status: 'published', available: true, active: true,
      unitPrice: 35, stock: 8, reservedStock: 3, cost: 12, supplier: 'privado',
    });
    await setDoc(doc(db, `products/hidden-${businessId}-product`), {
      businessId: `hidden-${businessId}`, name: 'Producto de negocio no publicado', status: 'published', available: true,
      active: true, unitPrice: 99, stock: 5, reservedStock: 0,
    });
  });

  const response = await worker.fetch(new Request('http://worker.local/api/directory', {
    method: 'GET', headers: { Origin: 'http://localhost:5173' },
  }), workerEnv);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173');
  const { data } = await response.json();
  assert.equal(data.businesses.length, 1);
  assert.equal(data.businesses[0].id, businessId);
  assert.equal(data.businesses[0].ownerId, undefined);
  assert.equal(data.businesses[0].bankAccountId, undefined);
  assert.equal(data.businesses[0].privateNotes, undefined);
  assert.equal(data.products.length, 1);
  assert.equal(data.products[0].businessId, businessId);
  assert.equal(data.products[0].availableStock, 5);
  assert.equal(data.products[0].reservedStock, undefined);
  assert.equal(data.products[0].cost, undefined);
  assert.equal(data.products[0].supplier, undefined);
});

test('DEMO fixture seed writes three businesses and 24 products to Emulator idempotently', async () => {
  await testEnv.clearFirestore();
  const owner = await newUser('demo-fixture-owner');
  const customer = await newUser('demo-fixture-customer');
  const env = {
    APP_ENV: 'development',
    FIREBASE_PROJECT_ID: PROJECT_ID,
    FIRESTORE_EMULATOR_HOST: FIRESTORE_HOST,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST,
    DEMO_OWNER_ID_TOKEN: owner.token,
    DEMO_CUSTOMER_ID_TOKEN: customer.token,
  };
  const first = await seedDemo({ env, ownerUid: owner.uid, customerUid: customer.uid });
  assert.equal(first.businesses, 3);
  assert.equal(first.products, 24);
  assert.deepEqual(first.counts, { created: 30, updated: 0 });
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const businesses = await getDocs(collection(db, 'businesses'));
    const products = await getDocs(collection(db, 'products'));
    assert.equal(businesses.size, 3);
    assert.equal(products.size, 24);
    assert.ok(businesses.docs.every((business) => business.data().ownerId === owner.uid && business.data().isDemoData === true));
    assert.ok(products.docs.every((product) => product.data().isDemoData === true && product.data().reservedStock === 0));
  });
  const second = await seedDemo({ env, ownerUid: owner.uid, customerUid: customer.uid });
  assert.deepEqual(second.counts, { created: 0, updated: 30 });
  await testEnv.withSecurityRulesDisabled(async (context) => {
    assert.equal((await getDocs(collection(context.firestore(), 'businesses'))).size, 3);
    assert.equal((await getDocs(collection(context.firestore(), 'products'))).size, 24);
  });
});

test.after(async () => {
  await Promise.all(createdUsers.map((user) => deleteUser(user).catch(() => undefined)));
  await Promise.all(createdApps.map((app) => deleteApp(app)));
  await testEnv.cleanup();
});
