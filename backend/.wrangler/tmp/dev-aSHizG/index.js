var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/middleware/authEmulator.ts
var TEST_PROJECT_ID = "demo-digitalizandomx";
var MAX_TOKEN_LENGTH = 16384;
function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return JSON.parse(atob(padded));
}
__name(decodeBase64Url, "decodeBase64Url");
function emulatorOrigin(env) {
  if (env.APP_ENV !== "development") throw new Error("Auth Emulator solo se permite en desarrollo.");
  if (env.FIREBASE_PROJECT_ID !== TEST_PROJECT_ID) throw new Error("Auth Emulator requiere el proyecto demo de pruebas.");
  const host = env.FIREBASE_AUTH_EMULATOR_HOST?.trim() ?? "";
  const match = /^(localhost|127\.0\.0\.1):(\d{1,5})$/.exec(host);
  if (!match) throw new Error("El host de Auth Emulator debe ser localhost o 127.0.0.1 con puerto expl\xEDcito.");
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("El puerto de Auth Emulator no es v\xE1lido.");
  return `http://${host}`;
}
__name(emulatorOrigin, "emulatorOrigin");
async function verifyFirebaseEmulatorToken(request, env) {
  const origin = emulatorOrigin(env);
  const token = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || token.length > MAX_TOKEN_LENGTH) throw new Error("Token de Auth Emulator ausente o inv\xE1lido.");
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || parts[2] !== "") throw new Error("Token de Auth Emulator inv\xE1lido.");
  let header;
  let claims;
  try {
    if (parts[0].length > 2048 || parts[1].length > 8192) throw new Error();
    header = decodeBase64Url(parts[0]);
    claims = decodeBase64Url(parts[1]);
  } catch {
    throw new Error("Token de Auth Emulator inv\xE1lido.");
  }
  if (header.alg !== "none") throw new Error("El token no corresponde al formato del Auth Emulator.");
  const now = Math.floor(Date.now() / 1e3);
  const issuer = `https://securetoken.google.com/${TEST_PROJECT_ID}`;
  const uid = claims.sub;
  if (claims.aud !== TEST_PROJECT_ID || claims.iss !== issuer || typeof uid !== "string" || !uid || uid.length > 128 || typeof claims.exp !== "number" || claims.exp <= now || typeof claims.iat !== "number" || claims.iat > now || claims.exp <= claims.iat || typeof claims.nbf === "number" && claims.nbf > now || claims.auth_time !== void 0 && (typeof claims.auth_time !== "number" || claims.auth_time > now)) {
    throw new Error("Token de Auth Emulator inv\xE1lido o expirado.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3e3);
  let response2;
  try {
    response2 = await fetch(`${origin}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=emulator`, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token })
    });
  } catch {
    throw new Error("No se pudo validar la sesi\xF3n con Auth Emulator local.");
  } finally {
    clearTimeout(timer);
  }
  if (!response2.ok) throw new Error("Auth Emulator rechaz\xF3 el token.");
  const raw = await response2.text();
  if (new TextEncoder().encode(raw).byteLength > 32768) throw new Error("Respuesta inv\xE1lida de Auth Emulator.");
  let users;
  try {
    users = JSON.parse(raw).users;
  } catch {
    throw new Error("Respuesta inv\xE1lida de Auth Emulator.");
  }
  if (!Array.isArray(users) || users.length !== 1 || !users[0] || typeof users[0] !== "object") throw new Error("El usuario del token no existe en Auth Emulator.");
  const user = users[0];
  if (user.localId !== uid || user.disabled === true) throw new Error("La identidad de Auth Emulator no coincide con el token.");
  if (typeof user.emailVerified !== "boolean") throw new Error("Auth Emulator no confirm\xF3 el estado de verificaci\xF3n del correo.");
  if (claims.email !== void 0 && claims.email !== user.email) throw new Error("La identidad de Auth Emulator no coincide con el token.");
  if (claims.email_verified !== void 0 && claims.email_verified !== user.emailVerified) throw new Error("La identidad de Auth Emulator no coincide con el token.");
  if (typeof user.validSince === "string" && /^\d+(?:\.\d+)?$/.test(user.validSince) && typeof claims.auth_time === "number" && claims.auth_time < Number(user.validSince)) {
    throw new Error("La sesi\xF3n de Auth Emulator fue revocada.");
  }
  return {
    sub: uid,
    aud: TEST_PROJECT_ID,
    iss: issuer,
    email_verified: user.emailVerified,
    ...typeof user.email === "string" ? { email: user.email } : {}
  };
}
__name(verifyFirebaseEmulatorToken, "verifyFirebaseEmulatorToken");

// src/middleware/auth.ts
var CERTS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
var cachedKeys;
var cacheUntil = 0;
async function getKeys() {
  if (cachedKeys && Date.now() < cacheUntil) return cachedKeys;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5e3);
  let response2;
  try {
    response2 = await fetch(CERTS_URL, { signal: controller.signal });
  } catch {
    throw new Error("No se pudo validar la sesi\xF3n con Firebase. Intenta nuevamente.");
  } finally {
    clearTimeout(timer);
  }
  if (!response2.ok) throw new Error("No se pudo validar la sesi\xF3n con Firebase. Intenta nuevamente.");
  const data = await response2.json();
  if (!data.keys?.length) throw new Error("Firebase no devolvi\xF3 claves de verificaci\xF3n v\xE1lidas.");
  cachedKeys = data.keys;
  cacheUntil = Date.now() + 36e5;
  return cachedKeys;
}
__name(getKeys, "getKeys");
function decodePart(value) {
  return JSON.parse(atob(value.replace(/-/g, "+").replace(/_/g, "/")));
}
__name(decodePart, "decodePart");
async function verifyFirebaseToken(request, env) {
  const emulatorMode = env.FIREBASE_AUTH_EMULATOR_ENABLED;
  if (emulatorMode !== void 0 && emulatorMode !== "true" && emulatorMode !== "false") {
    throw new Error("La activaci\xF3n de Auth Emulator debe ser exactamente true o false.");
  }
  if (emulatorMode === "true") return verifyFirebaseEmulatorToken(request, env);
  const token = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !env.FIREBASE_PROJECT_ID) throw new Error("Autenticaci\xF3n no configurada o token ausente.");
  if (token.length > 16384) throw new Error("Token inv\xE1lido.");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Token inv\xE1lido.");
  let header;
  let claims;
  try {
    if (parts[0].length > 2048 || parts[1].length > 8192 || parts[2].length > 2048) throw new Error();
    header = decodePart(parts[0]);
    claims = decodePart(parts[1]);
  } catch {
    throw new Error("Token inv\xE1lido.");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("Algoritmo o llave de token inv\xE1lidos.");
  const keyData = (await getKeys()).find((key2) => key2.kid === header.kid);
  if (!keyData) throw new Error("No se encontr\xF3 la llave p\xFAblica del token.");
  const key = await crypto.subtle.importKey("jwk", keyData, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data)) throw new Error("Firma del token inv\xE1lida.");
  const now = Math.floor(Date.now() / 1e3);
  const issuer = `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`;
  if (claims.aud !== env.FIREBASE_PROJECT_ID || claims.iss !== issuer || typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128 || typeof claims.exp !== "number" || claims.exp <= now || typeof claims.iat !== "number" || claims.iat > now || typeof claims.nbf === "number" && claims.nbf > now) throw new Error("Token Firebase inv\xE1lido o expirado.");
  return claims;
}
__name(verifyFirebaseToken, "verifyFirebaseToken");

// src/routes/health.ts
function health() {
  return Response.json({ data: { status: "ok", service: "digitalizandomx-api" } });
}
__name(health, "health");

