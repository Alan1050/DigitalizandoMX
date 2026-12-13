import type { AuthClaims, Env } from '../types';
import { verifyFirebaseEmulatorToken } from './authEmulator.ts';

const CERTS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cachedKeys: JsonWebKey[] | undefined;
let cacheUntil = 0;

async function getKeys(): Promise<JsonWebKey[]> {
  if (cachedKeys && Date.now() < cacheUntil) return cachedKeys;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let response: Response;
  try { response = await fetch(CERTS_URL, { signal: controller.signal }); }
  catch { throw new Error('No se pudo validar la sesión con Firebase. Intenta nuevamente.'); }
  finally { clearTimeout(timer); }
  if (!response.ok) throw new Error('No se pudo validar la sesión con Firebase. Intenta nuevamente.');
  const data = await response.json() as { keys?: JsonWebKey[] };
  if (!data.keys?.length) throw new Error('Firebase no devolvió claves de verificación válidas.');
  cachedKeys = data.keys;
  cacheUntil = Date.now() + 3600_000;
  return cachedKeys;
}

function decodePart(value: string): Record<string, unknown> {
  return JSON.parse(atob(value.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
}

/** Verifies Firebase ID token signature and required issuer/audience/time claims. */
export async function verifyFirebaseToken(request: Request, env: Env): Promise<AuthClaims> {
  const emulatorMode = env.FIREBASE_AUTH_EMULATOR_ENABLED;
  if (emulatorMode !== undefined && emulatorMode !== 'true' && emulatorMode !== 'false') {
    throw new Error('La activación de Auth Emulator debe ser exactamente true o false.');
  }
  if (emulatorMode === 'true') return verifyFirebaseEmulatorToken(request, env);

  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !env.FIREBASE_PROJECT_ID) throw new Error('Autenticación no configurada o token ausente.');
  if (token.length > 16_384) throw new Error('Token inválido.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Token inválido.');
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    if (parts[0].length > 2048 || parts[1].length > 8192 || parts[2].length > 2048) throw new Error();
    header = decodePart(parts[0]);
    claims = decodePart(parts[1]);
  } catch { throw new Error('Token inválido.'); }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Algoritmo o llave de token inválidos.');
  const keyData = (await getKeys()).find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid);
  if (!keyData) throw new Error('No se encontró la llave pública del token.');
  const key = await crypto.subtle.importKey('jwk', keyData, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data)) throw new Error('Firma del token inválida.');
  const now = Math.floor(Date.now() / 1000);
  const issuer = `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`;
  if (claims.aud !== env.FIREBASE_PROJECT_ID || claims.iss !== issuer || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 || typeof claims.exp !== 'number' || claims.exp <= now || typeof claims.iat !== 'number' || claims.iat > now || (typeof claims.nbf === 'number' && claims.nbf > now)) throw new Error('Token Firebase inválido o expirado.');
  return claims as AuthClaims;
}
