import { Link } from 'react-router-dom';
import { Heart, Star, MapPin } from 'lucide-react';
import { MediaImage } from '../ui';
import { useApp } from '../../store/AppContext';
import type { DirectoryBusiness } from '../../types';
import { cn } from '../../utils/cn';

interface BusinessCardProps {
  business: DirectoryBusiness;
  onSaveToast?: (saved: boolean, name: string) => void;
  onSaveError?: (message: string) => void;
  priority?: boolean;
}

export function BusinessCard({
  business,
  onSaveToast,
  onSaveError,
  priority = false,
}: BusinessCardProps) {
  const { favoriteBusinessIds, toggleFavoriteBusiness } = useApp();
  const isFavorite = favoriteBusinessIds.includes(business.id);

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void toggleFavoriteBusiness(business.id)
      .then(() => onSaveToast?.(!isFavorite, business.name))
      .catch((error: unknown) => onSaveError?.(error instanceof Error ? error.message : 'No se pudo actualizar favoritos.'));
  };

  const offerCount = business.products.length + business.services.length;

  return (
    <article className="group flex flex-col rounded-2xl transition-transform duration-200 hover:-translate-y-0.5">
      {/* Clean Protagonist Photo Surface */}
      <Link
        to={`/negocio/${business.id}`}
        className="block relative aspect-[4/3] rounded-2xl bg-surface-subtle border border-border/50 overflow-hidden"
      >
        <MediaImage
          src={business.coverImage}
          alt={business.name}
          fallbackLabel={business.name}
          priority={priority}
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        {business.featured && (
          <span className="absolute top-3.5 left-3.5 px-2.5 py-1 rounded-full bg-surface/92 backdrop-blur-xs text-ink text-[11px] font-semibold shadow-xs">
            Destacado · Demo
          </span>
        )}

        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={
            isFavorite
              ? `Quitar ${business.name} de favoritos`
              : `Guardar ${business.name} en favoritos`
          }
          aria-pressed={isFavorite}
          className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-xs text-white flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer"
        >
          <Heart
            className={cn(
              'w-4 h-4 transition-colors',
              isFavorite ? 'text-accent fill-accent' : 'text-white'
            )}
          />
        </button>
      </Link>

      {/* Spacious Typographic Hierarchy Below Photo */}
      <Link to={`/negocio/${business.id}`} className="pt-4 px-0.5 space-y-2 block">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h3 className="font-display text-base font-semibold text-ink group-hover:text-brand transition-colors line-clamp-1">
              {business.name}
            </h3>
            <p className="text-xs font-medium text-brand">
              {business.categoryLabel}
            </p>
          </div>

          {typeof business.rating === 'number' ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink tabular-nums shrink-0 pt-0.5">
              <Star className="w-3.5 h-3.5 text-accent fill-accent" />
              {business.rating.toFixed(1)}
            </span>
          ) : (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-xs font-medium shrink-0 pt-0.5',
                business.openNow === true ? 'text-cyan-text' : 'text-ink-subtle'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  business.openNow === true ? 'bg-cyan-text' : 'bg-ink-subtle'
                )}
              />
              {business.openNow === true ? 'Abierto' : business.openNow === false ? 'Cerrado' : 'Horario no disponible'}
            </span>
          )}
        </div>

        <p className="text-xs text-ink-muted inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
          <span>
            {business.city}, {business.state}
          </span>
        </p>

        <p className="text-[13px] text-ink-muted line-clamp-2 leading-relaxed">
          {business.shortDescription}
        </p>

        <div className="pt-1 flex items-center justify-between text-xs text-ink-subtle">
          <span>
            {business.modality}
            {offerCount > 0 ? ` · ${offerCount} en catálogo` : ''}
          </span>
          <span className="font-medium text-brand opacity-0 group-hover:opacity-100 transition-opacity">
            Explorar
          </span>
        </div>
      </Link>
    </article>
  );
}
