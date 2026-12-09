import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  ArrowLeft,
  Download,
  Star,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  useToast,
} from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import type { GuideResource } from '../../../types';

const GUIDE_CATEGORIES = [
  'Todas',
  'Formalización',
  'Finanzas y SAT',
  'Operación',
  'Ventas Digitales',
  'Marketing Local',
] as const;

const GuidePage = () => {
  const { guides, toggleChecklistItem } = useApp();
  const { showToast } = useToast();

  const [selectedCategory, setSelectedCategory] = React.useState<string>('Todas');
  const [activeGuideId, setActiveGuideId] = React.useState<string | null>(null);

  const activeGuide: GuideResource | undefined = guides.find(
    (g) => g.id === activeGuideId
  );

  const allChecklist = guides.flatMap((g) => g.checklist);
  const completedCount = allChecklist.filter((c) => c.completed).length;
  const globalProgress = allChecklist.length
    ? Math.round((completedCount / allChecklist.length) * 100)
    : 0;

  const filteredGuides = React.useMemo(() => {
    if (selectedCategory === 'Todas') return guides;
    return guides.filter((g) => g.category === selectedCategory);
  }, [guides, selectedCategory]);

  const recommendedGuides = guides.filter((g) => g.recommended);

  const handleDownloadSummary = (guide: GuideResource) => {
    const lines = [
      `DIGITALIZANDOMX — ${guide.title}`,
      `Categoría: ${guide.category} | Nivel: ${guide.level}`,
      '',
      guide.summary,
      '',
      'PASOS RECOMENDADOS:',
      ...guide.steps.map((s, idx) => `${idx + 1}. ${s.title}\n   ${s.detail}`),
      '',
      'CHECKLIST:',
      ...guide.checklist.map(
        (c) => `[${c.completed ? 'x' : ' '}] ${c.label}`
      ),
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${guide.id}-resumen.txt`;
    a.click();
    URL.revokeObjectURL(url);

    showToast({
      variant: 'success',
      title: 'Resumen descargado',
      description: `Se generó la guía práctica "${guide.title}" en formato de texto.`,
    });
  };

  if (activeGuide) {
    const doneInGuide = activeGuide.checklist.filter((c) => c.completed).length;
    const guidePct = activeGuide.checklist.length
      ? Math.round((doneInGuide / activeGuide.checklist.length) * 100)
      : 0;

    return (
      <div className="space-y-6 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft className="w-4 h-4" />}
            onClick={() => setActiveGuideId(null)}
          >
            Volver a todas las guías
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={() => handleDownloadSummary(activeGuide)}
          >
            Descargar resumen (.txt)
          </Button>
        </div>

        <Card padding="lg">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Badge variant="brand">{activeGuide.category}</Badge>
            <Badge variant="neutral">{activeGuide.format}</Badge>
            <Badge variant="neutral">{activeGuide.level}</Badge>
            <span className="inline-flex items-center gap-1 text-xs text-ink-muted ml-1">
              <Clock className="w-3.5 h-3.5" />
              {activeGuide.duration}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            {activeGuide.title}
          </h1>
          <p className="text-sm sm:text-base text-ink-muted mt-2 leading-relaxed">
            {activeGuide.summary}
          </p>
        </Card>

        {/* Step-by-step instructions */}
        <Card padding="lg">
          <h2 className="font-display text-lg font-bold text-ink mb-4">
            Desarrollo paso a paso
          </h2>
          <ol className="space-y-4">
            {activeGuide.steps.map((step, index) => (
              <li
                key={step.title}
                className="flex gap-4 p-4 rounded-xl bg-canvas border border-border"
              >
                <span className="font-mono text-sm font-bold text-brand shrink-0">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-ink">
                    {step.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-ink-muted mt-1 leading-relaxed">
                    {step.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        {/* Interactive Checklist */}
        <Card padding="lg">
          <CardHeader>
            <div>
              <CardTitle>Checklist de avance</CardTitle>
              <p className="text-xs text-ink-muted mt-0.5">
                Marca las tareas conforme las completes para actualizar tu progreso general.
              </p>
            </div>
            <Badge variant={guidePct === 100 ? 'success' : 'brand'}>
              {doneInGuide} / {activeGuide.checklist.length} ({guidePct}%)
            </Badge>
          </CardHeader>

          <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden mb-4">
            <div
              className="h-full bg-brand transition-all"
              style={{ width: `${guidePct}%` }}
            />
          </div>

          <div className="space-y-2">
            {activeGuide.checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleChecklistItem(activeGuide.id, item.id)}
                className="w-full flex items-center gap-3 p-3 rounded-lg border border-border bg-canvas hover:border-brand text-left transition-colors cursor-pointer"
              >
                {item.completed ? (
                  <CheckCircle2 className="w-5 h-5 text-brand shrink-0" />
                ) : (
                  <Circle className="w-5 h-5 text-ink-subtle shrink-0" />
                )}
                <span
                  className={`text-sm ${
                    item.completed ? 'line-through text-ink-muted' : 'text-ink font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Progress Banner */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-rail text-rail-fg border border-rail-border rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-rail-fg/90 bg-white/10 px-3 py-1 rounded-md mb-4">
              <BookOpen className="w-3.5 h-3.5 text-cyan" />
              Centro de conocimiento empresarial
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold">
              Guía para emprender y formalizar en México
            </h1>
            <p className="text-sm sm:text-base text-rail-muted mt-2 max-w-2xl leading-relaxed">
              Artículos claros, rutas paso a paso y checklists prácticos para poner en marcha y ordenar tu negocio sin tecnicismos innecesarios.
            </p>
          </div>
        </div>

        <Card padding="lg" className="lg:col-span-4 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-ink-muted">Tu progreso de aprendizaje</p>
            <div className="flex items-baseline justify-between mt-2">
              <span className="font-display text-3xl font-bold text-ink tabular-nums">
                {globalProgress}%
              </span>
              <span className="text-xs text-ink-muted tabular-nums">
                {completedCount} de {allChecklist.length} tareas
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-surface-subtle overflow-hidden mt-3">
              <div
                className="h-full bg-brand transition-all"
                style={{ width: `${globalProgress}%` }}
              />
            </div>
          </div>
          <p className="text-xs text-ink-muted mt-4 leading-relaxed">
            Abre cualquier guía para marcar pendientes en su checklist interactivo.
          </p>
        </Card>
      </div>

      {/* Recommended Strip */}
      <section aria-label="Contenido recomendado">
        <div className="flex items-center gap-2 mb-3">
          <Star className="w-4 h-4 text-accent fill-accent" />
          <h2 className="font-display text-base font-bold text-ink">
            Recomendado para tu etapa
          </h2>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          {recommendedGuides.map((guide) => {
            const done = guide.checklist.filter((c) => c.completed).length;
            return (
              <button
                key={guide.id}
                type="button"
                onClick={() => setActiveGuideId(guide.id)}
                className="text-left bg-surface rounded-xl border border-border p-4 hover:border-brand transition-colors cursor-pointer flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Badge variant="brand">{guide.category}</Badge>
                    <span className="text-xs text-ink-muted">{guide.duration}</span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-ink">
                    {guide.title}
                  </h3>
                </div>
                <div className="flex items-center justify-between text-xs text-ink-muted pt-2 border-t border-border">
                  <span>{guide.format}</span>
                  <span className="tabular-nums font-medium text-ink">
                    {done}/{guide.checklist.length} checklist
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Categories & Full Library */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-ink">
            Biblioteca de guías y recursos
          </h2>
          <div className="flex flex-wrap gap-2">
            {GUIDE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-primary text-primary-fg border-primary'
                    : 'bg-surface text-ink-muted border-border hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filteredGuides.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="w-5 h-5" />}
            title="Sin recursos en esta categoría"
            description="Selecciona otra categoría para explorar todas las guías."
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredGuides.map((guide) => {
              const done = guide.checklist.filter((c) => c.completed).length;
              const pct = guide.checklist.length
                ? Math.round((done / guide.checklist.length) * 100)
                : 0;
              return (
                <Card
                  key={guide.id}
                  padding="md"
                  className="flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{guide.category}</Badge>
                        <Badge variant="info">{guide.format}</Badge>
                      </div>
                      <span className="text-xs text-ink-muted">{guide.duration}</span>
                    </div>

                    <h3 className="font-display text-base font-bold text-ink">
                      {guide.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-ink-muted mt-1.5 leading-relaxed">
                      {guide.summary}
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-border">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-muted">
                        Checklist ({done}/{guide.checklist.length})
                      </span>
                      <span className="font-semibold text-ink tabular-nums">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full bg-brand transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-ink-muted">
                        Nivel: <strong className="text-ink">{guide.level}</strong>
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setActiveGuideId(guide.id)}
                      >
                        Abrir guía
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default GuidePage;
