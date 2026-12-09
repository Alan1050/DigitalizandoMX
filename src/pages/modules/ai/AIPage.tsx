import React from 'react';
import {
  Send,
  Sparkles,
  Plus,
  MessageSquare,
  Loader2,
  PanelRightOpen,
  PanelRightClose,
  User,
  Bot,
} from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState } from '../../../components/ui';
import { useApp } from '../../../store/AppContext';
import type { AIConversation, AIMessage } from '../../../types';
import { formatMXN } from '../../../utils/format';

const QUICK_ACTIONS = [
  '¿Cómo subir mi ticket promedio en mostrador?',
  'Revisa mis productos con stock bajo',
  'Propuesta para reducir gastos fijos este mes',
  '¿Cómo aprovechar mejor los cobros QR y enlaces con Pey?',
];

let localIdSeq = 1;
function nextLocalId(prefix: string): string {
  localIdSeq += 1;
  return `${prefix}-${localIdSeq}`;
}

function getTimeLabel(): string {
  return new Date().toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

const AIPage = () => {
  const {
    user,
    transactions,
    posProducts,
    guides,
    aiConversations,
    setAIConversations,
  } = useApp();

  const [activeConvId, setActiveConvId] = React.useState<string>(
    aiConversations[0]?.id ?? ''
  );
  const [input, setInput] = React.useState('');
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [showContextPanel, setShowContextPanel] = React.useState(true);
  const [showMobileHistory, setShowMobileHistory] = React.useState(false);

  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  const activeConversation =
    aiConversations.find((c) => c.id === activeConvId) ?? aiConversations[0];

  const totalIncome = transactions
    .filter((t) => t.type === 'in')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpenses = transactions
    .filter((t) => t.type === 'out')
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);
  const lowStock = posProducts.filter((p) => p.stock <= p.minStock);
  const allChecklist = guides.flatMap((g) => g.checklist);
  const completedChecklist = allChecklist.filter((c) => c.completed).length;

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, isGenerating]);

  const businessLabel = user.businessName.trim() || 'tu negocio';
  const cityLabel = user.city.trim() || 'México';

  const buildLocalContextualReply = (prompt: string): string => {
    const q = prompt.toLowerCase();
    if (q.includes('stock') || q.includes('inventario')) {
      if (posProducts.length === 0) {
        return `Aún no has registrado productos en el inventario POS de ${businessLabel}. Agrega tu catálogo desde el módulo Punto de venta para recibir alertas de existencias bajas.`;
      }
      if (lowStock.length === 0) {
        return `Revisé el catálogo de ${businessLabel} (${posProducts.length} productos): actualmente todos superan su inventario mínimo configurado.`;
      }
      const list = lowStock
        .map((p) => `${p.name} (${p.stock} disp. / mín. ${p.minStock})`)
        .join(', ');
      return `En el inventario de ${businessLabel} hay ${lowStock.length} producto(s) en o por debajo de su stock mínimo: ${list}. Conviene programar reposición en el módulo POS.`;
    }
    if (q.includes('gasto') || q.includes('finanza') || q.includes('flujo')) {
      if (transactions.length === 0) {
        return `Todavía no hay movimientos financieros registrados para ${businessLabel}. Registra tus ingresos y gastos en Finanzas para analizar tu flujo neto y estructura de costos.`;
      }
      return `Con base en tus registros actuales, ${businessLabel} suma ingresos por ${formatMXN(
        totalIncome
      )} y egresos por ${formatMXN(
        totalExpenses
      )} (balance neto de ${formatMXN(
        totalIncome - totalExpenses
      )}). Puedes revisar el desglose por categoría en Finanzas o exportar el CSV.`;
    }
    if (q.includes('pey') || q.includes('codi') || q.includes('cobro')) {
      return `DigitalizandoMX separa automáticamente los canales de cobro con Pey: las compras desde el Directorio web o carrito generan un enlace de pago Pey, mientras que las ventas presenciales en mostrador desde POS utilizan QR de Pey. Una vez habilitada la integración oficial de Pey, ambos flujos actualizarán su confirmación directamente desde el servidor.`;
    }
    return `Orientación local para ${businessLabel} (${cityLabel}): mantén tu catálogo en el Sistema POS actualizado con existencias reales, registra tus movimientos diarios en Finanzas y completa tu ficha pública en el Directorio para habilitar compras en línea cuando el proveedor de pagos esté conectado.`;
  };

  const handleSend = (customPrompt?: string) => {
    const text = (customPrompt ?? input).trim();
    if (!text || isGenerating) return;

    const nowLabel = getTimeLabel();

    const userMsg: AIMessage = {
      id: nextLocalId('msg'),
      role: 'user',
      text,
      timestamp: nowLabel,
    };

    const newTitle = text.slice(0, 42) + (text.length > 42 ? '...' : '');
    const targetConvId = activeConversation?.id ?? nextLocalId('conv');

    if (!activeConversation) {
      const createdConv: AIConversation = {
        id: targetConvId,
        title: newTitle,
        updatedAt: `Hoy, ${nowLabel}`,
        category: 'General',
        messages: [userMsg],
      };
      setAIConversations((prev) => [createdConv, ...prev]);
      setActiveConvId(targetConvId);
    } else {
      setAIConversations((prev) =>
        prev.map((conv) =>
          conv.id === targetConvId
            ? {
                ...conv,
                title: conv.messages.length <= 1 ? newTitle : conv.title,
                updatedAt: `Hoy, ${nowLabel}`,
                messages: [...conv.messages, userMsg],
              }
            : conv
        )
      );
    }

    if (!customPrompt) setInput('');
    setIsGenerating(true);

    window.setTimeout(() => {
      const reply: AIMessage = {
        id: nextLocalId('msg'),
        role: 'assistant',
        text: buildLocalContextualReply(text),
        timestamp: nowLabel,
        suggestions: QUICK_ACTIONS.filter((s) => s !== text).slice(0, 2),
      };

      setAIConversations((prev) =>
        prev.map((conv) =>
          conv.id === targetConvId
            ? { ...conv, messages: [...conv.messages, reply] }
            : conv
        )
      );
      setIsGenerating(false);
    }, 650);
  };

  const handleNewConversation = () => {
    const newConv: AIConversation = {
      id: nextLocalId('conv'),
      title: 'Nueva consulta empresarial',
      updatedAt: 'Ahora',
      category: 'General',
      messages: [
        {
          id: nextLocalId('msg-init'),
          role: 'assistant',
          timestamp: 'Ahora',
          text: `Conversación iniciada para ${businessLabel}. Pregúntame sobre tu inventario POS, flujo financiero, cobros con Pey o próximos pasos de tu guía.`,
          suggestions: QUICK_ACTIONS.slice(0, 3),
        },
      ],
    };
    setAIConversations((prev) => [newConv, ...prev]);
    setActiveConvId(newConv.id);
    setShowMobileHistory(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              Asistente IA empresarial
            </h1>
            <Badge variant="neutral">Asistente local sin API externa</Badge>
          </div>
          <p className="text-sm text-ink-muted mt-1">
            Consultor conectado al contexto operativo de {businessLabel}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="lg:hidden"
            onClick={() => setShowMobileHistory((prev) => !prev)}
          >
            Historial ({aiConversations.length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={
              showContextPanel ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )
            }
            onClick={() => setShowContextPanel((prev) => !prev)}
            className="hidden xl:inline-flex"
          >
            {showContextPanel ? 'Ocultar contexto' : 'Ver contexto'}
          </Button>
        </div>
      </div>

      <Alert variant="info">
        Este módulo consulta únicamente los datos reales registrados en tu sesión actual. Todavía no hay un modelo de IA externo conectado en el navegador ni llaves privadas expuestas.
      </Alert>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch min-h-[560px] lg:h-[calc(100vh-16rem)]">
        {/* Conversation History Sidebar */}
        <Card
          padding="none"
          className={`lg:col-span-3 flex flex-col overflow-hidden ${
            showMobileHistory ? 'block' : 'hidden lg:flex'
          }`}
        >
          <div className="p-3.5 border-b border-border flex items-center justify-between gap-2">
            <span className="font-display text-sm font-bold text-ink">
              Conversaciones
            </span>
            <Button
              variant="brand"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={handleNewConversation}
            >
              Nueva
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {aiConversations.length === 0 ? (
              <div className="p-4 text-center text-xs text-ink-muted">
                Sin conversaciones previas. Inicia una nueva consulta para recibir ayuda contextual.
              </div>
            ) : (
              aiConversations.map((conv) => {
                const active = conv.id === activeConversation?.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setShowMobileHistory(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-brand-soft border-brand/25 text-ink'
                        : 'bg-transparent border-transparent hover:bg-surface-subtle text-ink-muted'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <MessageSquare className="w-4 h-4 shrink-0 mt-0.5 text-brand" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-ink truncate">
                          {conv.title}
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          {conv.updatedAt}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Main Chat Workspace */}
        <Card
          padding="none"
          className={`${
            showContextPanel ? 'lg:col-span-9 xl:col-span-6' : 'lg:col-span-9'
          } flex flex-col overflow-hidden min-h-[480px]`}
        >
          {/* Chat Header */}
          <div className="px-5 py-3.5 border-b border-rail-border bg-rail text-rail-fg flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-brand-solid text-brand-fg flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold truncate">
                  {activeConversation?.title || 'Asistente DigitalizandoMX'}
                </div>
                <div className="text-[11px] text-rail-muted">
                  Contexto activo: {businessLabel}
                </div>
              </div>
            </div>
            <Badge variant="neutral" className="bg-white/10 text-rail-fg border-rail-border shrink-0">
              Entorno local
            </Badge>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-canvas/40">
            {!activeConversation ? (
              <div className="h-full flex items-center justify-center py-8">
                <EmptyState
                  icon={<Sparkles className="w-5 h-5" />}
                  title="Inicia una conversación con el Asistente"
                  description="Elige una acción rápida, escribe tu consulta abajo o inicia un nuevo hilo contextualizado a tus datos."
                  action={
                    <Button
                      variant="brand"
                      size="sm"
                      leftIcon={<Plus className="w-4 h-4" />}
                      onClick={handleNewConversation}
                    >
                      Iniciar conversación
                    </Button>
                  }
                />
              </div>
            ) : (
              activeConversation.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${
                    msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      msg.role === 'user'
                        ? 'bg-primary text-primary-fg'
                        : 'bg-brand-soft text-brand'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <User className="w-4 h-4" />
                    ) : (
                      <Bot className="w-4 h-4" />
                    )}
                  </div>

                  <div
                    className={`max-w-[85%] sm:max-w-[78%] space-y-2 ${
                      msg.role === 'user' ? 'items-end flex flex-col' : ''
                    }`}
                  >
                    <div
                      className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-primary text-primary-fg'
                          : 'bg-surface border border-border text-ink'
                      }`}
                    >
                      {msg.text}
                    </div>
                    <span className="text-[11px] text-ink-subtle px-1">
                      {msg.timestamp}
                    </span>

                    {msg.suggestions && msg.suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.suggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => handleSend(suggestion)}
                            className="text-xs px-3 py-1.5 rounded-lg bg-surface border border-border text-ink hover:border-brand hover:text-brand transition-colors cursor-pointer"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {isGenerating && (
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-brand-soft text-brand flex items-center justify-center">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
                <div className="rounded-xl px-4 py-2.5 bg-surface border border-border text-xs text-ink-muted">
                  Generando orientación con el contexto de tu negocio...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Actions Bar */}
          <div className="px-4 py-2.5 border-t border-border bg-surface flex items-center gap-2 overflow-x-auto shrink-0">
            <span className="text-[11px] font-medium text-ink-muted shrink-0">
              Acciones rápidas:
            </span>
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action}
                type="button"
                onClick={() => handleSend(action)}
                className="text-xs px-2.5 py-1 rounded-md bg-canvas border border-border text-ink-muted hover:text-ink hover:border-brand whitespace-nowrap cursor-pointer"
              >
                {action}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3.5 border-t border-border bg-surface flex items-center gap-2.5 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe una consulta sobre finanzas, inventario o ventas..."
              aria-label="Consulta para el asistente IA"
              className="flex-1 h-10 px-3.5 rounded-lg border border-border-strong bg-canvas text-sm text-ink placeholder:text-ink-subtle focus:bg-surface focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
            <Button
              type="submit"
              variant="brand"
              size="md"
              disabled={!input.trim() || isGenerating}
              leftIcon={<Send className="w-4 h-4" />}
            >
              Enviar
            </Button>
          </form>
        </Card>

        {/* Business Context Panel */}
        {showContextPanel && (
          <Card
            padding="md"
            className="lg:col-span-12 xl:col-span-3 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-sm font-bold text-ink">
                  Contexto empresarial activo
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Datos de sesión que el asistente toma como referencia
                </p>
              </div>

              <dl className="space-y-2.5 text-xs">
                <div className="p-3 rounded-lg bg-canvas border border-border">
                  <dt className="text-ink-muted">Negocio y ciudad</dt>
                  <dd className="font-semibold text-ink mt-0.5">
                    {user.businessName || 'Sin configurar'} · {user.city || 'Sin ubicación'}
                  </dd>
                </div>

                <div className="p-3 rounded-lg bg-canvas border border-border">
                  <dt className="text-ink-muted">Flujo financiero</dt>
                  <dd className="font-semibold text-ink mt-0.5 tabular-nums">
                    Ingresos {formatMXN(totalIncome)} · Gastos {formatMXN(totalExpenses)}
                  </dd>
                </div>

                <div className="p-3 rounded-lg bg-canvas border border-border">
                  <dt className="text-ink-muted">Inventario en POS</dt>
                  <dd className="font-semibold text-ink mt-0.5">
                    {posProducts.length} productos ·{' '}
                    <span className={lowStock.length > 0 ? 'text-accent' : 'text-brand'}>
                      {lowStock.length} en stock bajo
                    </span>
                  </dd>
                </div>

                <div className="p-3 rounded-lg bg-canvas border border-border">
                  <dt className="text-ink-muted">Guía para emprender</dt>
                  <dd className="font-semibold text-ink mt-0.5 tabular-nums">
                    {completedChecklist} de {allChecklist.length} checklists completados
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-border bg-surface-subtle p-3 text-[11px] text-ink-muted leading-relaxed">
              Preparado para conectar un endpoint de IA en servidor cuando exista backend configurado.
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};

export default AIPage;
