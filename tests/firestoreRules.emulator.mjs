import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-digitalizandomx';
const HOST = '127.0.0.1';
const PORT = 8080;
const OWNER_A = 'rules-owner-a';
const OWNER_B = 'rules-owner-b';
const CUSTOMER_A = 'rules-customer-a';
const CUSTOMER_B = 'rules-customer-b';
const EMPLOYEE = 'rules-employee-without-membership';
let testEnv;

const business = (ownerId, name = 'Test shop') => ({
  ownerId,
  name,
  categoryId: 'retail',
  status: 'draft',
  createdAt: new Date(),
  updatedAt: new Date(),
  enabledSystems: ['pos'],
  systemConfiguration: {
    pos: { enabled: true, inventoryIncluded: true },
    customerManagement: { enabled: false },
    inventory: { enabled: false },
    crm: { enabled: false },
    planning: { enabled: false },
  },
  systemsConfigurationVersion: 1,
});
const product = (businessId, extra = {}) => ({
  businessId,
  name: 'Test product',
  status: 'published',
  price: 25,
  stock: 2,
  reservedStock: 0,
  ...extra,
});
const merchantOrder = (customerId, businessId, ownerId) => ({
  recordType: 'merchant',
  customerId,
  businessId,
  ownerId,
  orderStatus: 'pending',
  paymentStatus: 'unpaid',
  totalMinor: 2500,
  createdAt: new Date(),
});

before(async () => {
  const requestedHost = process.env.FIRESTORE_EMULATOR_HOST ?? `${HOST}:${PORT}`;
  if (requestedHost !== `${HOST}:${PORT}` && requestedHost !== `localhost:${PORT}`) {
    throw new Error('Rules tests are pinned to the local Firestore Emulator at 127.0.0.1:8080.');
  }
  const rules = await readFile(resolve('firestore.rules'), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: HOST, port: PORT, rules },
  });
});

beforeEach(async () => testEnv.clearFirestore());
after(async () => testEnv?.cleanup());

async function seed(callback) {
  await testEnv.withSecurityRulesDisabled(async (context) => callback(context.firestore()));
}
function verifiedContext(uid, claims = {}) {
  return testEnv.authenticatedContext(uid, { email_verified: true, ...claims }).firestore();
}

test('owner reads and updates own draft business; another owner and unassigned employee cannot read it', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'businesses/business-a'), business(OWNER_A));
    await setDoc(doc(db, 'businesses/business-b'), business(OWNER_B));
  });
  const ownerA = verifiedContext(OWNER_A);
  const ownerB = verifiedContext(OWNER_B);
  const employee = verifiedContext(EMPLOYEE);
  assert.equal((await assertSucceeds(getDoc(doc(ownerA, 'businesses/business-a')))).exists(), true);
  await assertFails(getDoc(doc(ownerB, 'businesses/business-a')));
  await assertFails(getDoc(doc(employee, 'businesses/business-a')));
  await assertSucceeds(updateDoc(doc(ownerA, 'businesses/business-a'), { name: 'Updated by owner' }));
  await assertFails(updateDoc(doc(ownerA, 'businesses/business-a'), { ownerId: OWNER_B }));
});