// src/routes/businessMedia.ts
var MAX_BYTES = 8 * 1024 * 1024;
function response(status, code, message) {
  return Response.json({ error: { code, message } }, { status });
}
__name(response, "response");
async function verifyOwner(request, env, claims, businessId) {
  const token = request.headers.get("Authorization").slice(7);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/businesses/${encodeURIComponent(businessId)}`;
  const result = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (result.status === 404) return { status: 404 };
  if (!result.ok) throw new Error(`Firestore no pudo validar el negocio (HTTP ${result.status}).`);
  const document = await result.json();
  if (document.fields?.ownerId?.stringValue !== claims.sub) return { status: 403 };
  if (document.fields.status?.stringValue === "deleted") return { status: 409 };
  return { status: 200 };
}
__name(verifyOwner, "verifyOwner");
function imageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return { mime: "image/jpeg", ext: "jpg" };
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return { mime: "image/png", ext: "png" };
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return void 0;
}
__name(imageType, "imageType");
async function readImageBody(request) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) return void 0;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        return void 0;
      }
      chunks.push(value);
    }
  } catch {
    return void 0;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
__name(readImageBody, "readImageBody");
async function businessMedia(request, env, claims, businessId) {
  const authorization = await verifyOwner(request, env, claims, businessId);
  if (authorization.status === 404) return response(404, "BUSINESS_NOT_FOUND", "El negocio no existe.");
  if (authorization.status === 403) return response(403, "FORBIDDEN", "No tienes permiso para modificar este negocio.");
  if (authorization.status !== 200) return response(409, "BUSINESS_INACTIVE", "El negocio no permite esta operaci\xF3n.");
  const prefix = `businesses/${businessId}/`;
  if (request.method === "POST") {
    if (!env.R2_PUBLIC_BASE_URL) return response(503, "IMAGE_DELIVERY_NOT_CONFIGURED", "La URL p\xFAblica de consulta de im\xE1genes todav\xEDa no est\xE1 configurada.");
    const kind = request.headers.get("X-Image-Type");
    if (kind !== "cover" && kind !== "gallery" && kind !== "logo") return response(400, "INVALID_IMAGE_TYPE", "Tipo de imagen no v\xE1lido.");
    const declaredType = request.headers.get("Content-Type")?.split(";")[0].trim();
    const objectType = kind === "cover" ? "cover" : kind === "logo" ? "logo" : "gallery";
    const bytes = await readImageBody(request);
    if (!bytes || bytes.byteLength === 0) return response(413, "INVALID_SIZE", "La imagen debe pesar entre 1 byte y 8 MB.");
    const detected = imageType(bytes);
    if (!detected || detected.mime !== declaredType) return response(415, "INVALID_IMAGE", "El contenido no coincide con JPEG, PNG o WebP.");
    const objectKey = `${prefix}${objectType}/${crypto.randomUUID()}.${detected.ext}`;
    try {
      await env.MEDIA_BUCKET.put(objectKey, bytes, { httpMetadata: { contentType: detected.mime, cacheControl: "public, max-age=31536000, immutable" }, customMetadata: { ownerId: claims.sub, businessId, imageType: kind } });
    } catch {
      return response(502, "STORAGE_ERROR", "No fue posible guardar la imagen en Cloudflare R2.");
    }
    const publicUrl = `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, "")}/${objectKey}`;
    return Response.json({ data: { storageProvider: "cloudflare_r2", objectKey, publicUrl, fileName: `${kind}.${detected.ext}`, contentType: detected.mime, size: bytes.byteLength, uploadedAt: (/* @__PURE__ */ new Date()).toISOString(), imageType: kind } }, { status: 201 });
  }
  if (request.method === "DELETE") {
    let key;
    try {
      key = new URL(request.url).searchParams.get("objectKey") ?? "";
    } catch {
      key = "";
    }
    if (!key.startsWith(prefix) || key.includes("..")) return response(400, "INVALID_OBJECT_KEY", "Referencia de imagen no v\xE1lida.");
    const object = await env.MEDIA_BUCKET.get(key);
    if (!object) return response(404, "IMAGE_NOT_FOUND", "La imagen no existe.");
    if (object.customMetadata?.ownerId !== claims.sub) return response(403, "FORBIDDEN", "No tienes permiso para eliminar esta imagen.");
    try {
      await env.MEDIA_BUCKET.delete(key);
    } catch {
      return response(502, "STORAGE_ERROR", "No fue posible eliminar la imagen.");
    }
    return Response.json({ data: { deleted: true, objectKey: key } });
  }
  return response(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
}
__name(businessMedia, "businessMedia");

// src/routes/locations.ts
var INEGI_BASE_URL = "https://gaia.inegi.org.mx/wscatgeo/v2";
function error(status, code, message) {
  return Response.json({ error: { code, message } }, { status });
}
__name(error, "error");
function isCode(value, length) {
  return Boolean(value && new RegExp(`^\\d{${length}}$`).test(value));
}
__name(isCode, "isCode");
function buildCatalogUrl(path) {
  return `${INEGI_BASE_URL}/${path}`;
}
__name(buildCatalogUrl, "buildCatalogUrl");
async function locations(request, url) {
  if (request.method !== "GET") return error(405, "METHOD_NOT_ALLOWED", "Esta ruta solo admite GET.");
  let path;
  let maxAge;
  if (url.pathname === "/api/locations/states") {
    path = "mgee/";
    maxAge = 21600;
  } else if (url.pathname === "/api/locations/municipalities") {
    const stateCode = url.searchParams.get("stateCode");
    if (!isCode(stateCode, 2)) return error(400, "INVALID_STATE_CODE", "stateCode debe contener dos d\xEDgitos.");
    path = `mgem/${stateCode}`;
    maxAge = 21600;
  } else if (url.pathname === "/api/locations/localities") {
    const stateCode = url.searchParams.get("stateCode");
    const municipalityCode = url.searchParams.get("municipalityCode");
    if (!isCode(stateCode, 2) || !isCode(municipalityCode, 3)) return error(400, "INVALID_GEOGRAPHIC_CODE", "Se requieren c\xF3digos v\xE1lidos de estado y municipio.");
    path = `localidades/${stateCode}/${municipalityCode}`;
    maxAge = 21600;
  } else if (url.pathname === "/api/locations/settlements") {
    const stateCode = url.searchParams.get("stateCode");
    const municipalityCode = url.searchParams.get("municipalityCode");
    const localityCode = url.searchParams.get("localityCode");
    if (!isCode(stateCode, 2) || !isCode(municipalityCode, 3) || !isCode(localityCode, 4)) return error(400, "INVALID_GEOGRAPHIC_CODE", "Se requieren c\xF3digos v\xE1lidos de estado, municipio y localidad.");
    path = `asentamientos/${stateCode}${municipalityCode}${localityCode}`;
    maxAge = 21600;
  } else if (url.pathname.startsWith("/api/locations/postal-codes/")) {
    if (!/^\/api\/locations\/postal-codes\/\d{5}$/.test(url.pathname)) return error(400, "INVALID_POSTAL_CODE", "El c\xF3digo postal debe contener cinco d\xEDgitos.");
    return error(503, "POSTAL_CATALOG_UNAVAILABLE", "La b\xFAsqueda postal est\xE1 pendiente de una fuente autorizada para uso comercial.");
  } else {
    return error(404, "LOCATION_ROUTE_NOT_FOUND", "Ruta de ubicaciones no encontrada.");
  }
  const target = buildCatalogUrl(path);
  const cache = caches.default;
  const cacheKey = new Request(target, { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8e3);
    let upstream;
    try {
      upstream = await fetch(target, { signal: controller.signal, headers: { Accept: "application/json" } });
    } finally {
      clearTimeout(timeout);
    }
    if (!upstream.ok) return error(502, "LOCATION_PROVIDER_ERROR", `INEGI respondi\xF3 HTTP ${upstream.status}.`);
    const payload = await upstream.json();
    if (!Array.isArray(payload.datos)) return error(502, "INVALID_LOCATION_PROVIDER_RESPONSE", "INEGI devolvi\xF3 un formato inesperado.");
    if (payload.datos.length > 1e4) return error(502, "LOCATION_RESULT_LIMIT_EXCEEDED", "La consulta excede el l\xEDmite seguro de resultados.");
    const records = payload.datos.filter((value) => typeof value === "object" && value !== null);
    const response2 = Response.json({ source: "INEGI", records }, { headers: { "Cache-Control": `public, max-age=${maxAge}`, "X-Data-Source": "INEGI" } });
    await cache.put(cacheKey, response2.clone());
    return response2;
  } catch {
    return error(502, "LOCATION_PROVIDER_UNAVAILABLE", "No fue posible consultar el cat\xE1logo geogr\xE1fico de INEGI.");
  }
}
__name(locations, "locations");

// src/services/firestoreAdmin.ts
var FirestoreAdminError = class extends Error {
  static {
    __name(this, "FirestoreAdminError");
  }
  code;
  status;
  providerCode;
  providerMessage;
  constructor(code, message, status = 503, providerCode, providerMessage) {
    super(message);
    this.code = code;
    this.status = status;
    this.providerCode = providerCode;
    this.providerMessage = providerMessage;
  }
};
function safeProviderMessage(message) {
  return message.replace(/https?:\/\/\S+/gi, "[enlace omitido]").replace(/Bearer\s+\S+/gi, "Bearer [omitido]").replace(/AIza[0-9A-Za-z_-]{20,}/g, "[clave omitida]").slice(0, 500);
}
__name(safeProviderMessage, "safeProviderMessage");
var accessTokenCache;
function base64Url(value) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
__name(base64Url, "base64Url");
function pemBytes(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
}
__name(pemBytes, "pemBytes");
async function getAccessToken(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new FirestoreAdminError("FIREBASE_SERVICE_ACCOUNT_MISSING", "Falta configurar FIREBASE_SERVICE_ACCOUNT_JSON como secreto del Worker de desarrollo.");
  if (accessTokenCache?.projectId === env.FIREBASE_PROJECT_ID && accessTokenCache.expiresAt > Date.now() + 6e4) return accessTokenCache.token;
  let account;
  try {
    account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } catch {
    throw new FirestoreAdminError("FIREBASE_SERVICE_ACCOUNT_INVALID", "FIREBASE_SERVICE_ACCOUNT_JSON no contiene JSON v\xE1lido.");
  }
  if (!account.client_email || !account.private_key) throw new FirestoreAdminError("FIREBASE_SERVICE_ACCOUNT_INVALID", "La cuenta de servicio no contiene los campos de firma requeridos.");
  const tokenUri = account.token_uri ?? "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1e3);
  const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(JSON.stringify({ iss: account.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: tokenUri, iat: now, exp: now + 3600 }))}`;
  let signature;
  try {
    const key = await crypto.subtle.importKey("pkcs8", pemBytes(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  } catch {
    throw new FirestoreAdminError("FIREBASE_SERVICE_ACCOUNT_INVALID", "La clave privada de la cuenta de servicio no tiene un formato v\xE1lido.");
  }
  const assertion = `${unsigned}.${base64Url(new Uint8Array(signature))}`;
  let response2;
  try {
    response2 = await fetch(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
    });
  } catch {
    throw new FirestoreAdminError("FIREBASE_OAUTH_UNAVAILABLE", "No se pudo contactar el servicio de autenticaci\xF3n de Google.");
  }
  if (!response2.ok) throw new FirestoreAdminError("FIREBASE_SERVICE_ACCOUNT_REJECTED", `Google rechaz\xF3 la cuenta de servicio (HTTP ${response2.status}); revisa que la clave sea v\xE1lida y pertenezca al proyecto configurado.`);
  const result = await response2.json();
  if (!result.access_token) throw new FirestoreAdminError("FIREBASE_OAUTH_INVALID_RESPONSE", "Google no entreg\xF3 un token de acceso para Firestore.");
  accessTokenCache = { projectId: env.FIREBASE_PROJECT_ID, token: result.access_token, expiresAt: Date.now() + Number(result.expires_in ?? 3600) * 1e3 };
  return result.access_token;
}
__name(getAccessToken, "getAccessToken");
function projectDocumentsUrl(projectId, emulatorHost) {
  const origin = emulatorHost ? `http://${emulatorHost}` : "https://firestore.googleapis.com";
  return `${origin}/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}
__name(projectDocumentsUrl, "projectDocumentsUrl");
function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object" && value !== null) return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encodeValue(item)])) } };
  throw new Error("Unsupported Firestore field value.");
}
__name(encodeValue, "encodeValue");
function decodeValue(value) {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if (value.mapValue && typeof value.mapValue === "object") {
    const fields = value.mapValue.fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([key, item]) => [key, decodeValue(item)]));
  }
  if (value.arrayValue && typeof value.arrayValue === "object") {
    const values = value.arrayValue.values ?? [];
    return values.map(decodeValue);
  }
  return void 0;
}
__name(decodeValue, "decodeValue");
function decodeDocument(document) {
  if (!document) return void 0;
  const fields = Object.fromEntries(Object.entries(document.fields ?? {}).map(([key, value]) => [key, decodeValue(value)]));
  return { ...fields, id: document.name.split("/").at(-1), updateTime: document.updateTime, createTime: document.createTime };
}
__name(decodeDocument, "decodeDocument");
function parseJsonStream(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return trimmed.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  }
}
__name(parseJsonStream, "parseJsonStream");
var FirestoreAdmin = class {
  static {
    __name(this, "FirestoreAdmin");
  }
  env;
  constructor(env) {
    this.env = env;
  }
  async request(path, init = {}) {
    const emulatorHost = this.emulatorHost();
    const token = emulatorHost ? void 0 : await getAccessToken(this.env);
    try {
      return await fetch(`${projectDocumentsUrl(this.env.FIREBASE_PROJECT_ID, emulatorHost)}${path}`, {
        ...init,
        headers: {
          ...token ? { Authorization: `Bearer ${token}` } : emulatorHost ? { Authorization: "Bearer owner" } : {},
          "Content-Type": "application/json",
          ...init.headers
        }
      });
    } catch {
      throw new FirestoreAdminError("FIRESTORE_NETWORK_ERROR", "No se pudo conectar con Firestore. Comprueba la red o el host del Emulator.");
    }
  }
  async assertResponse(response2, operation) {
    if (response2.ok) return;
    let providerMessage = "";
    let providerCode = "";
    try {
      const rawBody = await response2.clone().text();
      try {
        const parsed = JSON.parse(rawBody);
        const candidates = Array.isArray(parsed) ? parsed : [parsed];
        const row = candidates.find((candidate) => candidate && typeof candidate === "object" && "error" in candidate);
        const error3 = row?.error ?? (parsed && typeof parsed === "object" && "error" in parsed ? parsed.error : void 0);
        providerMessage = error3?.message?.trim() || rawBody.trim();
        providerCode = String(error3?.status ?? error3?.code ?? "");
      } catch {
        providerMessage = rawBody.trim();
      }
    } catch {
    }
    const missingCompositeIndex = providerCode === "FAILED_PRECONDITION" && /(?:the )?query requires an index|requires a composite index/i.test(providerMessage);
    if (response2.status === 400 && missingCompositeIndex) {
      throw new FirestoreAdminError("FIRESTORE_INDEX_REQUIRED", "Firestore requiere un \xEDndice compuesto para esta consulta. Revisa firestore.indexes.json y los \xEDndices del proyecto.", 503, providerCode, providerMessage);
    }
    if (response2.status === 400) {
      throw new FirestoreAdminError("FIRESTORE_INVALID_QUERY", `Firestore rechaz\xF3 la consulta de ${operation} (HTTP 400)${providerMessage ? `: ${safeProviderMessage(providerMessage)}` : "."}`, 503, providerCode, providerMessage);
    }
    if (response2.status === 401) throw new FirestoreAdminError("FIREBASE_SERVICE_ACCOUNT_REJECTED", "Firestore rechaz\xF3 la autenticaci\xF3n de servidor; revisa la cuenta de servicio configurada.");
    if (response2.status === 403) throw new FirestoreAdminError("FIRESTORE_PERMISSION_DENIED", "La cuenta de servicio no tiene permisos para leer o escribir en el proyecto Firebase configurado.");
    if (response2.status >= 500) throw new FirestoreAdminError("FIRESTORE_UNAVAILABLE", "Firestore no est\xE1 disponible temporalmente.");
    if (response2.status === 409) throw new FirestoreAdminError("FIRESTORE_CONCURRENT_MODIFICATION", "Firestore detect\xF3 una modificaci\xF3n concurrente; vuelve a cargar e int\xE9ntalo otra vez.", 409);
    throw new FirestoreAdminError("FIRESTORE_REQUEST_FAILED", `Firestore rechaz\xF3 la operaci\xF3n de ${operation} (HTTP ${response2.status}).`);
  }
  emulatorHost() {
    const host = this.env.FIRESTORE_EMULATOR_HOST?.trim();
    if (!host) return void 0;
    if (this.env.APP_ENV !== "development" || this.env.FIREBASE_PROJECT_ID !== "demo-digitalizandomx" || !/^(localhost|127\.0\.0\.1):\d{1,5}$/.test(host)) {
      throw new Error("Firestore Emulator requires APP_ENV=development, project demo-digitalizandomx, and a loopback host.");
    }
    return host;
  }
  async get(collection, id, transaction) {
    if (transaction) {
      const document = `projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;
      const response3 = await this.request(":batchGet", {
        method: "POST",
        body: JSON.stringify({ documents: [document], transaction })
      });
      await this.assertResponse(response3, "lectura transaccional");
      const rows = parseJsonStream(await response3.text());
      const row = rows.find((result) => result.found || result.missing);
      return row?.found ? decodeDocument(row.found) : void 0;
    }
    const response2 = await this.request(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`);
    if (response2.status === 404) return void 0;
    await this.assertResponse(response2, "lectura");
    return decodeDocument(await response2.json());
  }
  async beginTransaction() {
    const response2 = await this.request(":beginTransaction", { method: "POST", body: JSON.stringify({ options: { readWrite: {} } }) });
    await this.assertResponse(response2, "inicio de transacci\xF3n");
    return (await response2.json()).transaction;
  }
  async commit(transaction, writes) {
    const response2 = await this.request(":commit", { method: "POST", body: JSON.stringify({ transaction, writes }) });
    await this.assertResponse(response2, "confirmaci\xF3n de transacci\xF3n");
    return response2.json();
  }
  async rollback(transaction) {
    await this.request(":rollback", { method: "POST", body: JSON.stringify({ transaction }) }).catch(() => void 0);
  }
  async query(collection, businessId, options) {
    const filters = [{ fieldFilter: { field: { fieldPath: "businessId" }, op: "EQUAL", value: encodeValue(businessId) } }];
    if (options.saleId) filters.push({ fieldFilter: { field: { fieldPath: "saleId" }, op: "EQUAL", value: encodeValue(options.saleId) } });
    if (options.paymentId) filters.push({ fieldFilter: { field: { fieldPath: "paymentId" }, op: "EQUAL", value: encodeValue(options.paymentId) } });
    if (options.startAt) filters.push({ fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: options.startAt } } });
    if (options.endAt) filters.push({ fieldFilter: { field: { fieldPath: "createdAt" }, op: "LESS_THAN", value: { timestampValue: options.endAt } } });
    const structuredQuery = {
      from: [{ collectionId: collection }],
      where: filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } },
      orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
      limit: options.limit
    };
    const response2 = await this.request(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery }) });
    await this.assertResponse(response2, "consulta");
    const raw = await response2.text();
    let rows;
    try {
      const parsed = JSON.parse(raw);
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      rows = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line));
    }
    return rows.flatMap((row) => {
      const document = decodeDocument(row.document);
      return document ? [document] : [];
    });
  }
  async findByField(collection, fieldPath, value, options = {}) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(collection) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(fieldPath)) throw new FirestoreAdminError("FIRESTORE_INVALID_QUERY", "La consulta contiene un campo no v\xE1lido.", 400);
    const structuredQuery = {
      from: [{ collectionId: collection }],
      where: { fieldFilter: { field: { fieldPath }, op: "EQUAL", value: encodeValue(value) } },
      limit: options.limit ?? 2
    };
    const response2 = await this.request(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery, ...options.transaction ? { transaction: options.transaction } : {} }) });
    await this.assertResponse(response2, "consulta por campo");
    const raw = await response2.text();
    let rows;
    try {
      const parsed = JSON.parse(raw);
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      rows = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line));
    }
    return rows.flatMap((row) => {
      const document = decodeDocument(row.document);
      return document ? [document] : [];
    });
  }
  async queryOrders(fieldPath, value, limit) {
    const structuredQuery = {
      from: [{ collectionId: "orders" }],
      where: { compositeFilter: { op: "AND", filters: [
        { fieldFilter: { field: { fieldPath }, op: "EQUAL", value: encodeValue(value) } },
        { fieldFilter: { field: { fieldPath: "recordType" }, op: "EQUAL", value: encodeValue("merchant") } }
      ] } },
      orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
      limit: Math.max(1, Math.min(limit, 100))
    };
    const response2 = await this.request(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery }) });
    await this.assertResponse(response2, "consulta de pedidos");
    const raw = await response2.text();
    let rows;
    try {
      const parsed = JSON.parse(raw);
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      rows = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line));
    }
    return rows.flatMap((row) => {
      const document = decodeDocument(row.document);
      return document ? [document] : [];
    });
  }
  async queryExpiredReservations(now, limit = 100) {
    const structuredQuery = {
      from: [{ collectionId: "inventoryReservations" }],
      where: { compositeFilter: { op: "AND", filters: [
        { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: encodeValue("active") } },
        { fieldFilter: { field: { fieldPath: "expiresAt" }, op: "LESS_THAN_OR_EQUAL", value: { timestampValue: now } } }
      ] } },
      orderBy: [{ field: { fieldPath: "expiresAt" }, direction: "ASCENDING" }],
      limit: Math.max(1, Math.min(limit, 200))
    };
    const response2 = await this.request(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery }) });
    await this.assertResponse(response2, "consulta de reservas vencidas");
    const raw = await response2.text();
    let rows;
    try {
      const parsed = JSON.parse(raw);
      rows = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      rows = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line));
    }
    return rows.flatMap((row) => {
      const document = decodeDocument(row.document);
      return document ? [document] : [];
    });
  }
  /** Returns old uncertain Pey holds for operational monitoring only. This
   * query never releases inventory and is bounded to avoid an unbounded scan. */
  async queryStalePeyReservations(updatedBefore, limit = 100) {
    const boundedLimit = Math.max(1, Math.min(limit, 100));
    const queryStatus = /* @__PURE__ */ __name(async (status) => {
      const structuredQuery = {
        from: [{ collectionId: "inventoryReservations" }],
        where: { compositeFilter: { op: "AND", filters: [
          { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: encodeValue(status) } },
          { fieldFilter: { field: { fieldPath: "updatedAt" }, op: "LESS_THAN_OR_EQUAL", value: { timestampValue: updatedBefore } } }
        ] } },
        orderBy: [{ field: { fieldPath: "updatedAt" }, direction: "ASCENDING" }],
        limit: boundedLimit
      };
      const response2 = await this.request(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery }) });
      await this.assertResponse(response2, "consulta de reservas Pey inciertas");
      const raw = await response2.text();
      let rows;
      try {
        const parsed = JSON.parse(raw);
        rows = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        rows = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line));
      }
      return rows.flatMap((row) => {
        const document = decodeDocument(row.document);
        return document ? [document] : [];
      });
    }, "queryStatus");
    const [inFlight, unknown] = await Promise.all([
      queryStatus("provider_creation_in_flight"),
      queryStatus("provider_result_unknown")
    ]);
    const combined = [...inFlight, ...unknown];
    return combined.sort((left, right) => Date.parse(String(left.updatedAt ?? left.createdAt ?? 0)) - Date.parse(String(right.updatedAt ?? right.createdAt ?? 0))).slice(0, boundedLimit);
  }
  /** Firestore Write.update.name is a resource name, not the REST request URL. */
  documentName(collection, id) {
    if (!/^[A-Za-z0-9_-]{1,150}$/.test(collection) || !/^[A-Za-z0-9_-]{1,150}$/.test(id)) {
      throw new FirestoreAdminError("FIRESTORE_INVALID_DOCUMENT_PATH", "La colecci\xF3n o el identificador del documento no es v\xE1lido.", 400);
    }
    return `projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${collection}/${id}`;
  }
  writeDocument(collection, id, fields, precondition, updateMask) {
    return {
      update: { name: this.documentName(collection, id), fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encodeValue(value)])) },
      ...updateMask ? { updateMask: { fieldPaths: updateMask } } : {},
      ...precondition ? { currentDocument: precondition } : {}
    };
  }
};

// src/services/posDomain.ts
function normalizeSaleLines(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) throw new PosError(400, "INVALID_ITEMS", "La venta debe incluir de 1 a 50 productos.");
  const quantities = /* @__PURE__ */ new Map();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") throw new PosError(400, "INVALID_ITEM", "Uno de los productos no es v\xE1lido.");
    const line = entry;
    if (typeof line.productId !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(line.productId)) throw new PosError(400, "INVALID_PRODUCT_ID", "El identificador de producto no es v\xE1lido.");
    if (!Number.isInteger(line.quantity) || Number(line.quantity) < 1 || Number(line.quantity) > 1e3) throw new PosError(400, "INVALID_QUANTITY", "La cantidad debe ser un entero entre 1 y 1000.");
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + Number(line.quantity));
  }
  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}
__name(normalizeSaleLines, "normalizeSaleLines");
function calculateSale(lines, discountPercent) {
  if (![0, 5, 10, 15].includes(Number(discountPercent))) throw new PosError(400, "INVALID_DISCOUNT", "El descuento debe ser 0, 5, 10 o 15 por ciento.");
  const rate = Number(discountPercent);
  const items = lines.map((line) => {
    const cents = Math.round(line.unitPrice * 100);
    const lineSubtotalCents = cents * line.quantity;
    const lineDiscountCents = Math.round(lineSubtotalCents * rate / 100);
    return {
      ...line,
      unitPrice: cents / 100,
      lineSubtotal: lineSubtotalCents / 100,
      lineDiscount: lineDiscountCents / 100,
      lineTotal: (lineSubtotalCents - lineDiscountCents) / 100
    };
  });
  const subtotalCents = items.reduce((sum, item) => sum + Math.round(item.lineSubtotal * 100), 0);
  const discountCents = items.reduce((sum, item) => sum + Math.round(item.lineDiscount * 100), 0);
  const totalCents = subtotalCents - discountCents;
  const taxCents = totalCents - Math.round(totalCents / 1.16);
  return {
    items,
    subtotal: subtotalCents / 100,
    discount: discountCents / 100,
    tax: taxCents / 100,
    taxRate: 0.16,
    total: totalCents / 100,
    discountPercent: rate,
    currency: "MXN"
  };
}
__name(calculateSale, "calculateSale");
var PosError = class extends Error {
  static {
    __name(this, "PosError");
  }
  status;
  code;
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
};
function normalizePaymentMethod(value) {
  if (value === "cash" || value === "external_terminal") return value;
  throw new PosError(400, "INVALID_PAYMENT_METHOD", "El m\xE9todo de pago debe ser efectivo o terminal externa.");
}
__name(normalizePaymentMethod, "normalizePaymentMethod");

// src/routes/posSales.ts
var SALES = "posSales";
var EVENTS = "posSaleEvents";
var PRODUCTS = "products";
var MOVEMENTS = "inventoryMovements";
var BUSINESS = "businesses";
function json(status, body) {
  return Response.json(body, { status });
}
__name(json, "json");
function hashToHex(buffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(hashToHex, "hashToHex");
async function digest(value) {
  return hashToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
__name(digest, "digest");
function error2(status, code, message) {
  return json(status, { error: { code, message } });
}
__name(error2, "error");
function normalizeDate(value, upper = false) {
  if (!value) return void 0;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new PosError(400, "INVALID_DATE", "Las fechas deben tener formato YYYY-MM-DD.");
  const date = /* @__PURE__ */ new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new PosError(400, "INVALID_DATE", "La fecha no es v\xE1lida.");
  if (upper) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}
__name(normalizeDate, "normalizeDate");
function cleanString(value, max = 240) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
__name(cleanString, "cleanString");
function publicSale(sale) {
  const { id, idempotencyKeyHash, requestFingerprint, ...visible } = sale;
  void id;
  void idempotencyKeyHash;
  void requestFingerprint;
  return visible;
}
__name(publicSale, "publicSale");
function saleEnvelope(sale, duplicate = false) {
  return json(duplicate ? 200 : 201, { data: publicSale(sale), duplicate });
}
__name(saleEnvelope, "saleEnvelope");
async function readJsonObject(request, maxBytes) {
  let text;
  try {
    text = await request.text();
  } catch {
    throw new PosError(400, "INVALID_JSON", "El cuerpo de la solicitud no pudo leerse.");
  }
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw new PosError(413, "REQUEST_TOO_LARGE", "La solicitud POS excede el tama\xF1o permitido.");
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value;
  } catch {
    throw new PosError(400, "INVALID_JSON", "El cuerpo de la solicitud debe ser un objeto JSON v\xE1lido.");
  }
}
__name(readJsonObject, "readJsonObject");
function assertBusinessAllowed(business, uid) {
  if (!business) throw new PosError(404, "BUSINESS_NOT_FOUND", "El negocio no existe.");
  if (business.ownerId !== uid) throw new PosError(403, "BUSINESS_FORBIDDEN", "No tienes permiso para operar este negocio.");
  const systems = Array.isArray(business.enabledSystems) ? business.enabledSystems : [];
  if (!systems.includes("pos")) throw new PosError(403, "POS_NOT_ENABLED", "El Punto de Venta no est\xE1 habilitado para este negocio.");
  if (business.status === "suspended" || business.status === "deleted") throw new PosError(409, "BUSINESS_INACTIVE", "El negocio no permite operaciones POS.");
  return business;
}
__name(assertBusinessAllowed, "assertBusinessAllowed");
async function authorizeBusiness(store, businessId, uid) {
  return assertBusinessAllowed(await store.get(BUSINESS, businessId), uid);
}
__name(authorizeBusiness, "authorizeBusiness");
async function readDuplicate(store, saleId, fingerprint, uid, businessId) {
  const previous = await store.get(SALES, saleId);
  if (!previous) return void 0;
  if (previous.businessId !== businessId || previous.createdBy !== uid || previous.requestFingerprint !== fingerprint) throw new PosError(409, "IDEMPOTENCY_KEY_REUSED", "La clave de idempotencia ya se utiliz\xF3 para otra operaci\xF3n.");
  return previous;
}
__name(readDuplicate, "readDuplicate");
async function createSale(request, store, uid, businessId, attempt = 0) {
  const retryRequest = request.clone();
  const key = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (key.length < 12 || key.length > 128) throw new PosError(400, "IDEMPOTENCY_KEY_REQUIRED", "Env\xEDa una clave de idempotencia de 12 a 128 caracteres.");
  const body = await readJsonObject(request, 64 * 1024);
  const requested = normalizeSaleLines(body.items);
  const paymentMethod = normalizePaymentMethod(body.paymentMethod);
  const discountPercent = Number(body.discountPercent ?? 0);
  if (![0, 5, 10, 15].includes(discountPercent)) throw new PosError(400, "INVALID_DISCOUNT", "El descuento debe ser 0, 5, 10 o 15 por ciento.");
  const canonical = JSON.stringify({ requested: [...requested].sort((a, b) => a.productId.localeCompare(b.productId)), paymentMethod, discountPercent });
  const idempotencyHash = await digest(`${businessId}:${key}`);
  const requestFingerprint = await digest(canonical);
  const saleId = idempotencyHash;
  await authorizeBusiness(store, businessId, uid);
  const old = await readDuplicate(store, saleId, requestFingerprint, uid, businessId);
  if (old) return saleEnvelope(old, true);
  const transaction = await store.beginTransaction();
  try {
    assertBusinessAllowed(await store.get(BUSINESS, businessId, transaction), uid);
    const duplicateInTransaction = await store.get(SALES, saleId, transaction);
    if (duplicateInTransaction) {
      await store.rollback(transaction);
      const duplicate = await readDuplicate(store, saleId, requestFingerprint, uid, businessId);
      if (duplicate) return saleEnvelope(duplicate, true);
      throw new PosError(409, "IDEMPOTENCY_CONFLICT", "La operaci\xF3n ya fue procesada con datos distintos.");
    }
    const productSnapshots = await Promise.all(requested.map((line) => store.get(PRODUCTS, line.productId, transaction)));
    const priceLines = requested.map((line, index) => {
      const product = productSnapshots[index];
      if (!product || product.businessId !== businessId || product.archived === true || product.available === false || product.active === false) throw new PosError(409, "PRODUCT_UNAVAILABLE", "Un producto ya no est\xE1 disponible en este negocio.");
      const stock = Number(product.stock ?? 0);
      const reservedStock = Number(product.reservedStock ?? 0);
      if (!Number.isInteger(stock) || !Number.isInteger(reservedStock) || reservedStock < 0 || stock - reservedStock < line.quantity) throw new PosError(409, "INSUFFICIENT_STOCK", `Existencias disponibles insuficientes para ${String(product.name ?? "el producto")}.`);
      const unitPrice = Number(product.unitPrice ?? product.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1e6) throw new PosError(409, "INVALID_CATALOG_PRICE", "Un producto tiene un precio no v\xE1lido.");
      return { ...line, sku: cleanString(product.sku, 80), name: cleanString(product.name, 180), unitPrice, stock };
    });
    const totals = calculateSale(priceLines, discountPercent);
    const createdAt = (/* @__PURE__ */ new Date()).toISOString();
    const folio = `POS-${createdAt.slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const sale = {
      saleId,
      folio,
      businessId,
      createdBy: uid,
      createdAt,
      updatedAt: createdAt,
      paymentConfirmedAt: createdAt,
      paymentConfirmedBy: uid,
      status: "completed",
      paymentMethod,
      paymentStatus: "paid",
      items: totals.items.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineSubtotal: item.lineSubtotal,
        lineDiscount: item.lineDiscount,
        lineTotal: item.lineTotal
      })),
      subtotal: totals.subtotal,
      discountPercent: totals.discountPercent,
      discount: totals.discount,
      tax: totals.tax,
      taxRate: totals.taxRate,
      total: totals.total,
      currency: totals.currency,
      inventoryApplied: true,
      idempotencyKeyHash: idempotencyHash,
      requestFingerprint
    };
    const writes = [
      store.writeDocument(SALES, saleId, { ...sale, createdAt: new Date(createdAt), updatedAt: new Date(createdAt), paymentConfirmedAt: new Date(createdAt) }, { exists: false }),
      store.writeDocument(EVENTS, `sale_${saleId}`, { eventId: `sale_${saleId}`, saleId, businessId, actorId: uid, type: "sale_completed", reason: "Venta registrada en POS", amount: totals.total, createdAt: new Date(createdAt) }, { exists: false })
    ];
    for (const [index, line] of totals.items.entries()) {
      const current = productSnapshots[index];
      const stock = Number(current.stock ?? 0);
      const movementId = `sale_${saleId.slice(0, 32)}_${(await digest(line.productId)).slice(0, 12)}`;
      const productFields = { stock: stock - line.quantity, lastMovementId: movementId, updatedAt: new Date(createdAt) };
      writes.push(store.writeDocument(PRODUCTS, line.productId, productFields, void 0, ["stock", "lastMovementId", "updatedAt"]));
      writes.push(store.writeDocument(MOVEMENTS, movementId, {
        movementId,
        businessId,
        productId: line.productId,
        actorId: uid,
        type: "sale",
        oldStock: stock,
        newStock: stock - line.quantity,
        quantityDelta: -line.quantity,
        reason: `Venta POS ${folio}`,
        saleId,
        createdAt: new Date(createdAt)
      }, { exists: false }));
    }
    await store.commit(transaction, writes);
    return saleEnvelope(sale);
  } catch (cause) {
    await store.rollback(transaction);
    if (cause instanceof PosError) throw cause;
    const status = typeof cause === "object" && cause !== null && "status" in cause ? Number(cause.status) : 0;
    if (status === 409 || status === 400) {
      const duplicate = await readDuplicate(store, saleId, requestFingerprint, uid, businessId);
      if (duplicate) return saleEnvelope(duplicate, true);
    }
    if (cause instanceof FirestoreAdminError && cause.code === "FIRESTORE_CONCURRENT_MODIFICATION" && attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** attempt + Math.random() * 40));
      return createSale(retryRequest, store, uid, businessId, attempt + 1);
    }
    throw cause;
  }
}
__name(createSale, "createSale");
async function reverseSale(store, uid, businessId, saleId, body, kind) {
  const reason = cleanString(body.reason, 300);
  if (kind !== "refund-evidence" && reason.length < 5) throw new PosError(400, "REASON_REQUIRED", "Describe el motivo con al menos cinco caracteres.");
  if (kind === "refund" && body.refundMethod !== "cash" && body.refundMethod !== "external_terminal") throw new PosError(400, "INVALID_REFUND_METHOD", "Selecciona el medio previsto para solicitar la devoluci\xF3n.");
  await authorizeBusiness(store, businessId, uid);
  const transaction = await store.beginTransaction();
  try {
    assertBusinessAllowed(await store.get(BUSINESS, businessId, transaction), uid);
    const sale = await store.get(SALES, saleId, transaction);
    if (!sale || sale.businessId !== businessId) throw new PosError(404, "SALE_NOT_FOUND", "No se encontr\xF3 la venta en este negocio.");
    if (sale.status !== "completed" || sale.paymentStatus !== "paid" || sale.inventoryApplied !== true) throw new PosError(409, "SALE_NOT_REVERSIBLE", "La venta original no est\xE1 en un estado que permita esta operaci\xF3n.");
    if (kind === "refund-evidence") {
      if (sale.refundStatus !== "requested" && sale.refundStatus !== "evidence_submitted") throw new PosError(409, "REFUND_NOT_AWAITING_EVIDENCE", "No existe una solicitud de devoluci\xF3n pendiente de evidencia.");
      const externalReference = cleanString(body.externalReference, 100);
      const amount = Number(body.amount);
      const amountMinor = Math.round(amount * 100);
      if (externalReference.length < 4 || !Number.isFinite(amount) || amountMinor !== Number(sale.refundAmountMinor)) throw new PosError(400, "INVALID_REFUND_EVIDENCE", "Registra una referencia externa y el importe exacto de la devoluci\xF3n solicitada.");
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      const eventId3 = `refund_evidence_${saleId}`;
      const existingEvidence = await store.get(EVENTS, eventId3, transaction);
      if (existingEvidence) {
        if (existingEvidence.actorId !== uid || existingEvidence.externalReference !== externalReference || Number(existingEvidence.amountMinor) !== amountMinor) {
          throw new PosError(409, "REFUND_EVIDENCE_ALREADY_RECORDED", "Ya existe evidencia registrada para esta solicitud; no se puede sobrescribir.");
        }
        await store.rollback(transaction);
        return json(200, { data: publicSale(sale), duplicate: true });
      }
      if (sale.refundStatus === "evidence_submitted") throw new PosError(409, "REFUND_EVIDENCE_INTEGRITY_ERROR", "La solicitud indica evidencia previa pero no se encontr\xF3 su evento de auditor\xEDa.");
      await store.commit(transaction, [
        store.writeDocument(SALES, saleId, { refundStatus: "evidence_submitted", refundEvidenceSubmittedAt: now2, updatedAt: new Date(now2) }, void 0, ["refundStatus", "refundEvidenceSubmittedAt", "updatedAt"]),
        store.writeDocument(EVENTS, eventId3, { eventId: eventId3, saleId, businessId, actorId: uid, type: "refund_evidence_submitted", verificationStatus: "unverified", externalReference, amountMinor, createdAt: new Date(now2) }, { exists: false })
      ]);
      return json(200, { data: publicSale({ ...sale, refundStatus: "evidence_submitted", refundEvidenceSubmittedAt: now2 }) });
    }
    if (sale.commercialReversalStatus) throw new PosError(409, "SALE_ALREADY_REVERSED", "La venta ya tiene una reversa comercial registrada.");
    const items = Array.isArray(sale.items) ? sale.items : [];
    const products = await Promise.all(items.map((item) => store.get(PRODUCTS, String(item.productId), transaction)));
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const eventId2 = `${kind}_${saleId}`;
    const refundAmountMinor = kind === "refund" ? Math.round(Number(sale.total) * 100) : 0;
    const writes = [
      store.writeDocument(SALES, saleId, {
        // Preserve original sale/payment state: a local action cannot prove an
        // external refund or alter the historical payment record.
        commercialReversalStatus: kind === "cancel" ? "cancelled" : "returned",
        refundStatus: kind === "refund" ? "requested" : "not_requested",
        inventoryRestocked: true,
        reversalReason: reason,
        reversedBy: uid,
        reversedAt: now,
        ...kind === "refund" ? { refundMethod: body.refundMethod, refundAmountMinor } : {},
        updatedAt: new Date(now)
      }, void 0, ["commercialReversalStatus", "refundStatus", "inventoryRestocked", "reversalReason", "reversedBy", "reversedAt", ...kind === "refund" ? ["refundMethod", "refundAmountMinor"] : [], "updatedAt"]),
      store.writeDocument(EVENTS, eventId2, { eventId: eventId2, saleId, businessId, actorId: uid, type: kind === "cancel" ? "commercial_sale_cancelled" : "refund_requested", reason, amountMinor: Math.round(Number(sale.total) * 100), ...kind === "refund" ? { intendedMethod: body.refundMethod, refundStatus: "requested" } : {}, createdAt: new Date(now) }, { exists: false })
    ];
    for (const [index, item] of items.entries()) {
      const product = products[index];
      if (!product || product.businessId !== businessId) throw new PosError(409, "PRODUCT_MISSING", "No se puede revertir inventario porque falta un producto de la venta.");
      const quantity = Number(item.quantity);
      const stock = Number(product.stock ?? 0);
      if (!Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(stock) || stock < 0) throw new PosError(409, "INVALID_INVENTORY_STATE", "No se pudo validar la existencia para revertir la venta.");
      const movementId = `${kind}_${saleId.slice(0, 28)}_${(await digest(String(item.productId))).slice(0, 12)}`;
      writes.push(store.writeDocument(PRODUCTS, String(item.productId), { stock: stock + quantity, lastMovementId: movementId, updatedAt: new Date(now) }, void 0, ["stock", "lastMovementId", "updatedAt"]));
      writes.push(store.writeDocument(MOVEMENTS, movementId, {
        movementId,
        businessId,
        productId: String(item.productId),
        actorId: uid,
        type: kind === "cancel" ? "sale_cancel_return" : "sale_return",
        oldStock: stock,
        newStock: stock + quantity,
        quantityDelta: quantity,
        reason: `${kind === "cancel" ? "Cancelaci\xF3n comercial" : "Devoluci\xF3n comercial"} POS ${sale.folio}: ${reason}`,
        saleId,
        createdAt: new Date(now)
      }, { exists: false }));
    }
    await store.commit(transaction, writes);
    return json(200, { data: publicSale({ ...sale, commercialReversalStatus: kind === "cancel" ? "cancelled" : "returned", refundStatus: kind === "refund" ? "requested" : "not_requested", inventoryRestocked: true, reversalReason: reason, reversedBy: uid, reversedAt: now, ...kind === "refund" ? { refundMethod: body.refundMethod, refundAmountMinor } : {} }) });
  } catch (cause) {
    await store.rollback(transaction);
    throw cause;
  }
}
__name(reverseSale, "reverseSale");
async function posSales(request, env, claims, businessId, saleId, action) {
  try {
    if (!businessId || !/^[A-Za-z0-9_-]{1,150}$/.test(businessId)) throw new PosError(400, "INVALID_BUSINESS_ID", "El identificador de negocio no es v\xE1lido.");
    const store = new FirestoreAdmin(env);
    if (request.method === "POST" && !saleId) return await createSale(request, store, claims.sub, businessId);
    if (request.method === "GET" && !saleId) {
      await authorizeBusiness(store, businessId, claims.sub);
      const url = new URL(request.url);
      const limit = Number(url.searchParams.get("limit") ?? 50);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, "INVALID_LIMIT", "limit debe estar entre 1 y 100.");
      const startAt = normalizeDate(url.searchParams.get("startDate"));
      const endAt = normalizeDate(url.searchParams.get("endDate"), true);
      if (startAt && endAt && startAt >= endAt) throw new PosError(400, "INVALID_DATE_RANGE", "El rango de fechas no es v\xE1lido.");
      return json(200, { data: (await store.query(SALES, businessId, { limit, startAt, endAt })).map(publicSale) });
    }
    if (request.method === "GET" && saleId) {
      await authorizeBusiness(store, businessId, claims.sub);
      const sale = await store.get(SALES, saleId);
      if (!sale || sale.businessId !== businessId) throw new PosError(404, "SALE_NOT_FOUND", "No se encontr\xF3 la venta en este negocio.");
      const events = await store.query(EVENTS, businessId, { limit: 100, saleId });
      return json(200, { data: { ...publicSale(sale), events } });
    }
    if (request.method === "POST" && saleId && action) {
      const body = await readJsonObject(request, 8 * 1024);
      return await reverseSale(store, claims.sub, businessId, saleId, body, action);
    }
    return error2(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
  } catch (cause) {
    if (cause instanceof PosError) return error2(cause.status, cause.code, cause.message);
    if (cause instanceof FirestoreAdminError) {
      console.error("POS Firestore configuration/operation error", { code: cause.code, status: cause.status });
      return error2(cause.status, cause.code, cause.message);
    }
    const status = typeof cause === "object" && cause !== null && "status" in cause ? Number(cause.status) : 0;
    console.error("POS operation failed", { status: status || "storage_or_network_error" });
    if (status === 409) return error2(409, "CONCURRENT_MODIFICATION", "Los datos cambiaron durante la operaci\xF3n. Actualiza el POS e int\xE9ntalo de nuevo con la misma solicitud.");
    return error2(503, "POS_STORAGE_UNAVAILABLE", "No se pudo completar la operaci\xF3n del POS. Revisa la conexi\xF3n e int\xE9ntalo de nuevo.");
  }
}
__name(posSales, "posSales");

