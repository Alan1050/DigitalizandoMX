import React from 'react';
import { Link } from 'react-router-dom';
import { Plus, ExternalLink } from 'lucide-react';
import { Button, Input } from '../../../components/ui';
import { MarketplaceExplorer } from '../../../components/marketplace/MarketplaceExplorer';

const DirectoryPage = () => {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [onlyFavorites, setOnlyFavorites] = React.useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Directorio de negocios
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Explora el marketplace comercial o registra tu establecimiento desde el panel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/">
            <Button variant="outline" size="md" leftIcon={<ExternalLink className="w-4 h-4" />}>
              Vista pública
            </Button>
          </Link>
          <Link to="/registrar-negocio">
            <Button variant="brand" size="md" leftIcon={<Plus className="w-4 h-4" />}>
              Registrar negocio
            </Button>
          </Link>
        </div>
      </div>

      <div className="max-w-xl">
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar establecimientos, productos o servicios..."
          aria-label="Buscar en el directorio"
        />
      </div>

      <MarketplaceExplorer
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        showHero={false}
        onlyFavorites={onlyFavorites}
        onOnlyFavoritesChange={setOnlyFavorites}
      />
    </div>
  );
};

export default DirectoryPage;
