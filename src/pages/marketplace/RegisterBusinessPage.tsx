import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Trash2,
  Eye,
  Store,
} from 'lucide-react';
import {
  Alert,
  Badge,
  BrandLogo,
  Button,
  Card,
  Input,
  Select,
  Textarea,
  ThemeSelector,
  useToast,
} from '../../components/ui';
import { BusinessCard } from '../../components/marketplace/BusinessCard';
import { BusinessProfileView } from '../../components/marketplace/BusinessProfileView';
import { ImageUpload } from '../../components/ui/ImageUpload';
import { BusinessLocationFields } from '../../components/business/BusinessLocationFields';
import type { StoredImageReference } from '../../services/storage/CloudflareStorageService';
import { listOwnedBusinesses, saveBusiness } from '../../services/firestore/businesses';
import { DIRECTORY_CATEGORIES, getCategoryLabel } from '../../data/categories';
import { useApp } from '../../store/AppContext';
import type {
  BusinessCategoryId,
  BusinessModality,
  BusinessProductItem,
  BusinessServiceItem,
  BusinessType,
  DirectoryBusiness,
} from '../../types';
import type { BusinessLocation } from '../../types/location';
import type { BusinessSystemId } from '../../types/systems';
import { SystemSelectionCards } from '../../components/systems/SystemSelectionCards';
import { buildSystemConfiguration, normalizeEnabledSystems } from '../../services/systems/systemSelection';

const STEPS = [
  { num: 1, title: 'Identidad y giro' },
  { num: 2, title: 'Ubicación y contacto' },
  { num: 3, title: 'Fotos, productos y servicios' },
  { num: 4, title: 'Vista previa y guardar' },
];

const FEATURE_TAGS = [
  'Acepta CoDi',
  'Envío local',
  'Envío a domicilio',
  'Facturación CFDI',
  'Citas en línea',
  'Wi-Fi',
  'Pet friendly',
  'Atención WhatsApp',
];

function formatLocationAddress(location: BusinessLocation): string {
  const street = [location.street, location.exteriorNumber].filter(Boolean).join(' ');
  const interior = location.interiorNumber ? `Interior ${location.interiorNumber}` : '';
  return [street, interior, location.settlementName, location.postalCode, location.localityName, location.municipalityName, location.stateName].filter(Boolean).join(', ');
}