// src/services/pey.ts
var PEY_API_ORIGIN = "https://api.pey.mx";
var PeyApiError = class extends Error {
  static {
    __name(this, "PeyApiError");
  }
  status;
  providerCode;
  constructor(status, providerCode, message) {
    super(message);
    this.status = status;
    this.providerCode = providerCode;
    this.name = "PeyApiError";
  }
};
var PeyClient = class _PeyClient {
  static {
    __name(this, "PeyClient");
  }
  apiKey;
  fetcher;
  origin;
  constructor(apiKey, fetcher = fetch, origin = PEY_API_ORIGIN) {
    this.apiKey = apiKey;
    this.fetcher = fetcher;
    this.origin = origin;
  }
  static fromEnv(env) {
    if (!env.PEY_API_KEY) throw new PeyApiError(503, "PEY_NOT_CONFIGURED", "Pey no est\xE1 configurado en el Worker.");
    return new _PeyClient(env.PEY_API_KEY);
  }
  async request(path, init = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12e3);
    try {
      const response2 = await this.fetcher(`${this.origin}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${this.apiKey}`,
          ...init.body ? { "Content-Type": "application/json" } : {},
          ...init.headers
        }
      });
      const body = await response2.json().catch(() => void 0);
      if (!response2.ok) {
        const detail = body && typeof body === "object" && "error" in body ? body.error : void 0;
        throw new PeyApiError(
          response2.status,
          typeof detail?.type === "string" ? detail.type : "PEY_REQUEST_FAILED",
          typeof detail?.message === "string" ? detail.message.slice(0, 240) : `Pey respondi\xF3 HTTP ${response2.status}.`
        );
      }
      return body;
    } catch (error3) {
      if (error3 instanceof PeyApiError) throw error3;
      throw new PeyApiError(502, "PEY_CONNECTION_FAILED", error3 instanceof Error && error3.name === "AbortError" ? "Pey no respondi\xF3 dentro del tiempo permitido." : "No fue posible conectar con Pey.");
    } finally {
      clearTimeout(timeout);
    }
  }
  registerBankAccount(input) {
    return this.request("/bank-account", { method: "POST", body: JSON.stringify(input) });
  }
  getBankAccount(id) {
    return this.request(`/bank-account/${encodeURIComponent(id)}`);
  }
  createCodiQr(input) {
    return this.request("/codi/qr", { method: "POST", body: JSON.stringify({ ...input, generateImage: false }) });
  }
  getCodiQrTransactions(id, nextToken) {
    const query = nextToken ? `?nextToken=${encodeURIComponent(nextToken)}` : "";
    return this.request(`/transaction/codi/qr/${encodeURIComponent(id)}${query}`);
  }
  /** Contract is implemented for future use, but routing to a merchant account is unresolved. */
  createPaymentLink(input) {
    return this.request("/payment-link/create", { method: "POST", body: JSON.stringify(input) });
  }
  getPaymentLink(id) {
    return this.request(`/payment-link/${encodeURIComponent(id)}`);
  }
  getTransaction(id) {
    return this.request(`/transaction/${encodeURIComponent(id)}`);
  }
};

// src/services/standardWebhook.ts
function decodeSecret(secret) {
  if (!secret.startsWith("whsec_")) return void 0;
  const encoded = secret.slice(6).replace(/-/g, "+").replace(/_/g, "/");
  try {
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  } catch {
    return void 0;
  }
}
__name(decodeSecret, "decodeSecret");
function constantTimeEqual(left, right) {
  const length = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < length; index++) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}
__name(constantTimeEqual, "constantTimeEqual");
async function verifyStandardWebhookSignature(rawBody, headers, secret, nowSeconds = Math.floor(Date.now() / 1e3), toleranceSeconds = 300) {
  const webhookId = headers.get("webhook-id") ?? "";
  const timestamp = headers.get("webhook-timestamp") ?? "";
  const signatureHeader = headers.get("webhook-signature") ?? "";
  const timestampSeconds = Number(timestamp);
  const keyBytes = decodeSecret(secret);
  if (!webhookId || webhookId.length > 200 || !/^\d{1,12}$/.test(timestamp) || !Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds || !signatureHeader || !keyBytes) {
    return { valid: false, webhookId: webhookId || void 0 };
  }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const prefix = new TextEncoder().encode(`${webhookId}.${timestamp}.`);
  const bodyBytes = typeof rawBody === "string" ? new TextEncoder().encode(rawBody) : rawBody;
  const signed = new Uint8Array(prefix.length + bodyBytes.length);
  signed.set(prefix);
  signed.set(bodyBytes, prefix.length);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  const expected = btoa(binary);
  const candidates = signatureHeader.trim().split(/\s+/).map((part) => part.split(",", 2)).filter((part) => part.length === 2 && part[0] === "v1");
  return { valid: candidates.some(([, candidate]) => constantTimeEqual(candidate, expected)), webhookId };
}
__name(verifyStandardWebhookSignature, "verifyStandardWebhookSignature");
async function sha256Hex(value) {
  const digest2 = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest2)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(sha256Hex, "sha256Hex");

