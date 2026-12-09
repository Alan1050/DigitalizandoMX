import { Link } from 'react-router-dom';
import {
  TrendingUp,
  Wallet,
  AlertTriangle,
  CheckCircle2,
  Store,
  BookOpen,
  PieChart,
  ShoppingBag,
  Sparkles,
  Plus,
  Clock,
  MapPin,
  ArrowUpRight,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { formatMXN } from '../../utils/format';

const DashboardPage = () => {
  const { user, transactions, posProducts, guides, posHistory } = useApp();

  const totalIncome = transactions
    .filter((t) => t.type === 'in')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenses = transactions
    .filter((t) => t.type === 'out')
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);

  const netProfit = totalIncome - totalExpenses;
  const lowStockProducts = posProducts.filter((p) => p.stock <= p.minStock);

  const allChecklistItems = guides.flatMap((g) => g.checklist);
  const completedChecklistItems = allChecklistItems.filter((c) => c.completed).length;
  const guideProgressPct = allChecklistItems.length
    ? Math.round((completedChecklistItems / allChecklistItems.length) * 100)
    : 0;

  const kpis = [
    {
      label: 'Ingresos registrados',
      value: formatMXN(totalIncome),
      sub: `${transactions.filter((t) => t.type === 'in').length} entradas registradas`,
      icon: TrendingUp,
      tone: 'text-brand bg-brand-soft',
    },
    {
      label: 'Balance neto',
      value: formatMXN(netProfit),
      sub: `Gastos: ${formatMXN(totalExpenses)}`,
      icon: Wallet,
      tone: 'text-ink bg-surface-subtle',
    },
    {
      label: 'Alertas de inventario POS',
      value: `${lowStockProducts.length}`,
      sub:
        lowStockProducts.length > 0
          ? `Revisar ${lowStockProducts[0].name}`
          : posProducts.length > 0
          ? 'Existencias en nivel óptimo'
          : 'Sin productos en POS',
      icon: AlertTriangle,
      tone:
        lowStockProducts.length > 0
          ? 'text-accent bg-accent-soft'
          : 'text-brand bg-brand-soft',
    },
    {
      label: 'Progreso en Guía',
      value: `${guideProgressPct}%`,
      sub: `${completedChecklistItems} de ${allChecklistItems.length} tareas completadas`,
      icon: CheckCircle2,
      tone: 'text-brand bg-brand-soft',
    },
  ];

  const quickActions = [
    {
      label: 'Abrir mostrador POS',
      desc: 'Armar orden y QR de Pey',
      to: '/app/pos',
      icon: ShoppingBag,
    },
    {
      label: 'Registrar movimiento',
      desc: 'Ingreso o gasto en caja',
      to: '/app/finance',
      icon: Plus,
    },
    {
      label: 'Explorar directorio',
      desc: 'Ver negocios en México',
      to: '/app/directory',
      icon: Store,
    },
    {
      label: 'Consultar Asistente IA',
      desc: 'Análisis y recomendaciones',
      to: '/app/ai',
      icon: Sparkles,
    },
  ];

  const moduleCards = [
    {
      title: 'Directorio de negocios',
      status: 'Perfil visible',
      detail: 'Conecta con clientes locales mediante ficha pública y contacto directo.',
      to: '/app/directory',
      icon: Store,
    },
    {
      title: 'Guía para emprender',
      status: `${guideProgressPct}% completado`,
      detail: 'Rutas paso a paso sobre formalización, SAT, cobros y operación.',
      to: '/app/guide',
      icon: BookOpen,
    },
    {
      title: 'Finanzas',
      status: `${transactions.length} movimientos`,
      detail: 'Flujo de efectivo, categorías de gasto y reportes en MXN.',
      to: '/app/finance',
      icon: PieChart,
    },
    {
      title: 'Sistema POS',
      status: `${posProducts.length} productos`,
      detail: 'Venta presencial en mostrador con preparación para cobro QR de Pey.',
      to: '/app/pos',
      icon: ShoppingBag,
    },
    {
      title: 'Asistente IA',
      status: 'Modo local',
      detail: 'Historial de conversaciones con contexto de tu negocio.',
      to: '/app/ai',
      icon: Sparkles,
    },
  ];

  const pendingActions = [
    ...(!user.emailVerified && user.email
      ? [
          {
            title: 'Confirmar verificación de correo',
            detail: `Completa la verificación de ${user.email}`,
            to: '/verify-email',
            badge: 'Cuenta',
          },
        ]
      : []),
    ...lowStockProducts.map((p) => ({
      title: `Reabastecer ${p.name}`,
      detail: `Quedan ${p.stock} unidades (mínimo recomendado: ${p.minStock})`,
      to: '/app/pos',
      badge: 'Inventario',
    })),
    ...guides
      .flatMap((g) =>
        g.checklist
          .filter((c) => !c.completed)
          .slice(0, 1)
          .map((c) => ({
            title: c.label,
            detail: `Checklist de ${g.category}`,
            to: '/app/guide',
            badge: 'Guía',
          }))
      )
      .slice(0, 2),
  ];

  return (
    <div className="space-y-6">
      {/* Greeting & Primary CTA */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            {user.firstName ? `Hola, ${user.firstName}` : 'Bienvenido a DigitalizandoMX'}
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {user.businessName ? (
              <>
                Centro de operaciones de <strong className="text-ink">{user.businessName}</strong>.
              </>
            ) : (
              'Configura los datos de tu negocio en Configuración o registra tu establecimiento en el Directorio.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/app/finance">
            <Button variant="outline" size="md">
              Ver finanzas
            </Button>
          </Link>
          <Link to="/app/pos">
            <Button variant="brand" size="md" leftIcon={<ShoppingBag className="w-4 h-4" />}>
              Ir al Punto de venta
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} padding="md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-ink-muted">{kpi.label}</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {kpi.value}
                  </p>
                </div>
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${kpi.tone}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <p className="text-xs text-ink-muted mt-3 truncate">{kpi.sub}</p>
            </Card>
          );
        })}
      </div>

      {/* Quick Actions */}
      <section aria-label="Accesos rápidos">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                to={action.to}
                className="flex items-center gap-3.5 p-4 rounded-xl bg-surface border border-border hover:border-brand transition-colors group"
              >
                <div className="w-10 h-10 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-ink group-hover:text-brand transition-colors truncate">
                    {action.label}
                  </div>
                  <div className="text-xs text-ink-muted truncate">{action.desc}</div>
                </div>
                <ArrowUpRight className="w-4 h-4 text-ink-subtle group-hover:text-brand shrink-0" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Main Two-Column Operational Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left 8 cols: Recent Activity + Modules */}
        <div className="lg:col-span-8 space-y-6">
          {/* Recent Activity */}
          <Card padding="none">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Actividad reciente
                </h2>
                <p className="text-xs text-ink-muted">
                  Últimos movimientos financieros y borradores de venta POS
                </p>
              </div>
              <Link
                to="/app/finance"
                className="text-xs font-semibold text-brand hover:underline"
              >
                Ver historial
              </Link>
            </div>
            <div className="divide-y divide-border">
              {transactions.length === 0 && posHistory.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Clock className="w-5 h-5" />}
                    title="Aún no hay actividad registrada"
                    description="Tus movimientos financieros y cobros de mostrador aparecerán aquí conforme operes tu negocio."
                  />
                </div>
              ) : (
                <>
                  {transactions.slice(0, 4).map((tx) => (
                    <div
                      key={tx.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-canvas/60 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-surface-subtle text-ink-muted flex items-center justify-center shrink-0">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-ink truncate">
                            {tx.title}
                          </div>
                          <div className="text-xs text-ink-muted truncate">
                            {tx.displayDate} · {tx.category} · {tx.paymentMethod}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`text-sm font-semibold tabular-nums shrink-0 ${
                          tx.type === 'in' ? 'text-success' : 'text-ink'
                        }`}
                      >
                        {tx.type === 'in' ? '+' : ''}
                        {formatMXN(tx.amount)}
                      </div>
                    </div>
                  ))}
                  {posHistory.slice(0, 1).map((sale) => (
                    <div
                      key={sale.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 bg-canvas/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
                          <ShoppingBag className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-ink truncate">
                            Orden {sale.folio} ({sale.itemsCount} artículos)
                          </div>
                          <div className="text-xs text-ink-muted truncate">
                            {sale.createdAt} · {sale.statusLabel}
                          </div>
                        </div>
                      </div>
                      <div className="text-sm font-semibold text-ink tabular-nums shrink-0">
                        {formatMXN(sale.total)}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </Card>

          {/* Module Cards */}
          <div>
            <h2 className="font-display text-base font-bold text-ink mb-3">
              Módulos del ecosistema
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {moduleCards.map((mod) => {
                const Icon = mod.icon;
                return (
                  <Link
                    key={mod.title}
                    to={mod.to}
                    className="bg-surface rounded-xl border border-border p-4 hover:border-brand transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-9 h-9 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <Badge variant="neutral">{mod.status}</Badge>
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-ink">
                        {mod.title}
                      </h3>
                      <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                        {mod.detail}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 cols: Pending Actions + Business Info */}
        <div className="lg:col-span-4 space-y-6">
          {/* Pending Actions */}
          <Card padding="md">
            <CardHeader>
              <div>
                <CardTitle>Acciones pendientes</CardTitle>
                <p className="text-xs text-ink-muted mt-0.5">
                  Prioridades detectadas en tu espacio
                </p>
              </div>
              <Badge variant="accent">{pendingActions.length}</Badge>
            </CardHeader>

            {pendingActions.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No tienes acciones urgentes pendientes en este momento.
              </p>
            ) : (
              <div className="space-y-2.5">
                {pendingActions.map((item, idx) => (
                  <Link
                    key={`${item.title}-${idx}`}
                    to={item.to}
                    className="block rounded-lg border border-border bg-canvas p-3 hover:border-brand transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <Badge variant={item.badge === 'Inventario' ? 'warning' : 'neutral'}>
                        {item.badge}
                      </Badge>
                      <ArrowUpRight className="w-3.5 h-3.5 text-ink-subtle" />
                    </div>
                    <div className="text-xs font-semibold text-ink">{item.title}</div>
                    <div className="text-xs text-ink-muted mt-0.5">{item.detail}</div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {/* Business Summary Card */}
          <Card padding="md">
            <CardHeader>
              <div>
                <CardTitle>Información del negocio</CardTitle>
                <p className="text-xs text-ink-muted mt-0.5">
                  Perfil operativo vigente
                </p>
              </div>
              <Link
                to="/app/settings"
                className="text-xs font-semibold text-brand hover:underline"
              >
                Editar
              </Link>
            </CardHeader>

            <dl className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-border">
                <dt className="text-ink-muted">Nombre comercial</dt>
                <dd className="font-semibold text-ink text-right">
                  {user.businessName || 'Sin configurar'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-border">
                <dt className="text-ink-muted">Giro</dt>
                <dd className="font-medium text-ink text-right">
                  {user.businessCategory || 'Sin configurar'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-border">
                <dt className="text-ink-muted">Ubicación</dt>
                <dd className="font-medium text-ink inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-brand" />
                  {user.city || 'Sin configurar'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-1.5">
                <dt className="text-ink-muted">Moneda e IVA</dt>
                <dd className="font-mono font-medium text-ink">MXN · IVA 16%</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
