import type { AuthClaims, Env } from '../types.ts';

const TEST_PROJECT_ID = 'demo-digitalizandomx';
const MAX_TOKEN_LENGTH = 16_384;

function decodeBase64Url(value: string): Record<string, unknown> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  return JSON.parse(atob(padded)) as Record<string, unknown>;
}

function emulatorOrigin(env: Env): string {
  if (env.APP_ENV !== 'development') throw new Error('Auth Emulator solo se permite en desarrollo.');
  if (env.FIREBASE_PROJECT_ID !== TEST_PROJECT_ID) throw new Error('Auth Emulator requiere el proyecto demo de pruebas.');
  const host = env.FIREBASE_AUTH_EMULATOR_HOST?.trim() ?? '';
  const match = /^(localhost|127\.0\.0\.1):(\d{1,5})$/.exec(host);
  if (!match) throw new Error('El host de Auth Emulator debe ser localhost o 127.0.0.1 con puerto explícito.');
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('El puerto de Auth Emulator no es válido.');
  return `http://${host}`;
}

/**
 * Auth Emulator issues deliberately unsigned ID tokens. Never trust their decoded
 * claims alone: submit the bearer token to the local Emulator's accounts:lookup
 * endpoint, then bind the returned localId to the checked project/time claims.
 */
export async function verifyFirebaseEmulatorToken(request: Request, env: Env): Promise<AuthClaims> {
  const origin = emulatorOrigin(env);
  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || token.length > MAX_TOKEN_LENGTH) throw new Error('Token de Auth Emulator ausente o inválido.');
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || parts[2] !== '') throw new Error('Token de Auth Emulator inválido.');

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    if (parts[0].length > 2048 || parts[1].length > 8192) throw new Error();
    header = decodeBase64Url(parts[0]);
    claims = decodeBase64Url(parts[1]);
  } catch { throw new Error('Token de Auth Emulator inválido.'); }
  if (header.alg !== 'none') throw new Error('El token no corresponde al formato del Auth Emulator.');

  const now = Math.floor(Date.now() / 1000);
  const issuer = `https://securetoken.google.com/${TEST_PROJECT_ID}`;
  const uid = claims.sub;
  if (claims.aud !== TEST_PROJECT_ID || claims.iss !== issuer || typeof uid !== 'string' || !uid || uid.length > 128
    || typeof claims.exp !== 'number' || claims.exp <= now || typeof claims.iat !== 'number' || claims.iat > now
    || claims.exp <= claims.iat || (typeof claims.nbf === 'number' && claims.nbf > now)
    || (claims.auth_time !== undefined && (typeof claims.auth_time !== 'number' || claims.auth_time > now))) {
    throw new Error('Token de Auth Emulator inválido o expirado.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  let response: Response;
  try {
    response = await fetch(`${origin}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=emulator`, {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
  } catch {
    throw new Error('No se pudo validar la sesión con Auth Emulator local.');
  } finally { clearTimeout(timer); }
  if (!response.ok) throw new Error('Auth Emulator rechazó el token.');
  const raw = await response.text();
  if (new TextEncoder().encode(raw).byteLength > 32_768) throw new Error('Respuesta inválida de Auth Emulator.');
  let users: unknown;
  try { users = (JSON.parse(raw) as { users?: unknown }).users; }
  catch { throw new Error('Respuesta inválida de Auth Emulator.'); }
  if (!Array.isArray(users) || users.length !== 1 || !users[0] || typeof users[0] !== 'object') throw new Error('El usuario del token no existe en Auth Emulator.');
  const user = users[0] as { localId?: unknown; disabled?: unknown; validSince?: unknown; email?: unknown; emailVerified?: unknown };
  if (user.localId !== uid || user.disabled === true) throw new Error('La identidad de Auth Emulator no coincide con el token.');
  if (typeof user.emailVerified !== 'boolean') throw new Error('Auth Emulator no confirmó el estado de verificación del correo.');
  if (claims.email !== undefined && claims.email !== user.email) throw new Error('La identidad de Auth Emulator no coincide con el token.');
  if (claims.email_verified !== undefined && claims.email_verified !== user.emailVerified) throw new Error('La identidad de Auth Emulator no coincide con el token.');
  if (typeof user.validSince === 'string' && /^\d+(?:\.\d+)?$/.test(user.validSince)
    && typeof claims.auth_time === 'number' && claims.auth_time < Number(user.validSince)) {
    throw new Error('La sesión de Auth Emulator fue revocada.');
  }
  // Emulator tokens are unsigned. Never propagate arbitrary JWT claims (such as
  // custom roles) into authorization code; construct a minimal identity from the
  // values checked against the Auth Emulator response.
  return {
    sub: uid,
    aud: TEST_PROJECT_ID,
    iss: issuer,
    email_verified: user.emailVerified,
    ...(typeof user.email === 'string' ? { email: user.email } : {}),
  } as AuthClaims;
}