// src/routes/orders.ts
var ORDERS = "orders";
var RESERVATIONS = "inventoryReservations";
var PRODUCTS2 = "products";
var BUSINESSES = "businesses";
var NOTIFICATIONS = "notifications";
var AUDIT = "auditLogs";
var RESERVATION_TTL_MS = 15 * 60 * 1e3;
function json2(status, body) {
  return Response.json(body, { status });
}
__name(json2, "json");
function fail(status, code, message) {
  return json2(status, { error: { code, message } });
}
__name(fail, "fail");
function clean(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
__name(clean, "clean");
function isId(value) {
  return /^[A-Za-z0-9_-]{1,150}$/.test(value);
}
__name(isId, "isId");
function hashHex(value) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)).then((buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join(""));
}
__name(hashHex, "hashHex");
async function readBody(request) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 64 * 1024) throw new PosError(413, "REQUEST_TOO_LARGE", "La solicitud excede el tama\xF1o permitido.");
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new PosError(400, "INVALID_JSON", "Env\xEDa un objeto JSON v\xE1lido.");
  }
}
__name(readBody, "readBody");
function validateContact(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new PosError(400, "INVALID_CONTACT", "Completa los datos de contacto.");
  const raw = value;
  if (raw.deliveryMethod !== "pickup" && raw.deliveryMethod !== "local_delivery") throw new PosError(400, "INVALID_CONTACT", "Selecciona una modalidad de entrega v\xE1lida.");
  const contact = {
    fullName: clean(raw.fullName, 120),
    phone: clean(raw.phone, 40),
    email: clean(raw.email, 254).toLowerCase(),
    deliveryMethod: raw.deliveryMethod,
    ...raw.deliveryMethod === "local_delivery" ? { address: clean(raw.address, 500) } : {},
    ...raw.notes ? { notes: clean(raw.notes, 1e3) } : {}
  };
  if (contact.fullName.length < 2 || contact.phone.length < 7 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) throw new PosError(400, "INVALID_CONTACT", "Verifica nombre, tel\xE9fono y correo electr\xF3nico.");
  if (contact.deliveryMethod === "local_delivery" && !contact.address) throw new PosError(400, "INVALID_CONTACT", "Ingresa la direcci\xF3n de entrega.");
  return contact;
}
__name(validateContact, "validateContact");
function normalizeItems(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new PosError(400, "INVALID_ITEMS", "El pedido debe incluir entre 1 y 100 productos.");
  return value.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new PosError(400, "INVALID_ITEMS", "Hay un producto inv\xE1lido en el pedido.");
    const item = entry;
    const productId = clean(item.productId, 150);
    if (!isId(productId) || !Number.isInteger(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 999) throw new PosError(400, "INVALID_ITEMS", "El producto o la cantidad no son v\xE1lidos.");
    const selectedVariants = Array.isArray(item.selectedVariants) ? item.selectedVariants : [];
    if (selectedVariants.length > 20) throw new PosError(400, "INVALID_VARIANTS", "La selecci\xF3n de variantes no es v\xE1lida.");
    return { productId, quantity: Number(item.quantity), selectedVariants };
  });
}
__name(normalizeItems, "normalizeItems");
function authoritativePrice(product, selected) {
  const base = Number(product.unitPrice ?? product.price);
  if (!Number.isFinite(base) || base <= 0 || base > 1e6) throw new PosError(409, "INVALID_CATALOG_PRICE", "Un producto tiene un precio no v\xE1lido.");
  const groups = Array.isArray(product.variants) ? product.variants : [];
  const chosen = selected.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new PosError(400, "INVALID_VARIANTS", "Una variante seleccionada no es v\xE1lida.");
    const selection = value;
    const group = groups.find((row) => row.id === selection.groupId);
    const options = Array.isArray(group?.options) ? group.options : [];
    const option = options.find((row) => row.id === selection.optionId);
    if (!group || !option) throw new PosError(409, "VARIANT_UNAVAILABLE", "Una variante seleccionada ya no est\xE1 disponible.");
    return { groupId: String(group.id), groupName: clean(group.name, 100), optionId: String(option.id), optionLabel: clean(option.label, 100), priceDelta: Number(option.priceDelta ?? 0) };
  });
  if (new Set(chosen.map((item) => item.groupId)).size !== chosen.length) throw new PosError(400, "INVALID_VARIANTS", "Solo se permite una opci\xF3n por grupo de variantes.");
  for (const group of groups) {
    if (group.required === true && !chosen.some((item) => item.groupId === group.id)) throw new PosError(409, "VARIANT_REQUIRED", "Selecciona las opciones requeridas del producto.");
  }
  const delta = chosen.reduce((sum, item) => sum + item.priceDelta, 0);
  const amount = Math.round((base + delta) * 100);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new PosError(409, "INVALID_CATALOG_PRICE", "El precio calculado no es v\xE1lido.");
  return { unitPriceMinor: amount, variants: chosen };
}
__name(authoritativePrice, "authoritativePrice");
function publicOrder(order) {
  const { idempotencyKeyHash, requestFingerprint, ...visible } = order;
  void idempotencyKeyHash;
  void requestFingerprint;
  return visible;
}
__name(publicOrder, "publicOrder");
async function createOrders(request, store, uid, attempt = 0) {
  const retryRequest = request.clone();
  const key = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (key.length < 12 || key.length > 128) throw new PosError(400, "IDEMPOTENCY_KEY_REQUIRED", "Env\xEDa una clave de idempotencia de 12 a 128 caracteres.");
  const body = await readBody(request);
  const items = normalizeItems(body.items);
  const contact = validateContact(body.contact);
  const canonical = JSON.stringify({ items: [...items].sort((a, b) => `${a.productId}:${JSON.stringify(a.selectedVariants)}`.localeCompare(`${b.productId}:${JSON.stringify(b.selectedVariants)}`)), contact });
  const [keyHash, fingerprint] = await Promise.all([hashHex(`${uid}:${key}`), hashHex(canonical)]);
  const checkoutId = `checkout_${keyHash}`;
  const now = /* @__PURE__ */ new Date();
  const transaction = await store.beginTransaction();
  try {
    const previous = await store.get(ORDERS, checkoutId, transaction);
    if (previous) {
      if (previous.customerId !== uid || previous.requestFingerprint !== fingerprint) throw new PosError(409, "IDEMPOTENCY_KEY_REUSED", "La clave de idempotencia ya se us\xF3 con datos distintos.");
      const childIds = Array.isArray(previous.orderIds) ? previous.orderIds : [];
      const children = await Promise.all(childIds.map((id) => store.get(ORDERS, id, transaction)));
      if (children.some((child) => !child || child.recordType !== "merchant" || child.customerId !== uid)) throw new PosError(409, "CHECKOUT_INTEGRITY_ERROR", "No se pudo recuperar el conjunto de pedidos existente.");
      await store.rollback(transaction);
      return json2(200, { data: children.map((child) => publicOrder(child)), duplicate: true });
    }
    const productIds = [...new Set(items.map((item) => item.productId))];
    const products = await Promise.all(productIds.map((id) => store.get("products", id, transaction)));
    const productById = new Map(productIds.map((id, index) => [id, products[index]]));
    const groups = /* @__PURE__ */ new Map();
    for (const item of items) {
      const product = productById.get(item.productId);
      const businessId = typeof product?.businessId === "string" ? product.businessId : "";
      if (!product || !isId(businessId) || product.archived === true || product.available === false || product.active === false || product.status !== "published") throw new PosError(409, "PRODUCT_UNAVAILABLE", "Un producto ya no est\xE1 publicado o disponible.");
      const pricing = authoritativePrice(product, item.selectedVariants ?? []);
      const group = groups.get(businessId) ?? { businessId, lines: [], quantities: /* @__PURE__ */ new Map(), subtotalMinor: 0 };
      const lineTotal = pricing.unitPriceMinor * item.quantity;
      if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(group.subtotalMinor + lineTotal)) throw new PosError(400, "ORDER_TOTAL_INVALID", "El importe del pedido excede el l\xEDmite permitido.");
      group.subtotalMinor += lineTotal;
      group.quantities.set(item.productId, (group.quantities.get(item.productId) ?? 0) + item.quantity);
      group.lines.push({ productId: item.productId, productName: clean(product.name, 180), ...typeof product.image === "string" ? { productImage: product.image } : {}, selectedVariants: pricing.variants, quantity: item.quantity, unitPriceMinor: pricing.unitPriceMinor, subtotalMinor: lineTotal });
      groups.set(businessId, group);
    }
    if (groups.size > 20) throw new PosError(400, "TOO_MANY_BUSINESSES", "El carrito supera el m\xE1ximo de 20 negocios por confirmaci\xF3n.");
    const businessIds = [...groups.keys()].sort();
    const businessSnapshots = await Promise.all(businessIds.map((id) => store.get(BUSINESSES, id, transaction)));
    const businessById = new Map(businessIds.map((id, index) => [id, businessSnapshots[index]]));
    const orderIds = await Promise.all(businessIds.map(async (businessId) => `order_${(await hashHex(`${checkoutId}:${businessId}`)).slice(0, 56)}`));
    const reservationIds = orderIds.map((id) => `checkout_${id.slice(6)}`);
    const [existingOrders, existingReservations] = await Promise.all([
      Promise.all(orderIds.map((id) => store.get(ORDERS, id, transaction))),
      Promise.all(reservationIds.map((id) => store.get(RESERVATIONS, id, transaction)))
    ]);
    if (existingOrders.some(Boolean) || existingReservations.some(Boolean)) throw new PosError(409, "ORDER_ID_CONFLICT", "La operaci\xF3n ya existe y requiere revisi\xF3n. No vuelvas a enviar otro cobro.");
    for (const businessId of businessIds) {
      const business = businessById.get(businessId);
      if (!business || business.status !== "published" || typeof business.ownerId !== "string" || !business.ownerId || business.onlineOrderingEnabled === false || business.acceptsOrders === false) throw new PosError(409, "BUSINESS_NOT_SELLING", "Un establecimiento ya no acepta pedidos del directorio.");
      const group = groups.get(businessId);
      for (const [productId, quantity] of group.quantities) {
        const product = productById.get(productId);
        if (product.businessId !== businessId) throw new PosError(409, "PRODUCT_BUSINESS_MISMATCH", "El cat\xE1logo contiene una asociaci\xF3n de negocio inv\xE1lida.");
        const stock = Number(product.stock);
        const reserved = Number(product.reservedStock ?? 0);
        if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(reserved) || reserved < 0 || stock - reserved < quantity) throw new PosError(409, "INSUFFICIENT_STOCK", `Existencias disponibles insuficientes para ${clean(product.name, 180) || "un producto"}.`);
      }
    }
    const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
    const childOrders = [];
    const writes = [];
    for (const [index, businessId] of businessIds.entries()) {
      const business = businessById.get(businessId);
      const group = groups.get(businessId);
      const orderId = orderIds[index];
      const reservationId = reservationIds[index];
      const orderNumber = `DMX-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${orderId.slice(-6).toUpperCase()}`;
      const order = {
        orderId,
        recordType: "merchant",
        checkoutId,
        idempotencyKeyHash: keyHash,
        requestFingerprint: fingerprint,
        orderNumber,
        customerId: uid,
        businessId,
        businessName: clean(business.name, 180),
        ownerId: String(business.ownerId),
        items: group.lines,
        subtotalMinor: group.subtotalMinor,
        discountMinor: 0,
        taxMinor: 0,
        totalMinor: group.subtotalMinor,
        currency: "MXN",
        contact,
        orderStatus: "pending",
        paymentStatus: "unpaid",
        reservationId,
        reservationExpiresAt: expiresAt.toISOString(),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      };
      childOrders.push({ ...order, id: orderId });
      writes.push(store.writeDocument(ORDERS, orderId, order, { exists: false }));
      writes.push(store.writeDocument(RESERVATIONS, reservationId, {
        reservationId,
        reservationType: "marketplace_order",
        orderId,
        checkoutId,
        businessId,
        ownerId: String(business.ownerId),
        customerId: uid,
        status: "active",
        expiresAt,
        createdAt: now,
        updatedAt: now,
        items: [...group.quantities].map(([productId, quantity]) => ({ productId, quantity }))
      }, { exists: false }));
      for (const [productId, quantity] of group.quantities) {
        const product = productById.get(productId);
        writes.push(store.writeDocument(PRODUCTS2, productId, { reservedStock: Number(product.reservedStock ?? 0) + quantity, updatedAt: now }, void 0, ["reservedStock", "updatedAt"]));
      }
      const merchantNotificationId = (await hashHex(`order-received:${orderId}:${business.ownerId}`)).slice(0, 60);
      writes.push(store.writeDocument(NOTIFICATIONS, merchantNotificationId, { userId: String(business.ownerId), type: "marketplace_order_received", title: "Nuevo pedido recibido", description: `Pedido ${orderNumber} pendiente de pago.`, orderId, businessId, read: false, createdAt: now }, { exists: false }));
      writes.push(store.writeDocument(AUDIT, `order_created_${orderId}`, { eventId: `order_created_${orderId}`, type: "marketplace_order_created", orderId, checkoutId, businessId, actorId: uid, createdAt: now }, { exists: false }));
    }
    const anchor = { recordType: "checkout", checkoutId, customerId: uid, orderIds, idempotencyKeyHash: keyHash, requestFingerprint: fingerprint, status: "created", createdAt: now.toISOString(), updatedAt: now.toISOString() };
    writes.push(store.writeDocument(ORDERS, checkoutId, anchor, { exists: false }));
    writes.push(store.writeDocument(NOTIFICATIONS, `checkout_${keyHash.slice(0, 58)}`, { userId: uid, type: "marketplace_order_created", title: "Pedidos creados", description: `Se crearon ${orderIds.length} pedidos. El pago est\xE1 pendiente de habilitaci\xF3n.`, checkoutId, read: false, createdAt: now }, { exists: false }));
    await store.commit(transaction, writes);
    return json2(201, { data: childOrders, duplicate: false });
  } catch (cause) {
    await store.rollback(transaction);
    if (cause instanceof PosError) throw cause;
    if (cause instanceof FirestoreAdminError && cause.status === 409) {
      const prior = await store.get(ORDERS, checkoutId);
      if (prior?.requestFingerprint === fingerprint) {
        const ids = Array.isArray(prior.orderIds) ? prior.orderIds : [];
        const children = await Promise.all(ids.map((id) => store.get(ORDERS, id)));
        if (children.every((child) => child?.recordType === "merchant" && child.customerId === uid)) return json2(200, { data: children.map((child) => publicOrder(child)), duplicate: true });
      }
      if (attempt < 4) {
        await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** attempt + Math.random() * 40));
        return createOrders(retryRequest, store, uid, attempt + 1);
      }
      throw new PosError(409, "ORDER_CONCURRENT_RETRY", "El pedido se est\xE1 procesando. Reintenta con la misma clave de idempotencia.");
    }
    throw cause;
  }
}
__name(createOrders, "createOrders");
async function releaseReservation(store, orderId, uid, actorType, finalOrderStatus) {
  const reservationId = `checkout_${orderId.slice(6)}`;
  const transaction = await store.beginTransaction();
  try {
    const [order, reservation] = await Promise.all([store.get(ORDERS, orderId, transaction), store.get(RESERVATIONS, reservationId, transaction)]);
    if (!order || order.recordType !== "merchant") throw new PosError(404, "ORDER_NOT_FOUND", "No se encontr\xF3 el pedido.");
    if (actorType === "customer" && order.customerId !== uid || actorType === "merchant" && order.ownerId !== uid) throw new PosError(403, "ORDER_FORBIDDEN", "No tienes permiso para actualizar este pedido.");
    if (order.orderStatus === "cancelled" || order.paymentStatus === "expired") {
      await store.rollback(transaction);
      return order;
    }
    if (!["pending", "accepted"].includes(String(order.orderStatus))) throw new PosError(409, "ORDER_NOT_CANCELLABLE", "El estado comercial actual no permite cancelar este pedido.");
    if (["paid", "pending", "partially_paid", "overpaid", "late_payment_review"].includes(String(order.paymentStatus))) throw new PosError(409, "PAYMENT_RECONCILIATION_REQUIRED", "El pedido tiene un pago o cobro en proceso que requiere conciliaci\xF3n; no se liber\xF3 el inventario.");
    if (!reservation || reservation.status !== "active") {
      const patch = { orderStatus: "cancelled", paymentStatus: finalOrderStatus === "expired" ? "expired" : order.paymentStatus, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      await store.commit(transaction, [store.writeDocument(ORDERS, orderId, patch, void 0, ["orderStatus", "paymentStatus", "updatedAt"])]);
      return { ...order, ...patch };
    }
    const items = Array.isArray(reservation.items) ? reservation.items : [];
    const products = await Promise.all(items.map((item) => store.get(PRODUCTS2, String(item.productId), transaction)));
    const now = /* @__PURE__ */ new Date();
    const paymentStatus = finalOrderStatus === "expired" ? "expired" : "unpaid";
    const writes = [
      store.writeDocument(RESERVATIONS, reservationId, { status: finalOrderStatus, releasedAt: now, updatedAt: now }, void 0, ["status", "releasedAt", "updatedAt"]),
      store.writeDocument(ORDERS, orderId, { orderStatus: "cancelled", paymentStatus, updatedAt: now.toISOString() }, void 0, ["orderStatus", "paymentStatus", "updatedAt"]),
      store.writeDocument(AUDIT, `order_${finalOrderStatus}_${orderId}`, { eventId: `order_${finalOrderStatus}_${orderId}`, type: `marketplace_order_${finalOrderStatus}`, orderId, businessId: order.businessId, actorId: uid, actorType, createdAt: now }, { exists: false })
    ];
    for (const [index, item] of items.entries()) {
      const product = products[index];
      const quantity = Number(item.quantity);
      const reserved = Number(product?.reservedStock ?? 0);
      if (!product || product.businessId !== order.businessId || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(reserved) || reserved < quantity) throw new PosError(409, "RESERVATION_INTEGRITY_ERROR", "No se pudo liberar la reserva de forma segura.");
      writes.push(store.writeDocument(PRODUCTS2, String(item.productId), { reservedStock: reserved - quantity, updatedAt: now }, void 0, ["reservedStock", "updatedAt"]));
    }
    const notificationId = (await hashHex(`order-${finalOrderStatus}:${orderId}:${order.customerId}`)).slice(0, 60);
    writes.push(store.writeDocument(NOTIFICATIONS, notificationId, { userId: String(order.customerId), type: `marketplace_order_${finalOrderStatus}`, title: finalOrderStatus === "expired" ? "Reserva de pedido expirada" : "Pedido cancelado", description: `El pedido ${String(order.orderNumber)} fue ${finalOrderStatus === "expired" ? "liberado al expirar" : "cancelado"}.`, orderId, businessId: order.businessId, read: false, createdAt: now }, { exists: false }));
    await store.commit(transaction, writes);
    return { ...order, orderStatus: "cancelled", paymentStatus, updatedAt: now.toISOString() };
  } catch (error3) {
    await store.rollback(transaction);
    throw error3;
  }
}
__name(releaseReservation, "releaseReservation");
async function expireMarketplaceOrderReservation(env, orderId) {
  const store = new FirestoreAdmin(env);
  const order = await store.get(ORDERS, orderId);
  if (!order || order.recordType !== "merchant" || !["unpaid", "pending"].includes(String(order.paymentStatus))) return false;
  const expiry = Date.parse(String(order.reservationExpiresAt ?? ""));
  if (!Number.isFinite(expiry) || expiry > Date.now()) return false;
  await releaseReservation(store, orderId, String(order.customerId), "customer", "expired");
  return true;
}
__name(expireMarketplaceOrderReservation, "expireMarketplaceOrderReservation");
async function orderRoute(request, env, claims, orderId) {
  const store = new FirestoreAdmin(env);
  if (!isId(orderId)) return fail(400, "INVALID_ORDER_ID", "El identificador del pedido no es v\xE1lido.");
  const order = await store.get(ORDERS, orderId);
  if (!order || order.recordType !== "merchant") return fail(404, "ORDER_NOT_FOUND", "No se encontr\xF3 el pedido.");
  if (request.method === "GET") return order.customerId === claims.sub ? json2(200, { data: publicOrder(order) }) : fail(403, "ORDER_FORBIDDEN", "No tienes permiso para consultar este pedido.");
  if (request.method === "POST") {
    const body = await readBody(request);
    if (body.action !== "cancel") throw new PosError(400, "INVALID_ACTION", "La acci\xF3n no es v\xE1lida.");
    const cancelled = await releaseReservation(store, orderId, claims.sub, "customer", "cancelled");
    return json2(200, { data: publicOrder(cancelled) });
  }
  return fail(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
}
__name(orderRoute, "orderRoute");
async function businessOrders(request, env, claims, businessId, orderId) {
  if (!isId(businessId)) return fail(400, "INVALID_BUSINESS_ID", "El identificador del negocio no es v\xE1lido.");
  const store = new FirestoreAdmin(env);
  const business = await store.get(BUSINESSES, businessId);
  if (!business) return fail(404, "BUSINESS_NOT_FOUND", "El negocio no existe.");
  if (business.ownerId !== claims.sub) return fail(403, "BUSINESS_FORBIDDEN", "No tienes permiso para consultar pedidos de este negocio.");
  if (orderId) {
    const order = await store.get(ORDERS, orderId);
    if (!order || order.recordType !== "merchant" || order.businessId !== businessId) return fail(404, "ORDER_NOT_FOUND", "No se encontr\xF3 el pedido en este negocio.");
    if (request.method === "GET") return json2(200, { data: publicOrder(order) });
    if (request.method !== "PATCH") return fail(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
    const body = await readBody(request);
    const next = body.orderStatus;
    const transitions2 = { pending: ["accepted", "cancelled"], accepted: ["preparing", "cancelled"], preparing: ["ready"], ready: ["out_for_delivery", "delivered"], out_for_delivery: ["delivered"] };
    if (typeof next !== "string" || !transitions2[String(order.orderStatus)]?.includes(next)) throw new PosError(409, "INVALID_ORDER_TRANSITION", "El pedido no permite ese cambio de estado.");
    if (["preparing", "ready", "out_for_delivery", "delivered"].includes(next) && order.paymentStatus !== "paid") throw new PosError(409, "ORDER_UNPAID", "El pedido no puede prepararse o entregarse mientras el pago no est\xE9 confirmado.");
    if (next === "cancelled") {
      const cancelled = await releaseReservation(store, orderId, claims.sub, "merchant", "cancelled");
      return json2(200, { data: publicOrder(cancelled) });
    }
    const now = /* @__PURE__ */ new Date();
    const transaction = await store.beginTransaction();
    try {
      const current = await store.get(ORDERS, orderId, transaction);
      if (!current || current.businessId !== businessId || current.ownerId !== claims.sub || current.orderStatus !== order.orderStatus) throw new PosError(409, "ORDER_CHANGED", "El pedido cambi\xF3; actualiza la pantalla e int\xE9ntalo otra vez.");
      const updated = { orderStatus: next, updatedAt: now.toISOString(), statusUpdatedBy: claims.sub };
      const notificationId = (await hashHex(`order-status:${orderId}:${next}`)).slice(0, 60);
      await store.commit(transaction, [
        store.writeDocument(ORDERS, orderId, updated, void 0, ["orderStatus", "updatedAt", "statusUpdatedBy"]),
        store.writeDocument(NOTIFICATIONS, notificationId, { userId: String(order.customerId), type: `marketplace_order_${next}`, title: `Pedido ${String(order.orderNumber)} actualizado`, description: `El negocio actualiz\xF3 el estado a ${next}.`, orderId, businessId, read: false, createdAt: now }, { exists: false }),
        store.writeDocument(AUDIT, `order_status_${orderId}_${next}`, { eventId: `order_status_${orderId}_${next}`, type: "marketplace_order_status_changed", orderId, businessId, actorId: claims.sub, from: order.orderStatus, to: next, createdAt: now }, { exists: false })
      ]);
      return json2(200, { data: publicOrder({ ...order, ...updated }) });
    } catch (error3) {
      await store.rollback(transaction);
      throw error3;
    }
  }
  if (request.method !== "GET") return fail(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? 50);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, "INVALID_LIMIT", "limit debe estar entre 1 y 100.");
  const rows = await store.queryOrders("businessId", businessId, limit);
  return json2(200, { data: rows.filter((row) => row.ownerId === claims.sub).map(publicOrder) });
}
__name(businessOrders, "businessOrders");
async function orders(request, env, claims, orderId, businessId, businessOrderId) {
  try {
    if (request.method === "POST" && !orderId && !businessId) return await createOrders(request, new FirestoreAdmin(env), claims.sub);
    if (businessId) return await businessOrders(request, env, claims, businessId, businessOrderId);
    if (orderId) return await orderRoute(request, env, claims, orderId);
    if (request.method === "GET") {
      const url = new URL(request.url);
      const limit = Number(url.searchParams.get("limit") ?? 50);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, "INVALID_LIMIT", "limit debe estar entre 1 y 100.");
      const rows = await new FirestoreAdmin(env).queryOrders("customerId", claims.sub, limit);
      return json2(200, { data: rows.filter((row) => row.customerId === claims.sub).map(publicOrder) });
    }
    return fail(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
  } catch (error3) {
    if (error3 instanceof PosError) return fail(error3.status, error3.code, error3.message);
    const status = error3 instanceof FirestoreAdminError ? error3.status : 503;
    const code = error3 instanceof FirestoreAdminError ? error3.code : "ORDER_SERVICE_UNAVAILABLE";
    return fail(status, code, status >= 500 ? "No fue posible completar la operaci\xF3n de pedidos. Intenta nuevamente." : error3 instanceof Error ? error3.message : "La operaci\xF3n de pedidos fall\xF3.");
  }
}
__name(orders, "orders");
async function expireDueMarketplaceOrders(env, reservations) {
  let released = 0;
  for (const reservation of reservations) {
    const orderId = typeof reservation.orderId === "string" ? reservation.orderId : "";
    if (!orderId || reservation.reservationType !== "marketplace_order") continue;
    if (await expireMarketplaceOrderReservation(env, orderId)) released++;
  }
  return released;
}
__name(expireDueMarketplaceOrders, "expireDueMarketplaceOrders");

// src/services/peyOperationState.ts
var transitions = {
  prepared: ["request_sent", "manual_intervention_required"],
  request_sent: ["result_unknown", "provider_reference_recovered", "qr_confirmed", "manual_intervention_required"],
  result_unknown: ["provider_reference_recovered", "reconciliation_pending", "payment_received", "resolved", "manual_intervention_required"],
  provider_reference_recovered: ["reconciliation_pending", "qr_confirmed", "payment_received", "resolved", "manual_intervention_required"],
  reconciliation_pending: ["reconciliation_pending", "qr_confirmed", "payment_received", "resolved", "manual_intervention_required"],
  qr_confirmed: ["reconciliation_pending", "payment_received", "resolved", "manual_intervention_required"],
  payment_received: ["payment_received", "resolved", "manual_intervention_required"],
  resolved: ["resolved"],
  manual_intervention_required: ["reconciliation_pending", "payment_received", "resolved", "manual_intervention_required"]
};
function normalizePeyOperationState(value, payment) {
  if (typeof value === "string" && value in transitions) return value;
  if (payment?.saleId || payment?.fulfillmentStatus === "completed") return "resolved";
  if (payment?.fulfillmentStatus === "provider_result_unknown" || payment?.providerCreationState === "result_unknown") return "result_unknown";
  if (payment?.providerReference && payment?.qrPayload) return "qr_confirmed";
  if (payment?.providerReference) return "provider_reference_recovered";
  if (payment?.providerRequestStartedAt) return "request_sent";
  return "prepared";
}
__name(normalizePeyOperationState, "normalizePeyOperationState");
function transitionPeyOperation(from, to, payment) {
  const current = normalizePeyOperationState(from, payment);
  if (!transitions[current].includes(to)) throw new Error(`Invalid Pey operation transition: ${current} -> ${to}`);
  return to;
}
__name(transitionPeyOperation, "transitionPeyOperation");

// src/routes/peyPayments.ts
var BUSINESSES2 = "businesses";
var ACCOUNTS = "businessPaymentAccounts";
var PAYMENTS = "payments";
var INVENTORY_RESERVATIONS = "inventoryReservations";
var SALES2 = "posSales";
var SALE_EVENTS = "posSaleEvents";
var MOVEMENTS2 = "inventoryMovements";
var PAYMENT_EVENTS = "paymentEvents";
var PAYMENT_TRANSACTIONS = "paymentTransactions";
var PEY_REFS = "peyPaymentRefs";
var PEY_TERMS_VERSION = "2026-10-13";
var PEY_TERMS_URL = "https://pey.mx/legal/terminos-api";
function json3(status, body) {
  return Response.json(body, { status });
}
__name(json3, "json");
function fail2(status, code, message) {
  return json3(status, { error: { code, message } });
}
__name(fail2, "fail");
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
__name(nowIso, "nowIso");
function isId2(value) {
  return /^[A-Za-z0-9_-]{1,150}$/.test(value);
}
__name(isId2, "isId");
function clean2(value, max = 255) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
__name(clean2, "clean");
function documentFields(record) {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== "id" && key !== "updateTime" && key !== "createTime"));
}
__name(documentFields, "documentFields");
function minor(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return void 0;
  return Math.round((number + Number.EPSILON) * 100);
}
__name(minor, "minor");
async function readBody2(request, maxBytes = 64 * 1024) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) throw new PosError(413, "REQUEST_TOO_LARGE", "La solicitud excede el tama\xF1o permitido.");
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new PosError(400, "INVALID_JSON", "Env\xEDa un objeto JSON v\xE1lido.");
  }
}
__name(readBody2, "readBody");
async function readJsonResponse(request, maxBytes = 64 * 1024) {
  const body = await readBody2(request, maxBytes);
  return body;
}
__name(readJsonResponse, "readJsonResponse");
async function readBoundedBytes(request, maxBytes) {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) return void 0;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return void 0;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
__name(readBoundedBytes, "readBoundedBytes");
async function authorizeBusiness2(store, businessId, uid, requirePos = false) {
  const business = await store.get(BUSINESSES2, businessId);
  if (!business) throw new PosError(404, "BUSINESS_NOT_FOUND", "El negocio no existe.");
  if (business.ownerId !== uid) throw new PosError(403, "BUSINESS_FORBIDDEN", "No tienes permiso para operar este negocio.");
  if (business.status === "suspended" || business.status === "deleted") throw new PosError(409, "BUSINESS_INACTIVE", "El negocio no permite esta operaci\xF3n.");
  if (requirePos && !(Array.isArray(business.enabledSystems) && business.enabledSystems.includes("pos"))) throw new PosError(403, "POS_NOT_ENABLED", "El Punto de Venta no est\xE1 habilitado para este negocio.");
  return business;
}
__name(authorizeBusiness2, "authorizeBusiness");
async function commitWrites(store, writes) {
  const transaction = await store.beginTransaction();
  try {
    await store.commit(transaction, writes);
  } catch (error3) {
    await store.rollback(transaction);
    throw error3;
  }
}
__name(commitWrites, "commitWrites");
function normalizeClabe(value) {
  if (typeof value !== "string" || !/^\d{18}$/.test(value)) return false;
  const weights = [3, 7, 1];
  const sum = [...value.slice(0, 17)].reduce((total, digit, index) => total + Number(digit) * weights[index % weights.length] % 10, 0);
  return (10 - sum % 10) % 10 === Number(value[17]);
}
__name(normalizeClabe, "normalizeClabe");
function actualAccountStatus(value) {
  return value === "PENDING" || value === "PROCESSING" || value === "ACTIVE" || value === "ERROR";
}
__name(actualAccountStatus, "actualAccountStatus");
function providerStatus(account) {
  const value = account?.providerStatus ?? account?.codiStatus;
  return actualAccountStatus(value) ? value : null;
}
__name(providerStatus, "providerStatus");
function internalAccountStatus(account) {
  const value = account?.internalStatus;
  if (value === "registration_pending" || value === "registration_unknown" || value === "registration_failed" || value === "linked") return value;
  if (account?.codiStatus === "REGISTERING") return "registration_pending";
  if (account?.codiStatus === "REGISTRATION_UNKNOWN") return "registration_unknown";
  return account ? "linked" : null;
}
__name(internalAccountStatus, "internalAccountStatus");
function peyOperationsEnabled(env) {
  return env.PEY_ENABLED === "true" && env.PEY_PLATFORM_MERCHANT_ACCOUNTS_APPROVED === "true" && Boolean(env.PEY_API_KEY && env.PEY_API_KEY_ID && env.PEY_WEBHOOK_SECRET);
}
__name(peyOperationsEnabled, "peyOperationsEnabled");
function hasLocalConsent(account) {
  const consent = account?.peyConsent;
  const acknowledgedAt = consent?.acknowledgedAt ?? consent?.acceptedAt;
  const acknowledgedByUid = consent?.acknowledgedByUid ?? consent?.acceptedByUid;
  return consent?.termsVersion === PEY_TERMS_VERSION && typeof acknowledgedAt === "string" && typeof acknowledgedByUid === "string" && acknowledgedByUid === account?.ownerId && consent.accountOwnershipConfirmed === true;
}
__name(hasLocalConsent, "hasLocalConsent");
function hasProviderOnboardingEvidence(account) {
  const evidence = account?.providerOnboardingEvidence;
  return evidence?.verified === true && typeof evidence.verifiedAt === "string" && typeof evidence.verifiedBy === "string" && evidence.verifiedBy.length > 0 && typeof evidence.reference === "string" && evidence.reference.length > 0;
}
__name(hasProviderOnboardingEvidence, "hasProviderOnboardingEvidence");
function accountMatchesBusiness(account, businessId, ownerId) {
  return Boolean(account && account.provider === "pey" && account.businessId === businessId && account.ownerId === ownerId);
}
__name(accountMatchesBusiness, "accountMatchesBusiness");
function definitivePeyRejection(error3) {
  return error3 instanceof PeyApiError && error3.status >= 400 && error3.status < 500 && error3.status !== 408;
}
__name(definitivePeyRejection, "definitivePeyRejection");
function accountData(account, env, businessId, ownerId) {
  const codiStatus = providerStatus(account);
  const internalStatus = internalAccountStatus(account);
  const canOperate = peyOperationsEnabled(env);
  const localConsentRecorded = hasLocalConsent(account);
  const providerOnboardingVerified = hasProviderOnboardingEvidence(account);
  const accountRegistered = Boolean(account?.bankAccountId);
  const accountActive = codiStatus === "ACTIVE";
  const businessAssociationValid = accountMatchesBusiness(account, businessId, ownerId);
  const codiEnabled = account?.enabledMethods?.codiQr === true;
  const merchantAuthorized = providerOnboardingVerified;
  const canManageCodi = canOperate && accountRegistered && accountActive && merchantAuthorized && localConsentRecorded && businessAssociationValid;
  const canCharge = canManageCodi && codiEnabled;
  if (!account) return {
    configured: false,
    accountRegistered: false,
    accountActive: false,
    merchantAuthorized: false,
    methodAvailable: false,
    methodSupported: true,
    codiEnabled: false,
    businessAssociationValid: false,
    canManageCodi: false,
    codiStatus: null,
    internalStatus: null,
    localConsentRecorded: false,
    providerOnboardingVerified: false,
    enabledMethods: { codiQr: false, paymentLink: false },
    canRegister: canOperate,
    canOperate,
    canCharge,
    paymentLinkAvailable: false,
    paymentLinkBlocker: "La API de Payment Links no documenta bankAccountId ni una selecci\xF3n de beneficiario por negocio. El m\xE9todo queda bloqueado para evitar cobrar en la cuenta vinculada a la API Key."
  };
  return {
    configured: Boolean(account.bankAccountId),
    accountRegistered,
    accountActive,
    merchantAuthorized,
    methodAvailable: canManageCodi,
    methodSupported: true,
    codiEnabled,
    businessAssociationValid,
    canManageCodi,
    codiStatus,
    internalStatus,
    localConsentRecorded,
    providerOnboardingVerified,
    statusMessage: account.statusMessage,
    alias: account.alias,
    accountName: account.accountName,
    entity: account.entity,
    enabledMethods: account.enabledMethods ?? { codiQr: false, paymentLink: false },
    canRegister: canOperate && !account.bankAccountId && internalStatus !== "registration_pending" && internalStatus !== "registration_unknown",
    canOperate,
    canCharge,
    paymentLinkAvailable: false,
    paymentLinkBlocker: "La API de Payment Links no documenta bankAccountId ni una selecci\xF3n de beneficiario por negocio. El m\xE9todo queda bloqueado para evitar cobrar en la cuenta vinculada a la API Key.",
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
    lastValidatedAt: account.lastValidatedAt
  };
}
__name(accountData, "accountData");
async function accountRoute(request, env, claims, businessId, action) {
  const store = new FirestoreAdmin(env);
  try {
    if (!isId2(businessId)) throw new PosError(400, "INVALID_BUSINESS_ID", "El identificador del negocio no es v\xE1lido.");
    await authorizeBusiness2(store, businessId, claims.sub);
    const current = await store.get(ACCOUNTS, businessId);
    if (current && !accountMatchesBusiness(current, businessId, claims.sub)) return fail2(409, "PEY_ACCOUNT_MAPPING_INVALID", "La cuenta de cobro no coincide con el negocio y propietario autenticados.");
    if (request.method === "GET" && !action) return json3(200, { data: accountData(current, env, businessId, claims.sub) });
    if (request.method === "POST" && !action) {
      if (!peyOperationsEnabled(env)) return fail2(503, "PEY_OPERATIONS_DISABLED", "El registro est\xE1 bloqueado hasta completar la configuraci\xF3n del Worker y verificar los requisitos del modelo multi-comercio de Pey.");
      if (current?.bankAccountId || ["registration_pending", "registration_unknown"].includes(String(internalAccountStatus(current)))) return fail2(409, "BANK_ACCOUNT_ALREADY_REGISTERED", "La cuenta ya est\xE1 registrada o la solicitud anterior requiere conciliaci\xF3n con Pey.");
      const body = await readJsonResponse(request, 8 * 1024);
      const alias = clean2(body.alias);
      const accountName = clean2(body.name);
      const clabe = typeof body.clabe === "string" ? body.clabe.trim() : "";
      const entity = body.entity;
      const taxId = clean2(body.taxId, 13).toUpperCase();
      if (body.acknowledgedPeyTermsRead !== true || body.accountOwnershipConfirmed !== true) throw new PosError(400, "PEY_CONSENT_REQUIRED", "Confirma la lectura de la informaci\xF3n y que tienes autorizaci\xF3n sobre la cuenta destino.");
      if (!alias || !accountName || !normalizeClabe(clabe) || entity !== "BUSINESS" && entity !== "PERSON" || taxId && !/^.{12,13}$/.test(taxId)) {
        throw new PosError(400, "INVALID_BANK_ACCOUNT_INPUT", "Revisa alias, titular, CLABE, tipo de titular y RFC.");
      }
      const attemptId = crypto.randomUUID();
      const startedAt = nowIso();
      const consent = { scope: "digitalizandomx_local_acknowledgment", termsVersion: PEY_TERMS_VERSION, termsUrl: PEY_TERMS_URL, acknowledgedAt: startedAt, acknowledgedByUid: claims.sub, accountOwnershipConfirmed: true, providerAcceptanceVerified: false };
      const reservation = {
        businessId,
        ownerId: claims.sub,
        provider: "pey",
        internalStatus: "registration_pending",
        enabledMethods: { codiQr: false, paymentLink: false },
        registrationAttemptId: attemptId,
        alias,
        accountName,
        entity,
        peyConsent: consent,
        createdAt: current?.createdAt ?? startedAt,
        updatedAt: startedAt
      };
      const transaction = await store.beginTransaction();
      try {
        const latest = await store.get(ACCOUNTS, businessId, transaction);
        if (latest?.bankAccountId || ["registration_pending", "registration_unknown"].includes(String(internalAccountStatus(latest)))) throw new PosError(409, "BANK_ACCOUNT_ALREADY_REGISTERED", "La cuenta ya est\xE1 registrada o la solicitud anterior requiere conciliaci\xF3n con Pey.");
        await store.commit(transaction, [
          store.writeDocument(ACCOUNTS, businessId, reservation, latest ? void 0 : { exists: false }),
          store.writeDocument("auditLogs", `pey_bank_${attemptId}`, { actorId: claims.sub, businessId, action: "pey_bank_account_registration_started", targetId: businessId, provider: "pey", createdAt: startedAt }, { exists: false })
        ]);
      } catch (cause) {
        await store.rollback(transaction);
        throw cause;
      }
      let providerAcceptedRegistration = false;
      try {
        const provider = PeyClient.fromEnv(env);
        const created = await provider.registerBankAccount({ alias, name: accountName, clabe, entity, ...taxId ? { taxId } : {} });
        providerAcceptedRegistration = true;
        if (!created.id) throw new Error("Pey no devolvi\xF3 el identificador de cuenta requerido para su verificaci\xF3n.");
        const verified = await provider.getBankAccount(created.id);
        if (verified.id !== created.id || verified.name !== accountName || verified.entity !== entity || !actualAccountStatus(verified.codiStatus)) {
          throw new Error("La consulta de Pey no confirm\xF3 la identidad y estado de la cuenta reci\xE9n registrada.");
        }
        const saved = {
          ...reservation,
          bankAccountId: created.id,
          providerStatus: verified.codiStatus,
          internalStatus: "linked",
          statusMessage: null,
          lastValidatedAt: nowIso(),
          registrationAttemptId: attemptId,
          updatedAt: nowIso()
        };
        await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, saved)]);
        return json3(201, { data: accountData(saved, env, businessId, claims.sub) });
      } catch (cause) {
        const rejected = !providerAcceptedRegistration && definitivePeyRejection(cause);
        const failed = { ...reservation, internalStatus: rejected ? "registration_failed" : "registration_unknown", statusMessage: rejected ? "Pey rechaz\xF3 la solicitud. Revisa los datos antes de volver a intentarlo." : "No se pudo confirmar si Pey registr\xF3 la cuenta. No vuelvas a enviarla hasta conciliar el estado con Pey.", updatedAt: nowIso() };
        await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, failed)]).catch(() => void 0);
        return fail2(rejected ? 422 : 502, rejected ? "PEY_BANK_ACCOUNT_REJECTED" : "PEY_REGISTRATION_UNKNOWN", failed.statusMessage);
      }
    }
    if (request.method === "POST" && action === "consent") {
      const body = await readJsonResponse(request, 2 * 1024);
      if (body.acknowledgedPeyTermsRead !== true || body.accountOwnershipConfirmed !== true) throw new PosError(400, "PEY_CONSENT_REQUIRED", "Confirma la lectura de la informaci\xF3n y la titularidad autorizada de la cuenta.");
      if (!current?.bankAccountId) return fail2(404, "BANK_ACCOUNT_NOT_FOUND", "Registra primero una cuenta con Pey.");
      const acceptedAt = nowIso();
      const peyConsent = { scope: "digitalizandomx_local_acknowledgment", termsVersion: PEY_TERMS_VERSION, termsUrl: PEY_TERMS_URL, acknowledgedAt: acceptedAt, acknowledgedByUid: claims.sub, accountOwnershipConfirmed: true, providerAcceptanceVerified: false };
      const auditId = `pey_consent_${crypto.randomUUID()}`;
      await commitWrites(store, [
        store.writeDocument(ACCOUNTS, businessId, { peyConsent, updatedAt: acceptedAt }, void 0, ["peyConsent", "updatedAt"]),
        store.writeDocument("auditLogs", auditId, { actorId: claims.sub, businessId, action: "digitalizandomx_local_pey_requirements_acknowledged", targetId: businessId, termsVersion: PEY_TERMS_VERSION, createdAt: acceptedAt }, { exists: false })
      ]);
      return json3(200, { data: accountData({ ...current, peyConsent, updatedAt: acceptedAt }, env, businessId, claims.sub) });
    }
    if (request.method === "POST" && action === "methods") {
      if (!peyOperationsEnabled(env)) return fail2(503, "PEY_OPERATIONS_DISABLED", "Los m\xE9todos de cobro est\xE1n bloqueados por configuraci\xF3n operativa.");
      if (!current || providerStatus(current) !== "ACTIVE" || !hasLocalConsent(current)) return fail2(409, "PEY_ACCOUNT_NOT_ACTIVE", "La cuenta debe estar activa en Pey y el propietario debe registrar su confirmaci\xF3n local antes de habilitar CoDi.");
      if (!hasProviderOnboardingEvidence(current)) return fail2(409, "PEY_MERCHANT_ONBOARDING_UNVERIFIED", "No existe evidencia verificada del proceso de alta y aceptaci\xF3n de Pey para este comercio. CoDi permanece bloqueado.");
      const body = await readJsonResponse(request, 2 * 1024);
      if (typeof body.codiQr !== "boolean") throw new PosError(400, "INVALID_PAYMENT_METHODS", "codiQr debe ser verdadero o falso.");
      const enabledMethods = { codiQr: body.codiQr, paymentLink: false };
      const changedAt = nowIso();
      const auditId = `pey_methods_${crypto.randomUUID()}`;
      await commitWrites(store, [
        store.writeDocument(ACCOUNTS, businessId, { enabledMethods, updatedAt: changedAt }, void 0, ["enabledMethods", "updatedAt"]),
        store.writeDocument("auditLogs", auditId, { actorId: claims.sub, businessId, action: "pey_payment_methods_updated", targetId: businessId, methods: enabledMethods, createdAt: changedAt }, { exists: false })
      ]);
      return json3(200, { data: { ...accountData({ ...current, enabledMethods, updatedAt: nowIso() }, env, businessId, claims.sub) } });
    }
    if (request.method === "POST" && action === "refresh") {
      if (!env.PEY_API_KEY) return fail2(503, "PEY_NOT_CONFIGURED", "No est\xE1 configurada la API Key del Worker para consultar Pey.");
      if (!current?.bankAccountId) return fail2(404, "BANK_ACCOUNT_NOT_FOUND", "El negocio no tiene una cuenta Pey registrada.");
      const provider = PeyClient.fromEnv(env);
      const latest = await provider.getBankAccount(String(current.bankAccountId));
      if (latest.id !== current.bankAccountId || latest.name !== current.accountName || latest.entity !== current.entity) {
        const statusMessage = "La cuenta reportada por Pey no coincide con la cuenta vinculada. CoDi se deshabilit\xF3 para revisar la asociaci\xF3n.";
        const updated2 = { ...documentFields(current), enabledMethods: { codiQr: false, paymentLink: false }, statusMessage, lastValidatedAt: nowIso(), updatedAt: nowIso() };
        await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, updated2)]);
        return json3(409, { error: { code: "PEY_ACCOUNT_IDENTITY_MISMATCH", message: statusMessage }, data: accountData(updated2, env, businessId, claims.sub) });
      }
      const verifiedStatus = actualAccountStatus(latest.codiStatus) ? latest.codiStatus : null;
      const updated = {
        ...documentFields(current),
        providerStatus: verifiedStatus,
        enabledMethods: verifiedStatus === "ACTIVE" ? current.enabledMethods : { codiQr: false, paymentLink: false },
        internalStatus: "linked",
        statusMessage: !verifiedStatus ? "Pey no devolvi\xF3 un estado reconocido; CoDi se deshabilit\xF3 hasta verificar la cuenta." : latest.errorMessage ? "Pey report\xF3 un error de validaci\xF3n para esta cuenta." : null,
        lastValidatedAt: /* @__PURE__ */ new Date(),
        updatedAt: nowIso()
      };
      await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, updated)]);
      return json3(200, { data: accountData(updated, env, businessId, claims.sub) });
    }
    return fail2(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
  } catch (cause) {
    return routeError(cause);
  }
}
__name(accountRoute, "accountRoute");
function routeError(cause) {
  if (cause instanceof PosError) return fail2(cause.status, cause.code, cause.message);
  if (cause instanceof PeyApiError) return fail2(cause.status, cause.providerCode, "Pey no pudo completar la operaci\xF3n. Revisa el estado antes de reintentar.");
  return fail2(503, "PAYMENT_SERVICE_ERROR", "No fue posible procesar la operaci\xF3n de pago.");
}
__name(routeError, "routeError");
async function createQrPayment(request, env, claims, businessId) {
  const store = new FirestoreAdmin(env);
  try {
    if (!peyOperationsEnabled(env)) return fail2(503, "PEY_OPERATIONS_DISABLED", "Los cobros CoDi est\xE1n deshabilitados hasta verificar configuraci\xF3n y cumplimiento del modelo multi-comercio.");
    if (!isId2(businessId)) throw new PosError(400, "INVALID_BUSINESS_ID", "El identificador del negocio no es v\xE1lido.");
    await authorizeBusiness2(store, businessId, claims.sub, true);
    const account = await store.get(ACCOUNTS, businessId);
    if (account && !accountMatchesBusiness(account, businessId, claims.sub)) return fail2(409, "PEY_ACCOUNT_MAPPING_INVALID", "La cuenta de cobro no coincide con el negocio y propietario autenticados.");
    const enabledMethods = account?.enabledMethods;
    if (!account || providerStatus(account) !== "ACTIVE" || !hasLocalConsent(account) || !hasProviderOnboardingEvidence(account) || enabledMethods?.codiQr !== true || !account.bankAccountId) {
      return fail2(409, "CODI_NOT_AVAILABLE", "El negocio no tiene una cuenta Pey activa y habilitada para cobros CoDi.");
    }
    const idempotencyKey = request.headers.get("Idempotency-Key")?.trim() ?? "";
    if (idempotencyKey.length < 12 || idempotencyKey.length > 128) throw new PosError(400, "IDEMPOTENCY_KEY_REQUIRED", "Env\xEDa una clave de idempotencia de 12 a 128 caracteres.");
    const body = await readJsonResponse(request);
    const requested = normalizeSaleLines(body.items);
    const discountPercent = Number(body.discountPercent ?? 0);
    const fingerprint = await sha256Hex(JSON.stringify({ items: [...requested].sort((a, b) => a.productId.localeCompare(b.productId)), discountPercent }));
    const paymentId = await sha256Hex(`${businessId}:${idempotencyKey}`);
    const existing = await store.get(PAYMENTS, paymentId);
    if (existing) {
      if (existing.requestFingerprint !== fingerprint || existing.ownerId !== claims.sub) return fail2(409, "IDEMPOTENCY_KEY_REUSED", "La clave de idempotencia ya se us\xF3 para otra solicitud.");
      if (existing.qrPayload) return json3(200, { data: publicPayment(existing), duplicate: true });
      if (existing.status === "failed") return fail2(422, "PAYMENT_FAILED", "Pey confirm\xF3 que el QR no se cre\xF3. Inicia un nuevo intento con una nueva clave de idempotencia.");
      return fail2(409, "PAYMENT_CREATION_IN_PROGRESS", "La solicitud ya se est\xE1 procesando. Consulta su estado antes de reintentar.");
    }
    const productDocs = await Promise.all(requested.map((line) => store.get("products", line.productId)));
    const priced = requested.map((line, index) => {
      const product = productDocs[index];
      if (!product || product.businessId !== businessId || product.archived === true || product.available === false || product.active === false) throw new PosError(409, "PRODUCT_UNAVAILABLE", "Un producto ya no est\xE1 disponible en este negocio.");
      const stock = Number(product.stock ?? 0);
      const reservedStock = Number(product.reservedStock ?? 0);
      if (!Number.isInteger(stock) || !Number.isInteger(reservedStock) || reservedStock < 0 || stock - reservedStock < line.quantity) throw new PosError(409, "INSUFFICIENT_STOCK", "Las existencias disponibles no alcanzan para esta solicitud de cobro.");
      const unitPrice = Number(product.unitPrice ?? product.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new PosError(409, "INVALID_CATALOG_PRICE", "Un producto tiene un precio no v\xE1lido.");
      return { ...line, sku: clean2(product.sku, 80), name: clean2(product.name, 180), unitPrice, stock };
    });
    const totals = calculateSale(priced, discountPercent);
    const latestAccount = await PeyClient.fromEnv(env).getBankAccount(String(account.bankAccountId));
    if (latestAccount.id !== account.bankAccountId || latestAccount.name !== account.accountName || latestAccount.entity !== account.entity) {
      await commitWrites(store, [
        store.writeDocument(ACCOUNTS, businessId, { enabledMethods: { codiQr: false, paymentLink: false }, statusMessage: "La cuenta reportada por Pey no coincide con la cuenta vinculada. Revisa la configuraci\xF3n antes de cobrar.", updatedAt: nowIso() }, void 0, ["enabledMethods", "statusMessage", "updatedAt"]),
        store.writeDocument("auditLogs", `pey_account_mismatch_${crypto.randomUUID()}`, { actorId: claims.sub, businessId, action: "pey_bank_account_identity_mismatch", targetId: businessId, createdAt: nowIso() }, { exists: false })
      ]);
      return fail2(409, "PEY_ACCOUNT_IDENTITY_MISMATCH", "Pey devolvi\xF3 una cuenta o titular distinto al vinculado. Se deshabilitaron los cobros para este negocio.");
    }
    if (!actualAccountStatus(latestAccount.codiStatus)) {
      await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, {
        enabledMethods: { codiQr: false, paymentLink: false },
        statusMessage: "Pey no devolvi\xF3 un estado de cuenta reconocido. Se requiere revisar la integraci\xF3n.",
        lastValidatedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }, void 0, ["enabledMethods", "statusMessage", "lastValidatedAt", "updatedAt"])]);
      return fail2(502, "PEY_ACCOUNT_STATUS_INVALID", "No fue posible verificar un estado oficial de cuenta con Pey. No se cre\xF3 el cobro.");
    }
    if (latestAccount.codiStatus !== "ACTIVE") {
      await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, {
        providerStatus: latestAccount.codiStatus,
        enabledMethods: { codiQr: false, paymentLink: false },
        statusMessage: "Pey informa que la cuenta ya no est\xE1 activa para CoDi.",
        lastValidatedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }, void 0, ["providerStatus", "enabledMethods", "statusMessage", "lastValidatedAt", "updatedAt"])]);
      return fail2(409, "PEY_ACCOUNT_NOT_ACTIVE", "Pey confirm\xF3 que la cuenta no est\xE1 activa para recibir cobros CoDi.");
    }
    await commitWrites(store, [store.writeDocument(ACCOUNTS, businessId, {
      providerStatus: latestAccount.codiStatus,
      lastValidatedAt: /* @__PURE__ */ new Date(),
      statusMessage: null,
      updatedAt: /* @__PURE__ */ new Date()
    }, void 0, ["providerStatus", "lastValidatedAt", "statusMessage", "updatedAt"])]);
    const createdAt = nowIso();
    const reservationExpiresAt = new Date(Date.now() + 6e5);
    const folio = `POS-${createdAt.slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const payment = {
      paymentId,
      businessId,
      ownerId: claims.sub,
      createdBy: claims.sub,
      provider: "pey",
      flow: "pey_qr",
      paymentMethod: "codi_qr",
      expectedAmountMinor: Math.round(totals.total * 100),
      receivedAmountMinor: 0,
      currency: "MXN",
      status: "processing",
      fulfillmentStatus: "awaiting_payment",
      providerCreationState: "prepared",
      providerCorrelationId: paymentId,
      qrOperationState: "prepared",
      qrOperationCreatedAt: createdAt,
      bankAccountId: account.bankAccountId,
      accountStatus: providerStatus(account),
      requestFingerprint: fingerprint,
      idempotencyKeyHash: paymentId,
      inventoryReservationId: paymentId,
      expiresAt: reservationExpiresAt.toISOString(),
      saleSnapshot: {
        folio,
        items: totals.items.map(({ productId, sku, name, quantity, unitPrice, lineSubtotal, lineDiscount, lineTotal }) => ({ productId, sku, name, quantity, unitPrice, lineSubtotal, lineDiscount, lineTotal })),
        subtotal: totals.subtotal,
        discountPercent: totals.discountPercent,
        discount: totals.discount,
        tax: totals.tax,
        taxRate: totals.taxRate,
        total: totals.total,
        currency: totals.currency
      },
      createdAt,
      updatedAt: createdAt
    };
    const reservation = {
      reservationId: paymentId,
      paymentId,
      businessId,
      ownerId: claims.sub,
      provider: "pey",
      status: "provider_creation_in_flight",
      expiresAt: reservationExpiresAt,
      items: priced.map(({ productId, quantity }) => ({ productId, quantity })),
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt)
    };
    const transaction = await store.beginTransaction();
    try {
      const collision = await store.get(PAYMENTS, paymentId, transaction);
      if (collision) {
        await store.rollback(transaction);
        return fail2(409, "PAYMENT_CREATION_IN_PROGRESS", "La solicitud ya existe; consulta su estado.");
      }
      const freshProducts = await Promise.all(requested.map((line) => store.get("products", line.productId, transaction)));
      for (let index = 0; index < requested.length; index++) {
        const product = freshProducts[index];
        const line = requested[index];
        if (!product || product.businessId !== businessId || product.archived === true || product.available === false || product.active === false) throw new PosError(409, "PRODUCT_UNAVAILABLE", "Un producto ya no est\xE1 disponible en este negocio.");
        const stock = Number(product.stock ?? 0);
        const reservedStock = Number(product.reservedStock ?? 0);
        if (!Number.isInteger(stock) || !Number.isInteger(reservedStock) || reservedStock < 0 || stock - reservedStock < line.quantity) throw new PosError(409, "INSUFFICIENT_STOCK", "Las existencias disponibles cambiaron antes de reservar el cobro.");
        const unitPrice = Number(product.unitPrice ?? product.price);
        if (!Number.isFinite(unitPrice) || unitPrice !== priced[index].unitPrice) throw new PosError(409, "CATALOG_CHANGED", "El cat\xE1logo cambi\xF3 durante la solicitud. Actualiza la venta antes de cobrar.");
      }
      const writes = [
        store.writeDocument(PAYMENTS, paymentId, payment, { exists: false }),
        store.writeDocument(INVENTORY_RESERVATIONS, paymentId, reservation, { exists: false }),
        store.writeDocument("auditLogs", `pey_qr_${paymentId}`, { actorId: claims.sub, businessId, action: "pey_qr_payment_requested", targetId: paymentId, expectedAmountMinor: payment.expectedAmountMinor, currency: "MXN", createdAt }, { exists: false }),
        store.writeDocument(PAYMENT_EVENTS, `pey_create_started_${paymentId}`, { eventId: `pey_create_started_${paymentId}`, businessId, paymentId, provider: "pey", type: "qr_creation_prepared", correlationId: paymentId, createdAt }, { exists: false })
      ];
      for (const [index, line] of requested.entries()) {
        const product = freshProducts[index];
        writes.push(store.writeDocument("products", line.productId, {
          reservedStock: Number(product.reservedStock ?? 0) + line.quantity,
          updatedAt: new Date(createdAt)
        }, void 0, ["reservedStock", "updatedAt"]));
      }
      await store.commit(transaction, [
        ...writes
      ]);
    } catch (cause) {
      await store.rollback(transaction);
      throw cause;
    }
    const digits = new Uint32Array(1);
    crypto.getRandomValues(digits);
    const requestStartedAt = nowIso();
    await commitWrites(store, [
      store.writeDocument(PAYMENTS, paymentId, { providerCreationState: "requesting", qrOperationState: transitionPeyOperation(payment.qrOperationState, "request_sent", payment), providerRequestStartedAt: requestStartedAt, updatedAt: requestStartedAt }, void 0, ["providerCreationState", "qrOperationState", "providerRequestStartedAt", "updatedAt"]),
      store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: "provider_creation_in_flight", updatedAt: requestStartedAt }, void 0, ["status", "updatedAt"]),
      store.writeDocument(PAYMENT_EVENTS, `pey_create_requesting_${paymentId}`, { eventId: `pey_create_requesting_${paymentId}`, businessId, paymentId, provider: "pey", type: "qr_creation_request_started", correlationId: paymentId, createdAt: requestStartedAt }, { exists: false })
    ]);
    let providerAcceptedQr = false;
    let providerCreated;
    try {
      const created = await PeyClient.fromEnv(env).createCodiQr({
        amount: totals.total,
        concept: `DMX ${paymentId.slice(0, 32)}`,
        expiration: 600,
        numRef: String(digits[0] % 9999999 + 1),
        bankAccountId: String(account.bankAccountId),
        metadata: { digitalizandoPaymentId: paymentId, businessId }
      });
      providerCreated = created;
      providerAcceptedQr = true;
      if (!created.id || !created.qrString) throw new PeyApiError(502, "PEY_INVALID_RESPONSE", "Pey no devolvi\xF3 los datos requeridos para mostrar el QR.");
      const updated = { ...payment, providerReference: created.id, qrPayload: created.qrString, status: "pending", expiresAt: reservationExpiresAt.toISOString(), providerCreationState: "accepted_persisted", qrOperationState: transitionPeyOperation("request_sent", "qr_confirmed", payment), providerRequestStartedAt: requestStartedAt, updatedAt: nowIso() };
      const refId = `qr_${await sha256Hex(created.id)}`;
      await commitWrites(store, [
        store.writeDocument(PAYMENTS, paymentId, updated),
        store.writeDocument(PEY_REFS, refId, { paymentId, businessId, ownerId: claims.sub, providerResourceType: "codi_qr", providerReference: created.id, bankAccountId: account.bankAccountId, createdAt }),
        store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: "active", providerReference: created.id, updatedAt: /* @__PURE__ */ new Date() }, void 0, ["status", "providerReference", "updatedAt"]),
        store.writeDocument(PAYMENT_EVENTS, `pey_create_accepted_${paymentId}`, { eventId: `pey_create_accepted_${paymentId}`, businessId, paymentId, provider: "pey", providerReference: created.id, type: "qr_creation_accepted", createdAt: /* @__PURE__ */ new Date() }, { exists: false })
      ]);
      return json3(201, { data: publicPayment(updated) });
    } catch (cause) {
      const rejected = !providerAcceptedQr && definitivePeyRejection(cause);
      if (providerCreated?.id) {
        const recovered = {
          ...payment,
          providerReference: providerCreated.id,
          qrOperationState: providerCreated.qrString ? "qr_confirmed" : transitionPeyOperation("request_sent", "provider_reference_recovered", payment),
          ...providerCreated.qrString ? { qrPayload: providerCreated.qrString } : {},
          providerCreationState: "accepted_response_recovered",
          providerRequestStartedAt: requestStartedAt,
          status: providerCreated.qrString ? "pending" : "processing",
          fulfillmentStatus: providerCreated.qrString ? "awaiting_payment" : "provider_result_unknown",
          reconciliationStatus: providerCreated.qrString ? null : "provider_reference_recovered_qr_payload_missing",
          statusMessage: providerCreated.qrString ? null : "Pey devolvi\xF3 una referencia, pero no un payload QR utilizable. La referencia se conserv\xF3 para conciliaci\xF3n.",
          updatedAt: nowIso()
        };
        const refId = `qr_${await sha256Hex(providerCreated.id)}`;
        try {
          await commitWrites(store, [
            store.writeDocument(PAYMENTS, paymentId, recovered),
            store.writeDocument(PEY_REFS, refId, { paymentId, businessId, ownerId: claims.sub, providerResourceType: "codi_qr", providerReference: providerCreated.id, bankAccountId: account.bankAccountId, createdAt }, { exists: false }),
            store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: providerCreated.qrString ? "active" : "provider_result_unknown", providerReference: providerCreated.id, updatedAt: /* @__PURE__ */ new Date() }, void 0, ["status", "providerReference", "updatedAt"]),
            store.writeDocument(PAYMENT_EVENTS, `pey_create_recovered_${paymentId}`, { eventId: `pey_create_recovered_${paymentId}`, businessId, paymentId, provider: "pey", providerReference: providerCreated.id, type: "qr_creation_response_recovered", createdAt: /* @__PURE__ */ new Date() }, { exists: false })
          ]);
          if (providerCreated.qrString) return json3(201, { data: publicPayment(recovered), recoveredAfterPersistenceError: true });
          return json3(502, { error: { code: "PEY_RESULT_UNKNOWN", message: recovered.statusMessage ?? "La operaci\xF3n requiere conciliaci\xF3n." }, data: { paymentId, providerReference: providerCreated.id, status: recovered.status, manualReviewRequired: true } });
        } catch {
          const referenceOnly = {
            ...payment,
            providerReference: providerCreated.id,
            qrOperationState: transitionPeyOperation("request_sent", "result_unknown", payment),
            providerCreationState: "result_unknown",
            status: "processing",
            fulfillmentStatus: "provider_result_unknown",
            manualReviewRequired: true,
            reconciliationStatus: "provider_reference_recovered_payload_unavailable",
            statusMessage: "Pey devolvi\xF3 una referencia, pero no se pudo guardar el QR. La reserva se mantiene mientras se concilia la referencia.",
            providerRequestStartedAt: requestStartedAt,
            updatedAt: nowIso()
          };
          try {
            await commitWrites(store, [
              store.writeDocument(PAYMENTS, paymentId, referenceOnly),
              store.writeDocument(PEY_REFS, refId, { paymentId, businessId, ownerId: claims.sub, providerResourceType: "codi_qr", providerReference: providerCreated.id, bankAccountId: account.bankAccountId, createdAt }, { exists: false }),
              store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: "provider_result_unknown", providerReference: providerCreated.id, updatedAt: /* @__PURE__ */ new Date() }, void 0, ["status", "providerReference", "updatedAt"]),
              store.writeDocument(PAYMENT_EVENTS, `pey_create_recovered_${paymentId}`, { eventId: `pey_create_recovered_${paymentId}`, businessId, paymentId, provider: "pey", providerReference: providerCreated.id, type: "qr_creation_response_recovered_without_payload", createdAt: /* @__PURE__ */ new Date() }, { exists: false })
            ]);
          } catch {
          }
        }
      }
      const uncertain = !rejected;
      const updated = {
        ...payment,
        ...providerCreated?.id ? { providerReference: providerCreated.id } : {},
        providerCreationState: rejected ? "rejected" : "result_unknown",
        qrOperationState: rejected ? "resolved" : transitionPeyOperation("request_sent", "result_unknown", payment),
        providerRequestStartedAt: requestStartedAt,
        status: rejected ? "failed" : "processing",
        fulfillmentStatus: rejected ? "not_created" : "provider_result_unknown",
        reconciliationStatus: uncertain ? "manual_provider_reconciliation_required" : null,
        manualReviewRequired: uncertain,
        statusMessage: rejected ? "Pey rechaz\xF3 la solicitud de QR." : "No se pudo confirmar si Pey cre\xF3 el QR ni persistir una referencia consultable. No reintentes esta solicitud; la reserva queda retenida hasta conciliarla con Pey.",
        updatedAt: nowIso()
      };
      if (rejected) await releasePaymentReservation(store, paymentId, "failed", updated).catch(() => void 0);
      else await commitWrites(store, [
        store.writeDocument(PAYMENTS, paymentId, updated),
        store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: "provider_result_unknown", updatedAt: /* @__PURE__ */ new Date() }, void 0, ["status", "updatedAt"]),
        store.writeDocument(PAYMENT_EVENTS, `pey_create_unknown_${paymentId}`, { eventId: `pey_create_unknown_${paymentId}`, businessId, paymentId, provider: "pey", type: "qr_creation_result_unknown", correlationId: paymentId, manualReviewRequired: true, createdAt: /* @__PURE__ */ new Date() }, { exists: false }),
        store.writeDocument("auditLogs", `pey_qr_unknown_${paymentId}`, { actorId: claims.sub, businessId, action: "pey_qr_creation_result_unknown", targetId: paymentId, correlationId: paymentId, createdAt: /* @__PURE__ */ new Date() }, { exists: false })
      ]).catch(() => void 0);
      if (rejected) return fail2(422, "PEY_QR_CREATE_FAILED", updated.statusMessage);
      return json3(502, { error: { code: "PEY_RESULT_UNKNOWN", message: updated.statusMessage }, data: { paymentId, status: updated.status, providerCreationState: updated.providerCreationState, manualReviewRequired: true } });
    }
  } catch (cause) {
    return routeError(cause);
  }
}
__name(createQrPayment, "createQrPayment");
function publicPayment(payment) {
  const { ownerId, idempotencyKeyHash, requestFingerprint, saleSnapshot, bankAccountId, ...visible } = payment;
  void ownerId;
  void idempotencyKeyHash;
  void requestFingerprint;
  void saleSnapshot;
  void bankAccountId;
  if (visible.flow === "pey_qr") {
    const requestStarted = typeof visible.providerRequestStartedAt === "string" ? Date.parse(visible.providerRequestStartedAt) : NaN;
    const oldRequestIsUncertain = ["requesting", "result_unknown"].includes(String(visible.providerCreationState)) && ["request_sent", "result_unknown", void 0].includes(visible.qrOperationState) && Number.isFinite(requestStarted) && Date.now() - requestStarted >= 15 * 6e4;
    if (oldRequestIsUncertain) {
      visible.qrOperationState = "manual_intervention_required";
      visible.manualReviewRequired = true;
      visible.reconciliationStatus = "manual_provider_reconciliation_required";
      visible.statusMessage = "La solicitud al proveedor sigue sin confirmaci\xF3n durable. La reserva se mantiene hasta verificar la operaci\xF3n con Pey.";
    }
  }
  return visible;
}
__name(publicPayment, "publicPayment");
async function releasePaymentReservation(store, paymentId, finalStatus, paymentPatch) {
  const transaction = await store.beginTransaction();
  try {
    const payment = await store.get(PAYMENTS, paymentId, transaction);
    const reservation = await store.get(INVENTORY_RESERVATIONS, paymentId, transaction);
    if (!payment) throw new PosError(404, "PAYMENT_NOT_FOUND", "No se encontr\xF3 la solicitud de pago.");
    if (payment.providerCreationState === "result_unknown" || payment.fulfillmentStatus === "provider_result_unknown" || reservation?.status === "provider_result_unknown") {
      await store.rollback(transaction);
      return payment;
    }
    if (finalStatus === "expired" && reservation && Date.parse(String(reservation.expiresAt ?? "")) > Date.now()) {
      await store.rollback(transaction);
      return payment;
    }
    if (["paid", "overpaid"].includes(String(payment.status)) && payment.saleId) {
      await store.rollback(transaction);
      return payment;
    }
    const canRelease = reservation?.status === "active" || finalStatus === "failed" && reservation?.status === "provider_creation_in_flight";
    if (!reservation || !canRelease || finalStatus === "expired" && reservation.status !== "active") {
      await store.rollback(transaction);
      return payment;
    }
    const items = Array.isArray(reservation.items) ? reservation.items : [];
    const products = await Promise.all(items.map((item) => store.get("products", String(item.productId), transaction)));
    const now = /* @__PURE__ */ new Date();
    const writes = [
      store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: finalStatus, releasedAt: now, updatedAt: now }, void 0, ["status", "releasedAt", "updatedAt"]),
      store.writeDocument(PAYMENTS, paymentId, { ...documentFields(payment), ...paymentPatch ?? {}, updatedAt: now }, void 0)
    ];
    for (const [index, item] of items.entries()) {
      const product = products[index];
      const quantity = Number(item.quantity);
      const reservedStock = Number(product?.reservedStock ?? 0);
      if (!product || product.businessId !== reservation.businessId || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(reservedStock) || reservedStock < quantity) {
        throw new PosError(409, "RESERVATION_INTEGRITY_ERROR", "No se pudo liberar la reserva de inventario de forma segura.");
      }
      writes.push(store.writeDocument("products", String(item.productId), { reservedStock: reservedStock - quantity, updatedAt: now }, void 0, ["reservedStock", "updatedAt"]));
    }
    await store.commit(transaction, writes);
    return { ...documentFields(payment), ...paymentPatch ?? {}, updatedAt: now };
  } catch (cause) {
    await store.rollback(transaction);
    throw cause;
  }
}
__name(releasePaymentReservation, "releasePaymentReservation");
async function expireDueInventoryReservations(env) {
  const store = new FirestoreAdmin(env);
  const due = await store.queryExpiredReservations((/* @__PURE__ */ new Date()).toISOString(), 200);
  let released = 0;
  released += await expireDueMarketplaceOrders(env, due);
  for (const reservation of due) {
    if (reservation.reservationType === "marketplace_order") continue;
    const paymentId = typeof reservation.paymentId === "string" ? reservation.paymentId : "";
    if (!isId2(paymentId)) continue;
    const payment = await store.get(PAYMENTS, paymentId);
    if (!payment || payment.providerCreationState === "result_unknown" || payment.fulfillmentStatus === "provider_result_unknown" || !["pending", "processing", "partially_paid"].includes(String(payment.status))) continue;
    const expired = {
      ...documentFields(payment),
      status: "expired",
      fulfillmentStatus: "expired",
      updatedAt: nowIso()
    };
    const before = await store.get(INVENTORY_RESERVATIONS, paymentId);
    if (before?.status !== "active" || Date.parse(String(before.expiresAt ?? "")) > Date.now()) continue;
    await releasePaymentReservation(store, paymentId, "expired", expired);
    released++;
  }
  let uncertainty;
  try {
    const threshold = new Date(Date.now() - 15 * 6e4).toISOString();
    const stale = await store.queryStalePeyReservations(threshold, 100);
    let missingProviderReferenceCount = 0;
    let oldestPendingSeconds = 0;
    for (const reservation of stale) {
      const updatedAt = Date.parse(String(reservation.updatedAt ?? reservation.createdAt ?? ""));
      if (Number.isFinite(updatedAt)) oldestPendingSeconds = Math.max(oldestPendingSeconds, Math.floor((Date.now() - updatedAt) / 1e3));
      if (typeof reservation.providerReference !== "string" || !reservation.providerReference) missingProviderReferenceCount++;
    }
    const unmatchedEvents = await store.findByField(PAYMENT_EVENTS, "type", "unmatched_codi_qr_webhook", { limit: 100 });
    uncertainty = {
      staleCount: stale.length,
      missingProviderReferenceCount,
      oldestPendingSeconds,
      unmatchedWebhookCount: unmatchedEvents.filter((event) => event.reconciliationStatus === "unmatched_reference").length
    };
    if (uncertainty.staleCount || uncertainty.unmatchedWebhookCount) {
      console.warn("Pey QR reconciliation backlog", uncertainty);
    }
  } catch (error3) {
    const code = typeof error3 === "object" && error3 !== null && "code" in error3 ? String(error3.code) : "PEY_RECONCILIATION_MONITOR_FAILED";
    console.error("Pey reconciliation monitor failed", { code });
  }
  return { scanned: due.length, released, uncertainty };
}
__name(expireDueInventoryReservations, "expireDueInventoryReservations");
async function listPayments(request, env, claims, businessId, paymentId) {
  const store = new FirestoreAdmin(env);
  try {
    await authorizeBusiness2(store, businessId, claims.sub);
    if (request.method !== "GET") return fail2(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
    if (paymentId) {
      if (!isId2(paymentId)) throw new PosError(400, "INVALID_PAYMENT_ID", "El identificador del pago no es v\xE1lido.");
      const payment = await store.get(PAYMENTS, paymentId);
      if (!payment || payment.businessId !== businessId) return fail2(404, "PAYMENT_NOT_FOUND", "No se encontr\xF3 el pago en este negocio.");
      if (payment.providerCreationState !== "result_unknown" && payment.fulfillmentStatus !== "provider_result_unknown" && ["pending", "processing", "partially_paid"].includes(String(payment.status)) && typeof payment.expiresAt === "string" && Date.parse(payment.expiresAt) <= Date.now()) {
        const expired = { ...documentFields(payment), status: "expired", fulfillmentStatus: "expired", updatedAt: nowIso() };
        const released = await releasePaymentReservation(store, paymentId, "expired", expired);
        return json3(200, { data: publicPayment(released) });
      }
      return json3(200, { data: publicPayment(payment) });
    }
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? 50);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new PosError(400, "INVALID_LIMIT", "limit debe estar entre 1 y 100.");
    const payments = await store.query(PAYMENTS, businessId, { limit });
    return json3(200, { data: payments.map(publicPayment) });
  } catch (cause) {
    return routeError(cause);
  }
}
__name(listPayments, "listPayments");
async function paymentEvents(request, env, claims, businessId, paymentId) {
  const store = new FirestoreAdmin(env);
  try {
    if (request.method !== "GET") return fail2(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
    if (!isId2(businessId) || !paymentId || !isId2(paymentId)) throw new PosError(400, "INVALID_PAYMENT_ID", "El identificador del pago no es v\xE1lido.");
    await authorizeBusiness2(store, businessId, claims.sub);
    const payment = await store.get(PAYMENTS, paymentId);
    if (!payment || payment.businessId !== businessId) return fail2(404, "PAYMENT_NOT_FOUND", "No se encontr\xF3 el pago en este negocio.");
    const [events, transactions] = await Promise.all([
      store.query(PAYMENT_EVENTS, businessId, { limit: 100, paymentId }),
      store.query(PAYMENT_TRANSACTIONS, businessId, { limit: 100, paymentId })
    ]);
    const visibleEventFields = /* @__PURE__ */ new Set(["eventId", "businessId", "paymentId", "provider", "providerType", "providerEventId", "transactionId", "type", "amountMinor", "currency", "status", "codiStatus", "createdAt", "providerReference", "resourceType", "providerStatus", "reconciliationStatus", "clientReferenceId"]);
    const visibleTransactionFields = /* @__PURE__ */ new Set(["transactionId", "paymentId", "businessId", "provider", "providerReference", "amountMinor", "currency", "status", "paymentMethod", "datePaid", "createdAt"]);
    const safeRows = /* @__PURE__ */ __name((rows, allowed) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => allowed.has(key)))), "safeRows");
    return json3(200, { data: { events: safeRows(events, visibleEventFields), transactions: safeRows(transactions, visibleTransactionFields) } });
  } catch (cause) {
    return routeError(cause);
  }
}
__name(paymentEvents, "paymentEvents");
async function reconcileQrPayment(request, env, claims, businessId, paymentId) {
  const store = new FirestoreAdmin(env);
  try {
    if (request.method !== "POST") return fail2(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
    if (!paymentId || !isId2(paymentId)) throw new PosError(400, "INVALID_PAYMENT_ID", "El identificador del pago no es v\xE1lido.");
    await authorizeBusiness2(store, businessId, claims.sub);
    const payment = await store.get(PAYMENTS, paymentId);
    if (!payment || payment.businessId !== businessId) return fail2(404, "PAYMENT_NOT_FOUND", "No se encontr\xF3 el pago en este negocio.");
    if (payment.flow !== "pey_qr") return fail2(409, "PAYMENT_RECONCILIATION_UNAVAILABLE", "Esta operaci\xF3n no corresponde a un QR de Pey.");
    if (typeof payment.providerReference !== "string") {
      const operationState = String(payment.qrOperationState ?? "");
      const possiblySent = payment.providerCreationState === "result_unknown" || payment.providerCreationState === "requesting" || operationState === "request_sent" || operationState === "result_unknown";
      if (!possiblySent) return fail2(409, "PAYMENT_RECONCILIATION_UNAVAILABLE", "Esta operaci\xF3n no tiene una referencia QR de Pey que pueda consultarse.");
      const reviewedAt = nowIso();
      const reviewEventId = `pey_manual_review_${paymentId}`;
      const writes = [
        store.writeDocument(PAYMENTS, paymentId, { manualReviewRequired: true, qrOperationState: transitionPeyOperation(payment.qrOperationState, "manual_intervention_required", payment), reconciliationStatus: "manual_provider_reconciliation_required", lastReconciliationRequestedAt: reviewedAt, updatedAt: reviewedAt }, void 0, ["manualReviewRequired", "qrOperationState", "reconciliationStatus", "lastReconciliationRequestedAt", "updatedAt"])
      ];
      if (!await store.get(PAYMENT_EVENTS, reviewEventId)) {
        writes.push(
          store.writeDocument(PAYMENT_EVENTS, reviewEventId, { eventId: reviewEventId, businessId, paymentId, provider: "pey", type: "manual_provider_reconciliation_requested", correlationId: payment.providerCorrelationId ?? paymentId, createdAt: reviewedAt }, { exists: false }),
          store.writeDocument("auditLogs", `pey_manual_review_${paymentId}`, { actorId: claims.sub, businessId, action: "pey_qr_manual_reconciliation_requested", targetId: paymentId, correlationId: payment.providerCorrelationId ?? paymentId, createdAt: reviewedAt }, { exists: false })
        );
      }
      await commitWrites(store, writes);
      return json3(202, { data: publicPayment({ ...payment, manualReviewRequired: true, reconciliationStatus: "manual_provider_reconciliation_required", lastReconciliationRequestedAt: reviewedAt }), reconciliation: "manual_review_required" });
    }
    if (!env.PEY_API_KEY) return fail2(503, "PEY_NOT_CONFIGURED", "No est\xE1 configurada la API Key del Worker para conciliar con Pey.");
    const requestedAt = nowIso();
    const attemptTx = await store.beginTransaction();
    try {
      const latest2 = await store.get(PAYMENTS, paymentId, attemptTx);
      if (!latest2 || latest2.businessId !== businessId) {
        await store.rollback(attemptTx);
        return fail2(404, "PAYMENT_NOT_FOUND", "No se encontr\xF3 el pago en este negocio.");
      }
      if (["paid", "overpaid", "failed", "expired", "cancelled", "refunded"].includes(String(latest2.status))) {
        await store.rollback(attemptTx);
        return json3(200, { data: publicPayment(latest2), reconciliation: "already_final" });
      }
      const nextAttempt = Number(latest2.reconciliationAttemptCount ?? 0) + 1;
      const nextState = transitionPeyOperation(latest2.qrOperationState, "reconciliation_pending", latest2);
      await store.commit(attemptTx, [
        store.writeDocument(PAYMENTS, paymentId, { qrOperationState: nextState, manualReviewRequired: false, reconciliationStatus: "provider_query_pending", reconciliationAttemptCount: nextAttempt, lastReconciliationRequestedAt: requestedAt, updatedAt: requestedAt }, void 0, ["qrOperationState", "manualReviewRequired", "reconciliationStatus", "reconciliationAttemptCount", "lastReconciliationRequestedAt", "updatedAt"]),
        store.writeDocument(PAYMENT_EVENTS, `pey_reconcile_${paymentId}_${nextAttempt}`, { eventId: `pey_reconcile_${paymentId}_${nextAttempt}`, businessId, paymentId, provider: "pey", type: "provider_reconciliation_started", providerReference: latest2.providerReference, attempt: nextAttempt, createdAt: requestedAt }, { exists: false })
      ]);
    } catch (error3) {
      await store.rollback(attemptTx);
      throw error3;
    }
    const provider = PeyClient.fromEnv(env);
    let nextToken = typeof payment.reconciliationNextToken === "string" ? payment.reconciliationNextToken : void 0;
    let pages = 0;
    let processed = 0;
    do {
      const page = await provider.getCodiQrTransactions(String(payment.providerReference), nextToken);
      for (const transaction of page.items) {
        if (transaction.status !== "PAID" || typeof transaction.id !== "string") continue;
        const authoritative = await provider.getTransaction(transaction.id);
        await applyVerifiedQrTransaction(store, transaction.id, {
          codiQrId: payment.providerReference,
          bankAccountId: payment.bankAccountId,
          transactionId: transaction.id,
          amount: transaction.amount
        }, authoritative, "poll", paymentId);
        processed++;
      }
      nextToken = page.nextToken ?? void 0;
      pages++;
    } while (nextToken && pages < 5);
    const reconciledAt = nowIso();
    const finishTx = await store.beginTransaction();
    let latest;
    let durable;
    try {
      latest = await store.get(PAYMENTS, paymentId, finishTx);
      if (!latest || latest.businessId !== businessId) {
        await store.rollback(finishTx);
        return fail2(404, "PAYMENT_NOT_FOUND", "No se encontr\xF3 el pago despu\xE9s de consultar Pey.");
      }
      const finalState = latest.fulfillmentStatus === "late_payment_review" || latest.fulfillmentStatus === "inventory_conflict" || latest.status === "overpaid" ? "manual_intervention_required" : latest.saleId || latest.fulfillmentStatus === "completed" ? "resolved" : Number(latest.receivedAmountMinor ?? 0) > 0 ? "payment_received" : "qr_confirmed";
      durable = { reconciliationNextToken: nextToken ?? null, lastReconciledAt: reconciledAt, qrOperationState: transitionPeyOperation(latest.qrOperationState, finalState, latest), reconciliationStatus: latest.reconciliationStatus === "overpayment_review" ? "overpayment_review" : "reconciled", manualReviewRequired: latest.fulfillmentStatus === "late_payment_review" || latest.fulfillmentStatus === "inventory_conflict" || latest.status === "overpaid", updatedAt: reconciledAt };
      await store.commit(finishTx, [store.writeDocument(PAYMENTS, paymentId, durable, void 0, Object.keys(durable))]);
    } catch (error3) {
      await store.rollback(finishTx);
      throw error3;
    }
    return json3(200, { data: publicPayment({ ...latest, ...durable }), processedTransactions: processed, moreTransactions: Boolean(nextToken) });
  } catch (cause) {
    try {
      const current = await store.get(PAYMENTS, paymentId ?? "");
      if (current?.businessId === businessId && current.qrOperationState === "reconciliation_pending") {
        await commitWrites(store, [store.writeDocument(PAYMENTS, String(paymentId), { reconciliationStatus: "provider_query_failed_retryable", lastReconciliationErrorCode: cause instanceof PeyApiError ? "PEY_QUERY_FAILED" : "RECONCILIATION_FAILED", updatedAt: nowIso() }, void 0, ["reconciliationStatus", "lastReconciliationErrorCode", "updatedAt"])]);
      }
    } catch {
    }
    return routeError(cause);
  }
}
__name(reconcileQrPayment, "reconcileQrPayment");
function webhookStatus(payment, receivedAmountMinor) {
  const expected = Number(payment.expectedAmountMinor ?? 0);
  if (receivedAmountMinor > expected) return "overpaid";
  if (receivedAmountMinor >= expected) return "paid";
  if (receivedAmountMinor > 0) return "partially_paid";
  return "pending";
}
__name(webhookStatus, "webhookStatus");
async function applyVerifiedQrTransaction(store, webhookId, payload, tx, providerType, paymentIdHint) {
  const qrId = clean2(payload.codiQrId ?? payload.payableId, 100);
  const transactionId = clean2(payload.transactionId ?? tx.id, 100);
  const accountId = clean2(payload.bankAccountId, 100);
  if (!qrId || !transactionId || !accountId) throw new PosError(400, "INVALID_PROVIDER_EVENT", "El evento de pago no contiene sus referencias requeridas.");
  const refId = `qr_${await sha256Hex(qrId)}`;
  const reference = await store.get(PEY_REFS, refId);
  if (!reference || paymentIdHint && reference.paymentId !== paymentIdHint) throw new PosError(404, "PAYMENT_REFERENCE_NOT_FOUND", "El QR no corresponde a una solicitud registrada.");
  if (reference.bankAccountId !== accountId) throw new PosError(409, "PAYMENT_ACCOUNT_MISMATCH", "La cuenta destino no coincide con el cobro registrado.");
  const paymentId = String(reference.paymentId);
  const payment = await store.get(PAYMENTS, paymentId);
  if (!payment || payment.providerReference !== qrId || payment.businessId !== reference.businessId || payment.bankAccountId !== accountId) throw new PosError(409, "PAYMENT_MAPPING_MISMATCH", "Las referencias del proveedor no coinciden con el pago registrado.");
  const paidAmount = minor(tx.amount);
  const eventAmount = minor(payload.amount ?? tx.amount);
  if (tx.id !== transactionId || tx.status !== "PAID" || tx.paymentMethod !== "CODI" || !paidAmount || eventAmount === void 0 || paidAmount !== eventAmount || tx.payableType !== "API_CODI_QR" || tx.payableId !== qrId || tx.currency !== "MXN") {
    throw new PosError(409, "PROVIDER_TRANSACTION_MISMATCH", "La transacci\xF3n consultada en Pey no coincide con el evento firmado.");
  }
  const eventDocId = providerType === "webhook" ? `wh_${await sha256Hex(webhookId)}` : `poll_${await sha256Hex(transactionId)}`;
  const transactionDocId = `txn_${await sha256Hex(transactionId)}`;
  const transactionToken = await store.beginTransaction();
  try {
    const existingEvent = await store.get(PAYMENT_EVENTS, eventDocId, transactionToken);
    const existingTransaction = await store.get(PAYMENT_TRANSACTIONS, transactionDocId, transactionToken);
    const latestPayment = await store.get(PAYMENTS, paymentId, transactionToken);
    if (!latestPayment) throw new PosError(404, "PAYMENT_NOT_FOUND", "El pago dej\xF3 de estar disponible.");
    const reservationRequired = latestPayment.inventoryReservationId === paymentId;
    const reservation = reservationRequired ? await store.get(INVENTORY_RESERVATIONS, paymentId, transactionToken) : void 0;
    if (existingEvent) {
      await store.rollback(transactionToken);
      return { duplicate: true, payment: latestPayment };
    }
    if (existingTransaction) {
      await store.commit(transactionToken, [store.writeDocument(PAYMENT_EVENTS, eventDocId, {
        eventId: eventDocId,
        businessId: payment.businessId,
        paymentId,
        provider: "pey",
        providerType,
        providerEventId: providerType === "webhook" ? webhookId : null,
        type: "duplicate_transaction_delivery",
        createdAt: nowIso()
      }, { exists: false })]);
      return { duplicate: true, payment: latestPayment };
    }
    const amount = paidAmount;
    const received = Number(latestPayment.receivedAmountMinor ?? 0) + amount;
    const status = webhookStatus(latestPayment, received);
    const saleSnapshot = latestPayment.saleSnapshot;
    const itemRows = Array.isArray(saleSnapshot?.items) ? saleSnapshot.items : [];
    const productRows = status === "paid" || status === "overpaid" ? await Promise.all(itemRows.map((item) => store.get("products", String(item.productId), transactionToken))) : [];
    const writes = [
      store.writeDocument(PAYMENT_TRANSACTIONS, transactionDocId, {
        transactionId,
        paymentId,
        businessId: payment.businessId,
        provider: "pey",
        providerReference: qrId,
        amountMinor: amount,
        currency: "MXN",
        status: "paid",
        paymentMethod: "CODI",
        datePaid: typeof tx.datePaid === "number" ? new Date(tx.datePaid * 1e3) : /* @__PURE__ */ new Date(),
        createdAt: /* @__PURE__ */ new Date()
      }, { exists: false }),
      store.writeDocument(PAYMENT_EVENTS, eventDocId, {
        eventId: eventDocId,
        businessId: payment.businessId,
        paymentId,
        provider: "pey",
        providerType,
        providerEventId: providerType === "webhook" ? webhookId : null,
        transactionId,
        type: "codi.qr.payment_received",
        amountMinor: amount,
        status,
        createdAt: /* @__PURE__ */ new Date()
      }, { exists: false })
    ];
    let fulfillmentStatus = String(latestPayment.fulfillmentStatus ?? "awaiting_payment");
    let saleId = latestPayment.saleId ? String(latestPayment.saleId) : void 0;
    if ((status === "paid" || status === "overpaid") && !saleId) {
      const paidAt = typeof tx.datePaid === "number" ? new Date(tx.datePaid * 1e3) : /* @__PURE__ */ new Date();
      const reservationUsable = !reservationRequired || ["active", "provider_result_unknown", "provider_creation_in_flight"].includes(String(reservation?.status)) && typeof reservation?.expiresAt === "string" && Date.parse(String(reservation?.expiresAt)) >= paidAt.getTime();
      const allProductsAvailable = reservationUsable && itemRows.every((item, index) => {
        const product = productRows[index];
        const stock = Number(product?.stock);
        const reservedStock = Number(product?.reservedStock ?? 0);
        return product && product.businessId === payment.businessId && product.archived !== true && product.available !== false && Number.isInteger(stock) && Number.isInteger(reservedStock) && stock >= Number(item.quantity) && (!reservationRequired || reservedStock >= Number(item.quantity));
      });
      if (!allProductsAvailable) {
        fulfillmentStatus = reservationUsable ? "inventory_conflict" : "late_payment_review";
      } else {
        fulfillmentStatus = "completed";
        saleId = `pey_${paymentId}`;
        const sale = {
          saleId,
          folio: saleSnapshot?.folio,
          businessId: payment.businessId,
          createdBy: payment.createdBy,
          createdAt: paidAt,
          updatedAt: /* @__PURE__ */ new Date(),
          paymentConfirmedAt: paidAt,
          paymentConfirmedBy: "pey_webhook",
          status: "completed",
          paymentMethod: "pey_qr",
          paymentStatus: "paid",
          paymentId,
          items: itemRows,
          subtotal: saleSnapshot?.subtotal,
          discountPercent: saleSnapshot?.discountPercent,
          discount: saleSnapshot?.discount,
          tax: saleSnapshot?.tax,
          taxRate: saleSnapshot?.taxRate,
          total: saleSnapshot?.total,
          currency: "MXN",
          inventoryApplied: true
        };
        writes.push(store.writeDocument(SALES2, saleId, sale, { exists: false }));
        const saleEventId = `pey_sale_${paymentId}`;
        writes.push(store.writeDocument(SALE_EVENTS, saleEventId, {
          eventId: saleEventId,
          saleId,
          paymentId,
          businessId: payment.businessId,
          actorId: payment.createdBy,
          type: "sale_completed",
          reason: "Pago Pey CoDi confirmado",
          amount: saleSnapshot?.total,
          createdAt: paidAt
        }, { exists: false }));
        for (const [index, item] of itemRows.entries()) {
          const product = productRows[index];
          const quantity = Number(item.quantity);
          const oldStock = Number(product.stock);
          const oldReservedStock = Number(product.reservedStock ?? 0);
          const movementId = `pey_${paymentId.slice(0, 24)}_${(await sha256Hex(String(item.productId))).slice(0, 12)}`;
          writes.push(store.writeDocument("products", String(item.productId), {
            stock: oldStock - quantity,
            ...reservationRequired ? { reservedStock: oldReservedStock - quantity } : {},
            lastMovementId: movementId,
            updatedAt: /* @__PURE__ */ new Date()
          }, void 0, ["stock", ...reservationRequired ? ["reservedStock"] : [], "lastMovementId", "updatedAt"]));
          writes.push(store.writeDocument(MOVEMENTS2, movementId, {
            movementId,
            businessId: payment.businessId,
            productId: item.productId,
            actorId: payment.createdBy,
            type: "sale",
            oldStock,
            newStock: oldStock - quantity,
            quantityDelta: -quantity,
            reason: `Venta POS Pey ${String(saleSnapshot?.folio ?? "")}`,
            saleId,
            paymentId,
            createdAt: paidAt
          }, { exists: false }));
        }
        if (reservationRequired) writes.push(store.writeDocument(INVENTORY_RESERVATIONS, paymentId, { status: "consumed", consumedAt: paidAt, updatedAt: paidAt }, void 0, ["status", "consumedAt", "updatedAt"]));
      }
    }
    const updatedPayment = {
      ...documentFields(latestPayment),
      receivedAmountMinor: received,
      status,
      fulfillmentStatus,
      saleId: saleId ?? null,
      lastTransactionId: transactionId,
      qrOperationState: transitionPeyOperation(
        latestPayment.qrOperationState,
        ["inventory_conflict", "late_payment_review"].includes(fulfillmentStatus) || status === "overpaid" ? "manual_intervention_required" : fulfillmentStatus === "completed" ? "resolved" : "payment_received",
        latestPayment
      ),
      manualReviewRequired: ["inventory_conflict", "late_payment_review"].includes(fulfillmentStatus) || status === "overpaid",
      lastPaidAt: typeof tx.datePaid === "number" ? new Date(tx.datePaid * 1e3) : /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date(),
      ...status === "overpaid" ? { reconciliationStatus: "overpayment_review", overpaidAmountMinor: received - Number(latestPayment.expectedAmountMinor) } : {}
    };
    writes.push(store.writeDocument(PAYMENTS, paymentId, updatedPayment));
    await store.commit(transactionToken, writes);
    try {
      const orphaned = await store.findByField(PAYMENT_EVENTS, "type", "unmatched_codi_qr_webhook", { limit: 100 });
      const linked = orphaned.filter((event) => event.providerReference === qrId && event.transactionId === transactionId && event.reconciliationStatus === "unmatched_reference");
      if (linked.length) await commitWrites(store, linked.map((event) => store.writeDocument(PAYMENT_EVENTS, String(event.id), { businessId: payment.businessId, paymentId, reconciliationStatus: "matched_after_provider_verification", matchedAt: nowIso() }, void 0, ["businessId", "paymentId", "reconciliationStatus", "matchedAt"])));
    } catch {
    }
    return { duplicate: false, payment: updatedPayment };
  } catch (cause) {
    await store.rollback(transactionToken);
    throw cause;
  }
}
__name(applyVerifiedQrTransaction, "applyVerifiedQrTransaction");
async function peyWebhook(request, env) {
  if (request.method !== "POST") return fail2(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
  if (!env.PEY_WEBHOOK_SECRET || !env.PEY_API_KEY_ID || !env.PEY_API_KEY) return fail2(503, "PEY_WEBHOOK_NOT_CONFIGURED", "El webhook de Pey todav\xEDa no est\xE1 configurado.");
  let rawBody;
  try {
    rawBody = await readBoundedBytes(request, 64 * 1024);
  } catch {
    return fail2(400, "INVALID_WEBHOOK_BODY", "No se pudo leer el evento.");
  }
  if (!rawBody) return fail2(413, "WEBHOOK_TOO_LARGE", "El evento excede el tama\xF1o permitido.");
  const signature = await verifyStandardWebhookSignature(rawBody, request.headers, env.PEY_WEBHOOK_SECRET);
  if (!signature.valid || !signature.webhookId) return fail2(401, "INVALID_WEBHOOK_SIGNATURE", "La firma del evento no es v\xE1lida o est\xE1 fuera de tiempo.");
  let payload;
  try {
    const decodedBody = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(rawBody);
    const parsed = JSON.parse(decodedBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    payload = parsed;
  } catch {
    return fail2(400, "INVALID_WEBHOOK_BODY", "El evento debe contener un objeto JSON v\xE1lido.");
  }
  if (payload.type === "bank.account.updated") {
    if (payload.ownerType !== "API_KEY" || payload.ownerId !== env.PEY_API_KEY_ID || payload.codiStatus !== "ACTIVE" || typeof payload.bankAccountId !== "string") return fail2(401, "WEBHOOK_ACCOUNT_MISMATCH", "El evento no coincide con la cuenta de API autorizada.");
    const store2 = new FirestoreAdmin(env);
    try {
      const eventId2 = `wh_${await sha256Hex(signature.webhookId)}`;
      const transaction = await store2.beginTransaction();
      try {
        if (await store2.get(PAYMENT_EVENTS, eventId2, transaction)) {
          await store2.rollback(transaction);
          return json3(200, { accepted: true, duplicate: true });
        }
        const matches = await store2.findByField(ACCOUNTS, "bankAccountId", payload.bankAccountId, { limit: 2, transaction });
        if (matches.length !== 1 || matches[0].provider !== "pey") throw new PosError(409, "BANK_ACCOUNT_MAPPING_INVALID", "No se encontr\xF3 una asociaci\xF3n \xFAnica para la cuenta Pey.");
        const account = matches[0];
        const businessId = String(account.businessId ?? "");
        const business = await store2.get(BUSINESSES2, businessId, transaction);
        if (!business || business.ownerId !== account.ownerId || account.bankAccountId !== payload.bankAccountId || payload.name !== account.accountName || payload.entity !== account.entity) throw new PosError(409, "BANK_ACCOUNT_MAPPING_INVALID", "La cuenta Pey no coincide con el negocio y titular que autorizaron el registro.");
        await store2.commit(transaction, [
          store2.writeDocument(ACCOUNTS, businessId, { providerStatus: "ACTIVE", internalStatus: "linked", statusMessage: null, lastValidatedAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }, void 0, ["providerStatus", "internalStatus", "statusMessage", "lastValidatedAt", "updatedAt"]),
          store2.writeDocument(PAYMENT_EVENTS, eventId2, {
            eventId: eventId2,
            businessId,
            provider: "pey",
            providerType: "webhook",
            providerEventId: signature.webhookId,
            type: "bank.account.updated",
            codiStatus: "ACTIVE",
            createdAt: /* @__PURE__ */ new Date()
          }, { exists: false })
        ]);
      } catch (cause) {
        await store2.rollback(transaction);
        throw cause;
      }
      return json3(200, { accepted: true, duplicate: false });
    } catch (cause) {
      return routeError(cause);
    }
  }
  if (payload.apiKeyId !== env.PEY_API_KEY_ID) return fail2(401, "WEBHOOK_API_KEY_MISMATCH", "El evento no corresponde a la API Key configurada.");
  if (payload.type !== "codi.qr.payment_received") {
    if (payload.type !== "payment_link.status_updated") return json3(202, { accepted: true, ignored: true });
    const paymentLinkId = clean2(payload.paymentLinkId, 100);
    const providerStatus2 = clean2(payload.status, 40).toLowerCase();
    if (!paymentLinkId || !["pending", "processing", "paid"].includes(providerStatus2)) return fail2(400, "INVALID_PAYMENT_LINK_EVENT", "El evento de Payment Link no contiene referencias o estado v\xE1lidos.");
    const store2 = new FirestoreAdmin(env);
    try {
      const eventId2 = `wh_${await sha256Hex(signature.webhookId)}`;
      const transaction = await store2.beginTransaction();
      try {
        if (await store2.get(PAYMENT_EVENTS, eventId2, transaction)) {
          await store2.rollback(transaction);
          return json3(200, { accepted: true, duplicate: true, reconciled: false });
        }
        await store2.commit(transaction, [store2.writeDocument(PAYMENT_EVENTS, eventId2, {
          eventId: eventId2,
          provider: "pey",
          providerType: "webhook",
          providerEventId: signature.webhookId,
          resourceType: "payment_link",
          providerReference: paymentLinkId,
          providerStatus: providerStatus2,
          clientReferenceId: clean2(payload.clientReferenceId, 255),
          type: "payment_link.status_updated",
          reconciliationStatus: "unmatched_beneficiary_routing_unconfirmed",
          createdAt: /* @__PURE__ */ new Date()
        }, { exists: false })]);
      } catch (cause) {
        await store2.rollback(transaction);
        throw cause;
      }
      return json3(202, { accepted: true, duplicate: false, reconciled: false, reason: "PAYMENT_LINK_BENEFICIARY_ROUTING_UNCONFIRMED" });
    } catch (cause) {
      return routeError(cause);
    }
  }
  const store = new FirestoreAdmin(env);
  try {
    const transactionId = clean2(payload.transactionId, 100);
    const qrId = clean2(payload.codiQrId, 100);
    if (!transactionId || !qrId) throw new PosError(400, "INVALID_PROVIDER_EVENT", "Faltan referencias de la transacci\xF3n.");
    const providerTransaction = await PeyClient.fromEnv(env).getTransaction(transactionId);
    const qrReference = await store.get(PEY_REFS, `qr_${await sha256Hex(qrId)}`);
    if (!qrReference) {
      const amountMinor = minor(providerTransaction.amount);
      const eventAmountMinor = minor(payload.amount ?? providerTransaction.amount);
      const accountId = clean2(payload.bankAccountId, 100);
      if (providerTransaction.id !== transactionId || providerTransaction.status !== "PAID" || providerTransaction.paymentMethod !== "CODI" || providerTransaction.payableType !== "API_CODI_QR" || providerTransaction.payableId !== qrId || providerTransaction.currency !== "MXN" || !accountId || !amountMinor || amountMinor !== eventAmountMinor) {
        throw new PosError(409, "PROVIDER_TRANSACTION_MISMATCH", "La transacci\xF3n consultada en Pey no coincide con el evento firmado.");
      }
      const orphanId = `unmatched_${await sha256Hex(signature.webhookId)}`;
      const transaction = await store.beginTransaction();
      try {
        if (await store.get(PAYMENT_EVENTS, orphanId, transaction)) {
          await store.rollback(transaction);
          return json3(202, { accepted: true, duplicate: true, reconciliation: "unmatched_reference" });
        }
        await store.commit(transaction, [store.writeDocument(PAYMENT_EVENTS, orphanId, {
          eventId: orphanId,
          provider: "pey",
          providerType: "webhook",
          providerEventId: signature.webhookId,
          type: "unmatched_codi_qr_webhook",
          providerReference: qrId,
          transactionId,
          amountMinor,
          currency: "MXN",
          providerStatus: "PAID",
          bankAccountIdHash: await sha256Hex(accountId),
          reconciliationStatus: "unmatched_reference",
          receivedAt: nowIso()
        }, { exists: false })]);
        return json3(202, { accepted: true, duplicate: false, reconciliation: "unmatched_reference" });
      } catch (cause) {
        await store.rollback(transaction);
        throw cause;
      }
    }
    const processed = await applyVerifiedQrTransaction(store, signature.webhookId, payload, providerTransaction, "webhook");
    return json3(200, { accepted: true, duplicate: processed.duplicate, paymentStatus: processed.payment.status });
  } catch (cause) {
    return routeError(cause);
  }
}
__name(peyWebhook, "peyWebhook");
async function peyPayments(request, env, claims, businessId, route, paymentId) {
  if (route === "account") return accountRoute(request, env, claims, businessId);
  if (route === "methods") return accountRoute(request, env, claims, businessId, "methods");
  if (route === "refresh-account") return accountRoute(request, env, claims, businessId, "refresh");
  if (route === "consent") return accountRoute(request, env, claims, businessId, "consent");
  if (route === "qr") return createQrPayment(request, env, claims, businessId);
  if (route === "payments") return listPayments(request, env, claims, businessId);
  if (route === "payment") return listPayments(request, env, claims, businessId, paymentId);
  if (route === "payment-events") return paymentEvents(request, env, claims, businessId, paymentId);
  if (route === "reconcile") return reconcileQrPayment(request, env, claims, businessId, paymentId);
  if (route === "links") return fail2(503, "PEY_BENEFICIARY_ROUTING_UNCONFIRMED", "Los Payment Links permanecen deshabilitados: la API documentada no permite seleccionar la cuenta destino de cada comercio.");
  return fail2(404, "NOT_FOUND", "Ruta de pagos no encontrada.");
}
__name(peyPayments, "peyPayments");
async function handlePeyWebhook(request, env) {
  return peyWebhook(request, env);
}
__name(handlePeyWebhook, "handlePeyWebhook");

// src/routes/registrationConsents.ts
var CONSENTS = "consentEvents";
var AUDIT2 = "auditLogs";
var DOCUMENT_VERSIONS = {
  terms: "terms-summary-v1",
  privacy: "privacy-summary-v1"
};
function json4(status, body) {
  return Response.json(body, { status });
}
__name(json4, "json");
function failure(status, code, message) {
  return json4(status, { error: { code, message } });
}
__name(failure, "failure");
async function eventId(uid, kind) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uid}:${kind}:${DOCUMENT_VERSIONS[kind]}`));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
__name(eventId, "eventId");
async function registrationConsents(request, env, claims) {
  if (request.method !== "POST") return failure(405, "METHOD_NOT_ALLOWED", "M\xE9todo no permitido.");
  if (!claims.sub) return failure(401, "UNAUTHORIZED", "Inicia sesi\xF3n para guardar la aceptaci\xF3n.");
  let raw;
  try {
    raw = await request.text();
  } catch {
    return failure(400, "INVALID_JSON", "La solicitud no pudo leerse.");
  }
  if (new TextEncoder().encode(raw).byteLength > 2048) return failure(413, "REQUEST_TOO_LARGE", "La solicitud excede el tama\xF1o permitido.");
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return failure(400, "INVALID_JSON", "Env\xEDa una solicitud v\xE1lida.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || body.acceptTerms !== true || body.acceptPrivacy !== true || Object.keys(body).some((key) => !["acceptTerms", "acceptPrivacy"].includes(key))) {
    return failure(400, "CONSENT_REQUIRED", "Confirma ambos documentos para continuar.");
  }
  const store = new FirestoreAdmin(env);
  const kinds = ["terms", "privacy"];
  const ids = await Promise.all(kinds.map((kind) => eventId(claims.sub, kind)));
  const transaction = await store.beginTransaction();
  try {
    const existing = await Promise.all(ids.map((id) => store.get(CONSENTS, id, transaction)));
    for (const [index, event] of existing.entries()) {
      if (event && (event.userId !== claims.sub || event.documentType !== kinds[index] || event.documentVersion !== DOCUMENT_VERSIONS[kinds[index]] || event.action !== "accepted")) {
        throw new Error("CONSENT_RECORD_CONFLICT");
      }
    }
    if (existing.every(Boolean)) {
      await store.rollback(transaction);
      return json4(200, { data: { recorded: true, duplicate: true } });
    }
    const now = /* @__PURE__ */ new Date();
    const writes = [];
    for (const [index, kind] of kinds.entries()) {
      if (existing[index]) continue;
      writes.push(store.writeDocument(CONSENTS, ids[index], {
        consentId: ids[index],
        userId: claims.sub,
        documentType: kind,
        documentVersion: DOCUMENT_VERSIONS[kind],
        action: "accepted",
        source: "registration",
        acceptedAt: now,
        createdAt: now
      }, { exists: false }));
    }
    const auditId = `registration_consent_${ids[0]}`;
    const priorAudit = await store.get(AUDIT2, auditId, transaction);
    if (!priorAudit) writes.push(store.writeDocument(AUDIT2, auditId, {
      eventId: auditId,
      type: "registration_consents_recorded",
      actorId: claims.sub,
      consentIds: ids,
      createdAt: now
    }, { exists: false }));
    await store.commit(transaction, writes);
    return json4(201, { data: { recorded: true, duplicate: false } });
  } catch (error3) {
    await store.rollback(transaction);
    if (error3 instanceof FirestoreAdminError && error3.status === 409) return json4(200, { data: { recorded: true, duplicate: true } });
    if (error3 instanceof Error && error3.message === "CONSENT_RECORD_CONFLICT") return failure(409, "CONSENT_RECORD_CONFLICT", "El registro de aceptaci\xF3n requiere revisi\xF3n.");
    return failure(503, "CONSENT_STORAGE_UNAVAILABLE", "No se pudo guardar la aceptaci\xF3n. Int\xE9ntalo de nuevo.");
  }
}
__name(registrationConsents, "registrationConsents");

