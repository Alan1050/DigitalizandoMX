import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Search,
  Heart,
  LayoutGrid,
  Compass,
  Store,
  LogIn,
  LogOut,
  LayoutDashboard,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import {
  AnimatedMenuButton,
  Badge,
  BrandLogo,
  Button,
  Dropdown,
  MobileNavDrawer,
  ThemeSelector,
  useToast,
} from '../ui';
import { useApp } from '../../store/AppContext';
import { cn } from '../../utils/cn';
import { formatMXN } from '../../utils/format';
import { LocationSelector } from './LocationSelector';

interface MarketplaceHeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectSuggestion?: (value: string, businessId?: string) => void;
  onShowFavorites?: () => void;
  hideMobileSearch?: boolean;
}

export function MarketplaceHeader({
  searchQuery,
  onSearchChange,
  onSelectSuggestion,
  onShowFavorites,
  hideMobileSearch = false,
}: MarketplaceHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const {
    user,
    isAuthenticated,
    logoutUser,
    businesses,
    favoriteBusinessIds,
    cartTotalItems,
    cartTotalAmount,
    setIsCartOpen,
  } = useApp();

  const [isSearchFocused, setIsSearchFocused] = React.useState(false);
  const [isDesktopMenuOpen, setIsDesktopMenuOpen] = React.useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);

  const desktopMenuButtonRef = React.useRef<HTMLButtonElement>(null);
  const mobileMenuButtonRef = React.useRef<HTMLButtonElement>(null);
  const desktopMenuId = React.useId();
  const mobileDrawerId = React.useId();
  const shouldReduceMotion = useReducedMotion();

  const closeDesktopMenu = React.useCallback(() => setIsDesktopMenuOpen(false), []);
  const closeMobileMenu = React.useCallback(() => setIsMobileMenuOpen(false), []);

  // Ensure desktop dropdown closes if viewport narrows below lg
  React.useEffect(() => {
    if (!isDesktopMenuOpen || typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const handleMatch = (e: MediaQueryListEvent) => {
      if (e.matches) setIsDesktopMenuOpen(false);
    };
    mq.addEventListener('change', handleMatch);
    return () => mq.removeEventListener('change', handleMatch);
  }, [isDesktopMenuOpen]);

  const suggestions = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { label: string; sub: string; id?: string; query?: string }[] = [];

    businesses.forEach((b) => {
      if (b.name.toLowerCase().includes(q)) {
        results.push({ label: b.name, sub: `${b.categoryLabel} · ${b.city}`, id: b.id });
      }
      b.products.forEach((p) => {
        if (p.name.toLowerCase().includes(q)) {
          results.push({ label: p.name, sub: `Producto en ${b.name}`, id: b.id });
        }
      });
      b.services.forEach((s) => {
        if (s.name.toLowerCase().includes(q)) {
          results.push({ label: s.name, sub: `Servicio en ${b.name}`, id: b.id });
        }
      });
    });

    return results.slice(0, 6);
  }, [searchQuery, businesses]);

  const initials = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSearchFocused(false);
    const trimmed = searchQuery.trim();
    if (location.pathname !== '/') {
      navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}#resultados-directorio` : '/');
      return;
    }
    const el = document.getElementById('resultados-directorio');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCategoriesClick = (e: React.MouseEvent, closeMenu: () => void) => {
    closeMenu();
    if (location.pathname === '/') {
      e.preventDefault();
      document.getElementById('categorias')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleFavoritesClick = (closeMenu: () => void) => {
    closeMenu();
    if (onShowFavorites) {
      onShowFavorites();
      return;
    }
    navigate('/?favoritos=1#resultados-directorio');
  };

  const renderMenuGroups = (mode: 'dropdown' | 'drawer', closeMenu: () => void) => {
    const isDrawer = mode === 'drawer';
    const itemClass = cn(
      'w-full flex items-center justify-between gap-3 rounded-xl font-medium text-ink hover:bg-surface-subtle active:bg-surface-secondary transition-colors cursor-pointer',
      isDrawer ? 'min-h-[44px] px-3 py-2.5 text-sm' : 'min-h-[38px] px-3 py-2 text-[13px]'
    );
    const groupLabelClass =
      'px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle';

    return (
      <div
        className={cn(
          isDrawer ? 'space-y-5' : 'space-y-2.5',
          !shouldReduceMotion && (isDrawer ? 'dmx-drawer-stagger' : 'dmx-dropdown-stagger')
        )}
      >
        {/* Grupo 1: Explorar */}
        <section className="space-y-1">
          <div className={groupLabelClass}>Explorar</div>
          <Link
            to="/#categorias"
            onClick={(e) => handleCategoriesClick(e, closeMenu)}
            className={itemClass}
          >
            <span className="inline-flex items-center gap-2.5">
              <LayoutGrid className="w-4 h-4 text-brand shrink-0" />
              <span>Categorías</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => handleFavoritesClick(closeMenu)}
            className={itemClass}
          >
            <span className="inline-flex items-center gap-2.5">
              <Heart className="w-4 h-4 text-brand shrink-0" />
              <span>Favoritos</span>
            </span>
            <Badge variant="neutral">{favoriteBusinessIds.length}</Badge>
          </button>
        </section>

        <div className="border-t border-border/70" />

        {/* Grupo 2: Plataforma */}
        <section className="space-y-1">
          <div className={groupLabelClass}>Plataforma</div>
          <Link to="/ecosistema" onClick={closeMenu} className={itemClass}>
            <span className="inline-flex items-center gap-2.5">
              <Compass className="w-4 h-4 text-brand shrink-0" />
              <span>Conoce DigitalizandoMX</span>
            </span>
          </Link>
          <Link to="/registrar-negocio" onClick={closeMenu} className={itemClass}>
            <span className="inline-flex items-center gap-2.5">
              <Store className="w-4 h-4 text-brand shrink-0" />
              <span>Registrar negocio</span>
            </span>
          </Link>
        </section>

        <div className="border-t border-border/70" />

        {/* Grupo 3: Preferencias */}
        <section className="space-y-1">
          <div className={groupLabelClass}>Preferencias</div>
          <div className="rounded-xl bg-surface-subtle/60 border border-border/60">
            <ThemeSelector variant="inline" />
          </div>
        </section>

        <div className="border-t border-border/70" />

        {/* Grupo 4: Cuenta */}
        <section className="space-y-1.5">
          <div className={groupLabelClass}>Cuenta</div>
          {isAuthenticated ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-surface-subtle/50 border border-border/60 mb-1.5">
                <span className="w-8 h-8 rounded-full bg-primary text-primary-fg text-xs font-bold flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink truncate">
                    {user.firstName} {user.lastName}
                  </div>
                  <div className="text-[11px] text-ink-muted truncate">{user.email}</div>
                </div>
              </div>
              <Link to="/app" onClick={closeMenu} className={itemClass}>
                <span className="inline-flex items-center gap-2.5">
                  <LayoutDashboard className="w-4 h-4 text-brand shrink-0" />
                  <span>Panel de gestión</span>
                </span>
              </Link>
              <Link to="/app/settings" onClick={closeMenu} className={itemClass}>
                <span className="inline-flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-brand shrink-0" />
                  <span>Configuración</span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  void logoutUser().then(() => navigate('/login', { replace: true })).catch(() => {
                    showToast({ title: 'No se pudo cerrar la sesión', description: 'Comprueba tu conexión e inténtalo de nuevo.', variant: 'danger' });
                  });
                }}
                className={cn(
                  itemClass,
                  'text-danger hover:bg-danger-soft active:bg-danger-soft'
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Cerrar sesión</span>
                </span>
              </button>
            </div>
          ) : (
            <div className="px-1 pt-0.5">
              <Link to="/login" onClick={closeMenu} className="block">
                <Button
                  variant="brand"
                  className={cn('w-full rounded-xl', isDrawer ? 'h-11' : 'h-10')}
                  leftIcon={<LogIn className="w-4 h-4" />}
                >
                  Iniciar sesión
                </Button>
              </Link>
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-40 bg-surface/92 backdrop-blur-md border-b border-border/70">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="h-[72px] flex items-center justify-between gap-2 sm:gap-6">
          {/* Element 1 & 2: Official Brand Logo + Visible Location Selector */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0 min-w-0">
            <Link to="/" aria-label="DigitalizandoMX Directorio" className="shrink-0">
              <BrandLogo size="sm" />
            </Link>

            <div className="hidden sm:block h-5 w-px bg-border/80" aria-hidden="true" />

            <LocationSelector />
          </div>

          {/* Element 3 (Center Protagonist): Main Search Bar (Tablet & Desktop) */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:block relative flex-1 max-w-2xl mx-2 lg:mx-6"
          >
            <Search
              className="w-4 h-4 text-ink-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setIsSearchFocused(false), 180)}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar negocios, productos o servicios..."
              aria-label="Buscar en el directorio de negocios"
              className="w-full h-11 pl-11 pr-4 rounded-full bg-surface-subtle/85 border border-transparent text-sm text-ink placeholder:text-ink-subtle hover:bg-surface-subtle focus:bg-surface focus:border-border-strong focus:outline-none transition-colors"
            />

            <AnimatePresence>
              {isSearchFocused && searchQuery.trim().length > 0 && (
                <motion.div
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0, pointerEvents: 'none' as const }
                      : { opacity: 0, y: -6, scale: 0.98, pointerEvents: 'none' as const }
                  }
                  animate={
                    shouldReduceMotion
                      ? { opacity: 1, pointerEvents: 'auto' as const, transition: { duration: 0.08 } }
                      : {
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          pointerEvents: 'auto' as const,
                          transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const },
                        }
                  }
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0, pointerEvents: 'none' as const, transition: { duration: 0.08 } }
                      : {
                          opacity: 0,
                          y: -4,
                          scale: 0.98,
                          pointerEvents: 'none' as const,
                          transition: { duration: 0.15, ease: [0.4, 0, 1, 1] as const },
                        }
                  }
                  style={{ transformOrigin: 'top center' }}
                  className="absolute left-0 right-0 top-full mt-2 z-50 rounded-xl bg-surface-elevated border border-border shadow-xl py-1.5 overflow-hidden will-change-[transform,opacity]"
                >
                  {suggestions.length === 0 ? (
                    <button
                      type="button"
                      onMouseDown={() => {
                        setIsSearchFocused(false);
                        if (location.pathname !== '/') {
                          navigate(
                            `/?q=${encodeURIComponent(searchQuery.trim())}#resultados-directorio`
                          );
                        }
                      }}
                      className="w-full px-4 py-3 text-left text-xs text-ink-muted hover:bg-surface-subtle cursor-pointer"
                    >
                      Buscar "{searchQuery}" en todo el directorio.
                    </button>
                  ) : (
                    <>
                      <div className="px-4 py-1 text-[11px] font-medium text-ink-subtle">
                        Sugerencias
                      </div>
                      {suggestions.map((item, idx) => (
                        <button
                          key={`${item.label}-${idx}`}
                          type="button"
                          onMouseDown={() => {
                            setIsSearchFocused(false);
                            if (item.id) {
                              navigate(`/negocio/${item.id}`);
                            } else {
                              onSelectSuggestion?.(item.query || item.label);
                            }
                          }}
                          className="w-full flex items-center justify-between gap-3 px-4 py-2 text-left hover:bg-surface-subtle cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-ink truncate">
                              {item.label}
                            </div>
                            <div className="text-xs text-ink-muted truncate">{item.sub}</div>
                          </div>
                          <Badge variant="neutral">Ver</Badge>
                        </button>
                      ))}
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </form>

          {/* Element 4 & 5: Accessible Cart Pill + Single Unified Hamburger Menu Button */}
          <div className="shrink-0 flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              aria-label={`Abrir carrito (${cartTotalItems} artículos, total ${formatMXN(cartTotalAmount)})`}
              className={cn(
                'relative inline-flex items-center gap-1.5 sm:gap-2 h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                cartTotalItems > 0
                  ? 'border-brand/50 bg-brand-soft/60 text-ink hover:bg-brand-soft'
                  : 'border-border/80 bg-surface-subtle/50 text-ink-muted hover:text-ink hover:bg-surface-subtle'
              )}
            >
              <span className="relative inline-flex items-center">
                <ShoppingCart className="w-4 h-4 text-brand shrink-0" />
                {cartTotalItems > 0 && (
                  <span className="ml-1 sm:ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-brand-solid text-brand-fg text-[10px] font-bold tabular-nums">
                    {cartTotalItems}
                  </span>
                )}
              </span>
              {cartTotalItems === 0 && (
                <span className="hidden sm:inline tabular-nums">0</span>
              )}
              <span className="hidden sm:inline text-ink tabular-nums border-l border-border/70 pl-2">
                {formatMXN(cartTotalAmount)}
              </span>
            </button>

            {/* Desktop (lg+): Anchored Grouped Dropdown */}
            <div className="hidden lg:inline-flex">
              <Dropdown
                open={isDesktopMenuOpen}
                onOpenChange={setIsDesktopMenuOpen}
                align="right"
                menuClassName="w-[336px] p-3"
                trigger={
                  <AnimatedMenuButton
                    buttonRef={desktopMenuButtonRef}
                    isOpen={isDesktopMenuOpen}
                    controlsId={desktopMenuId}
                    onToggle={() => {}}
                    className="border border-border/80 bg-surface-subtle/50 hover:bg-surface-subtle"
                  />
                }
              >
                {() => renderMenuGroups('dropdown', closeDesktopMenu)}
              </Dropdown>
            </div>

            {/* Mobile & Tablet (< lg): Slide-Over Navigation Drawer */}
            <div className="inline-flex lg:hidden">
              <AnimatedMenuButton
                buttonRef={mobileMenuButtonRef}
                isOpen={isMobileMenuOpen}
                controlsId={mobileDrawerId}
                onToggle={() => setIsMobileMenuOpen((prev) => !prev)}
                className="w-9 h-9 sm:w-10 sm:h-10 border border-border/80 bg-surface-subtle/50 hover:bg-surface-subtle"
              />
            </div>
          </div>
        </div>

        {/* Accessible Search Bar for Mobile Viewports (< md) when Hero isn't present */}
        {!hideMobileSearch && (
          <form onSubmit={handleSearchSubmit} className="md:hidden pb-3.5">
            <div className="relative">
              <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Buscar negocios, productos o servicios..."
                aria-label="Buscar negocios"
                className="w-full h-10 pl-10 pr-4 rounded-full bg-surface-subtle border border-transparent text-sm text-ink placeholder:text-ink-subtle focus:bg-surface focus:border-border-strong focus:outline-none"
              />
            </div>
          </form>
        )}
      </div>

      {/* Independent Mobile & Tablet Navigation Drawer */}
      <MobileNavDrawer
        id={mobileDrawerId}
        isOpen={isMobileMenuOpen}
        onClose={closeMobileMenu}
        triggerRef={mobileMenuButtonRef}
        title="Menú de navegación"
        headerLeft={<BrandLogo size="sm" />}
      >
        {renderMenuGroups('drawer', closeMobileMenu)}
      </MobileNavDrawer>
    </header>
  );
}
