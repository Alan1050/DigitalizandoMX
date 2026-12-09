import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button, EmptyState } from '../components/ui';

interface NotFoundViewProps {
  homeTo?: string;
  homeLabel?: string;
}

export function NotFoundView({
  homeTo = '/',
  homeLabel = 'Explorar negocios',
}: NotFoundViewProps) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="max-w-md w-full">
        <EmptyState
          icon={<Compass className="w-6 h-6" />}
          title="Página no encontrada"
          description="La ruta solicitada no existe o fue movida dentro de DigitalizandoMX."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link to={homeTo}>
                <Button variant="brand" size="md">
                  {homeLabel}
                </Button>
              </Link>
              <Link to="/ecosistema">
                <Button variant="outline" size="md">
                  Sobre DigitalizandoMX
                </Button>
              </Link>
            </div>
          }
        />
      </div>
    </div>
  );
}
