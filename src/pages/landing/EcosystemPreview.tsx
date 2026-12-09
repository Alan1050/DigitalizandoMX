import React from 'react';
import {
  Store,
  BookOpen,
  PieChart,
  ShoppingBag,
  Sparkles,
  QrCode,
  ArrowUpRight,
  CheckCircle2,
} from 'lucide-react';
import { cn } from '../../utils/cn';

type EcosystemNodeId = 'directory' | 'guide' | 'finance' | 'pos' | 'ai';

interface EcosystemNode {
  id: EcosystemNodeId;
  label: string;
  shortDesc: string;
  metricLabel: string;
  metricValue: string;
  highlight: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NODES: EcosystemNode[] = [
  {
    id: 'pos',
    label: 'Sistema POS y CoDi',
    shortDesc: 'Mostrador ágil con catálogo, inventario, QR CoDi y enlace digital.',
    metricLabel: 'Canal activo',
    metricValue: 'Mostrador + QR CoDi',
    highlight: 'Calcula subtotal, IVA (16%) y descuentos sin fricciones.',
    icon: ShoppingBag,
  },
  {
    id: 'finance',
    label: 'Finanzas',
    shortDesc: 'Control claro de ingresos, gastos, flujo mensual y categorías.',
    metricLabel: 'Utilidad neta demo',
    metricValue: '$26,380 MXN',
    highlight: 'Visualiza entradas, salidas y reportes en un solo panel.',
    icon: PieChart,
  },
  {
    id: 'directory',
    label: 'Directorio de Negocios',
    shortDesc: 'Ficha pública con horarios, catálogo, ubicación y contacto directo.',
    metricLabel: 'Cobertura',
    metricValue: '32 estados',
    highlight: 'Conecta clientes locales con WhatsApp y teléfono directo.',
    icon: Store,
  },
  {
    id: 'guide',
    label: 'Guía para Emprender',
    shortDesc: 'Rutas prácticas sobre formalización, SAT, cobros y operación.',
    metricLabel: 'Rutas activas',
    metricValue: '5 checklists',
    highlight: 'Acompañamiento paso a paso en lenguaje claro para México.',
    icon: BookOpen,
  },
  {
    id: 'ai',
    label: 'Asistente IA',
    shortDesc: 'Consultor contextual conectado al desempeño de tu negocio.',
    metricLabel: 'Contexto',
    metricValue: 'Inventario + Caja',
    highlight: 'Sugerencias prácticas de operación, margen y surtido.',
    icon: Sparkles,
  },
];

export function EcosystemPreview() {
  const [selectedId, setSelectedId] = React.useState<EcosystemNodeId>('pos');
  const activeNode = NODES.find((n) => n.id === selectedId) ?? NODES[0];
  const ActiveIcon = activeNode.icon;

  return (
    <div className="bg-surface border border-border rounded-2xl p-4 sm:p-6 shadow-sm">
      {/* Top Window Bar */}
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-border">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            Mapa interactivo del ecosistema
          </p>
          <p className="font-display text-sm font-bold text-ink">
            5 herramientas conectadas en una cuenta
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-soft text-brand text-xs font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-brand" />
          Vista previa
        </span>
      </div>

      {/* Node Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4" role="tablist" aria-label="Módulos del ecosistema">
        {NODES.map((node) => {
          const Icon = node.icon;
          const isSelected = node.id === selectedId;
          return (
            <button
              key={node.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedId(node.id)}
              className={cn(
                'flex flex-col items-start gap-2 p-2.5 rounded-xl border text-left transition-colors cursor-pointer',
                isSelected
                  ? 'bg-primary text-primary-fg border-primary'
                  : 'bg-canvas text-ink border-border hover:border-border-strong'
              )}
            >
              <Icon
                className={cn(
                  'w-4 h-4',
                  isSelected ? 'text-accent' : 'text-brand'
                )}
              />
              <span className="text-xs font-semibold leading-tight">
                {node.label.split(' ')[0]}
                {node.id === 'pos' ? ' POS' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive Center Panel */}
      <div className="mt-4 rounded-xl border border-border bg-canvas p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <ActiveIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-ink">
                {activeNode.label}
              </h3>
              <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
                {activeNode.shortDesc}
              </p>
            </div>
          </div>
          <div className="hidden sm:block text-right shrink-0">
            <div className="text-[11px] text-ink-muted">{activeNode.metricLabel}</div>
            <div className="font-display text-sm font-bold text-ink tabular-nums">
              {activeNode.metricValue}
            </div>
          </div>
        </div>

        {/* Visual Mini Mockup specific to selected module */}
        <div className="mt-4 pt-4 border-t border-border grid sm:grid-cols-2 gap-3">
          <div className="rounded-lg bg-surface border border-border p-3">
            <div className="flex items-center justify-between text-xs text-ink-muted mb-2">
              <span>Flujo en operación</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-brand" />
            </div>
            <p className="text-xs font-medium text-ink leading-relaxed">
              {activeNode.highlight}
            </p>
          </div>

          <div className="rounded-lg bg-surface border border-border p-3 flex items-center justify-between gap-3">
            {activeNode.id === 'pos' ? (
              <>
                <div>
                  <div className="text-xs font-semibold text-ink">Cobro presencial o enlace</div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    QR CoDi listo en mostrador
                  </div>
                </div>
                <div className="w-10 h-10 rounded-lg bg-surface-subtle border border-border flex items-center justify-center text-ink shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-xs font-semibold text-ink">Integrado al panel</div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    Datos sincronizados entre módulos
                  </div>
                </div>
                <CheckCircle2 className="w-5 h-5 text-brand shrink-0" />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Ecosystem flow connectors */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-brand" />
          Ventas del POS alimentan Finanzas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-accent" />
          Asistente IA consulta tu operación
        </span>
      </div>
    </div>
  );
}
