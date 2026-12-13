import { Link } from 'react-router-dom';
import { Boxes, Settings2 } from 'lucide-react';
import { Button, Card } from '../ui';
import { useApp } from '../../store/AppContext';
import { businessHasSystem } from '../../services/systems/systemSelection';
import type { BusinessSystemId } from '../../types/systems';

export function RequireBusinessSystem({ system, children }: { system: BusinessSystemId; children: ReactNode }) {
  const { activeBusiness } = useApp();
  if (activeBusiness && businessHasSystem(activeBusiness.enabledSystems, system)) return children;
  return <Card padding="lg" className="mx-auto max-w-xl my-10 text-center">
    <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-brand-soft text-brand"><Boxes className="h-6 w-6" /></div>
    <h1 className="font-display text-xl font-bold text-ink">Sistema no habilitado</h1>
    <p className="mt-2 text-sm leading-relaxed text-ink-muted">Este negocio no tiene activo el sistema solicitado. Puedes revisar o cambiar sus sistemas sin perder información guardada.</p>
    <Link to="/app/systems" className="mt-5 inline-flex"><Button variant="brand" rightIcon={<Settings2 className="h-4 w-4" />}>Sistemas de mi negocio</Button></Link>
  </Card>;
}
import type { ReactNode } from 'react';
