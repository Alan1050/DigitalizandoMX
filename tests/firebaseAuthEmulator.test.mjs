import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyFirebaseToken } from '../backend/src/middleware/auth.ts';

const projectId = 'demo-digitalizandomx';
const baseEnv = {
  APP_ENV: 'development',
  FIREBASE_PROJECT_ID: projectId,
  FIREBASE_AUTH_EMULATOR_ENABLED: 'true',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
};
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function emulatorToken({ sub = 'test-user', exp = Math.floor(Date.now() / 1000) + 3600, aud = projectId, email_verified = false } = {}) {
  const header = encode({ alg: 'none', typ: 'JWT' });
  const claims = encode({
    aud,
    iss: `https://securetoken.google.com/${projectId}`,
    sub,
    iat: Math.floor(Date.now() / 1000),
    exp,
    auth_time: Math.floor(Date.now() / 1000),
    email_verified,
  });
  return `${header}.${claims}.`;
}
function requestWithToken(token) {
  return new Request('http://worker.local/api/orders', { headers: { Authorization: `Bearer ${token}` } });
}
function withLookup(response, assertRequest = () => {}) {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    assertRequest(url, init);
    return response;
  };
  return () => { globalThis.fetch = original; };
}

test('Auth Emulator adapter validates the token through local accounts:lookup and binds returned UID', async () => {
  const token = emulatorToken();
  const restore = withLookup(Response.json({ users: [{ localId: 'test-user', disabled: false, emailVerified: false }] }), (url, init) => {
    assert.equal(url.origin, 'http://127.0.0.1:9099');
    assert.equal(url.pathname, '/identitytoolkit.googleapis.com/v1/accounts:lookup');
    assert.equal(url.searchParams.get('key'), 'emulator');
    assert.deepEqual(JSON.parse(String(init.body)), { idToken: token });
    assert.equal(init.redirect, 'error');
  });
  try {
    const claims = await verifyFirebaseToken(requestWithToken(token), baseEnv);
    assert.equal(claims.sub, 'test-user');
  } finally { restore(); }
});

test('Auth Emulator rejects an invented token when accounts:lookup rejects it', async () => {
  const restore = withLookup(Response.json({ error: { message: 'INVALID_ID_TOKEN' } }, { status: 400 }));
  try { await assert.rejects(verifyFirebaseToken(requestWithToken(emulatorToken()), baseEnv), /rechazó el token/); }
  finally { restore(); }
});

test('Auth Emulator rejects expired tokens before sending them to the Emulator', async () => {
  let called = false;
  const restore = withLookup(Response.json({ users: [{ localId: 'test-user' }] }), () => { called = true; });
  try {
    await assert.rejects(verifyFirebaseToken(requestWithToken(emulatorToken({ exp: 1 })), baseEnv), /inválido o expirado/);
    assert.equal(called, false);
  } finally { restore(); }
});

test('Auth Emulator rejects a modified UID when lookup identity does not match the token claims', async () => {
  const restore = withLookup(Response.json({ users: [{ localId: 'original-user', disabled: false }] }));
  try { await assert.rejects(verifyFirebaseToken(requestWithToken(emulatorToken({ sub: 'modified-user' })), baseEnv), /no coincide/); }
  finally { restore(); }
});

test('Auth Emulator rejects modified email claims and never propagates arbitrary JWT roles', async () => {
  const original = emulatorToken();
  const claims = JSON.parse(Buffer.from(original.split('.')[1], 'base64url').toString('utf8'));
  claims.email = 'spoofed@example.test';
  claims.admin = true;
  const token = `${original.split('.')[0]}.${encode(claims)}.`;
  const restore = withLookup(Response.json({ users: [{ localId: 'test-user', disabled: false, email: 'real@example.test', emailVerified: false }] }));
  try {
    await assert.rejects(verifyFirebaseToken(requestWithToken(token), baseEnv), /no coincide/);
  } finally { restore(); }
});

test('Auth Emulator returns only the identity confirmed by the Emulator, not arbitrary claims', async () => {
  const token = emulatorToken();
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ users: [{ localId: 'test-user', disabled: false, email: 'real@example.test', emailVerified: false }] });
  try {
    const claims = await verifyFirebaseToken(requestWithToken(token), baseEnv);
    assert.deepEqual(claims, {
      sub: 'test-user',
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      email: 'real@example.test',
      email_verified: false,
    });
  } finally { globalThis.fetch = original; }
});

test('Auth Emulator only reports verified email when accounts:lookup confirms it', async () => {
  const token = emulatorToken({ email_verified: true });
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ users: [{ localId: 'test-user', disabled: false, emailVerified: true }] });
  try {
    const claims = await verifyFirebaseToken(requestWithToken(token), baseEnv);
    assert.equal(claims.email_verified, true);
  } finally { globalThis.fetch = original; }
});

test('Auth Emulator rejects a token for a user that no longer exists', async () => {
  const restore = withLookup(Response.json({ users: [] }));
  try { await assert.rejects(verifyFirebaseToken(requestWithToken(emulatorToken()), baseEnv), /no existe/); }
  finally { restore(); }
});

test('Auth Emulator rejects remote hosts before making a request', async () => {
  let called = false;
  const restore = withLookup(Response.json({ users: [{ localId: 'test-user' }] }), () => { called = true; });
  try {
    await assert.rejects(verifyFirebaseToken(requestWithToken(emulatorToken()), { ...baseEnv, FIREBASE_AUTH_EMULATOR_HOST: 'auth.example.com:9099' }), /host de Auth Emulator/);
    assert.equal(called, false);
  } finally { restore(); }
});

test('Auth Emulator cannot activate outside development', async () => {
  let called = false;
  const restore = withLookup(Response.json({ users: [{ localId: 'test-user' }] }), () => { called = true; });
  try {
    await assert.rejects(verifyFirebaseToken(requestWithToken(emulatorToken()), { ...baseEnv, APP_ENV: 'production' }), /solo se permite en desarrollo/);
    assert.equal(called, false);
  } finally { restore(); }
});

test('without explicit activation, standard Secure Token verification remains in use', async () => {
  const original = globalThis.fetch;
  let requestedUrl = '';
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return Response.json({ keys: [] });
  };
  const token = `${encode({ alg: 'RS256', kid: 'not-emulator' })}.${encode({ sub: 'test-user' })}.AA`;
  try {
    await assert.rejects(verifyFirebaseToken(requestWithToken(token), { ...baseEnv, FIREBASE_AUTH_EMULATOR_ENABLED: undefined }), /claves de verificación/);
    assert.equal(requestedUrl, 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  } finally { globalThis.fetch = original; }
});

test('Auth Emulator activation rejects malformed flags instead of silently falling back', async () => {
  let called = false;
  const original = globalThis.fetch;
  globalThis.fetch = async () => { called = true; return Response.json({ keys: [] }); };
  const token = `${encode({ alg: 'RS256', kid: 'x' })}.${encode({ sub: 'test-user' })}.AA`;
  try {
    await assert.rejects(verifyFirebaseToken(requestWithToken(token), { ...baseEnv, FIREBASE_AUTH_EMULATOR_ENABLED: 'yes' }), /exactamente true o false/);
    assert.equal(called, false);
  } finally { globalThis.fetch = original; }
});
