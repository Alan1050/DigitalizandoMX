import { Check, ClipboardList, ContactRound, Boxes, Target, CalendarRange, Sparkles } from 'lucide-react';
import { cn } from '../../utils/cn';
import type { BusinessSystemId } from '../../types/systems';
import { normalizeEnabledSystems, toggleBusinessSystem } from '../../services/systems/systemSelection';

const SYSTEMS: { id: BusinessSystemId; title: string; description: string; features: string[]; Icon: typeof ClipboardList }[] = [
  { id: 'pos', title: 'Punto de Venta', description: 'Caja, ventas y control de existencias en un mismo flujo.', features: ['Caja y ventas', 'Productos', 'Inventario incluido'], Icon: ClipboardList },
  { id: 'customerManagement', title: 'Control de clientes', description: 'Organiza contactos, notas y relación con tus compradores.', features: ['Perfiles y contacto', 'Etiquetas y notas', 'Historial vinculado'], Icon: ContactRound },
  { id: 'inventory', title: 'Inventario independiente', description: 'Administra productos y movimientos sin utilizar la caja POS.', features: ['Existencias y mínimos', 'Entradas y ajustes', 'Historial de movimientos'], Icon: Boxes },
  { id: 'crm', title: 'CRM', description: 'Da seguimiento a prospectos, oportunidades y actividades comerciales.', features: ['Prospectos', 'Oportunidades', 'Seguimiento'], Icon: Target },
  { id: 'planning', title: 'Planificaciones', description: 'Organiza proyectos, tareas, fechas y responsables.', features: ['Proyectos y tareas', 'Prioridades y fechas', 'Avance'], Icon: CalendarRange },
];

interface Props { value: BusinessSystemId[]; onChange: (value: BusinessSystemId[]) => void; }

export function SystemSelectionCards({ value, onChange }: Props) {
  const selected = normalizeEnabledSystems(value);
  const toggle = (id: BusinessSystemId) => onChange(toggleBusinessSystem(selected, id));

  return <section aria-labelledby="business-systems-title" className="space-y-4">
    <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
      <div><h3 id="business-systems-title" className="font-display text-lg font-bold text-ink">¿Qué sistemas necesita tu negocio?</h3><p className="text-sm text-ink-muted mt-1">Elige hasta dos. Puedes cambiar la selección después.</p></div>
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand"><Sparkles className="w-3.5 h-3.5" />{selected.length} de 2 seleccionados</span>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {SYSTEMS.map(({ id, title, description, features, Icon }) => {
        const isSelected = selected.includes(id);
        const includedByPos = id === 'inventory' && selected.includes('pos');
        const disabledByLimit = !isSelected && !includedByPos && selected.length >= 2;
        const disabledByPos = id === 'inventory' && selected.includes('pos');
        return <button key={id} type="button" aria-pressed={isSelected || includedByPos} disabled={disabledByLimit || disabledByPos} onClick={() => toggle(id)} className={cn(
          'relative min-w-0 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-55',
          isSelected ? 'border-brand bg-brand-soft/50' : 'border-border bg-surface hover:border-brand/50 hover:bg-surface-subtle'
        )}>
          <span className={cn('absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border', isSelected ? 'border-brand bg-brand text-white' : 'border-border-strong bg-surface')}>
            {isSelected && <Check className="h-3.5 w-3.5" />}
            {includedByPos && <Check className="h-3.5 w-3.5 text-brand" />}
          </span>
          <span className="flex items-start gap-3 pr-5">
            <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', isSelected || includedByPos ? 'bg-brand text-white' : 'bg-surface-subtle text-brand')}><Icon className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block font-semibold text-ink">{title}</span><span className="mt-1 block text-xs leading-relaxed text-ink-muted">{description}</span></span>
          </span>
          <span className="mt-3 flex flex-wrap gap-1.5">{features.map((feature) => <span key={feature} className="rounded-md bg-surface-subtle px-2 py-1 text-[10px] text-ink-muted">{feature}</span>)}</span>
          {includedByPos && <span className="mt-2 block text-xs font-medium text-brand">Incluido con Punto de Venta; no usa otra selección.</span>}
        </button>;
      })}
    </div>
    {selected.length === 0 && <p className="text-xs text-ink-muted">Selecciona al menos un sistema para continuar.</p>}
  </section>;
}
