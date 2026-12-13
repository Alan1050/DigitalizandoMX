import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemo } from '../scripts/seed-demo.mjs';

const validEnv = {
  APP_ENV: 'development',
  FIREBASE_PROJECT_ID: 'demo-digitalizandomx',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
};

test('DEMO seed refuses remote or non-demo Firestore before making any request', async () => {
  let requests = 0;
  await assert.rejects(seedDemo({
    env: { ...validEnv, FIREBASE_PROJECT_ID: 'digitalizandomx-202fe' },
    ownerUid: 'owner', customerUid: 'customer', fetcher: async () => { requests++; },
  }), /No se permite Firebase remoto/);
  await assert.rejects(seedDemo({
    env: { ...validEnv, FIRESTORE_EMULATOR_HOST: 'firestore.googleapis.com:443' },
    ownerUid: 'owner', customerUid: 'customer', fetcher: async () => { requests++; },
  }), /No se permite Firebase remoto/);
  assert.equal(requests, 0);
});

test('DEMO seed requires distinct existing Auth Emulator users before writing fixtures', async () => {
  const calls = [];
  const env = { ...validEnv, DEMO_OWNER_ID_TOKEN: 'test-owner-emulator-token', DEMO_CUSTOMER_ID_TOKEN: 'test-customer-emulator-token' };
  const result = await seedDemo({
    env,
    ownerUid: 'owner-user', customerUid: 'customer-user',
    fetcher: async (url, init = {}) => {
      const body = JSON.parse(String(init.body));
      calls.push({ url: String(url), method: init.method ?? 'GET', idToken: body.idToken });
      if (body.idToken === env.DEMO_OWNER_ID_TOKEN) return new Response(JSON.stringify({ users: [{ localId: 'owner-user', emailVerified: true }] }), { status: 200 });
      return new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), { status: 400 });
    },
  }).catch((error) => error);
  assert.match(result.message, /Auth Emulator rechazó/);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ url, method }) => method === 'POST' && /^http:\/\/(127\.0\.0\.1|localhost):9099\/identitytoolkit\.googleapis\.com\/v1\/accounts:lookup\?key=demo-api-key$/.test(url)));
  assert.ok(calls.every(({ idToken }) => !result.message.includes(idToken)));
});

test('DEMO seed rejects duplicate owner and customer identities without network access', async () => {
  let requests = 0;
  await assert.rejects(seedDemo({
    env: validEnv, ownerUid: 'same-user', customerUid: 'same-user',
    fetcher: async () => { requests++; },
  }), /distintos/);
  assert.equal(requests, 0);
});
