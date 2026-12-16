import React from 'react';
import { Outlet, NavLink, Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  Settings,
  Bell,
  Search,
  LogOut,
  Menu,
  X,
  ChevronDown,
  CheckCheck,
  ExternalLink,
  ContactRound,
  Boxes,
  Target,
  CalendarRange,
  Settings2,
  WalletCards,
  ClipboardList,
  Store,
} from "lucide-react";
import { cn } from '../utils/cn';
import { Alert, Badge, BrandLogo, Dropdown, ThemeSelector, useToast } from '../components/ui';
import { useApp } from '../store/AppContext';
import { isBusinessConfigured } from '../services/firestore/businesses';
import { AssistantBubble } from '../components/assistant/AssistantBubble';
import { businessHasSystem } from '../services/systems/systemSelection';
import { PosOfflineScreen } from '../components/pwa/PosPwaControls';

const AppLayout = () => {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = React.useState(false);
  const [globalQuery, setGlobalQuery] = React.useState('');
  const [isSearchFocused, setIsSearchFocused] = React.useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const {
    user,
    notifications,
    markAllNotificationsRead,
    toggleNotificationRead,
    ownedBusinesses,
    activeBusiness,
    setActiveBusiness,
    businessesLoading,
    businessesError,
    authReady,
    isAuthenticated,
    posProducts,
    guides,
    logoutUser,
  } = useApp();

  const MENU_ITEMS = React.useMemo<Array<{ name: string; icon: typeof LayoutDashboard; path: string }>>(() => {
    const items: Array<{ name: string; icon: typeof LayoutDashboard; path: string }> = [{ name: 'Dashboard', icon: LayoutDashboard, path: '/app' }];
    const enabled = new Set(activeBusiness?.enabledSystems ?? []);
    items.push({ name: 'Pedidos', icon: ClipboardList, path: '/app/orders' });
    if (enabled.has('pos')) items.push({ name: 'Punto de Venta', icon: ShoppingBag, path: '/app/pos' });
    if (enabled.has('customerManagement')) items.push({ name: 'Clientes', icon: ContactRound, path: '/app/customers' });
    if (businessHasSystem(activeBusiness?.enabledSystems, 'inventory')) items.push({ name: 'Inventario', icon: Boxes, path: '/app/inventory' });
    if (enabled.has('crm')) items.push({ name: 'CRM', icon: Target, path: '/app/crm' });
    if (enabled.has('planning')) items.push({ name: 'Planificaciones', icon: CalendarRange, path: '/app/planning' });
    items.push({ name: 'Pagos Pey', icon: WalletCards, path: '/app/payments' });
    items.push({ name: 'Sistemas de mi negocio', icon: Settings2, path: '/app/systems' });
    items.push({ name: 'Configuración', icon: Settings, path: '/app/settings' });
    items.push({ name: "Mi negocio", icon: Store, path: "/app/business" });

    items.push({ name: "AuraFest", icon: ExternalLink, path: "/" });
    items.push({ name: "MoneyStreet", icon: ExternalLink, path: "/" });
    return items;
  }, [activeBusiness?.enabledSystems]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  React.useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isMobileSidebarOpen]);

  const searchResults = React.useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { label: string; category: string; path: string }[] = [];

    MENU_ITEMS.forEach((item) => {
      if (item.name.toLowerCase().includes(q)) {
        results.push({ label: item.name, category: 'Módulo', path: item.path });
      }
    });
    posProducts.forEach((p) => {
      if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) {
        results.push({
          label: `${p.name} — ${p.sku}`,
          category: 'Producto POS',
          path: '/app/pos',
        });
      }
    });
    guides.forEach((g) => {
      if (g.title.toLowerCase().includes(q)) {
        results.push({
          label: g.title,
          category: 'Guía',
          path: '/app/guide',
        });
      }
    });

    return results.slice(0, 6);
  }, [globalQuery, posProducts, guides, MENU_ITEMS]);

  const initials = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();

  // The fallback contains no cached user, business, catalog, or financial data.
  if (location.pathname === '/app/pos' && typeof navigator !== 'undefined' && !navigator.onLine) return <PosOfflineScreen />;

  if (!authReady || (isAuthenticated && businessesLoading)) return <div className="min-h-screen grid place-items-center bg-canvas text-ink-muted">Cargando tu espacio empresarial…</div>;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace state={{ email: user.email }} />;
  if (businessesError) return <div className="min-h-screen bg-canvas p-6 grid place-items-center"><div className="max-w-lg"><Alert variant="danger" title="No se pudo consultar tu negocio">{businessesError}</Alert><button className="mt-4 text-brand" onClick={() => window.location.reload()}>Reintentar</button></div></div>;
  if (!ownedBusinesses.some(isBusinessConfigured)) return <Navigate to="/app/onboarding" replace />;
  if (!activeBusiness || !isBusinessConfigured(activeBusiness)) return <Navigate to="/app/onboarding" replace />;

  const handleLogout = async () => {
    try { await logoutUser(); navigate('/login', { replace: true }); }
    catch { showToast({ title: 'No se pudo cerrar la sesión', description: 'Comprueba tu conexión e inténtalo de nuevo.', variant: 'danger' }); }
  };

  return (
    <div className="flex h-screen bg-canvas text-ink overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px] lg:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        aria-label="Navegación principal del panel"
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 bg-rail text-rail-fg border-r border-rail-border flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 shrink-0',
          isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-rail-border shrink-0">
          <Link to="/app" className="focus-visible:outline-white">
            <BrandLogo variant="light" size="sm" />
          </Link>
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Cerrar menú lateral"
            className="lg:hidden p-1.5 rounded-lg text-rail-muted hover:text-rail-fg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Business Context Pill */}
        <div className="px-4 pt-4 pb-2">
          <div className="rounded-xl bg-white/5 border border-rail-border px-3 py-2.5">
            <div className="text-[11px] text-rail-muted">Negocio activo</div>
            {ownedBusinesses.filter(isBusinessConfigured).length > 1 ? <select aria-label="Seleccionar negocio activo" value={activeBusiness.businessId} onChange={(event) => setActiveBusiness(event.target.value)} className="mt-1 w-full bg-transparent text-sm font-semibold text-rail-fg outline-none"><option className="text-ink" value={activeBusiness.businessId}>{activeBusiness.name}</option>{ownedBusinesses.filter((business) => isBusinessConfigured(business) && business.businessId !== activeBusiness.businessId).map((business) => <option className="text-ink" key={business.businessId} value={business.businessId}>{business.name}</option>)}</select> : <div className="text-sm font-semibold text-rail-fg truncate mt-0.5">{activeBusiness.name}</div>}
            <div className="text-[11px] text-rail-muted truncate">{activeBusiness.city}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {MENU_ITEMS.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/app'}
              onClick={() => setIsMobileSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-solid text-brand-fg'
                    : 'text-rail-muted hover:text-rail-fg hover:bg-white/8'
                )
              }
            >
              <item.icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.name}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-rail-border space-y-1 shrink-0">
          <Link
            to="/"
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-rail-muted hover:text-rail-fg hover:bg-white/8 transition-colors"
          >
            <span>Explorar directorio</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/ecosistema"
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-rail-muted hover:text-rail-fg hover:bg-white/8 transition-colors"
          >
            <span>Sobre DigitalizandoMX</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-rail-muted hover:text-rail-fg hover:bg-white/8 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <header className="h-16 bg-surface/95 backdrop-blur-md border-b border-border/70 flex items-center justify-between gap-3 px-4 lg:px-6 shrink-0">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Abrir menú lateral"
              className="lg:hidden p-2 rounded-lg text-ink hover:bg-surface-subtle cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Search Input with Live Quick Jump */}
            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalQuery}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setIsSearchFocused(false), 160)}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Buscar módulos, negocios o productos..."
                aria-label="Buscar en el ecosistema"
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface-subtle/80 border border-transparent text-sm text-ink placeholder:text-ink-subtle focus:bg-surface focus:border-border-strong focus:outline-none transition-colors"
              />

              {isSearchFocused && globalQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl bg-surface border border-border shadow-lg py-1.5">
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-2.5 text-xs text-ink-muted">
                      Sin coincidencias para "{globalQuery}".
                    </div>
                  ) : (
                    searchResults.map((result, idx) => (
                      <button
                        key={`${result.path}-${idx}`}
                        type="button"
                        onMouseDown={() => {
                          setGlobalQuery('');
                          navigate(result.path);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs hover:bg-surface-subtle cursor-pointer"
                      >
                        <span className="font-medium text-ink truncate">
                          {result.label}
                        </span>
                        <Badge variant="neutral">{result.category}</Badge>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls: Theme, Notifications & User Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeSelector variant="dropdown" />

            {/* Notifications Dropdown */}
            <Dropdown
              trigger={
                <button
                  type="button"
                  aria-label="Notificaciones"
                  className="relative p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-accent ring-2 ring-surface" />
                  )}
                </button>
              }
              menuClassName="w-80 max-w-[calc(100vw-2rem)]"
            >
              {(close) => (
                <div>
                  <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-ink">
                      Notificaciones ({unreadCount})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Marcar leídas
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-border">
                    {notifications.map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => {
                          toggleNotificationRead(notif.id);
                          const pathMap = {
                            pos: '/app/pos',
                            finance: '/app/finance',
                            directory: '/',
                            guide: '/app/guide',
                            ai: '/app',
                          };
                          navigate(pathMap[notif.module]);
                          close();
                        }}
                        className={cn(
                          'w-full text-left px-3.5 py-2.5 hover:bg-surface-subtle transition-colors cursor-pointer',
                          !notif.read && 'bg-brand-soft/35'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {notif.title}
                          </span>
                          <span className="text-[11px] text-ink-subtle shrink-0">
                            {notif.time}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 line-clamp-2">
                          {notif.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Dropdown>

            <div className="h-6 w-px bg-border hidden sm:block" />

            {/* User Profile Dropdown */}
            <Dropdown
              trigger={
                <button
                  type="button"
                  className="flex items-center gap-2.5 p-1 pr-2 rounded-lg hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-primary text-primary-fg text-xs font-bold flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                  <div className="hidden md:block text-left leading-tight">
                    <div className="text-xs font-semibold text-ink">
                      {user.firstName} {user.lastName}
                    </div>
                    <div className="text-[11px] text-ink-muted">{user.plan}</div>
                  </div>
                  <ChevronDown className="w-4 h-4 text-ink-muted hidden md:block" />
                </button>
              }
            >
              {(close) => (
                <div className="py-1">
                  <div className="px-3.5 py-2 border-b border-border">
                    <div className="text-xs font-semibold text-ink">
                      {user.firstName} {user.lastName}
                    </div>
                    <div className="text-[11px] text-ink-muted truncate">
                      {user.email}
                    </div>
                  </div>
                  <Link
                    to="/app/settings"
                    onClick={close}
                    className="block px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle"
                  >
                    Configuración del negocio
                  </Link>
                  <Link
                    to="/verify-email"
                    onClick={close}
                    className="block px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle"
                  >
                    Estado de verificación ({user.emailVerified ? 'Verificado' : 'Pendiente'})
                  </Link>
                  <Link
                    to="/"
                    onClick={close}
                    className="block px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle"
                  >
                    Ir al directorio público
                  </Link>
                  <div className="border-t border-border mt-1">
                    <ThemeSelector variant="inline" />
                  </div>
                  <div className="border-t border-border mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        handleLogout();
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-danger hover:bg-danger-soft cursor-pointer"
                    >
                      Cerrar sesión
                    </button>
                  </div>
                </div>
              )}
            </Dropdown>
          </div>
        </header>

        {/* Main View */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
      <AssistantBubble businessName={activeBusiness.name} />
    </div>
  );
};

export default AppLayout;
