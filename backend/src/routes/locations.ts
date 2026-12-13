const INEGI_BASE_URL = 'https://gaia.inegi.org.mx/wscatgeo/v2';

type CatalogRecord = Record<string, unknown>;

function error(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

function isCode(value: string | null, length: number): value is string {
  return Boolean(value && new RegExp(`^\\d{${length}}$`).test(value));
}

function buildCatalogUrl(path: string) {
  return `${INEGI_BASE_URL}/${path}`;
}

/** Public, read-only proxy for the official INEGI geographic catalogue. */
export async function locations(request: Request, url: URL): Promise<Response> {
  if (request.method !== 'GET') return error(405, 'METHOD_NOT_ALLOWED', 'Esta ruta solo admite GET.');

  let path: string;
  let maxAge: number;
  if (url.pathname === '/api/locations/states') {
    path = 'mgee/';
    maxAge = 21600;
  } else if (url.pathname === '/api/locations/municipalities') {
    const stateCode = url.searchParams.get('stateCode');
    if (!isCode(stateCode, 2)) return error(400, 'INVALID_STATE_CODE', 'stateCode debe contener dos dígitos.');
    path = `mgem/${stateCode}`;
    maxAge = 21600;
  } else if (url.pathname === '/api/locations/localities') {
    const stateCode = url.searchParams.get('stateCode');
    const municipalityCode = url.searchParams.get('municipalityCode');
    if (!isCode(stateCode, 2) || !isCode(municipalityCode, 3)) return error(400, 'INVALID_GEOGRAPHIC_CODE', 'Se requieren códigos válidos de estado y municipio.');
    path = `localidades/${stateCode}/${municipalityCode}`;
    maxAge = 21600;
  } else if (url.pathname === '/api/locations/settlements') {
    const stateCode = url.searchParams.get('stateCode');
    const municipalityCode = url.searchParams.get('municipalityCode');
    const localityCode = url.searchParams.get('localityCode');
    if (!isCode(stateCode, 2) || !isCode(municipalityCode, 3) || !isCode(localityCode, 4)) return error(400, 'INVALID_GEOGRAPHIC_CODE', 'Se requieren códigos válidos de estado, municipio y localidad.');
    path = `asentamientos/${stateCode}${municipalityCode}${localityCode}`;
    maxAge = 21600;
  } else if (url.pathname.startsWith('/api/locations/postal-codes/')) {
    if (!/^\/api\/locations\/postal-codes\/\d{5}$/.test(url.pathname)) return error(400, 'INVALID_POSTAL_CODE', 'El código postal debe contener cinco dígitos.');
    return error(503, 'POSTAL_CATALOG_UNAVAILABLE', 'La búsqueda postal está pendiente de una fuente autorizada para uso comercial.');
  } else {
    return error(404, 'LOCATION_ROUTE_NOT_FOUND', 'Ruta de ubicaciones no encontrada.');
  }

  const target = buildCatalogUrl(path);
  const cache = caches.default;
  const cacheKey = new Request(target, { method: 'GET' });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let upstream: Response;
    try { upstream = await fetch(target, { signal: controller.signal, headers: { Accept: 'application/json' } }); }
    finally { clearTimeout(timeout); }
    if (!upstream.ok) return error(502, 'LOCATION_PROVIDER_ERROR', `INEGI respondió HTTP ${upstream.status}.`);
    const payload = await upstream.json() as { datos?: unknown };
    if (!Array.isArray(payload.datos)) return error(502, 'INVALID_LOCATION_PROVIDER_RESPONSE', 'INEGI devolvió un formato inesperado.');
    if (payload.datos.length > 10000) return error(502, 'LOCATION_RESULT_LIMIT_EXCEEDED', 'La consulta excede el límite seguro de resultados.');
    const records = payload.datos.filter((value): value is CatalogRecord => typeof value === 'object' && value !== null);
    const response = Response.json({ source: 'INEGI', records }, { headers: { 'Cache-Control': `public, max-age=${maxAge}`, 'X-Data-Source': 'INEGI' } });
    await cache.put(cacheKey, response.clone());
    return response;
  } catch {
    return error(502, 'LOCATION_PROVIDER_UNAVAILABLE', 'No fue posible consultar el catálogo geográfico de INEGI.');
  }
}
