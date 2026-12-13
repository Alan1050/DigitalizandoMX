import React from 'react';
import { Alert, Input } from '../ui';
import { LocationService } from '../../services/locations/LocationService';
import type { BusinessLocation, LocationOption } from '../../types/location';

interface Props { value: BusinessLocation; onChange: (value: BusinessLocation) => void; }
type ListKey = 'states' | 'municipalities' | 'localities' | 'settlements';

function SearchSelect({ label, value, options, disabled, loading, onChange }: { label: string; value: string; options: LocationOption[]; disabled?: boolean; loading?: boolean; onChange: (code: string) => void }) {
  const id = React.useId();
  return <div className="space-y-1.5">
    <label htmlFor={id} className="block text-xs font-medium leading-5 text-ink">{label}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled || loading} className="w-full h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink disabled:opacity-60 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15">
      <option value="">{loading ? 'Cargando opciones…' : `Selecciona ${label.toLocaleLowerCase('es-MX')}`}</option>
      {options.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
    </select>
  </div>;
}

export function BusinessLocationFields({ value, onChange }: Props) {
  const [options, setOptions] = React.useState<Record<ListKey, LocationOption[]>>({ states: [], municipalities: [], localities: [], settlements: [] });
  const [loading, setLoading] = React.useState<Record<ListKey, boolean>>({ states: false, municipalities: false, localities: false, settlements: false });
  const [error, setError] = React.useState('');
  const [retry, setRetry] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    const load = async () => { setLoading((current) => ({ ...current, states: true })); setError(''); try { const items = await LocationService.getStates(); if (active) setOptions((current) => ({ ...current, states: items })); } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el catálogo.'); } finally { if (active) setLoading((current) => ({ ...current, states: false })); } };
    void load(); return () => { active = false; };
  }, [retry]);
  React.useEffect(() => {
    if (!value.stateCode) return;
    let active = true;
    const load = async () => { setLoading((current) => ({ ...current, municipalities: true })); setError(''); try { const items = await LocationService.getMunicipalities(value.stateCode!); if (active) setOptions((current) => ({ ...current, municipalities: items })); } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el catálogo.'); } finally { if (active) setLoading((current) => ({ ...current, municipalities: false })); } };
    void load(); return () => { active = false; };
  }, [value.stateCode, retry]);
  React.useEffect(() => {
    if (!value.stateCode || !value.municipalityCode) return;
    let active = true;
    const load = async () => { setLoading((current) => ({ ...current, localities: true })); setError(''); try { const items = await LocationService.getLocalities(value.stateCode!, value.municipalityCode!); if (active) setOptions((current) => ({ ...current, localities: items })); } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el catálogo.'); } finally { if (active) setLoading((current) => ({ ...current, localities: false })); } };
    void load(); return () => { active = false; };
  }, [value.stateCode, value.municipalityCode, retry]);
  React.useEffect(() => {
    if (!value.stateCode || !value.municipalityCode || !value.localityCode) return;
    let active = true;
    const load = async () => { setLoading((current) => ({ ...current, settlements: true })); setError(''); try { const items = await LocationService.getSettlements(value.stateCode!, value.municipalityCode!, value.localityCode!); if (active) setOptions((current) => ({ ...current, settlements: items })); } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'No se pudo consultar el catálogo.'); } finally { if (active) setLoading((current) => ({ ...current, settlements: false })); } };
    void load(); return () => { active = false; };
  }, [value.stateCode, value.municipalityCode, value.localityCode, retry]);

  const update = (fields: Partial<BusinessLocation>) => {
    const next = { ...value, countryCode: 'MX', countryName: 'México', ...fields };
    next.source = next.stateCode || next.municipalityCode || next.localityCode || next.settlementCode ? 'INEGI' : 'user_input';
    onChange(next);
  };
  const selected = (list: ListKey, code?: string) => options[list].find((item) => item.code === code);
  const selectState = (code: string) => { const item = selected('states', code); update({ stateCode: code || undefined, stateName: item?.name, municipalityCode: undefined, municipalityName: undefined, localityCode: undefined, localityName: undefined, settlementCode: undefined, settlementName: undefined, settlementType: undefined }); };
  const selectMunicipality = (code: string) => { const item = selected('municipalities', code); update({ municipalityCode: code || undefined, municipalityName: item?.name, localityCode: undefined, localityName: undefined, settlementCode: undefined, settlementName: undefined, settlementType: undefined }); };
  const selectLocality = (code: string) => { const item = selected('localities', code); update({ localityCode: code || undefined, localityName: item?.name, settlementCode: undefined, settlementName: undefined, settlementType: undefined }); };
  const selectSettlement = (code: string) => { const item = selected('settlements', code); update({ settlementCode: code || undefined, settlementName: item?.name, settlementType: item?.type }); };

  return <section className="space-y-4">
    <div><h3 className="font-semibold text-ink">Ubicación del negocio</h3><p className="text-xs text-ink-muted mt-1">Estado, municipio y localidad usan el catálogo geoestadístico del INEGI. Los asentamientos no sustituyen el catálogo postal.</p></div>
    {error && <Alert variant="danger" title="No se pudo cargar el catálogo"><div className="flex flex-col gap-2">{error}<button type="button" className="underline self-start" onClick={() => {
      setError(''); setRetry((current) => current + 1);
    }}>Reintentar</button></div></Alert>}
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-4 gap-y-4 sm:gap-y-5">
      <div className="min-w-0 xl:col-span-2"><Input label="Código postal (opcional)" inputMode="numeric" maxLength={5} value={value.postalCode ?? ''} onChange={(event) => update({ postalCode: event.target.value.replace(/\D/g, '').slice(0, 5) || undefined })} placeholder="5 dígitos" /></div>
      <div className="min-w-0 xl:col-span-2"><SearchSelect label="País" value="MX" disabled options={[{ code: 'MX', name: 'México' }]} onChange={() => undefined} /></div>
      <div className="min-w-0 xl:col-span-2"><SearchSelect label="Estado" value={value.stateCode ?? ''} options={options.states} loading={loading.states} onChange={selectState} /></div>
      <div className="min-w-0 xl:col-span-2"><SearchSelect label="Municipio" value={value.municipalityCode ?? ''} options={options.municipalities} disabled={!value.stateCode} loading={loading.municipalities} onChange={selectMunicipality} /></div>
      <div className="min-w-0 xl:col-span-2"><SearchSelect label="Localidad o ciudad" value={value.localityCode ?? ''} options={options.localities} disabled={!value.municipalityCode} loading={loading.localities} onChange={selectLocality} /></div>
      <div className="min-w-0 xl:col-span-2"><SearchSelect label="Colonia" value={value.settlementCode ?? ''} options={options.settlements} disabled={!value.localityCode} loading={loading.settlements} onChange={selectSettlement} /></div>
      <div className="min-w-0 sm:col-span-2 xl:col-span-2"><Input label="Calle" value={value.street ?? ''} onChange={(event) => update({ street: event.target.value })} /></div>
      <div className="min-w-0"><Input label="Número exterior" value={value.exteriorNumber ?? ''} onChange={(event) => update({ exteriorNumber: event.target.value })} /></div>
      <div className="min-w-0"><Input label="Núm. interior (opcional)" value={value.interiorNumber ?? ''} onChange={(event) => update({ interiorNumber: event.target.value })} /></div>
      <div className="min-w-0 sm:col-span-2 xl:col-span-4"><Input label="Referencias adicionales (opcional)" value={value.references ?? ''} onChange={(event) => update({ references: event.target.value })} /></div>
    </div>
    <p className="text-[11px] text-ink-subtle">Fuente geográfica: INEGI, Catálogo Único de Claves Geoestadísticas. No hay autocompletado postal habilitado.</p>
  </section>;
}
