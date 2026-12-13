import React from 'react';
import { Check, Settings2 } from 'lucide-react';
import { Alert, Button, Card, useToast } from '../../components/ui';
import { SystemSelectionCards } from '../../components/systems/SystemSelectionCards';
import { useApp } from '../../store/AppContext';
import { updateBusinessSystems } from '../../services/firestore/businesses';
import { normalizeEnabledSystems } from '../../services/systems/systemSelection';
import type { BusinessSystemId } from '../../types/systems';

export default function BusinessSystemsPage() {
  const { activeBusiness } = useApp();
  if (!activeBusiness) return <Alert variant="warning" title="Selecciona un negocio">Selecciona un negocio activo para administrar sus sistemas.</Alert>;
  return <BusinessSystemsEditor key={activeBusiness.businessId} business={activeBusiness} />;
}

function BusinessSystemsEditor({ business: activeBusiness }: { business: NonNullable<ReturnType<typeof useApp>['activeBusiness']> }) {
  const { user, refreshOwnedBusinesses } = useApp();
  const { showToast } = useToast();
  const [selection, setSelection] = React.useState<BusinessSystemId[]>(() => normalizeEnabledSystems(activeBusiness?.enabledSystems));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');

  const current = normalizeEnabledSystems(activeBusiness.enabledSystems);
  const changed = current.length !== selection.length || current.some((system) => !selection.includes(system));

  const save = async () => {
    if (!user.id) return;
    setSaving(true); setError('');
    try {
      await updateBusinessSystems(user.id, activeBusiness.businessId, selection);
      await refreshOwnedBusinesses();
      showToast({ variant: 'success', title: 'Sistemas actualizados', description: 'La información existente se conservó. La navegación se actualizará con la nueva selección.' });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudieron guardar los sistemas.'); }
    finally { setSaving(false); }
  };

  return <div className="mx-auto max-w-4xl space-y-6">
    <header><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand"><Settings2 className="h-5 w-5" /></span><div><h1 className="font-display text-2xl font-bold text-ink">Sistemas de mi negocio</h1><p className="text-sm text-ink-muted">{activeBusiness.name}</p></div></div></header>
    {!activeBusiness.enabledSystems && <Alert variant="info" title="Elige los sistemas para este negocio">Este negocio se registró antes de la configuración modular. No se activó ningún sistema automáticamente y sus datos existentes se mantienen.</Alert>}
    <Card padding="lg" className="space-y-5 rounded-2xl">
      <SystemSelectionCards value={selection} onChange={setSelection} />
      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-xs leading-relaxed text-ink-muted">Cambiar la selección no elimina datos. Si un sistema se desactiva, sus registros quedan conservados y dejarán de aparecer en la navegación hasta que lo vuelvas a activar.</p>
        <Button variant="brand" isLoading={saving} disabled={!changed || selection.length === 0} onClick={() => void save()} leftIcon={<Check className="h-4 w-4" />}>Guardar sistemas</Button>
      </div>
      {error && <Alert variant="danger" title="No se guardaron los cambios">{error}</Alert>}
    </Card>
  </div>;
}
