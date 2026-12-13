import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  X,
  Heart,
  ChevronLeft,
  ChevronRight,
  MapPin,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  MediaImage,
  Modal,
  Select,
  useToast,
} from '../ui';
import { DIRECTORY_CATEGORIES } from '../../data/categories';
import { useApp } from '../../store/AppContext';
import type { BusinessModality, BusinessType } from '../../types';
import { BusinessCard } from './BusinessCard';
import { ProductCard } from './ProductCard';
import { cn } from '../../utils/cn';

interface MarketplaceExplorerProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  showHero?: boolean;
  onlyFavorites: boolean;
  onOnlyFavoritesChange: (val: boolean) => void;
}

const BUSINESS_TYPES: ('Todos' | BusinessType)[] = [
  'Todos',
  'Establecimiento físico',
  'Tienda local',
  'Servicios especializados',
  'Negocio digital',
  'Emprendimiento',
];

const MODALITIES: ('Todas' | BusinessModality)[] = [
  'Todas',
  'Presencial',
  'Digital',
  'Presencial y digital',
];

const FEATURE_OPTIONS = [
  'Acepta CoDi',
  'Envío local',
  'Envío a domicilio',
  'Envío nacional',
  'Facturación CFDI',
  'Citas en línea',
  'Wi-Fi',
  'Pet friendly',
];

type SortOption = 'relevance' | 'recent' | 'rating' | 'featured';

