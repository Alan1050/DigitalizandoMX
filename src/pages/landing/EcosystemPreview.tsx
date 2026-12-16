import React from "react";
import {
  Store,
  BookOpen,
  PieChart,
  ShoppingBag,
  Sparkles,
  QrCode,
  ArrowUpRight,
  CheckCircle2,
  X,
  Clock,
} from "lucide-react";
import { cn } from "../../utils/cn";

import LogoMoney from "../../assets/LogoMoney.png";
import LogoAuraFest from "../../assets/LogoPuro.png";

type EcosystemNodeId = "directory" | "guide" | "finance" | "pos" | "ai";
type UpcomingProjectId = "moneystreet" | "aurafest";

interface EcosystemNode {
  id: EcosystemNodeId;
  label: string;
  shortDesc: string;
  metricLabel: string;
  metricValue: string;
  highlight: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface UpcomingProject {
  id: UpcomingProjectId;
  name: string;
  description: string;
  image: string;
  message: string;
}

const NODES: EcosystemNode[] = [
  {
    id: "pos",
    label: "Sistema POS y CoDi",
    shortDesc:
      "Mostrador ágil con catálogo, inventario, QR CoDi y enlace digital.",
    metricLabel: "Canal activo",
    metricValue: "Mostrador + QR CoDi",
    highlight: "Calcula subtotal, IVA (16%) y descuentos sin fricciones.",
    icon: ShoppingBag,
  },
  {
    id: "finance",
    label: "Finanzas",
    shortDesc: "Control claro de ingresos, gastos, flujo mensual y categorías.",
    metricLabel: "Utilidad neta demo",
    metricValue: "$26,380 MXN",
    highlight: "Visualiza entradas, salidas y reportes en un solo panel.",
    icon: PieChart,
  },
  {
    id: "directory",
    label: "Directorio de Negocios",
    shortDesc:
      "Ficha pública con horarios, catálogo, ubicación y contacto directo.",
    metricLabel: "Cobertura",
    metricValue: "32 estados",
    highlight: "Conecta clientes locales con WhatsApp y teléfono directo.",
    icon: Store,
  },
  {
    id: "guide",
    label: "Guía para Emprender",
    shortDesc: "Rutas prácticas sobre formalización, SAT, cobros y operación.",
    metricLabel: "Rutas activas",
    metricValue: "5 checklists",
    highlight: "Acompañamiento paso a paso en lenguaje claro para México.",
    icon: BookOpen,
  },
  {
    id: "ai",
    label: "Asistente IA",
    shortDesc: "Consultor contextual conectado al desempeño de tu negocio.",
    metricLabel: "Contexto",
    metricValue: "Inventario + Caja",
    highlight: "Sugerencias prácticas de operación, margen y surtido.",
    icon: Sparkles,
  },
];

const UPCOMING_PROJECTS: UpcomingProject[] = [
  {
    id: "moneystreet",
    name: "MoneyStreet",
    description: "Finanzas, inversión y emprendimiento.",
    image: LogoMoney,
    message:
      "Próximamente en MoneyStreet te enseñaremos desde lo básico de finanzas hasta cómo formalizar un negocio con nuestra ruta: de emprendimiento a un negocio formal.",
  },
  {
    id: "aurafest",
    name: "AuraFest",
    description:
      "Un espacio para conectar con el mundo de los eventos y las fiestas.",
    image: LogoAuraFest,
    message:
      "Próximamente. Si tienes un servicio que sirva para una fiesta, puedes promocionarte aquí.",
  },
];

export function EcosystemPreview() {
  const [selectedId, setSelectedId] = React.useState<EcosystemNodeId>("pos");
  const [selectedProject, setSelectedProject] =
    React.useState<UpcomingProjectId | null>(null);

  const activeNode = NODES.find((n) => n.id === selectedId) ?? NODES[0];
  const ActiveIcon = activeNode.icon;

  const activeProject = UPCOMING_PROJECTS.find(
    (project) => project.id === selectedProject,
  );

  React.useEffect(() => {
    if (!selectedProject) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedProject(null);
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [selectedProject]);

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
      <div
        className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4"
        role="tablist"
        aria-label="Módulos del ecosistema"
      >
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
                "flex flex-col items-start gap-2 p-2.5 rounded-xl border text-left transition-colors cursor-pointer",
                isSelected
                  ? "bg-primary text-primary-fg border-primary"
                  : "bg-canvas text-ink border-border hover:border-border-strong",
              )}
            >
              <Icon
                className={cn(
                  "w-4 h-4",
                  isSelected ? "text-accent" : "text-brand",
                )}
              />

