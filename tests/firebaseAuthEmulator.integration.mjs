import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { applyActionCode, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, getAuth, sendEmailVerification } from 'firebase/auth';
import { verifyFirebaseToken } from '../backend/src/middleware/auth.ts';

const PROJECT_ID = 'demo-digitalizandomx';
const AUTH_HOST = '127.0.0.1:9099';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function replaceClaims(token, patch) {
  const [header, payload] = token.split('.');
  return `${header}.${encode({ ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')), ...patch })}.`;
}

test('real Auth Emulator token validation: valid, invented, expired, modified identity and nonexistent user', async (t) => {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'demo-api-key', authDomain: `${PROJECT_ID}.firebaseapp.com` }, `auth-emulator-${crypto.randomUUID()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  let user;
  try {
    const credential = await createUserWithEmailAndPassword(auth, `worker-${crypto.randomUUID()}@example.test`, `Test-${crypto.randomUUID()}!a1`);
    user = credential.user;
    let idToken = await user.getIdToken(true);
    const env = {
      APP_ENV: 'development',
      FIREBASE_PROJECT_ID: PROJECT_ID,
      FIREBASE_AUTH_EMULATOR_ENABLED: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST,
    };
    const request = (token) => new Request('http://worker.local/api/orders', { headers: { Authorization: `Bearer ${token}` } });

    await t.test('ID token creado por Auth Emulator se valida contra accounts:lookup', async () => {
      const claims = await verifyFirebaseToken(request(idToken), env);
      assert.equal(claims.sub, user.uid);
      assert.equal(claims.email_verified, false);
    });
    await t.test('token inventado se rechaza', async () => {
      await assert.rejects(verifyFirebaseToken(request('invented.token.'), env));
    });
    await t.test('token expirado se rechaza', async () => {
      const expired = replaceClaims(idToken, { exp: Math.floor(Date.now() / 1000) - 1 });
      await assert.rejects(verifyFirebaseToken(request(expired), env), /inválido o expirado/);
    });
    await t.test('token manipulado con UID ajeno se rechaza', async () => {
      const changed = replaceClaims(idToken, { sub: 'uid-not-issued-by-auth-emulator' });
      await assert.rejects(verifyFirebaseToken(request(changed), env));
    });
    await t.test('usuario inexistente se rechaza', async () => {
      const nonexistent = replaceClaims(idToken, { sub: `missing-${crypto.randomUUID()}` });
      await assert.rejects(verifyFirebaseToken(request(nonexistent), env));
    });
    await t.test('el verificador propaga email_verified solo tras confirmarlo en Auth Emulator', async () => {
      await sendEmailVerification(user);
      const response = await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT_ID}/oobCodes`);
      assert.equal(response.ok, true);
      const { oobCodes } = await response.json();
      const verification = oobCodes.find((entry) => entry.email === user.email && entry.requestType === 'VERIFY_EMAIL');
      assert.ok(verification?.oobCode, 'Auth Emulator debe exponer el código de verificación generado localmente.');
      await applyActionCode(auth, verification.oobCode);
      await user.reload();
      assert.equal(user.emailVerified, true);
      idToken = await user.getIdToken(true);
      const claims = await verifyFirebaseToken(request(idToken), env);
      assert.equal(claims.sub, user.uid);
      assert.equal(claims.email_verified, true);
    });
  } finally {
    if (user) await deleteUser(user).catch(() => undefined);
    await deleteApp(app);
  }
});
