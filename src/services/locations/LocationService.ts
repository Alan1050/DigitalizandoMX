import type { LocationOption } from '../../types/location';

const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '');

interface CatalogResponse { source: 'INEGI'; records: Record<string, unknown>[] }

async function queryCatalog(path: string, codeField: string): Promise<LocationOption[]> {
  if (!apiBase) throw new Error('El servicio de ubicaciones no está configurado. Define VITE_API_BASE_URL.');
  const response = await fetch(`${apiBase}${path}`, { headers: { Accept: 'application/json' } });
  const body = await response.json() as CatalogResponse | { error?: { message?: string } };
  if (!response.ok) throw new Error('error' in body ? body.error?.message ?? `Error HTTP ${response.status}.` : `Error HTTP ${response.status}.`);
  if (!('records' in body) || body.source !== 'INEGI') throw new Error('Respuesta inválida del servicio de ubicaciones.');
  const unique = new Map<string, LocationOption>();
  body.records.forEach((record) => {
    const code = String(record[codeField] ?? '').trim();
    const name = String(record.nomgeo ?? record.nom_asen ?? '').trim();
    if (!code || !name || unique.has(code)) return;
    unique.set(code, { code, name, ...(record.tipo_asen ? { type: String(record.tipo_asen) } : {}) });
  });
  return [...unique.values()];
}

export const LocationService = {
  getStates: () => queryCatalog('/api/locations/states', 'cve_ent'),
  getMunicipalities: (stateCode: string) => queryCatalog(`/api/locations/municipalities?stateCode=${encodeURIComponent(stateCode)}`, 'cve_mun'),
  getLocalities: (stateCode: string, municipalityCode: string) => queryCatalog(`/api/locations/localities?stateCode=${encodeURIComponent(stateCode)}&municipalityCode=${encodeURIComponent(municipalityCode)}`, 'cve_loc'),
  getSettlements: (stateCode: string, municipalityCode: string, localityCode: string) => queryCatalog(`/api/locations/settlements?stateCode=${encodeURIComponent(stateCode)}&municipalityCode=${encodeURIComponent(municipalityCode)}&localityCode=${encodeURIComponent(localityCode)}`, 'cvegeo'),
};