test('user can create/read own profile only and cannot add or assign administrative fields', async () => {
  const ownerA = testEnv.authenticatedContext(OWNER_A).firestore();
  await assertSucceeds(setDoc(doc(ownerA, `users/${OWNER_A}`), {
    uid: OWNER_A,
    displayName: 'Owner A',
    email: 'owner-a@example.test',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(ownerA, `users/${OWNER_B}`)));
  await assertFails(setDoc(doc(ownerA, `users/${OWNER_B}`), {
    uid: OWNER_B, displayName: 'spoof', email: 'owner-b@example.test',
  }));
  await assertFails(setDoc(doc(ownerA, `users/${OWNER_A}-admin`), {
    uid: `${OWNER_A}-admin`, displayName: 'Owner A', email: 'owner-a@example.test', isAdmin: true,
  }));
  const verifiedOwner = testEnv.authenticatedContext(OWNER_A, { email: 'new-owner@example.test', email_verified: true }).firestore();
  await assertSucceeds(updateDoc(doc(verifiedOwner, `users/${OWNER_A}`), { email: 'new-owner@example.test', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(verifiedOwner, `users/${OWNER_A}`), { email: 'attacker@example.test', updatedAt: serverTimestamp() }));
  const unverifiedOwner = testEnv.authenticatedContext(OWNER_A, { email: 'unverified@example.test', email_verified: false }).firestore();
  await assertFails(updateDoc(doc(unverifiedOwner, `users/${OWNER_A}`), { email: 'unverified@example.test', updatedAt: serverTimestamp() }));
});

test('customer reads only own orders; direct order creation and modification of totals/status are denied', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'businesses/business-a'), business(OWNER_A));
    await setDoc(doc(db, 'orders/order-a'), merchantOrder(CUSTOMER_A, 'business-a', OWNER_A));
    await setDoc(doc(db, 'orders/order-b'), merchantOrder(CUSTOMER_B, 'business-a', OWNER_A));
  });
  const customerA = verifiedContext(CUSTOMER_A);
  assert.equal((await assertSucceeds(getDoc(doc(customerA, 'orders/order-a')))).exists(), true);
  await assertFails(getDoc(doc(customerA, 'orders/order-b')));
  const ownOrders = query(collection(customerA, 'orders'), where('customerId', '==', CUSTOMER_A), where('recordType', '==', 'merchant'));
  assert.equal((await assertSucceeds(getDocs(ownOrders))).size, 1);
  await assertFails(updateDoc(doc(customerA, 'orders/order-a'), { totalMinor: 1, paymentStatus: 'paid' }));
  await assertFails(setDoc(doc(customerA, 'orders/fake-order'), merchantOrder(CUSTOMER_A, 'business-a', OWNER_A)));
});

test('customer cannot alter product price/stock; owner can make a valid audited inventory adjustment atomically', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'businesses/business-a'), business(OWNER_A));
    await setDoc(doc(db, 'products/product-a'), product('business-a'));
  });
  const ownerA = verifiedContext(OWNER_A);
  const customerA = verifiedContext(CUSTOMER_A);
  await assertFails(updateDoc(doc(customerA, 'products/product-a'), { price: 1 }));
  await assertFails(updateDoc(doc(ownerA, 'products/product-a'), { reservedStock: 100 }));

  const batch = writeBatch(ownerA);
  batch.update(doc(ownerA, 'products/product-a'), { stock: 5, lastMovementId: 'movement-a' });
  batch.set(doc(ownerA, 'inventoryMovements/movement-a'), {
    businessId: 'business-a',
    productId: 'product-a',
    actorId: OWNER_A,
    createdAt: serverTimestamp(),
    oldStock: 2,
    newStock: 5,
    quantityDelta: 3,
    reason: 'Prueba de entrada de inventario',
  });
  await assertSucceeds(batch.commit());
  await assertSucceeds(updateDoc(doc(ownerA, 'products/product-a'), { price: 30 }));
});

test('owner can create own draft business but cannot claim ownerId or inject privileged/beneficiary fields', async () => {
  const ownerA = verifiedContext(OWNER_A);
  const legitimate = {
    ownerId: OWNER_A,
    name: 'New draft',
    categoryId: 'retail',
    status: 'draft',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertSucceeds(setDoc(doc(ownerA, 'businesses/new-draft'), legitimate));
  await assertFails(setDoc(doc(ownerA, 'businesses/claimed-draft'), { ...legitimate, ownerId: OWNER_B }));
  for (const field of ['isAdmin', 'permissions', 'bankAccountId', 'providerAccountId', 'beneficiaryId']) {
    await assertFails(setDoc(doc(ownerA, `businesses/forbidden-${field}`), { ...legitimate, [field]: 'forged' }));
  }
  for (const field of ['isAdmin', 'permissions', 'bankAccountId', 'beneficiaryId', 'paymentStatus']) {
    await assertFails(updateDoc(doc(ownerA, 'businesses/new-draft'), { [field]: 'forged' }));
  }
});

test('unverified users cannot access private business operations; verified notifications remain isolated and can only be marked read', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'notifications/notification-a'), { userId: CUSTOMER_A, read: false, title: 'Order update' });
    await setDoc(doc(db, 'notifications/notification-b'), { userId: CUSTOMER_B, read: false, title: 'Private update' });
  });
  const unverifiedCustomer = testEnv.authenticatedContext(CUSTOMER_A, { email_verified: false }).firestore();
  await assertFails(getDoc(doc(unverifiedCustomer, 'notifications/notification-a')));
  await assertFails(updateDoc(doc(unverifiedCustomer, 'notifications/notification-a'), { read: true }));
  const customerA = verifiedContext(CUSTOMER_A);
  assert.equal((await assertSucceeds(getDoc(doc(customerA, 'notifications/notification-a')))).exists(), true);
  await assertFails(getDoc(doc(customerA, 'notifications/notification-b')));
  await assertSucceeds(updateDoc(doc(customerA, 'notifications/notification-a'), { read: true }));
  await assertFails(updateDoc(doc(customerA, 'notifications/notification-a'), { title: 'forged' }));
  await assertFails(setDoc(doc(customerA, 'notifications/fake'), { userId: CUSTOMER_A, read: false }));
});