// src/routes/publicDirectory.ts
function json5(status, body) {
  return Response.json(body, { status });
}
__name(json5, "json");
function pick(record, fields) {
  return Object.fromEntries(fields.filter((field) => record[field] !== void 0).map((field) => [field, record[field]]));
}
__name(pick, "pick");
var BUSINESS_FIELDS = [
  "name",
  "categoryId",
  "categoryLabel",
  "businessType",
  "modality",
  "city",
  "state",
  "zone",
  "address",
  "location",
  "openNow",
  "phone",
  "whatsapp",
  "email",
  "website",
  "socials",
  "shortDescription",
  "about",
  "features",
  "schedule",
  "services",
  "tags",
  "coverImage",
  "galleryImages",
  "createdAt",
  "rating",
  "reviewsCount",
  "featured",
  "isDemoData"
];
var PRODUCT_FIELDS = [
  "businessId",
  "name",
  "description",
  "category",
  "categoryId",
  "unitPrice",
  "price",
  "image",
  "images",
  "variants",
  "stock",
  "reservedStock",
  "available",
  "active",
  "archived",
  "status",
  "sku"
];
async function publicDirectory(request, env) {
  if (request.method !== "GET") return json5(405, { error: { code: "METHOD_NOT_ALLOWED", message: "M\xE9todo no permitido." } });
  const url = new URL(request.url);
  if (url.pathname !== "/api/directory") return json5(404, { error: { code: "NOT_FOUND", message: "Ruta no encontrada." } });
  try {
    const store = new FirestoreAdmin(env);
    const [businesses, products] = await Promise.all([
      store.findByField("businesses", "status", "published", { limit: 300 }),
      store.findByField("products", "status", "published", { limit: 1e3 })
    ]);
    const businessRows = businesses.filter((business) => {
      const city = typeof business.city === "string" ? business.city : String(business.location?.localityName ?? "");
      return typeof business.name === "string" && typeof business.categoryId === "string" && city.trim().length > 0;
    }).map((business) => ({
      id: business.id,
      ...pick(business, BUSINESS_FIELDS)
    }));
    const publishedBusinessIds = new Set(businessRows.map((business) => String(business.id)));
    const productRows = products.filter((product) => {
      const stock = Number(product.stock ?? 0);
      const reserved = Number(product.reservedStock ?? 0);
      return typeof product.businessId === "string" && publishedBusinessIds.has(product.businessId) && product.archived !== true && product.available !== false && product.active !== false && Number.isInteger(stock) && stock >= 0 && Number.isInteger(reserved) && reserved >= 0;
    }).map((product) => {
      const row = pick(product, PRODUCT_FIELDS);
      row.availableStock = Math.max(0, Number(product.stock ?? 0) - Number(product.reservedStock ?? 0));
      delete row.reservedStock;
      delete row.stock;
      return { id: product.id, ...row };
    });
    const productCountByBusiness = /* @__PURE__ */ new Map();
    for (const product of productRows) {
      const businessId = typeof product.businessId === "string" ? product.businessId : "";
      productCountByBusiness.set(businessId, (productCountByBusiness.get(businessId) ?? 0) + 1);
    }
    const directoryBusinesses = businessRows.map((business) => ({
      ...business,
      productCount: productCountByBusiness.get(String(business.id)) ?? 0
    }));
    return json5(200, { data: { businesses: directoryBusinesses, products: productRows } });
  } catch {
    return json5(503, { error: { code: "DIRECTORY_UNAVAILABLE", message: "No fue posible consultar el directorio. Intenta nuevamente." } });
  }
}
__name(publicDirectory, "publicDirectory");