              <span className="text-xs font-semibold leading-tight">
                {node.label.split(" ")[0]}
                {node.id === "pos" ? " POS" : ""}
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
            <div className="text-[11px] text-ink-muted">
              {activeNode.metricLabel}
            </div>

            <div className="font-display text-sm font-bold text-ink tabular-nums">
              {activeNode.metricValue}
            </div>
          </div>
        </div>

        {/* Visual Mini Mockup */}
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
            {activeNode.id === "pos" ? (
              <>
                <div>
                  <div className="text-xs font-semibold text-ink">
                    Cobro presencial o enlace
                  </div>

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
                  <div className="text-xs font-semibold text-ink">
                    Integrado al panel
                  </div>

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

      {/* Upcoming Projects */}
      <div className="mt-6 pt-5 border-t border-border">
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand">
            Más proyectos del ecosistema
          </p>

          <h3 className="font-display text-lg font-bold text-ink mt-1">
            Un ecosistema que sigue creciendo
          </h3>

          <p className="text-xs text-ink-muted mt-1">
            Nuevas experiencias y oportunidades próximamente.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {UPCOMING_PROJECTS.map((project) => (
            <button
              key={project.id}
              type="button"
              onClick={() => setSelectedProject(project.id)}
              className="group relative flex items-center gap-3 rounded-xl border border-border bg-canvas p-3 text-left transition-all hover:border-brand hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              aria-label={`Conocer ${project.name}. Próximamente.`}
            >
              <div className="w-16 h-16 rounded-lg bg-surface border border-border flex items-center justify-center p-2 shrink-0 overflow-hidden">
                <img
                  src={project.image}
                  alt={`Logo de ${project.name}`}
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="font-display font-bold text-sm text-ink">
                  {project.name}
                </h4>

                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  {project.description}
                </p>

                <span className="inline-flex items-center gap-1 mt-2 text-[10px] font-bold uppercase tracking-wider text-brand">
                  <Clock className="w-3 h-3" />
                  Próximamente
                </span>
              </div>

              <ArrowUpRight className="w-4 h-4 text-ink-subtle group-hover:text-brand transition-colors shrink-0" />
            </button>
          ))}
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

      {/* Upcoming Project Modal */}
      {activeProject && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedProject(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upcoming-project-title"
            className="relative w-full max-w-md rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-2xl animate-in fade-in zoom-in-95 duration-200"
          >
            <button
              type="button"
              onClick={() => setSelectedProject(null)}
              aria-label="Cerrar ventana"
              className="absolute right-4 top-4 rounded-lg p-2 text-ink-muted hover:bg-canvas hover:text-ink transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col items-center text-center">
              <div className="w-28 h-28 rounded-2xl bg-canvas border border-border p-4 flex items-center justify-center">
                <img
                  src={activeProject.image}
                  alt={`Logo de ${activeProject.name}`}
                  className="w-full h-full object-contain"
                />
              </div>

              <span className="inline-flex items-center gap-1.5 mt-5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
                <Clock className="w-3.5 h-3.5" />
                Próximamente
              </span>

              <h3
                id="upcoming-project-title"
                className="font-display text-2xl font-bold text-ink mt-3"
              >
                {activeProject.name}
              </h3>

              <p className="text-sm text-ink-muted leading-relaxed mt-3">
                {activeProject.message}
              </p>

              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="mt-6 w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-fg hover:opacity-90 transition-opacity"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
