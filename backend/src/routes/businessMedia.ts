import type { AuthClaims, Env } from '../types';

const MAX_BYTES = 8 * 1024 * 1024;
function response(status: number, code: string, message: string) { return Response.json({ error: { code, message } }, { status }); }
async function verifyOwner(request: Request, env: Env, claims: AuthClaims, businessId: string) {
  const token = request.headers.get('Authorization')!.slice(7);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/businesses/${encodeURIComponent(businessId)}`;
  const result = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (result.status === 404) return { status: 404 as const };
  if (!result.ok) throw new Error(`Firestore no pudo validar el negocio (HTTP ${result.status}).`);
  const document = await result.json() as { fields?: { ownerId?: { stringValue?: string }; status?: { stringValue?: string } } };
  if (document.fields?.ownerId?.stringValue !== claims.sub) return { status: 403 as const };
  if (document.fields.status?.stringValue === 'deleted') return { status: 409 as const };
  return { status: 200 as const };
}
function imageType(bytes: Uint8Array): { mime: string; ext: string } | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((byte, i) => bytes[i] === byte)) return { mime: 'image/png', ext: 'png' };
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return undefined;
}

async function readImageBody(request: Request): Promise<Uint8Array | undefined> {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) return undefined;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) { await reader.cancel(); return undefined; }
      chunks.push(value);
    }
  } catch { return undefined; }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export async function businessMedia(request: Request, env: Env, claims: AuthClaims, businessId: string) {
  const authorization = await verifyOwner(request, env, claims, businessId);
  if (authorization.status === 404) return response(404, 'BUSINESS_NOT_FOUND', 'El negocio no existe.');
  if (authorization.status === 403) return response(403, 'FORBIDDEN', 'No tienes permiso para modificar este negocio.');
  if (authorization.status !== 200) return response(409, 'BUSINESS_INACTIVE', 'El negocio no permite esta operación.');

  const prefix = `businesses/${businessId}/`;
  if (request.method === 'POST') {
    if (!env.R2_PUBLIC_BASE_URL) return response(503, 'IMAGE_DELIVERY_NOT_CONFIGURED', 'La URL pública de consulta de imágenes todavía no está configurada.');
    const kind = request.headers.get('X-Image-Type');
    if (kind !== 'cover' && kind !== 'gallery' && kind !== 'logo') return response(400, 'INVALID_IMAGE_TYPE', 'Tipo de imagen no válido.');
    const declaredType = request.headers.get('Content-Type')?.split(';')[0].trim();
    const objectType = kind === 'cover' ? 'cover' : kind === 'logo' ? 'logo' : 'gallery';
    const bytes = await readImageBody(request);
    if (!bytes || bytes.byteLength === 0) return response(413, 'INVALID_SIZE', 'La imagen debe pesar entre 1 byte y 8 MB.');
    const detected = imageType(bytes);
    if (!detected || detected.mime !== declaredType) return response(415, 'INVALID_IMAGE', 'El contenido no coincide con JPEG, PNG o WebP.');
    const objectKey = `${prefix}${objectType}/${crypto.randomUUID()}.${detected.ext}`;
    try {
      await env.MEDIA_BUCKET.put(objectKey, bytes, { httpMetadata: { contentType: detected.mime, cacheControl: 'public, max-age=31536000, immutable' }, customMetadata: { ownerId: claims.sub, businessId, imageType: kind } });
    } catch { return response(502, 'STORAGE_ERROR', 'No fue posible guardar la imagen en Cloudflare R2.'); }
    const publicUrl = `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${objectKey}`;
    return Response.json({ data: { storageProvider: 'cloudflare_r2', objectKey, publicUrl, fileName: `${kind}.${detected.ext}`, contentType: detected.mime, size: bytes.byteLength, uploadedAt: new Date().toISOString(), imageType: kind } }, { status: 201 });
  }
  if (request.method === 'DELETE') {
    let key: string;
    try { key = new URL(request.url).searchParams.get('objectKey') ?? ''; } catch { key = ''; }
    if (!key.startsWith(prefix) || key.includes('..')) return response(400, 'INVALID_OBJECT_KEY', 'Referencia de imagen no válida.');
    const object = await env.MEDIA_BUCKET.get(key);
    if (!object) return response(404, 'IMAGE_NOT_FOUND', 'La imagen no existe.');
    if (object.customMetadata?.ownerId !== claims.sub) return response(403, 'FORBIDDEN', 'No tienes permiso para eliminar esta imagen.');
    try { await env.MEDIA_BUCKET.delete(key); } catch { return response(502, 'STORAGE_ERROR', 'No fue posible eliminar la imagen.'); }
    return Response.json({ data: { deleted: true, objectKey: key } });
  }
  return response(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
}
