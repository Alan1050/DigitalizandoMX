import type { AuthClaims, Env } from '../types.ts';
import { FirestoreAdmin, FirestoreAdminError } from '../services/firestoreAdmin.ts';

const CONSENTS = 'consentEvents';
const AUDIT = 'auditLogs';
const DOCUMENT_VERSIONS = {
  terms: 'terms-summary-v1',
  privacy: 'privacy-summary-v1',
} as const;

function json(status: number, body: Record<string, unknown>) { return Response.json(body, { status }); }
function failure(status: number, code: string, message: string) { return json(status, { error: { code, message } }); }
async function eventId(uid: string, kind: keyof typeof DOCUMENT_VERSIONS) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}:${kind}:${DOCUMENT_VERSIONS[kind]}`));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Records immutable acknowledgments for the exact informational summaries shown at signup.
 * This is deliberately not represented as legal compliance or provider verification evidence.
 */
export async function registrationConsents(request: Request, env: Env, claims: AuthClaims): Promise<Response> {
  if (request.method !== 'POST') return failure(405, 'METHOD_NOT_ALLOWED', 'Método no permitido.');
  if (!claims.sub) return failure(401, 'UNAUTHORIZED', 'Inicia sesión para guardar la aceptación.');
  let raw: string;
  try { raw = await request.text(); } catch { return failure(400, 'INVALID_JSON', 'La solicitud no pudo leerse.'); }
  if (new TextEncoder().encode(raw).byteLength > 2_048) return failure(413, 'REQUEST_TOO_LARGE', 'La solicitud excede el tamaño permitido.');
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return failure(400, 'INVALID_JSON', 'Envía una solicitud válida.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || (body as Record<string, unknown>).acceptTerms !== true
    || (body as Record<string, unknown>).acceptPrivacy !== true
    || Object.keys(body as Record<string, unknown>).some((key) => !['acceptTerms', 'acceptPrivacy'].includes(key))) {
    return failure(400, 'CONSENT_REQUIRED', 'Confirma ambos documentos para continuar.');
  }

  const store = new FirestoreAdmin(env);
  const kinds = ['terms', 'privacy'] as const;
  const ids = await Promise.all(kinds.map((kind) => eventId(claims.sub, kind)));
  const transaction = await store.beginTransaction();
  try {
    const existing = await Promise.all(ids.map((id) => store.get(CONSENTS, id, transaction)));
    for (const [index, event] of existing.entries()) {
      if (event && (event.userId !== claims.sub || event.documentType !== kinds[index] || event.documentVersion !== DOCUMENT_VERSIONS[kinds[index]] || event.action !== 'accepted')) {
        throw new Error('CONSENT_RECORD_CONFLICT');
      }
    }
    if (existing.every(Boolean)) {
      await store.rollback(transaction);
      return json(200, { data: { recorded: true, duplicate: true } });
    }

    const now = new Date();
    const writes: Record<string, unknown>[] = [];
    for (const [index, kind] of kinds.entries()) {
      if (existing[index]) continue;
      writes.push(store.writeDocument(CONSENTS, ids[index]!, {
        consentId: ids[index], userId: claims.sub, documentType: kind,
        documentVersion: DOCUMENT_VERSIONS[kind], action: 'accepted',
        source: 'registration', acceptedAt: now, createdAt: now,
      }, { exists: false }));
    }
    const auditId = `registration_consent_${ids[0]}`;
    const priorAudit = await store.get(AUDIT, auditId, transaction);
    if (!priorAudit) writes.push(store.writeDocument(AUDIT, auditId, {
      eventId: auditId, type: 'registration_consents_recorded', actorId: claims.sub,
      consentIds: ids, createdAt: now,
    }, { exists: false }));
    await store.commit(transaction, writes);
    return json(201, { data: { recorded: true, duplicate: false } });
  } catch (error) {
    await store.rollback(transaction);
    if (error instanceof FirestoreAdminError && error.status === 409) return json(200, { data: { recorded: true, duplicate: true } });
    if (error instanceof Error && error.message === 'CONSENT_RECORD_CONFLICT') return failure(409, 'CONSENT_RECORD_CONFLICT', 'El registro de aceptación requiere revisión.');
    return failure(503, 'CONSENT_STORAGE_UNAVAILABLE', 'No se pudo guardar la aceptación. Inténtalo de nuevo.');
  }
}
