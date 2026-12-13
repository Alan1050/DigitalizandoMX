import { Link } from 'react-router-dom';
import { Boxes, CalendarRange, ContactRound, Settings2, ShoppingBag, Target } from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState } from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { businessHasSystem } from '../../services/systems/systemSelection';

const MODULES = [
  { id: 'pos' as const, title: 'Punto de Venta', text: 'Caja, ventas e inventario integrado.', to: '/app/pos', icon: ShoppingBag },
  { id: 'customerManagement' as const, title: 'Clientes', text: 'Contactos y notas del negocio.', to: '/app/customers', icon: ContactRound },
  { id: 'inventory' as const, title: 'Inventario', text: 'Productos, existencias y movimientos.', to: '/app/inventory', icon: Boxes },
  { id: 'crm' as const, title: 'CRM', text: 'Prospectos y oportunidades comerciales.', to: '/app/crm', icon: Target },
  { id: 'planning' as const, title: 'Planificaciones', text: 'Tareas y seguimiento operativo.', to: '/app/planning', icon: CalendarRange },
];

export default function DashboardPage() {
  const { user, activeBusiness } = useApp();
  if (!activeBusiness) return <EmptyState icon={<Settings2 className="h-5 w-5" />} title="Selecciona un negocio" description="Elige un negocio activo para consultar su panel." />;
  const activeModules = MODULES.filter((module) => businessHasSystem(activeBusiness.enabledSystems, module.id));
  const posSelected = businessHasSystem(activeBusiness.enabledSystems, 'pos');

  return <div className="mx-auto max-w-6xl space-y-6">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-sm text-ink-muted">{user.firstName ? `Hola, ${user.firstName}` : 'Bienvenido'}</p><h1 className="mt-1 font-display text-2xl font-bold text-ink">Panel de {activeBusiness.name}</h1><p className="mt-1 text-sm text-ink-muted">{activeBusiness.categoryLabel} · {[activeBusiness.city, activeBusiness.state].filter(Boolean).join(', ')}</p></div>
      <Badge variant={activeBusiness.status === 'published' ? 'success' : 'warning'}>{activeBusiness.status === 'published' ? 'Publicado' : 'Borrador'}</Badge>
    </header>
    {posSelected && <Alert variant="warning" title="Validación de persistencia POS pendiente">Las ventas del POS ya usan rutas protegidas del Worker y transacciones de Firestore en el código. Antes de usarlas como registro operativo, falta validar lectura y escritura con el Emulator o con el entorno de desarrollo autorizado.</Alert>}
    <section className="space-y-3"><div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="font-display text-lg font-bold text-ink">Sistemas activos</h2><p className="text-sm text-ink-muted">La navegación y las operaciones corresponden al negocio seleccionado.</p></div><Link to="/app/systems"><Button variant="outline" size="sm" leftIcon={<Settings2 className="h-4 w-4" />}>Administrar sistemas</Button></Link></div>
      {activeModules.length === 0 ? <EmptyState icon={<Settings2 className="h-5 w-5" />} title="Configura los sistemas de este negocio" description="Elige los módulos que necesitas. No activamos módulos automáticamente en negocios existentes." action={<Link to="/app/systems"><Button variant="brand">Elegir sistemas</Button></Link>} /> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{activeModules.map(({ id, title, text, to, icon: Icon }) => <Link key={id} to={to} className="group"><Card className="h-full transition-colors group-hover:border-brand/50"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><Icon className="h-5 w-5" /></span><h3 className="mt-4 font-display font-bold text-ink">{title}</h3><p className="mt-1 text-sm text-ink-muted">{text}</p><p className="mt-4 text-xs font-semibold text-brand">Abrir sistema →</p></Card></Link>)}</div>}
    </section>
  </div>;
}