const RegisterBusinessPage = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, authReady, refreshOwnedBusinesses } = useApp();
  const { showToast } = useToast();

  const [step, setStep] = React.useState(1);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  // Step 1: Identity
  const [name, setName] = React.useState('');
  const [categoryId, setCategoryId] = React.useState<BusinessCategoryId>('tiendas');
  const [businessType, setBusinessType] =
    React.useState<BusinessType>('Tienda local');
  const [modality, setModality] =
    React.useState<BusinessModality>('Presencial y digital');
  const [shortDescription, setShortDescription] = React.useState('');
  const [about, setAbout] = React.useState('');
  const [enabledSystems, setEnabledSystems] = React.useState<BusinessSystemId[]>([]);

  // Step 2: Location, schedule, contact, socials
  const [location, setLocation] = React.useState<BusinessLocation>({ countryCode: 'MX', countryName: 'México' });
  const [phone, setPhone] = React.useState('');
  const [whatsapp, setWhatsapp] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [website, setWebsite] = React.useState('');
  const [instagram, setInstagram] = React.useState('');
  const [facebook, setFacebook] = React.useState('');
  const [tiktok, setTiktok] = React.useState('');
  const [weekdayHours, setWeekdayHours] = React.useState('');
  const [saturdayHours, setSaturdayHours] = React.useState('');

  // Step 3: Photos, features, products, services
  const [businessDraftId, setBusinessDraftId] = React.useState<string>(() => crypto.randomUUID());
  const [coverImage, setCoverImage] = React.useState<StoredImageReference>();
  const [extraImage, setExtraImage] = React.useState<StoredImageReference>();
  const [draftCreated, setDraftCreated] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [features, setFeatures] = React.useState<string[]>([]);

  const [products, setProducts] = React.useState<BusinessProductItem[]>([]);
  const [prodName, setProdName] = React.useState('');
  const [prodCategory, setProdCategory] = React.useState('Catálogo');
  const [prodPrice, setProdPrice] = React.useState('');
  const [prodDesc, setProdDesc] = React.useState('');

  const [services, setServices] = React.useState<BusinessServiceItem[]>([]);
  const [srvName, setSrvName] = React.useState('');
  const [srvPrice, setSrvPrice] = React.useState('');
  const [srvDesc, setSrvDesc] = React.useState('');
  const [srvInstructions, setSrvInstructions] = React.useState(
    'Solicita disponibilidad o cotización por WhatsApp o correo.'
  );

  React.useEffect(() => {
    if (!authReady || !isAuthenticated || !user.id || draftCreated) return;
    let cancelled = false;
    void listOwnedBusinesses(user.id).then((businesses) => {
      const draft = businesses.filter((business) => business.status === 'draft')
        .sort((a, b) => String(b.updatedAt ?? b.createdAt).localeCompare(String(a.updatedAt ?? a.createdAt)))[0];
      if (!draft || cancelled) return;
      setBusinessDraftId(draft.businessId);
      setName(String(draft.name ?? ''));
      setCategoryId(draft.categoryId);
      setBusinessType(draft.businessType ?? 'Tienda local');
      setModality(draft.modality ?? 'Presencial y digital');
      setShortDescription(draft.shortDescription ?? ''); setAbout(draft.about ?? '');
      setEnabledSystems(normalizeEnabledSystems(draft.enabledSystems));
      setLocation(draft.location ?? { countryCode: 'MX', countryName: 'México' });
      setPhone(draft.phone ?? ''); setWhatsapp(draft.whatsapp ?? ''); setEmail(draft.email ?? '');
      setWebsite(draft.website ?? ''); setInstagram(draft.socials?.instagram ?? ''); setFacebook(draft.socials?.facebook ?? ''); setTiktok(draft.socials?.tiktok ?? '');
      setWeekdayHours(draft.schedule?.[0]?.hours ?? ''); setSaturdayHours(draft.schedule?.[1]?.hours ?? '');
      setFeatures(draft.features ?? []); setProducts(draft.products ?? []); setServices(draft.services ?? []);
      setCoverImage(draft.coverImage && typeof draft.coverImage === 'object' ? draft.coverImage as unknown as StoredImageReference : undefined);
      const gallery = Array.isArray(draft.galleryImages) ? draft.galleryImages[0] : undefined;
      setExtraImage(gallery && typeof gallery === 'object' ? gallery as unknown as StoredImageReference : undefined);
      setDraftCreated(true); setStep(3);
    }).catch((error: unknown) => {
      if (!cancelled) showToast({ variant: 'danger', title: 'No se pudo recuperar el borrador', description: error instanceof Error ? error.message : 'Error de Firestore.' });
    });
    return () => { cancelled = true; };
  }, [authReady, isAuthenticated, user.id, draftCreated, showToast]);

  const toggleFeature = (feat: string) => {
    setFeatures((prev) =>
      prev.includes(feat) ? prev.filter((f) => f !== feat) : [...prev, feat]
    );
  };

  const addProductDraft = () => {
    if (!prodName.trim()) return;
    setProducts((prev) => [
      ...prev,
      {
        id: `draft-p-${prev.length + 1}-${prodName.length}`,
        name: prodName.trim(),
        category: prodCategory.trim() || 'General',
        price: prodPrice.trim() || undefined,
        description: prodDesc.trim(),
        available: true,
      },
    ]);
    setProdName('');
    setProdPrice('');
    setProdDesc('');
  };

  const addServiceDraft = () => {
    if (!srvName.trim()) return;
    setServices((prev) => [
      ...prev,
      {
        id: `draft-s-${prev.length + 1}-${srvName.length}`,
        name: srvName.trim(),
        price: srvPrice.trim() || undefined,
        description: srvDesc.trim(),
        features: features.slice(0, 2),
        requestInstructions: srvInstructions.trim(),
      },
    ]);
    setSrvName('');
    setSrvPrice('');
    setSrvDesc('');
  };

  const validateStep = (currentStep: number): boolean => {
    const next: Record<string, string> = {};
    if (currentStep === 1) {
      if (!name.trim()) next.name = 'Ingresa el nombre comercial del negocio.';
      if (!shortDescription.trim())
        next.shortDescription = 'Escribe una descripción breve para la tarjeta.';
      if (enabledSystems.length < 1 || enabledSystems.length > 2)
        next.enabledSystems = 'Selecciona uno o dos sistemas para el negocio.';
    }
    if (currentStep === 2) {
      if (!location.stateCode || !location.municipalityCode || !location.localityCode) next.city = 'Selecciona estado, municipio y localidad del negocio.';
      if (!phone.trim() && !email.trim()) {
        next.phone = 'Agrega al menos un teléfono o correo de contacto.';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    if (step === 2) { void startBusinessDraft(); return; }
    setStep((prev) => Math.min(4, prev + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startBusinessDraft = async () => {
    if (!authReady) { showToast({ variant: 'info', title: 'Validando sesión', description: 'Espera a que termine la validación de Firebase.' }); return; }
    if (!isAuthenticated || !user.id) { navigate('/login', { state: { from: '/registrar-negocio' } }); return; }
    try {
      const city = location.localityName ?? location.municipalityName ?? '';
      const address = formatLocationAddress(location);
      const fields = { name: name.trim(), categoryId, categoryLabel: getCategoryLabel(categoryId), city, state: location.stateName ?? '', zone: location.settlementName ?? '', address, location, enabledSystems, systemConfiguration: buildSystemConfiguration(enabledSystems), systemsConfigurationVersion: 1 };
      await saveBusiness(user.id, businessDraftId, fields);
      setDraftCreated(true); setStep(3); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (cause) { showToast({ variant: 'danger', title: 'No se pudo guardar el borrador', description: cause instanceof Error ? cause.message : 'Error de Firestore.' }); }
  };

  const updateCoverReference = async (image?: StoredImageReference) => {
    if (!user.id) throw new Error('Inicia sesión para administrar fotografías.');
    if (draftCreated) await saveBusiness(user.id, businessDraftId, { coverImage: image ?? null });
    setCoverImage(image);
  };
  const updateGalleryReference = async (image?: StoredImageReference) => {
    if (!user.id) throw new Error('Inicia sesión para administrar fotografías.');
    if (draftCreated) await saveBusiness(user.id, businessDraftId, { galleryImages: image ? [image] : [] });
    setExtraImage(image);
  };

  const goPrev = () => {
    setStep((prev) => Math.max(1, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const draftBusiness: DirectoryBusiness = {
    id: businessDraftId,
    name: name.trim(),
    categoryId,
    categoryLabel: getCategoryLabel(categoryId),
    businessType,
    modality,
    city: location.localityName ?? location.municipalityName ?? '',
    state: location.stateName ?? '',
    zone: location.settlementName ?? '',
    address: formatLocationAddress(location),
    location,
    phone: phone.trim(),
    whatsapp: (whatsapp || phone).replace(/\D/g, ''),
    email: email.trim(),
    website: website.trim() || undefined,
    socials: {
      instagram: instagram.trim() || undefined,
      facebook: facebook.trim() || undefined,
      tiktok: tiktok.trim() || undefined,
    },
    shortDescription: shortDescription.trim(),
    about: about.trim(),
    features,
    schedule: [
      { day: 'Lunes a Viernes', hours: weekdayHours },
      { day: 'Sábado', hours: saturdayHours },
    ],
    products,
    services,
    tags: [getCategoryLabel(categoryId), ...features.slice(0, 2)],
    coverImage: coverImage?.publicUrl ?? '',
    galleryImages: extraImage?.publicUrl ? [extraImage.publicUrl] : [],
    createdAt: new Date().toISOString(),
  };

  const handleConfirmSave = async () => {
    if (!user.id || !draftCreated) { showToast({ variant: 'danger', title: 'Borrador no disponible', description: 'Inicia sesión y crea primero el borrador.' }); return; }
    setSaving(true);
    const finalRecord: DirectoryBusiness = {
      ...draftBusiness,
    };
    try {
      await saveBusiness(user.id, businessDraftId, { ...finalRecord, status: 'draft', enabledSystems, systemConfiguration: buildSystemConfiguration(enabledSystems), systemsConfigurationVersion: 1, coverImage: coverImage ?? null, galleryImages: extraImage ? [extraImage] : [] });
      await refreshOwnedBusinesses();
      showToast({ variant: 'success', title: 'Borrador guardado', description: 'El negocio se guardó en Firestore y sigue pendiente de publicación.' });
      navigate('/app');
    } catch (cause) { showToast({ variant: 'danger', title: 'No se pudo guardar el negocio', description: cause instanceof Error ? cause.message : 'Error de Firestore.' }); }
    finally { setSaving(false); }
  };

  const fieldClass = 'h-11 rounded-xl px-3.5';
  const areaBriefClass = 'min-h-[80px] rounded-xl p-3.5';
  const areaAboutClass = 'min-h-[104px] rounded-xl p-3.5';

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-surface/92 backdrop-blur-md border-b border-border/70">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 h-[72px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="shrink-0">
              <BrandLogo size="sm" />
            </Link>
            <Badge variant="neutral" className="hidden md:inline-flex shrink-0">
              Registro de negocio
            </Badge>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ThemeSelector variant="dropdown" />
            <Link to="/" className="shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="h-9 px-3 rounded-lg whitespace-nowrap"
                leftIcon={<ArrowLeft className="w-4 h-4" />}
              >
                <span className="hidden sm:inline">Volver al directorio</span>
                <span className="sm:hidden">Directorio</span>
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-8 lg:py-9 space-y-6 sm:space-y-7">
        {/* Progress Header */}
        <div className="space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand">
              <span>Registro en DigitalizandoMX</span>
              <span className="text-ink-subtle font-normal md:hidden">· Catálogo DigitalizandoMX</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-[2rem] font-bold text-ink tracking-tight leading-tight">
              Registra tu negocio en DigitalizandoMX
            </h1>
            <p className="text-sm sm:text-base text-ink-muted max-w-3xl leading-relaxed">
              Completa el perfil paso a paso y guarda el avance en tu cuenta.
            </p>
          </div>

          {/* Mobile Compact Step Indicator (< sm, zero overflow & readable typography) */}
          <div className="sm:hidden rounded-2xl border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-mono text-brand font-semibold">
                  Paso 0{step} de 0{STEPS.length}
                </div>
                <div className="text-sm font-semibold text-ink mt-0.5 leading-snug">
                  {STEPS[step - 1].title}
                </div>
              </div>
              <span className="text-xs font-medium text-ink-muted shrink-0">
                {Math.round((step / STEPS.length) * 100)}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="Pasos del registro">
              {STEPS.map((item) => {
                const active = step === item.num;
                const done = step > item.num;
                return (
                  <button
                    key={item.num}
                    type="button"
                    disabled={item.num >= step}
                    onClick={() => {
                      if (item.num < step) setStep(item.num);
                    }}
                    aria-label={`Paso ${item.num}: ${item.title}`}
                    aria-current={active ? 'step' : undefined}
                    className={`h-2 rounded-full transition-colors ${
                      active
                        ? 'bg-brand-solid'
                        : done
                        ? 'bg-brand/45 cursor-pointer'
                        : 'bg-surface-subtle border border-border/60'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Tablet (2x2) & Desktop (4 equal columns across full 1280px width) */}
          <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            {STEPS.map((item) => {
              const active = step === item.num;
              const done = step > item.num;
              return (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => {
                    if (item.num < step) setStep(item.num);
                  }}
                  aria-current={active ? 'step' : undefined}
                  className={`min-h-[76px] p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-1.5 ${
                    active
                      ? 'bg-primary text-primary-fg border-primary'
                      : done
                      ? 'bg-brand-soft text-ink border-brand/30 cursor-pointer'
                      : 'bg-surface text-ink-muted border-border'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span>Paso 0{item.num}</span>
                    {done && <Check className="w-4 h-4 text-brand shrink-0" />}
                  </div>
                  <div className="text-sm font-semibold leading-snug">
                    {item.title}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 1: Identity */}
        {step === 1 && (
          <Card padding="none" className="p-6 sm:p-7 lg:p-8 space-y-5 rounded-2xl w-full">
            <div className="pb-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
                1. Identidad comercial y giro
              </h2>
              <span className="text-xs text-ink-subtle">
                Los campos marcados con * son obligatorios
              </span>
            </div>

            <Input
              label="Nombre comercial *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Panadería La Espiga"
              error={errors.name}
              className={fieldClass}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <Select
                label="Categoría *"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value as BusinessCategoryId)}
                className={fieldClass}
              >
                {DIRECTORY_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </Select>

              <Select
                label="Tipo de negocio"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                className={fieldClass}
              >
                <option value="Establecimiento físico">Establecimiento físico</option>
                <option value="Tienda local">Tienda local</option>
                <option value="Servicios especializados">Servicios especializados</option>
                <option value="Negocio digital">Negocio digital</option>
                <option value="Emprendimiento">Emprendimiento</option>
              </Select>

              <Select
                label="Modalidad"
                value={modality}
                onChange={(e) => setModality(e.target.value as BusinessModality)}
                className={fieldClass}
                containerClassName="md:col-span-2 lg:col-span-1"
              >
                <option value="Presencial y digital">Presencial y digital</option>
                <option value="Presencial">Presencial</option>
                <option value="Digital">Digital</option>
              </Select>
            </div>

            <Textarea
              label="Descripción breve (para tarjetas de búsqueda) *"
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Resume en 1 o 2 líneas qué ofreces y qué te distingue..."
              error={errors.shortDescription}
              rows={3}
              className={areaBriefClass}
            />

            <Textarea
              label="Acerca del negocio (para el perfil detallado)"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Cuenta la historia, especialidades, entregas o cobertura de tu negocio..."
              rows={4}
              className={areaAboutClass}
            />
            <SystemSelectionCards value={enabledSystems} onChange={setEnabledSystems} />
            {errors.enabledSystems && <p className="text-sm text-danger" role="alert">{errors.enabledSystems}</p>}
          </Card>
        )}

        {/* Step 2: Location, schedule, contact */}
        {step === 2 && (
          <Card padding="none" className="p-6 sm:p-7 lg:p-8 space-y-5 rounded-2xl w-full">
            <div className="pb-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
                2. Ubicación, horarios y canales de contacto
              </h2>
              <span className="text-xs text-ink-subtle">
                Los campos marcados con * son obligatorios
              </span>
            </div>

            <BusinessLocationFields value={location} onChange={setLocation} />
            {errors.city && <p className="text-sm text-danger">{errors.city}</p>}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Input
                label="Teléfono principal *"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+52 222 000 0000"
                error={errors.phone}
                className={fieldClass}
              />
              <Input
                label="WhatsApp (opcional)"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+52 222 000 0000"
                className={fieldClass}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Input
                label="Correo de contacto"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hola@tunegocio.mx"
                className={fieldClass}
              />
              <Input
                label="Sitio web (opcional)"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://tunegocio.mx"
                className={fieldClass}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <Input
                label="Instagram (URL)"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="https://instagram.com/..."
                className={fieldClass}
              />
              <Input
                label="Facebook (URL)"
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                placeholder="https://facebook.com/..."
                className={fieldClass}
              />
              <Input
                label="TikTok (URL)"
                value={tiktok}
                onChange={(e) => setTiktok(e.target.value)}
                placeholder="https://tiktok.com/@..."
                className={fieldClass}
                containerClassName="md:col-span-2 lg:col-span-1"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-6 border-t border-border/70">
              <Input
                label="Horario Lunes a Viernes"
                value={weekdayHours}
                onChange={(e) => setWeekdayHours(e.target.value)}
                className={fieldClass}
              />
              <Input
                label="Horario Sábado"
                value={saturdayHours}
                onChange={(e) => setSaturdayHours(e.target.value)}
                className={fieldClass}
              />
            </div>
          </Card>
        )}

        {/* Step 3: Photos, Features, Products & Services */}
        {step === 3 && (
          <div className="space-y-6 w-full">
            <Card padding="none" className="p-6 sm:p-7 lg:p-8 space-y-5 rounded-2xl w-full">
              <div className="pb-4 border-b border-border/70">
                <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
                  3. Fotografías y características
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <ImageUpload label="Fotografía principal / portada" businessId={businessDraftId} imageType="cover" value={coverImage} onChange={updateCoverReference} />
                <ImageUpload label="Fotografía adicional (opcional)" businessId={businessDraftId} imageType="gallery" value={extraImage} onChange={updateGalleryReference} />
              </div>

              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-ink">
                  Características y facilidades
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {FEATURE_TAGS.map((feat) => {
                    const active = features.includes(feat);
                    return (
                      <button
                        key={feat}
                        type="button"
                        onClick={() => toggleFeature(feat)}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-brand-solid text-brand-fg border-brand-solid'
                            : 'bg-canvas text-ink-muted border-border hover:border-border-strong'
                        }`}
                      >
                        {feat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>

            {/* Products Builder */}
            <Card padding="none" className="p-6 sm:p-7 lg:p-8 space-y-5 rounded-2xl w-full">
              <h3 className="font-display text-base sm:text-lg font-bold text-ink">
                Productos (opcional)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <Input
                  label="Nombre del producto"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Ej. Bolsa de café 500 g"
                  className={fieldClass}
                />
                <Input
                  label="Categoría"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  className={fieldClass}
                />
                <Input
                  label="Precio (opcional)"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="$240 MXN"
                  className={fieldClass}
                  containerClassName="md:col-span-2 lg:col-span-1"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-end">
                <Input
                  label="Descripción breve"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="Presentación, tamaño o detalles"
                  containerClassName="flex-1 w-full"
                  className={fieldClass}
                />
                <Button
                  variant="outline"
                  onClick={addProductDraft}
                  className="h-11 px-5 rounded-xl shrink-0"
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  Agregar producto
                </Button>
              </div>
              {products.length > 0 && (
                <div className="divide-y divide-border border border-border rounded-xl bg-canvas">
                  {products.map((p) => (
                    <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-ink">{p.name}</span>{' '}
                        <span className="text-ink-muted">· {p.price || 'Sin precio'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setProducts((prev) => prev.filter((item) => item.id !== p.id))
                        }
                        aria-label={`Eliminar ${p.name}`}
                        className="text-ink-muted hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Services Builder */}
            <Card padding="none" className="p-6 sm:p-7 lg:p-8 space-y-5 rounded-2xl w-full">
              <h3 className="font-display text-base sm:text-lg font-bold text-ink">
                Servicios (opcional)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Input
                  label="Nombre del servicio"
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  placeholder="Ej. Asesoría mensual"
                  className={fieldClass}
                />
                <Input
                  label="Precio o referencia (opcional)"
                  value={srvPrice}
                  onChange={(e) => setSrvPrice(e.target.value)}
                  placeholder="Desde $900 MXN"
                  className={fieldClass}
                />
              </div>
              <Input
                label="Descripción del servicio"
                value={srvDesc}
                onChange={(e) => setSrvDesc(e.target.value)}
                placeholder="Qué incluye y cómo se entrega"
                className={fieldClass}
              />
              <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-end">
                <Input
                  label="Cómo solicitarlo"
                  value={srvInstructions}
                  onChange={(e) => setSrvInstructions(e.target.value)}
                  containerClassName="flex-1 w-full"
                  className={fieldClass}
                />
                <Button
                  variant="outline"
                  onClick={addServiceDraft}
                  className="h-11 px-5 rounded-xl shrink-0"
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  Agregar servicio
                </Button>
              </div>
              {services.length > 0 && (
                <div className="divide-y divide-border border border-border rounded-xl bg-canvas">
                  {services.map((s) => (
                    <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-ink">{s.name}</span>{' '}
                        <span className="text-ink-muted">· {s.price || 'Cotización'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setServices((prev) => prev.filter((item) => item.id !== s.id))
                        }
                        aria-label={`Eliminar ${s.name}`}
                        className="text-ink-muted hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* Step 4: Full Preview Before Saving */}
        {step === 4 && (
          <div className="space-y-6 w-full">
            <Alert variant="info" title="Vista previa del borrador">
              Revisa la tarjeta y la ficha antes de guardar. El negocio permanecerá como borrador hasta que se complete su publicación.
            </Alert>

            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <Eye className="w-4 h-4 text-brand" />
                  Así se verá en la cuadrícula del directorio
                </div>
                <BusinessCard business={draftBusiness} />
              </div>

              <div className="lg:col-span-8 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <Store className="w-4 h-4 text-brand" />
                  Así se verá el perfil completo del negocio
                </div>
                <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
                  <BusinessProfileView business={draftBusiness} isPreview />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step Navigation Footer */}
        <div className="pt-5 border-t border-border/80 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          {step > 1 ? (
            <Button
              variant="outline"
              size="lg"
              className="w-full sm:w-auto h-11 px-5 rounded-xl"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              onClick={goPrev}
            >
              Paso anterior
            </Button>
          ) : (
            <Link to="/" className="w-full sm:w-auto">
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:w-auto h-11 px-6 rounded-xl"
              >
                Cancelar
              </Button>
            </Link>
          )}

          {step < 4 ? (
            <Button
              variant="brand"
              size="lg"
              className="w-full sm:w-auto h-11 px-7 rounded-xl"
              rightIcon={<ArrowRight className="w-4 h-4" />}
              onClick={goNext}
            >
              Continuar
            </Button>
          ) : (
            <Button
              variant="brand"
              size="lg"
              className="w-full sm:w-auto h-11 px-7 rounded-xl"
              leftIcon={<Check className="w-4 h-4" />}
              onClick={handleConfirmSave}
              isLoading={saving}
            >
              Guardar borrador en Firestore
            </Button>
          )}
        </div>
      </main>
    </div>
  );
};

export default RegisterBusinessPage;
