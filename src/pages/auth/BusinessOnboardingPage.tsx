import React from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Store, ArrowRight, MapPinned } from 'lucide-react';
import { Alert, Button, Card, Input, Select, Textarea, BrandLogo } from '../../components/ui';
import { BusinessLocationFields } from '../../components/business/BusinessLocationFields';
import { useApp } from '../../store/AppContext';
import { DIRECTORY_CATEGORIES } from '../../data/categories';
import { isBusinessConfigured, saveBusiness } from '../../services/firestore/businesses';
import type { BusinessCategoryId } from '../../types';
import type { BusinessLocation } from '../../types/location';
import type { BusinessSystemId } from '../../types/systems';
import { SystemSelectionCards } from '../../components/systems/SystemSelectionCards';
import { buildSystemConfiguration, normalizeEnabledSystems } from '../../services/systems/systemSelection';

const BusinessOnboardingPage = () => {
  const navigate = useNavigate();
  const { authReady, isAuthenticated, user, ownedBusinesses, businessesLoading, businessesError, refreshOwnedBusinesses } = useApp();
  const incomplete = ownedBusinesses.find((business) => !isBusinessConfigured(business));
  const [businessId, setBusinessId] = React.useState<string>(() => crypto.randomUUID());
  const [name, setName] = React.useState('');
  const [categoryId, setCategoryId] = React.useState<BusinessCategoryId>('cafeterias');
  const [location, setLocation] = React.useState<BusinessLocation>({ countryCode: 'MX', countryName: 'México' });
  const [enabledSystems, setEnabledSystems] = React.useState<BusinessSystemId[]>([]);
  const [description, setDescription] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (!incomplete) return;
    const timer = window.setTimeout(() => {
      setBusinessId(incomplete.businessId);
      setName(String(incomplete.name ?? ''));
      setCategoryId(incomplete.categoryId);
      setLocation(incomplete.location ?? { countryCode: 'MX', countryName: 'México' });
      setEnabledSystems(normalizeEnabledSystems(incomplete.enabledSystems));
      setDescription(String(incomplete.shortDescription ?? ''));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [incomplete]);

  if (!authReady || businessesLoading) return <div className="min-h-screen grid place-items-center bg-canvas text-ink-muted">Cargando tu espacio empresarial…</div>;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!user.emailVerified) return <Navigate to="/verify-email" replace state={{ email: user.email }} />;
  if (ownedBusinesses.some(isBusinessConfigured)) return <Navigate to="/app" replace />;

  const handleContinue = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    const city = location.localityName ?? location.municipalityName ?? '';
    const address = [location.street, location.exteriorNumber, location.settlementName].filter(Boolean).join(' ');
    if (!name.trim() || !location.stateCode || !location.municipalityCode || !location.localityCode || !address.trim()) { setError('Completa nombre, estado, municipio, localidad y calle o asentamiento para preparar tu panel.'); return; }
    if (enabledSystems.length < 1 || enabledSystems.length > 2) { setError('Selecciona uno o dos sistemas para continuar.'); return; }
    setBusy(true);
    try {
      const category = DIRECTORY_CATEGORIES.find((item) => item.id === categoryId);
      await saveBusiness(user.id, businessId, {
        name: name.trim(), categoryId, categoryLabel: category?.label ?? categoryId,
        city, state: location.stateName ?? '', zone: location.settlementName ?? '', address, location, shortDescription: description.trim(),
        status: 'draft', enabledSystems, systemConfiguration: buildSystemConfiguration(enabledSystems), systemsConfigurationVersion: 1,
      });
      await refreshOwnedBusinesses();
      navigate('/app', { replace: true });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el borrador en Firestore.'); }
    finally { setBusy(false); }
  };

  if (businessesError) return <div className="min-h-screen bg-canvas p-6 grid place-items-center"><Card className="max-w-lg"><Alert variant="danger" title="No pudimos consultar tus negocios">{businessesError}</Alert><Button className="mt-4" onClick={() => void refreshOwnedBusinesses()}>Reintentar</Button></Card></div>;

  return <main className="min-h-screen bg-canvas text-ink px-4 py-6 sm:px-7 sm:py-9 lg:px-10 lg:py-11">
    <div className="mx-auto w-full max-w-[1240px]">
      <header className="flex items-center justify-between mb-7 sm:mb-9"><BrandLogo size="sm" /><Link to="/" className="text-sm text-ink-muted hover:text-ink">Explorar directorio</Link></header>
      <div className="grid min-w-0 grid-cols-1 items-start gap-7 sm:gap-8 lg:grid-cols-[minmax(280px,0.88fr)_minmax(0,1.12fr)] lg:items-start lg:gap-10 xl:gap-14">
        <section className="min-w-0 lg:self-start lg:flex lg:min-h-[calc(100svh-9rem)] lg:flex-col lg:justify-center lg:py-8">
          <div className="w-11 h-11 rounded-2xl bg-brand-soft text-brand grid place-items-center mb-4"><Store className="w-5 h-5" /></div>
          <h1 className="max-w-[15ch] font-display text-[1.8rem] sm:text-4xl font-bold leading-[1.12] tracking-tight">Tu espacio para administrar el negocio</h1>
          <p className="mt-4 text-sm sm:text-base text-ink-muted leading-relaxed max-w-md">DigitalizandoMX reúne en un mismo panel la información y las herramientas de cada negocio que administras.</p>
          <div className="mt-6 flex gap-3 text-sm text-ink-muted max-w-md"><MapPinned className="w-5 h-5 text-brand shrink-0 mt-0.5" /><p className="leading-relaxed">Empieza con los datos esenciales. El catálogo, las fotografías y el resto de la información se completan después.</p></div>
        </section>
        <Card padding="none" className="w-full min-w-0 max-w-[760px] justify-self-center lg:justify-self-end p-5 sm:p-6 lg:p-7 rounded-2xl border border-border/80 shadow-sm">
          <div className="mb-5"><h2 className="font-display text-xl font-bold">Configura tu primer negocio</h2><p className="text-sm text-ink-muted mt-1.5">Guardaremos el avance como borrador en tu cuenta.</p></div>
          {error && <Alert variant="danger" className="mb-5">{error}</Alert>}
          <form onSubmit={handleContinue} className="space-y-4">
            <Input label="Nombre comercial" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre de tu negocio" required />
            <Select label="Giro o categoría" value={categoryId} onChange={(event) => setCategoryId(event.target.value as BusinessCategoryId)}>
              {DIRECTORY_CATEGORIES.filter((item) => item.id !== 'all').map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Select>
            <BusinessLocationFields value={location} onChange={setLocation} />
            <SystemSelectionCards value={enabledSystems} onChange={setEnabledSystems} />
            <Textarea label="Descripción breve (opcional)" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Qué ofrece tu negocio" className="min-h-[88px]" />
            <div className="pt-1 flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-center"><p className="text-xs text-ink-subtle">Los datos avanzados se pueden completar más tarde.</p><Button type="submit" variant="brand" isLoading={busy} rightIcon={<ArrowRight className="w-4 h-4" />}>Guardar y entrar al panel</Button></div>
          </form>
        </Card>
      </div>
    </div>
  </main>;
};

export default BusinessOnboardingPage;
