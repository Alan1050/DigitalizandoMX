import React from 'react';
import { Archive, Plus, RefreshCw } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Input } from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import { createBusinessRecord, listBusinessRecords, updateBusinessRecord } from '../../../services/firestore/businessSystems';
import { RequireBusinessSystem } from '../../../components/systems/RequireBusinessSystem';
import type { BusinessSystemId } from '../../../types/systems';

export interface RecordField { name: string; label: string; type?: 'text' | 'email' | 'date' | 'number'; required?: boolean }
interface Props { system: Exclude<BusinessSystemId, 'pos' | 'inventory'>; collectionName: string; title: string; description: string; fields: RecordField[] }
type RecordItem = Record<string, unknown> & { id: string; archived?: boolean };

export default function BusinessRecordsPage({ system, collectionName, title, description, fields }: Props) {
  const { activeBusiness, user } = useApp();
  const [records, setRecords] = React.useState<RecordItem[]>([]);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const [editingId, setEditingId] = React.useState<string>();
  const load = React.useCallback(async () => {
    if (!activeBusiness) return;
    setLoading(true); setError('');
    try { setRecords(await listBusinessRecords<RecordItem>(collectionName, activeBusiness.businessId)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron consultar los registros.'); }
    finally { setLoading(false); }
  }, [activeBusiness, collectionName]);
  React.useEffect(() => {
    if (!activeBusiness) return;
    let cancelled = false;
    listBusinessRecords<RecordItem>(collectionName, activeBusiness.businessId).then((items) => { if (!cancelled) setRecords(items); })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudieron consultar los registros.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeBusiness, collectionName]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeBusiness || !user.id) return;
    setSaving(true); setError('');
    try {
      const data = Object.fromEntries(fields.map((field) => [field.name, field.type === 'number' ? Number(values[field.name]) : values[field.name]?.trim() ?? '']));
      if (editingId) await updateBusinessRecord(collectionName, editingId, activeBusiness.businessId, data);
      else await createBusinessRecord(system, activeBusiness.businessId, { ...data, ...(system === 'crm' ? { source: 'manual', stage: 'new' } : {}), ...(system === 'planning' ? { status: 'pending', priority: 'normal' } : {}) });
      setValues({}); setEditingId(undefined); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el registro.'); }
    finally { setSaving(false); }
  };
  const archive = async (record: RecordItem) => {
    if (!activeBusiness) return;
    try { await updateBusinessRecord(collectionName, record.id, activeBusiness.businessId, { archived: true }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo archivar el registro.'); }
  };

  return <RequireBusinessSystem system={system}><div className="mx-auto max-w-5xl space-y-6">
    <header><h1 className="font-display text-2xl font-bold text-ink">{title}</h1><p className="mt-1 text-sm text-ink-muted">{description} · {activeBusiness?.name}</p></header>
    {error && <Alert variant="danger" title="No se completó la operación">{error}</Alert>}
    <Card><h2 className="font-display font-bold text-ink">{editingId ? 'Editar registro' : 'Agregar registro'}</h2><form onSubmit={(event) => void create(event)} className="mt-4 grid gap-4 sm:grid-cols-2">
      {fields.map((field) => <Input key={field.name} label={field.label} type={field.type ?? 'text'} required={field.required} value={values[field.name] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} />)}
      <div className="sm:col-span-2 flex gap-2"><Button type="submit" variant="brand" isLoading={saving} leftIcon={<Plus className="h-4 w-4" />}>{editingId ? 'Guardar cambios' : 'Guardar'}</Button>{editingId && <Button type="button" variant="outline" onClick={() => { setEditingId(undefined); setValues({}); }}>Cancelar</Button>}</div>
    </form></Card>
    <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="font-display text-lg font-bold text-ink">Registros</h2><Button variant="ghost" size="sm" onClick={() => void load()} leftIcon={<RefreshCw className="h-4 w-4" />}>Actualizar</Button></div>
      {loading ? <p className="py-8 text-center text-sm text-ink-muted">Cargando registros…</p> : records.filter((record) => !record.archived).length === 0 ? <EmptyState icon={<Plus className="h-5 w-5" />} title={`Aún no hay ${title.toLowerCase()}`} description="Los registros que agregues aquí quedarán asociados al negocio activo en Firestore." /> : <div className="grid gap-3">{records.filter((record) => !record.archived).map((record) => <Card key={record.id} padding="md"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold text-ink">{String(record[fields[0].name] ?? 'Sin título')}</h3><div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">{fields.slice(1).map((field) => record[field.name] ? <span key={field.name}>{field.label}: {String(record[field.name])}</span> : null)}</div></div><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => { setEditingId(record.id); const next = Object.fromEntries(fields.map((field) => [field.name, record[field.name] == null ? '' : String(record[field.name])])); setValues(next); }} aria-label="Editar registro">Editar</Button><Button variant="ghost" size="sm" onClick={() => void archive(record)} aria-label="Archivar registro" leftIcon={<Archive className="h-4 w-4" />}>Archivar</Button></div></div></Card>)}</div>}
    </section>
  </div></RequireBusinessSystem>;
}