// src/index.ts
function jsonError(status, code, message) {
  return Response.json({ error: { code, message } }, { status });
}
__name(jsonError, "jsonError");
function cors(request, env) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key, X-Image-Type",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  });
  const origin = request.headers.get("Origin");
  const allowed = (env.CORS_ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
__name(cors, "cors");
function withHeaders(response2, headers) {
  const merged = new Headers(response2.headers);
  headers.forEach((value, key) => merged.set(key, value));
  if (!merged.has("Cache-Control")) merged.set("Cache-Control", "no-store");
  return new Response(response2.body, { status: response2.status, statusText: response2.statusText, headers: merged });
}
__name(withHeaders, "withHeaders");
var src_default = {
  async fetch(request, env) {
    const headers = cors(request, env);
    const origin = request.headers.get("Origin");
    const allowedOrigins = (env.CORS_ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    if (origin && !allowedOrigins.includes(origin)) return withHeaders(jsonError(403, "ORIGIN_NOT_ALLOWED", "Origen no permitido."), headers);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") return withHeaders(health(), headers);
    if (url.pathname.startsWith("/api/locations/")) return withHeaders(await locations(request, url), headers);
    if (url.pathname === "/api/directory") return withHeaders(await publicDirectory(request, env), headers);
    if (url.pathname === "/api/webhooks/pey") return withHeaders(await handlePeyWebhook(request, env), headers);
    if (url.pathname.startsWith("/api/")) {
      let claims;
      try {
        claims = await verifyFirebaseToken(request, env);
      } catch {
        return withHeaders(jsonError(401, "UNAUTHORIZED", "La sesi\xF3n no es v\xE1lida o expir\xF3. Inicia sesi\xF3n nuevamente."), headers);
      }
      if (claims.email_verified !== true && url.pathname !== "/api/account/consents") {
        return withHeaders(jsonError(403, "EMAIL_NOT_VERIFIED", "Verifica el correo de tu cuenta antes de utilizar esta funci\xF3n."), headers);
      }
      if (url.pathname === "/api/account/consents") return withHeaders(await registrationConsents(request, env, claims), headers);
      const mediaRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/media$/);
      if (mediaRoute) {
        try {
          return withHeaders(await businessMedia(request, env, claims, decodeURIComponent(mediaRoute[1])), headers);
        } catch {
          return withHeaders(jsonError(502, "UPSTREAM_ERROR", "No fue posible validar el negocio con Firestore."), headers);
        }
      }
      const salesRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/pos\/sales(?:\/([^/]+)(?:\/(cancel|refund|refund-evidence))?)?$/);
      if (salesRoute) {
        let businessId;
        let saleId;
        try {
          businessId = decodeURIComponent(salesRoute[1]);
          saleId = salesRoute[2] ? decodeURIComponent(salesRoute[2]) : void 0;
        } catch {
          return withHeaders(jsonError(400, "INVALID_PATH", "La ruta contiene un identificador no v\xE1lido."), headers);
        }
        return withHeaders(await posSales(request, env, claims, businessId, saleId, salesRoute[3]), headers);
      }
      if (url.pathname === "/api/orders") return withHeaders(await orders(request, env, claims), headers);
      const orderRoute2 = url.pathname.match(/^\/api\/orders\/([^/]+)$/);
      if (orderRoute2) {
        let orderId;
        try {
          orderId = decodeURIComponent(orderRoute2[1]);
        } catch {
          return withHeaders(jsonError(400, "INVALID_PATH", "La ruta contiene un identificador no v\xE1lido."), headers);
        }
        return withHeaders(await orders(request, env, claims, orderId), headers);
      }
      const businessOrdersRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/orders(?:\/([^/]+))?$/);
      if (businessOrdersRoute) {
        let businessId;
        let orderId;
        try {
          businessId = decodeURIComponent(businessOrdersRoute[1]);
          orderId = businessOrdersRoute[2] ? decodeURIComponent(businessOrdersRoute[2]) : void 0;
        } catch {
          return withHeaders(jsonError(400, "INVALID_PATH", "La ruta contiene un identificador no v\xE1lido."), headers);
        }
        return withHeaders(await orders(request, env, claims, void 0, businessId, orderId), headers);
      }
      const accountRoute2 = url.pathname.match(/^\/api\/businesses\/([^/]+)\/payments\/account(?:\/(refresh|methods|consent))?$/);
      const qrRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/pos\/payments\/qr$/);
      const reconcileRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/payments\/([^/]+)\/reconcile$/);
      const paymentRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/payments(?:\/([^/]+))?$/);
      const paymentEventsRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/payments\/([^/]+)\/events$/);
      const linkRoute = url.pathname.match(/^\/api\/businesses\/([^/]+)\/payments\/link$/);
      const matched = accountRoute2 ?? qrRoute ?? reconcileRoute ?? paymentEventsRoute ?? linkRoute ?? paymentRoute;
      if (matched) {
        let businessId;
        try {
          businessId = decodeURIComponent(matched[1]);
        } catch {
          return withHeaders(jsonError(400, "INVALID_PATH", "La ruta contiene un identificador no v\xE1lido."), headers);
        }
        const route = accountRoute2 ? accountRoute2[2] === "refresh" ? "refresh-account" : accountRoute2[2] === "methods" ? "methods" : accountRoute2[2] === "consent" ? "consent" : "account" : qrRoute ? "qr" : reconcileRoute ? "reconcile" : paymentEventsRoute ? "payment-events" : linkRoute ? "links" : paymentRoute?.[2] ? "payment" : "payments";
        return withHeaders(await peyPayments(request, env, claims, businessId, route, reconcileRoute?.[2] ?? paymentEventsRoute?.[2] ?? paymentRoute?.[2]), headers);
      }
      return withHeaders(jsonError(501, "NOT_IMPLEMENTED", "Esta operaci\xF3n requiere la implementaci\xF3n de dominio y persistencia."), headers);
    }
    return withHeaders(jsonError(404, "NOT_FOUND", "Ruta no encontrada."), headers);
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(expireDueInventoryReservations(env).catch((error3) => {
      const code = typeof error3 === "object" && error3 !== null && "code" in error3 ? String(error3.code) : "RESERVATION_SWEEP_FAILED";
      console.error("Inventory reservation sweep failed", { code });
    }));
  }
};

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error3 = reduceError(e);
    const body = JSON.stringify(error3);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError2;

// .wrangler/tmp/bundle-qNSXaa/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-qNSXaa/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
