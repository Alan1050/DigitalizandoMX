import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Heart,
  Share2,
  MapPin,
  Clock,
  Phone,
  Mail,
  Globe,
  MessageCircle,
  Check,
  Images,
  Star,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  MediaImage,
  Modal,
  Textarea,
  useToast,
} from '../ui';
import { useApp } from '../../store/AppContext';
import type { DirectoryBusiness } from '../../types';
import { ProductCard } from './ProductCard';

interface BusinessProfileViewProps {
  business: DirectoryBusiness;
  backTo?: string;
  backLabel?: string;
  isPreview?: boolean;
}

export function BusinessProfileView({
  business,
  backTo = '/',
  backLabel = 'Volver al directorio',
  isPreview = false,
}: BusinessProfileViewProps) {
  const location = useLocation();
  const { favoriteBusinessIds, toggleFavoriteBusiness } = useApp();
  const { showToast } = useToast();

  const [isGalleryOpen, setIsGalleryOpen] = React.useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = React.useState(0);
  const [isContactModalOpen, setIsContactModalOpen] = React.useState(false);
  const [contactSubject, setContactSubject] = React.useState('');
  const [contactMessage, setContactMessage] = React.useState('');

  const isFavorite = favoriteBusinessIds.includes(business.id);
  const allPhotos = React.useMemo(() => {
    const list = [business.coverImage, ...business.galleryImages].filter(Boolean);
    return Array.from(new Set(list));
  }, [business.coverImage, business.galleryImages]);

  const handleShare = () => {
    const url = window.location.href;
    navigator.clipboard?.writeText(url);
    showToast({
      variant: 'info',
      title: 'Enlace copiado',
      description: `Enlace de ${business.name} copiado para compartir.`,
    });
  };

  const handleToggleFav = () => {
    if (isPreview) return;
    void toggleFavoriteBusiness(business.id).then(() => showToast({
      variant: 'info', title: isFavorite ? 'Quitado de favoritos' : 'Guardado en favoritos',
      description: `${business.name} ${isFavorite ? 'se retiró de' : 'se guardó en'} tus favoritos.`,
    })).catch((error: unknown) => showToast({
      variant: 'danger', title: 'No se pudo guardar',
      description: error instanceof Error ? error.message : 'No se pudo actualizar favoritos.',
    }));
  };

  const handleSendInquiry = (e: React.FormEvent) => {
    e.preventDefault();
    setIsContactModalOpen(false);
    setContactSubject('');
    setContactMessage('');
    showToast({
      variant: 'info',
      title: 'Consulta preparada (entorno demo)',
      description:
        'Esta vista previa no envía mensajes a un servidor. Puedes usar los enlaces directos de WhatsApp, llamada o correo.',
    });
  };

  const openServiceInquiry = (serviceName: string) => {
    setContactSubject(`Consulta sobre: ${serviceName}`);
    setIsContactModalOpen(true);
  };

  return (
    <div className="space-y-8 pb-20 lg:pb-8">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!isPreview ? (
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {backLabel}
          </Link>
        ) : (
          <span className="text-xs font-medium text-brand">Vista previa del perfil</span>
        )}

        {!isPreview && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Share2 className="w-4 h-4" />}
              onClick={handleShare}
            >
              Compartir
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={
                <Heart
                  className={`w-4 h-4 ${isFavorite ? 'text-accent fill-accent' : ''}`}
                />
              }
              onClick={handleToggleFav}
            >
              {isFavorite ? 'Guardado' : 'Guardar'}
            </Button>
          </div>
        )}
      </div>

      {!isPreview && location.hash === '#categorias' && (
        <Alert variant="info" title="Categorías del directorio">
          Este establecimiento pertenece a la categoría{' '}
          <strong className="text-ink">{business.categoryLabel}</strong>. Para explorar todas las categorías de DigitalizandoMX,{' '}
          <Link to="/#categorias" className="font-semibold text-brand hover:underline">
            ir al explorador de categorías
          </Link>
          .
        </Alert>
      )}

      {/* Title & Quiet Metadata */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span className="font-semibold text-brand">{business.categoryLabel}</span>
          <span>·</span>
          <span>{business.businessType}</span>
          <span>·</span>
          <span>{business.modality}</span>
          {business.isDemoData && (
            <>
              <span>·</span>
              <span>Ficha ilustrativa (demo)</span>
            </>
          )}
        </div>

        <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-ink tracking-tight">
          {business.name}
        </h1>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-brand shrink-0" />
            {business.city}, {business.state} · {business.zone}
          </span>
          {typeof business.rating === 'number' && (
            <span className="inline-flex items-center gap-1 font-semibold text-ink">
              <Star className="w-4 h-4 text-accent fill-accent" />
              {business.rating.toFixed(1)}
              {typeof business.reviewsCount === 'number' &&
                ` (${business.reviewsCount})`}
            </span>
          )}
          {typeof business.openNow === 'boolean' && <span className={business.openNow ? 'text-brand font-medium' : 'text-ink-subtle'}>
            {business.openNow ? 'Abierto ahora' : 'Cerrado en este horario'}
          </span>}
        </div>
      </div>

      {/* Airbnb-style Clean Photo Collage */}
      <section aria-label="Galería fotográfica del establecimiento" className="relative">
        {allPhotos.length === 0 ? (
          <div className="h-56 sm:h-72 rounded-2xl bg-surface-subtle overflow-hidden">
            <MediaImage
              alt={business.name}
              fallbackLabel={business.name}
              className="w-full h-full"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-2xl overflow-hidden bg-surface-subtle">
            <button
              type="button"
              onClick={() => {
                setActivePhotoIdx(0);
                setIsGalleryOpen(true);
              }}
              className={`${
                allPhotos.length > 1 ? 'md:col-span-7' : 'md:col-span-12'
              } aspect-[16/10] md:aspect-auto md:h-[360px] overflow-hidden cursor-pointer group`}
            >
              <MediaImage
                src={allPhotos[0]}
                alt={`${business.name} imagen principal`}
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
            </button>

            {allPhotos.length > 1 && (
              <div className="hidden md:grid md:col-span-5 grid-rows-2 gap-2 h-[360px]">
                {allPhotos.slice(1, 3).map((photo, idx) => (
                  <button
                    key={photo + idx}
                    type="button"
                    onClick={() => {
                      setActivePhotoIdx(idx + 1);
                      setIsGalleryOpen(true);
                    }}
                    className="overflow-hidden cursor-pointer group h-full"
                  >
                    <MediaImage
                      src={photo}
                      alt={`${business.name} galería ${idx + 2}`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {allPhotos.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setActivePhotoIdx(0);
              setIsGalleryOpen(true);
            }}
            className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-surface/95 text-xs font-medium text-ink inline-flex items-center gap-1.5 shadow-sm hover:bg-surface cursor-pointer"
          >
            <Images className="w-4 h-4" />
            Mostrar todas las fotos ({allPhotos.length})
          </button>
        )}
      </section>

      {/* Clean Underline Section Anchors */}
      <nav
        aria-label="Secciones del perfil"
        className="flex flex-wrap items-center gap-6 border-b border-border/80 text-xs font-medium text-ink-muted"
      >
        <a href="#acerca" className="pb-3 hover:text-ink transition-colors">
          Acerca del negocio
        </a>
        <a href="#productos" className="pb-3 hover:text-ink transition-colors">
          Productos ({business.products.length})
        </a>
        <a href="#servicios" className="pb-3 hover:text-ink transition-colors">
          Servicios ({business.services.length})
        </a>
        <a href="#ubicacion" className="pb-3 hover:text-ink transition-colors">
          Ubicación y horarios
        </a>
      </nav>

      {/* Main Two-Column Layout (Clean Open Sections on Left, Single Sticky Contact Card on Right) */}
      <div className="grid lg:grid-cols-12 gap-10 items-start">
        {/* Left 8 Columns: Open Editorial Sections Separated by Hairlines */}
        <div className="lg:col-span-8 space-y-10">
          {/* About & Features */}
          <section id="acerca" className="scroll-mt-24 space-y-5">
            <h2 id="acerca-del-negocio" className="scroll-mt-24 font-display text-xl font-bold text-ink">
              Acerca del negocio
            </h2>
            <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
              {business.about}
            </p>
            <div className="pt-2">
              <h3 className="text-xs font-semibold text-ink mb-3">
                Características del establecimiento
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2.5 gap-x-6">
                {business.features.map((feat) => (
                  <div
                    key={feat}
                    className="flex items-center gap-2.5 text-sm text-ink"
                  >
                    <Check className="w-4 h-4 text-brand shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Products */}
          <section id="productos" className="scroll-mt-24 pt-8 border-t border-border/80 space-y-5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-ink">
                  Productos
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Catálogo ilustrativo del establecimiento
                </p>
              </div>
              <span className="text-xs text-ink-muted">{business.products.length} opciones</span>
            </div>

            {business.products.length === 0 ? (
              <EmptyState
                icon={<ShoppingBag className="w-5 h-5" />}
                title="Este negocio se enfoca en servicios"
                description="Consulta la sección de servicios o contáctalo directamente."
              />
            ) : (
              <div className="grid sm:grid-cols-2 gap-5">
                {business.products.map((prod) => (
                  <ProductCard
                    key={prod.id}
                    business={business}
                    product={prod}
                    isPreview={isPreview}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Services */}
          <section id="servicios" className="scroll-mt-24 pt-8 border-t border-border/80 space-y-5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-ink">
                  Servicios
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Modalidades de atención y solicitud
                </p>
              </div>
              <span className="text-xs text-ink-muted">{business.services.length} servicios</span>
            </div>

            {business.services.length === 0 ? (
              <EmptyState
                icon={<Wrench className="w-5 h-5" />}
                title="Sin servicios adicionales listados"
                description="Revisa los productos o comunícate directamente."
              />
            ) : (
              <div className="divide-y divide-border/80">
                {business.services.map((srv) => (
                  <div key={srv.id} className="py-5 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-ink">
                        {srv.name}
                      </h3>
                      {srv.price && (
                        <span className="text-sm font-semibold text-brand shrink-0">
                          {srv.price}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-ink-muted leading-relaxed">
                      {srv.description}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-ink-muted">
                        <strong className="text-ink font-medium">Solicitud:</strong>{' '}
                        {srv.requestInstructions}
                      </p>
                      <button
                        type="button"
                        onClick={() => openServiceInquiry(srv.name)}
                        className="text-xs font-semibold text-brand hover:underline cursor-pointer shrink-0"
                      >
                        Solicitar información
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Location */}
          <section id="ubicacion" className="scroll-mt-24 pt-8 border-t border-border/80 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-ink">
                Ubicación
              </h2>
              <span className="text-xs text-ink-subtle">Referencia ilustrativa (demo)</span>
            </div>

            <p className="text-sm text-ink-muted flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand shrink-0 mt-0.5" />
              <span>{business.address}</span>
            </p>

            <div className="relative h-56 rounded-2xl bg-surface-subtle overflow-hidden flex items-center justify-center p-4">
              <svg
                viewBox="0 0 600 240"
                className="absolute inset-0 w-full h-full opacity-40"
                aria-hidden="true"
              >
                <path d="M0 60 H600 M0 120 H600 M0 180 H600" stroke="var(--color-border-strong)" strokeWidth="2" />
                <path d="M100 0 V240 M220 0 V240 M360 0 V240 M490 0 V240" stroke="var(--color-border-strong)" strokeWidth="2" />
                <path d="M40 220 L560 30" stroke="var(--color-brand)" strokeWidth="3" strokeDasharray="6 6" />
              </svg>
              <div className="relative z-10 bg-surface rounded-xl px-4 py-3 shadow-sm text-center max-w-sm">
                <div className="w-8 h-8 rounded-full bg-brand-solid text-brand-fg flex items-center justify-center mx-auto mb-1.5">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="text-xs font-semibold text-ink">
                  {business.city}, {business.state}
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  Zona referencial: {business.zone}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Single Clean Sticky Contact & Schedule Card */}
        <aside id="contacto" className="scroll-mt-24 lg:col-span-4 space-y-6 lg:sticky lg:top-20">
          <Card padding="lg" className="space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Contacto y horarios
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Canales demostrativos del establecimiento
              </p>
            </div>

            <div className="space-y-2.5">
              <Button
                variant="brand"
                size="lg"
                className="w-full"
                leftIcon={<MessageCircle className="w-4 h-4" />}
                onClick={() => {
                  setContactSubject(`Consulta para ${business.name}`);
                  setIsContactModalOpen(true);
                }}
              >
                Contactar negocio
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <a href={`tel:${business.phone}`}>
                  <Button variant="outline" size="md" className="w-full" leftIcon={<Phone className="w-4 h-4" />}>
                    Llamar
                  </Button>
                </a>
                <a href={`mailto:${business.email}`}>
                  <Button variant="outline" size="md" className="w-full" leftIcon={<Mail className="w-4 h-4" />}>
                    Correo
                  </Button>
                </a>
              </div>
            </div>

            <div className="pt-4 border-t border-border/80 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-ink">
                <Phone className="w-3.5 h-3.5 text-brand shrink-0" />
                <span className="tabular-nums">{business.phone}</span>
              </div>
              <div className="flex items-center gap-2 text-ink">
                <Mail className="w-3.5 h-3.5 text-brand shrink-0" />
                <span className="truncate">{business.email}</span>
              </div>
              {business.website && (
                <div className="flex items-center gap-2 text-ink">
                  <Globe className="w-3.5 h-3.5 text-brand shrink-0" />
                  <a
                    href={business.website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand hover:underline truncate"
                  >
                    {business.website}
                  </a>
                </div>
              )}
            </div>

            {/* Schedule integrated cleanly inside the same card */}
            <div className="pt-4 border-t border-border/80 space-y-2.5">
              <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-brand" />
                Horarios
              </div>
              <dl className="space-y-1.5 text-xs">
                {business.schedule.map((row) => (
                  <div
                    key={row.day}
                    className="flex items-center justify-between gap-2"
                  >
                    <dt className="text-ink-muted">{row.day}</dt>
                    <dd className="font-medium text-ink tabular-nums">{row.hours}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {business.socials && Object.values(business.socials).some(Boolean) && (
              <div className="pt-4 border-t border-border/80 flex flex-wrap gap-3 text-xs font-medium text-ink-muted">
                {business.socials.instagram && (
                  <a href={business.socials.instagram} target="_blank" rel="noreferrer" className="hover:text-brand">
                    Instagram
                  </a>
                )}
                {business.socials.facebook && (
                  <a href={business.socials.facebook} target="_blank" rel="noreferrer" className="hover:text-brand">
                    Facebook
                  </a>
                )}
                {business.socials.tiktok && (
                  <a href={business.socials.tiktok} target="_blank" rel="noreferrer" className="hover:text-brand">
                    TikTok
                  </a>
                )}
                {business.socials.linkedin && (
                  <a href={business.socials.linkedin} target="_blank" rel="noreferrer" className="hover:text-brand">
                    LinkedIn
                  </a>
                )}
              </div>
            )}
          </Card>

          {!isPreview && (
            <div className="px-1 text-xs text-ink-muted">
              ¿Administras un negocio?{' '}
              <Link to="/ecosistema" className="font-medium text-brand hover:underline">
                Conoce las herramientas de DigitalizandoMX
              </Link>
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Sticky Bottom Contact Bar */}
      {!isPreview && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-border px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink truncate">{business.name}</div>
            <div className="text-[11px] text-ink-muted truncate">
              {business.city} · {business.openNow ? 'Abierto' : 'Cerrado'}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleToggleFav}
              aria-label="Favorito"
            >
              <Heart
                className={`w-4 h-4 ${isFavorite ? 'text-accent fill-accent' : ''}`}
              />
            </Button>
            <Button
              variant="brand"
              size="sm"
              onClick={() => {
                setContactSubject(`Consulta para ${business.name}`);
                setIsContactModalOpen(true);
              }}
            >
              Contactar
            </Button>
          </div>
        </div>
      )}

      {/* Lightbox Gallery Modal */}
      <Modal
        open={isGalleryOpen}
        onClose={() => setIsGalleryOpen(false)}
        title={`Galería — ${business.name}`}
        size="xl"
      >
        <div className="space-y-4">
          <div className="aspect-[16/10] rounded-xl overflow-hidden bg-surface-subtle">
            <MediaImage
              src={allPhotos[activePhotoIdx]}
              alt={`${business.name} foto ${activePhotoIdx + 1}`}
              className="w-full h-full object-cover"
            />
          </div>
          {allPhotos.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {allPhotos.map((photo, idx) => (
                <button
                  key={photo + idx}
                  type="button"
                  onClick={() => setActivePhotoIdx(idx)}
                  className={`w-20 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                    idx === activePhotoIdx ? 'border-brand' : 'border-transparent'
                  }`}
                >
                  <MediaImage
                    src={photo}
                    alt={`Miniatura ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Contact Inquiry Modal */}
      <Modal
        open={isContactModalOpen}
        onClose={() => setIsContactModalOpen(false)}
        title={`Contactar a ${business.name}`}
        description="Formulario demostrativo sin envío real a servidor."
      >
        <form onSubmit={handleSendInquiry} className="space-y-4">
          <Alert variant="info">
            Al ser un establecimiento de demostración, este formulario no envía mensajes reales.
          </Alert>
          <Input
            label="Asunto"
            value={contactSubject}
            onChange={(e) => setContactSubject(e.target.value)}
            placeholder="Cotización, disponibilidad o cita"
            required
          />
          <Textarea
            label="Mensaje"
            value={contactMessage}
            onChange={(e) => setContactMessage(e.target.value)}
            placeholder="Describe lo que necesitas..."
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <a
              href={`https://wa.me/${business.whatsapp}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-brand hover:underline"
            >
              Abrir enlace WhatsApp demo
            </a>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIsContactModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="brand">
                Simular preparación
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
