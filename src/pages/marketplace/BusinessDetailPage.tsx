import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Store } from 'lucide-react';
import { Button, EmptyState } from '../../components/ui';
import { MarketplaceHeader } from '../../components/marketplace/MarketplaceHeader';
import { BusinessProfileView } from '../../components/marketplace/BusinessProfileView';
import { useApp } from '../../store/AppContext';

const BusinessDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { businesses } = useApp();
  const [searchQuery, setSearchQuery] = React.useState('');

  const business = businesses.find((b) => b.id === id);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketplaceHeader
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectSuggestion={(val) =>
          navigate(`/?q=${encodeURIComponent(val)}#resultados-directorio`)
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {!business ? (
          <EmptyState
            icon={<Store className="w-6 h-6" />}
            title="Establecimiento no encontrado"
            description="La ficha que buscas no existe o pertenecía a una sesión anterior."
            action={
              <Link to="/">
                <Button variant="brand">Volver al directorio</Button>
              </Link>
            }
          />
        ) : (
          <BusinessProfileView business={business} backTo="/" />
        )}
      </main>
    </div>
  );
};

export default BusinessDetailPage;