test('financial, POS, reservation, and audit collections remain server-only for clients', async () => {
  const customer = verifiedContext(CUSTOMER_A);
  const protectedDocs = [
    ['posSales/sale-a', { businessId: 'business-a', totalMinor: 2500, paymentStatus: 'paid' }],
    ['posSaleEvents/event-a', { businessId: 'business-a' }],
    ['payments/payment-a', { businessId: 'business-a', amountMinor: 2500 }],
    ['inventoryReservations/reservation-a', { businessId: 'business-a', status: 'active', reservedStock: 1 }],
    ['businessPaymentAccounts/business-a', { businessId: 'business-a', bankAccountId: 'forged' }],
    ['paymentEvents/event-a', { businessId: 'business-a' }],
    ['paymentTransactions/transaction-a', { businessId: 'business-a', amountMinor: 2500 }],
    ['peyPaymentRefs/ref-a', { paymentId: 'payment-a' }],
    ['auditLogs/audit-a', { businessId: 'business-a' }],
    ['consentEvents/consent-a', { userId: CUSTOMER_A, documentType: 'terms', action: 'accepted' }],
  ];
  for (const [path, data] of protectedDocs) {
    await assertFails(setDoc(doc(customer, path), data));
    await assertFails(getDoc(doc(customer, path)));
  }
});

test('verified customers can persist only their own favorites and cannot overwrite another user record', async () => {
  const customerA = verifiedContext(CUSTOMER_A);
  const customerB = verifiedContext(CUSTOMER_B);
  const favoriteId = `${CUSTOMER_A}.business-a`;
  await assertSucceeds(setDoc(doc(customerA, `favorites/${favoriteId}`), {
    userId: CUSTOMER_A, businessId: 'business-a', createdAt: serverTimestamp(),
  }));
  const ownFavorites = query(collection(customerA, 'favorites'), where('userId', '==', CUSTOMER_A));
  assert.equal((await assertSucceeds(getDocs(ownFavorites))).size, 1);
  await assertFails(getDoc(doc(customerB, `favorites/${favoriteId}`)));
  await assertFails(setDoc(doc(customerA, `favorites/${CUSTOMER_B}.business-b`), {
    userId: CUSTOMER_B, businessId: 'business-b', createdAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(customerA, `favorites/${favoriteId}`), { businessId: 'business-b' }));
  await assertSucceeds(deleteDoc(doc(customerA, `favorites/${favoriteId}`)));
});

test('employee without a server membership cannot manage a business or invent inventory movements', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'businesses/business-a'), business(OWNER_A));
    await setDoc(doc(db, 'products/product-a'), product('business-a'));
  });
  const employee = verifiedContext(EMPLOYEE);
  await assertFails(updateDoc(doc(employee, 'businesses/business-a'), { name: 'unauthorized' }));
  await assertFails(setDoc(doc(employee, 'inventoryMovements/forged'), {
    businessId: 'business-a', productId: 'product-a', actorId: EMPLOYEE,
    createdAt: serverTimestamp(), oldStock: 2, newStock: 20, quantityDelta: 18, reason: 'forged stock',
  }));
});

test('unverified user can initialize own profile but cannot create or read private business data', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'businesses/business-a'), business(OWNER_A));
  });
  const unverified = testEnv.authenticatedContext(OWNER_A, { email_verified: false }).firestore();
  await assertSucceeds(setDoc(doc(unverified, `users/${OWNER_A}`), {
    uid: OWNER_A, displayName: 'Owner A', email: 'owner-a@example.test',
  }));
  await assertFails(getDoc(doc(unverified, 'businesses/business-a')));
  await assertFails(setDoc(doc(unverified, 'businesses/unverified-draft'), {
    ownerId: OWNER_A, name: 'Unverified', categoryId: 'retail', status: 'draft',
    createdAt: new Date(), updatedAt: new Date(),
  }));
});
