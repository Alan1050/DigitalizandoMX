import type { Env } from '../types.ts';

interface ServiceAccount { client_email: string; private_key: string; token_uri?: string }
interface FirestoreDocument { name: string; fields?: Record<string, unknown>; updateTime?: string; createTime?: string }
export type FirestoreRecord = Record<string, unknown> & { id?: string; updateTime?: string; createTime?: string };

export class FirestoreAdminError extends Error {
  readonly code: string;
  readonly status: number;
  readonly providerCode?: string;
  readonly providerMessage?: string;
  constructor(code: string, message: string, status = 503, providerCode?: string, providerMessage?: string) {
    super(message);
    this.code = code;
    this.status = status;
    this.providerCode = providerCode;
    this.providerMessage = providerMessage;
  }
}

function safeProviderMessage(message: string) {
  return message
    .replace(/https?:\/\/\S+/gi, '[enlace omitido]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [omitido]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[clave omitida]')
    .slice(0, 500);
}

let accessTokenCache: { projectId: string; token: string; expiresAt: number } | undefined;

function base64Url(value: Uint8Array | string): string {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function pemBytes(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
}

async function getAccessToken(env: Env): Promise<string> {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new FirestoreAdminError('FIREBASE_SERVICE_ACCOUNT_MISSING', 'Falta configurar FIREBASE_SERVICE_ACCOUNT_JSON como secreto del Worker de desarrollo.');
  if (accessTokenCache?.projectId === env.FIREBASE_PROJECT_ID && accessTokenCache.expiresAt > Date.now() + 60_000) return accessTokenCache.token;
  let account: ServiceAccount;
  try { account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccount; }
  catch { throw new FirestoreAdminError('FIREBASE_SERVICE_ACCOUNT_INVALID', 'FIREBASE_SERVICE_ACCOUNT_JSON no contiene JSON válido.'); }
  if (!account.client_email || !account.private_key) throw new FirestoreAdminError('FIREBASE_SERVICE_ACCOUNT_INVALID', 'La cuenta de servicio no contiene los campos de firma requeridos.');
  const tokenUri = account.token_uri ?? 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64Url(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: tokenUri, iat: now, exp: now + 3600 }))}`;
  let signature: ArrayBuffer;
  try {
    const key = await crypto.subtle.importKey('pkcs8', pemBytes(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  } catch { throw new FirestoreAdminError('FIREBASE_SERVICE_ACCOUNT_INVALID', 'La clave privada de la cuenta de servicio no tiene un formato válido.'); }
  const assertion = `${unsigned}.${base64Url(new Uint8Array(signature))}`;
  let response: Response;
  try {
    response = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
  } catch { throw new FirestoreAdminError('FIREBASE_OAUTH_UNAVAILABLE', 'No se pudo contactar el servicio de autenticación de Google.'); }
  if (!response.ok) throw new FirestoreAdminError('FIREBASE_SERVICE_ACCOUNT_REJECTED', `Google rechazó la cuenta de servicio (HTTP ${response.status}); revisa que la clave sea válida y pertenezca al proyecto configurado.`);
  const result = await response.json() as { access_token?: string; expires_in?: number };
  if (!result.access_token) throw new FirestoreAdminError('FIREBASE_OAUTH_INVALID_RESPONSE', 'Google no entregó un token de acceso para Firestore.');
  accessTokenCache = { projectId: env.FIREBASE_PROJECT_ID, token: result.access_token, expiresAt: Date.now() + Number(result.expires_in ?? 3600) * 1000 };
  return result.access_token;
}

function projectDocumentsUrl(projectId: string, emulatorHost?: string) {
  const origin = emulatorHost ? `http://${emulatorHost}` : 'https://firestore.googleapis.com';
  return `${origin}/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}

function encodeValue(value: unknown): Record<string, unknown> {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'object' && value !== null) return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encodeValue(item)])) } };
  throw new Error('Unsupported Firestore field value.');
}

function decodeValue(value: Record<string, unknown>): unknown {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if (value.mapValue && typeof value.mapValue === 'object') {
    const fields = (value.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([key, item]) => [key, decodeValue(item)]));
  }
  if (value.arrayValue && typeof value.arrayValue === 'object') {
    const values = (value.arrayValue as { values?: Record<string, unknown>[] }).values ?? [];
    return values.map(decodeValue);
  }
  return undefined;
}

function decodeDocument(document?: FirestoreDocument) {
  if (!document) return undefined;
  const fields = Object.fromEntries(Object.entries(document.fields ?? {}).map(([key, value]) => [key, decodeValue(value as Record<string, unknown>)]));
  return { ...fields, id: document.name.split('/').at(-1), updateTime: document.updateTime, createTime: document.createTime };
}

function parseJsonStream<T>(raw: string): T[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed) as T | T[];
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return trimmed.split('\n').filter(Boolean).map((line) => JSON.parse(line) as T);
  }
}

export class FirestoreAdmin {
  private readonly env: Env;
  constructor(env: Env) { this.env = env; }
  private async request(path: string, init: RequestInit = {}) {
    const emulatorHost = this.emulatorHost();
    const token = emulatorHost ? undefined : await getAccessToken(this.env);
    try {
      return await fetch(`${projectDocumentsUrl(this.env.FIREBASE_PROJECT_ID, emulatorHost)}${path}`, {
        ...init,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : emulatorHost ? { Authorization: 'Bearer owner' } : {}),
          'Content-Type': 'application/json',
          ...init.headers,
        },
      });
    } catch { throw new FirestoreAdminError('FIRESTORE_NETWORK_ERROR', 'No se pudo conectar con Firestore. Comprueba la red o el host del Emulator.'); }
  }
  private async assertResponse(response: Response, operation: string): Promise<void> {
    if (response.ok) return;
    let providerMessage = '';
    let providerCode = '';
    try {
      const rawBody = await response.clone().text();
      try {
        const parsed = JSON.parse(rawBody) as unknown;
        const candidates = Array.isArray(parsed) ? parsed : [parsed];
        const row = candidates.find((candidate) => candidate && typeof candidate === 'object' && 'error' in candidate) as { error?: { code?: number | string; status?: string; message?: string } } | undefined;
        const error = row?.error ?? (parsed && typeof parsed === 'object' && 'error' in parsed ? (parsed as { error?: { code?: number | string; status?: string; message?: string } }).error : undefined);
        providerMessage = error?.message?.trim() || rawBody.trim();
        providerCode = String(error?.status ?? error?.code ?? '');
      } catch { providerMessage = rawBody.trim(); }
    } catch { /* Provider details remain internal and are never returned to clients. */ }
    const missingCompositeIndex = providerCode === 'FAILED_PRECONDITION'
      && /(?:the )?query requires an index|requires a composite index/i.test(providerMessage);
    if (response.status === 400 && missingCompositeIndex) {
      throw new FirestoreAdminError('FIRESTORE_INDEX_REQUIRED', 'Firestore requiere un índice compuesto para esta consulta. Revisa firestore.indexes.json y los índices del proyecto.', 503, providerCode, providerMessage);
    }
    if (providerCode === 'ALREADY_EXISTS') {
      throw new FirestoreAdminError(
        'FIRESTORE_DOCUMENT_ALREADY_EXISTS',
        'El documento ya existe y no puede reservarse nuevamente.',
        409,
        providerCode,
        providerMessage,
      );
    }
    if (providerCode === 'FAILED_PRECONDITION') {
      throw new FirestoreAdminError(
        'FIRESTORE_PRECONDITION_FAILED',
        'Firestore rechazó una condición previa de escritura.',
        409,
        providerCode,
        providerMessage,
      );
    }
    if (providerCode === 'ABORTED') {
      throw new FirestoreAdminError(
        'FIRESTORE_CONCURRENT_MODIFICATION',
        'Firestore detectó una operación concurrente.',
        409,
        providerCode,
        providerMessage,
      );
    }
    if (response.status === 400) {
      throw new FirestoreAdminError('FIRESTORE_INVALID_QUERY', `Firestore rechazó la consulta de ${operation} (HTTP 400)${providerMessage ? `: ${safeProviderMessage(providerMessage)}` : '.'}`, 503, providerCode, providerMessage);
    }
    if (response.status === 401) throw new FirestoreAdminError('FIREBASE_SERVICE_ACCOUNT_REJECTED', 'Firestore rechazó la autenticación de servidor; revisa la cuenta de servicio configurada.');
    if (response.status === 403) throw new FirestoreAdminError('FIRESTORE_PERMISSION_DENIED', 'La cuenta de servicio no tiene permisos para leer o escribir en el proyecto Firebase configurado.');
    if (response.status >= 500) throw new FirestoreAdminError('FIRESTORE_UNAVAILABLE', 'Firestore no está disponible temporalmente.');
    if (response.status === 409) throw new FirestoreAdminError('FIRESTORE_CONCURRENT_MODIFICATION', 'Firestore detectó una modificación concurrente; vuelve a cargar e inténtalo otra vez.', 409);
    throw new FirestoreAdminError('FIRESTORE_REQUEST_FAILED', `Firestore rechazó la operación de ${operation} (HTTP ${response.status}).`);
  }
  private emulatorHost() {
    const host = this.env.FIRESTORE_EMULATOR_HOST?.trim();
    if (!host) return undefined;
    if (this.env.APP_ENV !== 'development' || this.env.FIREBASE_PROJECT_ID !== 'demo-digitalizandomx'
      || !/^(localhost|127\.0\.0\.1):\d{1,5}$/.test(host)) {
      throw new Error('Firestore Emulator requires APP_ENV=development, project demo-digitalizandomx, and a loopback host.');
    }
    return host;
  }
  async get(collection: string, id: string, transaction?: string): Promise<FirestoreRecord | undefined> {
    if (transaction) {
      // Firestore Emulator's REST gateway hangs on GET ?transaction=... with
      // `Unmapped JavaType: BYTE_STRING`. batchGet carries transaction bytes in
      // the JSON body and is also the documented server API for transactional reads.
      const document = `projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;
      const response = await this.request(':batchGet', {
        method: 'POST',
        body: JSON.stringify({ documents: [document], transaction }),
      });
      await this.assertResponse(response, 'lectura transaccional');
      const rows = parseJsonStream<{ found?: FirestoreDocument; missing?: string }>(await response.text());
      const row = rows.find((result) => result.found || result.missing);
      return row?.found ? decodeDocument(row.found) : undefined;
    }
    const response = await this.request(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`);
    if (response.status === 404) return undefined;
    await this.assertResponse(response, 'lectura');
    return decodeDocument(await response.json() as FirestoreDocument);
  }
  async beginTransaction() {
    const response = await this.request(':beginTransaction', { method: 'POST', body: JSON.stringify({ options: { readWrite: {} } }) });
    await this.assertResponse(response, 'inicio de transacción');
    return (await response.json() as { transaction: string }).transaction;
  }
  async commit(transaction: string, writes: Record<string, unknown>[]) {
    const response = await this.request(':commit', { method: 'POST', body: JSON.stringify({ transaction, writes }) });
    await this.assertResponse(response, 'confirmación de transacción');
    return response.json();
  }
  async rollback(transaction: string) {
    await this.request(':rollback', { method: 'POST', body: JSON.stringify({ transaction }) }).catch(() => undefined);
  }
  async query(collection: string, businessId: string, options: { limit: number; startAt?: string; endAt?: string; saleId?: string; paymentId?: string }): Promise<FirestoreRecord[]> {
    const filters: Record<string, unknown>[] = [{ fieldFilter: { field: { fieldPath: 'businessId' }, op: 'EQUAL', value: encodeValue(businessId) } }];
    if (options.saleId) filters.push({ fieldFilter: { field: { fieldPath: 'saleId' }, op: 'EQUAL', value: encodeValue(options.saleId) } });
    if (options.paymentId) filters.push({ fieldFilter: { field: { fieldPath: 'paymentId' }, op: 'EQUAL', value: encodeValue(options.paymentId) } });
    if (options.startAt) filters.push({ fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: options.startAt } } });
    if (options.endAt) filters.push({ fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'LESS_THAN', value: { timestampValue: options.endAt } } });
    const structuredQuery = {
      from: [{ collectionId: collection }],
      where: filters.length === 1 ? filters[0] : { compositeFilter: { op: 'AND', filters } },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit: options.limit,
    };
    const response = await this.request(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    await this.assertResponse(response, 'consulta');
    const raw = await response.text();
    let rows: { document?: FirestoreDocument }[];
    try { const parsed = JSON.parse(raw) as unknown; rows = Array.isArray(parsed) ? parsed as typeof rows : [parsed as typeof rows[number]]; }
    catch { rows = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line) as typeof rows[number]); }
    return rows.flatMap((row) => { const document = decodeDocument(row.document); return document ? [document] : []; });
  }
  async findByField(collection: string, fieldPath: string, value: unknown, options: { limit?: number; transaction?: string } = {}): Promise<FirestoreRecord[]> {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(collection) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(fieldPath)) throw new FirestoreAdminError('FIRESTORE_INVALID_QUERY', 'La consulta contiene un campo no válido.', 400);
    const structuredQuery = {
      from: [{ collectionId: collection }],
      where: { fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: encodeValue(value) } },
      limit: options.limit ?? 2,
    };
    const response = await this.request(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery, ...(options.transaction ? { transaction: options.transaction } : {}) }) });
    await this.assertResponse(response, 'consulta por campo');
    const raw = await response.text();
    let rows: { document?: FirestoreDocument }[];
    try { const parsed = JSON.parse(raw) as unknown; rows = Array.isArray(parsed) ? parsed as typeof rows : [parsed as typeof rows[number]]; }
    catch { rows = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line) as typeof rows[number]); }
    return rows.flatMap((row) => { const document = decodeDocument(row.document); return document ? [document] : []; });
  }
  async queryOrders(fieldPath: 'customerId' | 'businessId', value: string, limit: number): Promise<FirestoreRecord[]> {
    const structuredQuery = {
      from: [{ collectionId: 'orders' }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: encodeValue(value) } },
        { fieldFilter: { field: { fieldPath: 'recordType' }, op: 'EQUAL', value: encodeValue('merchant') } },
      ] } },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit: Math.max(1, Math.min(limit, 100)),
    };
    const response = await this.request(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    await this.assertResponse(response, 'consulta de pedidos');
    const raw = await response.text();
    let rows: { document?: FirestoreDocument }[];
    try { const parsed = JSON.parse(raw) as unknown; rows = Array.isArray(parsed) ? parsed as typeof rows : [parsed as typeof rows[number]]; }
    catch { rows = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line) as typeof rows[number]); }
    return rows.flatMap((row) => { const document = decodeDocument(row.document); return document ? [document] : []; });
  }
  async queryExpiredReservations(now: string, limit = 100): Promise<FirestoreRecord[]> {
    const structuredQuery = {
      from: [{ collectionId: 'inventoryReservations' }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: encodeValue('active') } },
        { fieldFilter: { field: { fieldPath: 'expiresAt' }, op: 'LESS_THAN_OR_EQUAL', value: { timestampValue: now } } },
      ] } },
      orderBy: [{ field: { fieldPath: 'expiresAt' }, direction: 'ASCENDING' }],
      limit: Math.max(1, Math.min(limit, 200)),
    };
    const response = await this.request(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery }) });
    await this.assertResponse(response, 'consulta de reservas vencidas');
    const raw = await response.text();
    let rows: { document?: FirestoreDocument }[];
    try { const parsed = JSON.parse(raw) as unknown; rows = Array.isArray(parsed) ? parsed as typeof rows : [parsed as typeof rows[number]]; }
    catch { rows = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line) as typeof rows[number]); }
    return rows.flatMap((row) => { const document = decodeDocument(row.document); return document ? [document] : []; });
  }
  /** Returns old uncertain Pey holds for operational monitoring only. This
   * query never releases inventory and is bounded to avoid an unbounded scan. */
  async queryStalePeyReservations(updatedBefore: string, limit = 100): Promise<FirestoreRecord[]> {
    const boundedLimit = Math.max(1, Math.min(limit, 100));
    const queryStatus = async (status: 'provider_creation_in_flight' | 'provider_result_unknown'): Promise<FirestoreRecord[]> => {
      const structuredQuery = {
        from: [{ collectionId: 'inventoryReservations' }],
        where: { compositeFilter: { op: 'AND', filters: [
          { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: encodeValue(status) } },
          { fieldFilter: { field: { fieldPath: 'updatedAt' }, op: 'LESS_THAN_OR_EQUAL', value: { timestampValue: updatedBefore } } },
        ] } },
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'ASCENDING' }],
        limit: boundedLimit,
      };
      const response = await this.request(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery }) });
      await this.assertResponse(response, 'consulta de reservas Pey inciertas');
      const raw = await response.text();
      let rows: { document?: FirestoreDocument }[];
      try { const parsed = JSON.parse(raw) as unknown; rows = Array.isArray(parsed) ? parsed as typeof rows : [parsed as typeof rows[number]]; }
      catch { rows = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line) as typeof rows[number]); }
      return rows.flatMap((row) => { const document = decodeDocument(row.document); return document ? [document] : []; });
    };
    const [inFlight, unknown] = await Promise.all([
      queryStatus('provider_creation_in_flight'),
      queryStatus('provider_result_unknown'),
    ]);
    const combined: FirestoreRecord[] = [...inFlight, ...unknown];
    return combined.sort((left, right) => Date.parse(String(left.updatedAt ?? left.createdAt ?? 0)) - Date.parse(String(right.updatedAt ?? right.createdAt ?? 0)))
      .slice(0, boundedLimit);
  }
  /** Firestore Write.update.name is a resource name, not the REST request URL. */
  documentName(collection: string, id: string) {
    if (!/^[A-Za-z0-9_-]{1,150}$/.test(collection) || !/^[A-Za-z0-9_-]{1,150}$/.test(id)) {
      throw new FirestoreAdminError('FIRESTORE_INVALID_DOCUMENT_PATH', 'La colección o el identificador del documento no es válido.', 400);
    }
    return `projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${collection}/${id}`;
  }
  writeDocument(collection: string, id: string, fields: Record<string, unknown>, precondition?: Record<string, unknown>, updateMask?: string[]) {
    return {
      update: { name: this.documentName(collection, id), fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encodeValue(value)])) },
      ...(updateMask ? { updateMask: { fieldPaths: updateMask } } : {}),
      ...(precondition ? { currentDocument: precondition } : {}),
    };
  }
}
