import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyFirebaseToken } from '../backend/src/middleware/auth.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'local-test-key', alg: 'RS256', use: 'sig' };
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => Response.json({ keys: [jwk] });

function makeToken(overrides = {}, signingKey = privateKey) {
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const head = encode({ alg: 'RS256', typ: 'JWT', kid: 'local-test-key' });
  const now = Math.floor(Date.now() / 1000);
  const payload = encode({ aud: 'pos-auth-test', iss: 'https://securetoken.google.com/pos-auth-test', sub: 'owner-a', iat: now, exp: now + 3600, ...overrides });
  const input = `${head}.${payload}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), signingKey).toString('base64url')}`;
}

test('verifica firma y claims de un ID token del proyecto configurado', async () => {
  const request = new Request('https://worker.test', { headers: { Authorization: `Bearer ${makeToken()}` } });
  const claims = await verifyFirebaseToken(request, { FIREBASE_PROJECT_ID: 'pos-auth-test' });
  assert.equal(claims.sub, 'owner-a');
});

test('rechaza un token expirado, una firma inválida y la ausencia de token', async () => {
  const env = { FIREBASE_PROJECT_ID: 'pos-auth-test' };
  const expired = new Request('https://worker.test', { headers: { Authorization: `Bearer ${makeToken({ exp: Math.floor(Date.now() / 1000) - 1 })}` } });
  await assert.rejects(verifyFirebaseToken(expired, env), /expirado/);

  const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const invalidSignature = new Request('https://worker.test', { headers: { Authorization: `Bearer ${makeToken({}, otherKey)}` } });
  await assert.rejects(verifyFirebaseToken(invalidSignature, env), /Firma del token inválida/);

  await assert.rejects(verifyFirebaseToken(new Request('https://worker.test'), env), /token ausente/);
});

test.after(() => { globalThis.fetch = originalFetch; });

