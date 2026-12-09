import { Link, useSearchParams } from 'react-router-dom';
import { BrandLogo, Button } from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { MarketplaceExplorer } from '../../components/marketplace/MarketplaceExplorer';

const MarketplacePage = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const searchQuery = searchParams.get('q') ?? '';
  const onlyFavorites = searchParams.get('favoritos') === '1';

  const handleSearchChange = (q: string) => {
    const next = new URLSearchParams(searchParams);
    if (q) next.set('q', q);
    else next.delete('q');
    setSearchParams(next, { replace: true });
  };

  const handleFavoritesChange = (val: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set('favoritos', '1');
    else next.delete('favoritos');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketplaceHeader
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        hideMobileSearch
        onShowFavorites={() => {
          handleFavoritesChange(!onlyFavorites);
          const el = document.getElementById('resultados-directorio');
          el?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      <main className="flex-1 pb-16">
        <MarketplaceExplorer
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          showHero
          onlyFavorites={onlyFavorites}
          onOnlyFavoritesChange={handleFavoritesChange}
        />

        {/* Ecosystem Bridge Banner */}
        <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 mt-16">
          <div className="rounded-2xl bg-rail text-rail-fg border border-rail-border overflow-hidden">
            <div className="h-1 w-full bg-brand-gradient" aria-hidden="true" />
            <div className="p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-semibold text-cyan">
                  Ecosistema DigitalizandoMX
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold">
                  ¿Administras un negocio o estás por emprender?
                </h2>
                <p className="text-sm text-rail-muted leading-relaxed">
                  Además de aparecer en el directorio, puedes organizar tu negocio con nuestra Guía para emprender, módulo de Finanzas, Sistema POS con QR CoDi y Asistente IA empresarial.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 shrink-0">
                <Link to="/registrar-negocio">
                  <Button variant="brand" size="lg" className="w-full sm:w-auto">
                    Registrar mi negocio
                  </Button>
                </Link>
                <Link to="/ecosistema">
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full sm:w-auto bg-transparent text-rail-fg border-rail-border hover:bg-white/10"
                  >
                    Conocer herramientas
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Public Marketplace Footer */}
      <footer className="bg-surface border-t border-border py-10 px-4 sm:px-6 lg:px-10">
        <div className="max-w-[1360px] mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-2">
            <BrandLogo size="sm" />
            <p className="text-xs text-ink-muted max-w-md">
              Directorio demostrativo de negocios locales y ecosistema digital para emprendedores y PyMEs en México.
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-ink-muted" aria-label="Enlaces del pie de página">
            <Link to="/" className="hover:text-ink">Explorar negocios</Link>
            <Link to="/ecosistema" className="hover:text-ink">Conocer DigitalizandoMX</Link>
            <Link to="/registrar-negocio" className="hover:text-ink">Registrar negocio</Link>
            <Link to="/app/guide" className="hover:text-ink">Guía para emprender</Link>
            <Link to="/app/finance" className="hover:text-ink">Finanzas</Link>
            <Link to="/app/pos" className="hover:text-ink">Sistema POS</Link>
            <Link to="/app/ai" className="hover:text-ink">Asistente IA</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
};

export default MarketplacePage;