export function MarketplaceExplorer({
  searchQuery,
  onSearchChange,
  showHero = true,
  onlyFavorites,
  onOnlyFavoritesChange,
}: MarketplaceExplorerProps) {
  const navigate = useNavigate();
  const {
    businesses,
    directoryLoading,
    directoryError,
    refreshPublicBusinesses,
    favoriteBusinessIds,
    selectedLocation,
    setSelectedLocation,
  } = useApp();
  const { showToast } = useToast();

  const [selectedCategory, setSelectedCategory] = React.useState<string>('all');
  const [selectedType, setSelectedType] = React.useState<'Todos' | BusinessType>('Todos');
  const [selectedModality, setSelectedModality] =
    React.useState<'Todas' | BusinessModality>('Todas');
  const [selectedFeatures, setSelectedFeatures] = React.useState<string[]>([]);
  const [onlyOpenNow, setOnlyOpenNow] = React.useState(false);
  const [serviceAvailability, setServiceAvailability] = React.useState<
    'all' | 'products' | 'services'
  >('all');
  const [onlyWithRating, setOnlyWithRating] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<SortOption>('relevance');
  const [isFiltersModalOpen, setIsFiltersModalOpen] = React.useState(false);
  const [visibleCount, setVisibleCount] = React.useState(9);

  const categoryRailRef = React.useRef<HTMLDivElement>(null);

  const cities = React.useMemo(() => {
    const unique = Array.from(new Set(businesses.map((b) => b.city)));
    return ['Todas', ...unique];
  }, [businesses]);

  const toggleFeature = (feature: string) => {
    setSelectedFeatures((prev) =>
      prev.includes(feature) ? prev.filter((f) => f !== feature) : [...prev, feature]
    );
  };

  const resetAllFilters = () => {
    onSearchChange('');
    setSelectedCategory('all');
    setSelectedLocation('Todas');
    setSelectedType('Todos');
    setSelectedModality('Todas');
    setSelectedFeatures([]);
    setOnlyOpenNow(false);
    setServiceAvailability('all');
    setOnlyWithRating(false);
    onOnlyFavoritesChange(false);
    setSortBy('relevance');
    setVisibleCount(9);
  };

  const filteredBusinesses = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = businesses.filter((b) => {
      const matchesQuery =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.categoryLabel.toLowerCase().includes(q) ||
        (b.businessType ?? '').toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.shortDescription.toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q)) ||
        b.products.some((p) => p.name.toLowerCase().includes(q)) ||
        b.services.some((s) => s.name.toLowerCase().includes(q));

      const matchesCategory =
        selectedCategory === 'all' || b.categoryId === selectedCategory;
      const matchesLocation =
        selectedLocation === 'Todas' ||
        b.city === selectedLocation ||
        b.state === selectedLocation;
      const matchesType =
        selectedType === 'Todos' || b.businessType === selectedType;
      const matchesModality =
        selectedModality === 'Todas' || b.modality === selectedModality;
      const matchesOpen = !onlyOpenNow || b.openNow === true;
      const matchesFav =
        !onlyFavorites || favoriteBusinessIds.includes(b.id);
      const matchesFeatures =
        selectedFeatures.length === 0 ||
        selectedFeatures.every((feat) =>
          b.features.some((bf) => bf.toLowerCase().includes(feat.toLowerCase()))
        );
      const matchesServiceAvail =
        serviceAvailability === 'all' ||
        (serviceAvailability === 'products' && b.products.length > 0) ||
        (serviceAvailability === 'services' && b.services.length > 0);
      const matchesRating = !onlyWithRating || typeof b.rating === 'number';

      return (
        matchesQuery &&
        matchesCategory &&
        matchesLocation &&
        matchesType &&
        matchesModality &&
        matchesOpen &&
        matchesFav &&
        matchesFeatures &&
        matchesServiceAvail &&
        matchesRating
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'recent') {
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sortBy === 'rating') {
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        return rb - ra;
      }
      if (sortBy === 'featured' || sortBy === 'relevance') {
        const fa = a.featured ? 1 : 0;
        const fb = b.featured ? 1 : 0;
        if (fb !== fa) return fb - fa;
        return b.createdAt.localeCompare(a.createdAt);
      }
      return 0;
    });
  }, [
    businesses,
    searchQuery,
    selectedCategory,
    selectedLocation,
    selectedType,
    selectedModality,
    onlyOpenNow,
    onlyFavorites,
    favoriteBusinessIds,
    selectedFeatures,
    serviceAvailability,
    onlyWithRating,
    sortBy,
  ]);

  const activeFiltersCount = [
    selectedCategory !== 'all',
    selectedLocation !== 'Todas',
    selectedType !== 'Todos',
    selectedModality !== 'Todas',
    onlyOpenNow,
    onlyFavorites,
    serviceAvailability !== 'all',
    onlyWithRating,
    selectedFeatures.length > 0,
    searchQuery.trim().length > 0,
  ].filter(Boolean).length;

  const displayedBusinesses = filteredBusinesses.slice(0, visibleCount);
  const hasRatedBusinesses = businesses.some((b) => typeof b.rating === 'number');

  const scrollCategoryRail = (direction: 'left' | 'right') => {
    if (!categoryRailRef.current) return;
    categoryRailRef.current.scrollBy({
      left: direction === 'left' ? -300 : 300,
      behavior: 'smooth',
    });
  };

  return (
    <div className="space-y-10 sm:space-y-12">
      {/* Spacious, Breathable Marketplace Hero */}
      {showHero && (
        <section
          aria-label="Descubrimiento de negocios"
          className="bg-surface border-b border-border/70"
        >
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16 lg:py-20">
            <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              <div className="lg:col-span-6 space-y-6">
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-brand">
                    Directorio de negocios publicados en México
                  </p>
                  <div className="h-1 w-14 rounded-full bg-brand-gradient" aria-hidden="true" />
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-ink leading-[1.14] tracking-tight max-w-xl">
                  Descubre los negocios que hacen crecer tu comunidad.
                </h1>

                <p className="text-base sm:text-[17px] text-ink-muted max-w-lg leading-relaxed pt-0.5">
                  Encuentra productos, servicios y establecimientos cerca de ti.
                </p>

                {/* Generous Discovery Search Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    document.getElementById('resultados-directorio')?.scrollIntoView({
                      behavior: 'smooth',
                    });
                  }}
                  className="flex flex-col sm:flex-row gap-3 pt-2 max-w-xl"
                >
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-ink-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => onSearchChange(e.target.value)}
                      placeholder="Café en grano, contabilidad, CoDi..."
                      aria-label="Buscar negocios, productos o servicios"
                      className="w-full h-12 pl-11 pr-4 rounded-xl bg-surface-subtle border border-border text-sm text-ink placeholder:text-ink-subtle focus:bg-surface focus:border-brand focus:outline-none transition-colors"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="brand"
                    className="h-12 px-6 text-sm rounded-xl shrink-0"
                  >
                    Explorar
                  </Button>
                </form>

                {/* Mobile Location Quick Selector (Separated cleanly from suggestions) */}
                <div className="md:hidden">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-subtle border border-border/80 text-xs font-medium text-ink">
                    <MapPin className="w-3.5 h-3.5 text-brand shrink-0" />
                    <select
                      aria-label="Seleccionar ciudad"
                      value={selectedLocation}
                      onChange={(e) => setSelectedLocation(e.target.value)}
                      className="bg-transparent border-none focus:outline-none text-xs font-medium text-ink cursor-pointer"
                    >
                      {cities.map((c) => (
                        <option key={c} value={c}>
                          {c === 'Todas' ? 'Todo México' : c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Quiet Suggestions */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-subtle pt-0.5">
                  <span>Sugerencias:</span>
                  {['Café', 'Envío a domicilio'].map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => onSearchChange(term)}
                      className="text-ink-muted hover:text-brand transition-colors cursor-pointer"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>

              {/* Balanced 2-Photo Composition (Aligned Equal Width & Height) */}
              <div className="hidden lg:grid lg:col-span-6 grid-cols-2 gap-5 items-stretch">
                {businesses.slice(0, 2).map((biz) => (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => navigate(`/negocio/${biz.id}`)}
                    className="group relative rounded-2xl overflow-hidden bg-surface-subtle border border-border/60 text-left cursor-pointer h-[320px]"
                  >
                    <MediaImage
                      src={biz.coverImage}
                      alt={biz.name}
                      fallbackLabel={biz.name}
                      priority
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5 text-white">
                      <div className="text-[11px] font-medium text-white/80 truncate">
                        {biz.categoryLabel} · {biz.city}
                      </div>
                      <div className="text-sm font-semibold truncate mt-0.5">
                        {biz.name}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Main Discovery Container */}
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
        {/* Breathable Horizontal Category Explorer */}
        <section
          id="categorias"
          aria-label="Categorías de negocios"
          className="scroll-mt-24 pt-2"
        >
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-sm font-semibold text-ink">
              Explora por categoría
            </h2>
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollCategoryRail('left')}
                aria-label="Desplazar categorías a la izquierda"
                className="w-8 h-8 rounded-full border border-border bg-surface flex items-center justify-center text-ink-muted hover:text-ink hover:border-border-strong transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollCategoryRail('right')}
                aria-label="Desplazar categorías a la derecha"
                className="w-8 h-8 rounded-full border border-border bg-surface flex items-center justify-center text-ink-muted hover:text-ink hover:border-border-strong transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <div
              ref={categoryRailRef}
              className="flex items-center gap-3 sm:gap-4 overflow-x-auto pb-2 pr-10 snap-x no-scrollbar"
            >
              {DIRECTORY_CATEGORIES.map((category) => {
                const Icon = category.icon;
                const isSelected = selectedCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(category.id);
                      setVisibleCount(9);
                    }}
                    aria-pressed={isSelected}
                    className={cn(
                      'snap-start shrink-0 inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-[13px] font-medium transition-colors cursor-pointer min-h-[44px]',
                      isSelected
                        ? 'bg-surface border-brand text-brand shadow-xs'
                        : 'bg-surface/60 border-border/70 text-ink-muted hover:text-ink hover:bg-surface hover:border-border-strong'
                    )}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="whitespace-nowrap">{category.label}</span>
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 bottom-2 w-12 bg-gradient-to-l from-canvas to-transparent"
            />
          </div>
        </section>

        {/* Separated Filters & Sorting Toolbar */}
        <section
          id="resultados-directorio"
          aria-label="Filtros y ordenamiento"
          className="scroll-mt-24 pt-4 border-t border-border/60 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant={activeFiltersCount > 0 ? 'primary' : 'outline'}
                size="md"
                leftIcon={<SlidersHorizontal className="w-4 h-4" />}
                onClick={() => setIsFiltersModalOpen(true)}
              >
                Filtros {activeFiltersCount > 0 ? `(${activeFiltersCount})` : ''}
              </Button>

              <button
                type="button"
                onClick={() => setOnlyOpenNow((prev) => !prev)}
                aria-pressed={onlyOpenNow}
                className={cn(
                  'h-9 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border',
                  onlyOpenNow
                    ? 'bg-brand-soft text-brand border-brand/30'
                    : 'bg-surface text-ink-muted border-border hover:text-ink'
                )}
              >
                Abiertos ahora
              </button>

              <button
                type="button"
                onClick={() => onOnlyFavoritesChange(!onlyFavorites)}
                aria-pressed={onlyFavorites}
                className={cn(
                  'h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer border',
                  onlyFavorites
                    ? 'bg-accent-soft text-accent border-accent/30'
                    : 'bg-surface text-ink-muted border-border hover:text-ink'
                )}
              >
                <Heart className="w-3.5 h-3.5" />
                Favoritos
              </button>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 text-xs text-ink-muted">
              <span>
                Mostrando <strong className="text-ink">{displayedBusinesses.length}</strong> de{' '}
                {filteredBusinesses.length} resultados
              </span>
              <select
                aria-label="Ordenar resultados"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-9 px-3 rounded-lg border border-border bg-surface text-xs font-medium text-ink focus:outline-none focus:border-brand cursor-pointer"
              >
                <option value="relevance">Orden: Relevancia</option>
                <option value="featured">Orden: Destacados</option>
                <option value="recent">Orden: Más recientes</option>
                <option value="rating">Orden: Calificación</option>
              </select>
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeFiltersCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedCategory !== 'all' && (
                <Badge variant="brand">
                  {DIRECTORY_CATEGORIES.find((c) => c.id === selectedCategory)?.label}
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    aria-label="Quitar categoría"
                    className="ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              {selectedLocation !== 'Todas' && (
                <Badge variant="brand">
                  {selectedLocation}
                  <button
                    type="button"
                    onClick={() => setSelectedLocation('Todas')}
                    aria-label="Quitar ubicación"
                    className="ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              {selectedType !== 'Todos' && (
                <Badge variant="neutral">
                  {selectedType}
                  <button
                    type="button"
                    onClick={() => setSelectedType('Todos')}
                    aria-label="Quitar tipo"
                    className="ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              {selectedModality !== 'Todas' && (
                <Badge variant="neutral">
                  {selectedModality}
                  <button
                    type="button"
                    onClick={() => setSelectedModality('Todas')}
                    aria-label="Quitar modalidad"
                    className="ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              {selectedFeatures.map((feat) => (
                <Badge key={feat} variant="neutral">
                  {feat}
                  <button
                    type="button"
                    onClick={() => toggleFeature(feat)}
                    aria-label={`Quitar ${feat}`}
                    className="ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
              {searchQuery.trim() && (
                <Badge variant="neutral">
                  "{searchQuery}"
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Limpiar búsqueda"
                    className="ml-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              )}
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-medium text-brand hover:underline ml-1 cursor-pointer"
              >
                Limpiar filtros
              </button>
            </div>
          )}
        </section>

        {sortBy === 'rating' && !hasRatedBusinesses && businesses.length > 0 && (
          <Alert variant="info">
            No hay calificaciones verificadas para estos establecimientos; no mostramos puntuaciones estimadas.
          </Alert>
        )}

        {directoryError && <Alert variant="danger" title="No se pudo cargar el directorio">{directoryError}</Alert>}

        {/* Spacious Business Grid */}
        {directoryLoading ? (
          <div className="grid min-h-48 place-items-center text-sm text-ink-muted" role="status">Cargando negocios publicados…</div>
        ) : filteredBusinesses.length === 0 ? (
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title={directoryError ? 'No se pudo consultar el directorio' : businesses.length === 0 ? 'Aún no hay negocios publicados' : 'No encontramos establecimientos con esa combinación'}
            description={directoryError ? 'Revisa tu conexión e intenta cargar nuevamente los negocios publicados.' : businesses.length === 0 ? 'Los negocios aparecerán aquí cuando completen y publiquen su perfil.' : 'Prueba con otra categoría, cambia la ciudad o limpia los filtros activos.'}
            action={
              directoryError
                ? <Button variant="outline" size="sm" onClick={() => { void refreshPublicBusinesses(); }}>Reintentar</Button>
                : <Button variant="outline" size="sm" onClick={resetAllFilters}>Limpiar filtros</Button>
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10 pt-2">
              {displayedBusinesses.map((biz, idx) => (
                <BusinessCard
                  key={biz.id}
                  business={biz}
                  priority={idx < 6}
                  onSaveToast={(saved, name) =>
                    showToast({
                      variant: 'info',
                      title: saved ? 'Guardado en favoritos' : 'Quitado de favoritos',
                      description: `${name} ${
                        saved ? 'se agregó' : 'se retiró'
                      } de tu lista.`,
                    })
                  }
                  onSaveError={(message) => showToast({ variant: 'danger', title: 'No se pudo guardar', description: message })}
                />
              ))}
            </div>

            {visibleCount < filteredBusinesses.length && (
              <div className="flex justify-center pt-6">
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => setVisibleCount((prev) => prev + 6)}
                >
                  Mostrar más negocios ({filteredBusinesses.length - visibleCount} restantes)
                </Button>
              </div>
            )}
          </>
        )}

        {/* Direct Purchase Product Showcase (Add to Cart without leaving Directory) */}
        {(() => {
          const directProducts = filteredBusinesses.flatMap((biz) =>
            biz.products.map((prod) => ({ business: biz, product: prod }))
          );
          if (directProducts.length === 0) return null;
          return (
            <section
              id="productos-directorio"
              aria-label="Productos disponibles para agregar al carrito"
              className="pt-8 mt-4 border-t border-border/70 space-y-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
                    Productos para pedir en línea
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Agrega artículos directamente al carrito y realiza tu pedido por establecimiento.
                  </p>
                </div>
                <span className="text-xs text-ink-muted tabular-nums">
                  {directProducts.length}{' '}
                  {directProducts.length === 1 ? 'producto' : 'productos'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {directProducts.slice(0, 8).map(({ business: biz, product: prod }) => (
                  <ProductCard
                    key={`${biz.id}-${prod.id}`}
                    business={biz}
                    product={prod}
                    showBusinessLink
                  />
                ))}
              </div>
            </section>
          );
        })()}

        <div className="pt-2 text-center sm:text-left">
          <Link
            to="/registrar-negocio"
            className="text-xs font-medium text-ink-muted hover:text-brand transition-colors"
          >
            ¿Tienes un establecimiento? Regístralo en el directorio
          </Link>
        </div>
      </div>

      {/* Advanced Filters Modal */}
      <Modal
        open={isFiltersModalOpen}
        onClose={() => setIsFiltersModalOpen(false)}
        title="Filtros del directorio"
        description="Combina ubicación, modalidad, tipo de negocio y características."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={resetAllFilters}>
              Limpiar todo
            </Button>
            <Button variant="brand" onClick={() => setIsFiltersModalOpen(false)}>
              Ver {filteredBusinesses.length} resultados
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Ubicación (Ciudad)"
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
            >
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city === 'Todas' ? 'Todas las ciudades' : city}
                </option>
              ))}
            </Select>

            <Select
              label="Tipo de negocio"
              value={selectedType}
              onChange={(e) =>
                setSelectedType(e.target.value as 'Todos' | BusinessType)
              }
            >
              {BUSINESS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Modalidad"
              value={selectedModality}
              onChange={(e) =>
                setSelectedModality(e.target.value as 'Todas' | BusinessModality)
              }
            >
              {MODALITIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>

            <Select
              label="Disponibilidad de catálogo"
              value={serviceAvailability}
              onChange={(e) =>
                setServiceAvailability(
                  e.target.value as 'all' | 'products' | 'services'
                )
              }
            >
              <option value="all">Productos y servicios</option>
              <option value="products">Solo con productos publicados</option>
              <option value="services">Solo con servicios disponibles</option>
            </Select>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-ink">
              Características del establecimiento
            </span>
            <div className="flex flex-wrap gap-2">
              {FEATURE_OPTIONS.map((feat) => {
                const active = selectedFeatures.includes(feat);
                return (
                  <button
                    key={feat}
                    type="button"
                    onClick={() => toggleFeature(feat)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-primary text-primary-fg border-primary'
                        : 'bg-canvas text-ink-muted border-border hover:text-ink'
                    )}
                  >
                    {feat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-border flex flex-wrap gap-5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={onlyOpenNow}
                onChange={(e) => setOnlyOpenNow(e.target.checked)}
                className="rounded border-border-strong text-brand focus:ring-brand"
              />
              Solo establecimientos abiertos ahora
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithRating}
                onChange={(e) => setOnlyWithRating(e.target.checked)}
                className="rounded border-border-strong text-brand focus:ring-brand"
              />
              Solo negocios con calificación real publicada
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
