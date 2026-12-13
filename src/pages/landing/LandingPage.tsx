import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  PieChart,
  ShoppingBag,
  Sparkles,
  Check,
  MapPin,
  Mail,
} from 'lucide-react';
import {
  AnimatedMenuButton,
  BrandLogo,
  Button,
  MobileNavDrawer,
  Modal,
  ThemeSelector,
} from '../../components/ui';
import { EcosystemPreview } from './EcosystemPreview';

interface SolutionItem {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  link: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CORE_MODULES: SolutionItem[] = [
  {
    id: 'pos',
    title: 'Sistema POS y cobros CoDi',
    subtitle: 'Mostrador y enlaces digitales',
    description:
      'Catálogo táctil, control de inventario, descuentos, IVA (16%) y flujos visuales para QR CoDi presencial y enlaces digitales.',
    link: '/app/pos',
    icon: ShoppingBag,
  },
  {
    id: 'finance',
    title: 'Finanzas empresariales',
    subtitle: 'Ingresos, gastos y flujo',
    description:
      'Balance neto, gráficas mensuales comparativas, categorías de gasto, filtros por fecha y exportación de reportes CSV.',
    link: '/app/finance',
    icon: PieChart,
  },
  {
    id: 'guide',
    title: 'Guía para emprender',
    subtitle: 'Rutas prácticas y checklists',
    description:
      'Paso a paso sobre formalización ante el SAT, punto de equilibrio, cobros CoDi e inventario mínimo con checklists interactivos.',
    link: '/app/guide',
    icon: BookOpen,
  },
  {
    id: 'ai',
    title: 'Asistente IA empresarial',
    subtitle: 'Criterio operativo integrado',
    description:
      'Consultor conversacional conectado al contexto local de tu negocio para revisar margen, existencias y operación.',
    link: '/app',
    icon: Sparkles,
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Crea tu cuenta y define tu giro',
    description:
      'Registra tu nombre, el nombre de tu negocio y tu ciudad en menos de un minuto para personalizar el espacio de trabajo.',
  },
  {
    step: '02',
    title: 'Publica tu ficha o activa herramientas',
    description:
      'Aparece en el directorio comercial o comienza a organizar inventario, caja y finanzas desde un mismo panel.',
  },
  {
    step: '03',
    title: 'Opera, cobra y decide con claridad',
    description:
      'Centraliza tus ventas de mostrador, enlaces digitales, presencia local y consultas estratégicas.',
  },
];

type LegalModalKind = 'privacy' | 'terms' | 'contact' | null;

const LandingPage = () => {
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [legalModal, setLegalModal] = React.useState<LegalModalKind>(() => {
    const requested = (location.state as { openLegal?: LegalModalKind } | null)?.openLegal;
    return requested === 'privacy' || requested === 'terms' ? requested : null;
  });
  const drawerId = React.useId();
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);
  const closeMenu = React.useCallback(() => setIsMenuOpen(false), []);

  const navLinks = [
    { label: 'Explorar negocios', href: '/', isRoute: true },
    { label: 'Soluciones', href: '#soluciones', isRoute: false },
    { label: 'Para negocios', href: '#para-negocios', isRoute: false },
    { label: 'Para emprendedores', href: '#para-emprendedores', isRoute: false },
    { label: 'Nosotros', href: '#nosotros', isRoute: false },
  ];

  return (
    <div id="inicio" className="min-h-screen bg-canvas text-ink">
      {/* Clean Minimal Navbar */}
      <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-md border-b border-border/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-16 flex items-center justify-between gap-4">
            <Link to="/" aria-label="DigitalizandoMX Directorio" className="shrink-0">
              <BrandLogo size="sm" />
            </Link>

            <nav className="hidden lg:flex items-center gap-6" aria-label="Navegación principal">
              {navLinks.map((item) =>
                item.isRoute ? (
                  <Link
                    key={item.href}
                    to={item.href}
                    className="text-xs font-semibold text-brand hover:text-brand-hover transition-colors whitespace-nowrap"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.href}
                    href={item.href}
                    className="text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap"
                  >
                    {item.label}
                  </a>
                )
              )}
            </nav>

            <div className="hidden lg:flex items-center gap-2 shrink-0">
              <ThemeSelector variant="dropdown" />
              <Link
                to="/login"
                className="px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
              >
                Iniciar sesión
              </Link>
              <Link to="/registrar-negocio">
                <Button variant="brand" size="sm">
                  Registrar negocio
                </Button>
              </Link>
            </div>

            <div className="flex lg:hidden items-center gap-1">
              <ThemeSelector variant="dropdown" />
              <AnimatedMenuButton
                buttonRef={menuButtonRef}
                isOpen={isMenuOpen}
                controlsId={drawerId}
                onToggle={() => setIsMenuOpen((prev) => !prev)}
              />
            </div>
          </div>
        </div>

        <MobileNavDrawer
          id={drawerId}
          isOpen={isMenuOpen}
          onClose={closeMenu}
          triggerRef={menuButtonRef}
          title="Menú de plataforma"
          headerLeft={<BrandLogo size="sm" />}
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Link to="/login" onClick={closeMenu}>
                <Button variant="outline" className="w-full h-11 rounded-xl">
                  Iniciar sesión
                </Button>
              </Link>
              <Link to="/registrar-negocio" onClick={closeMenu}>
                <Button variant="brand" className="w-full h-11 rounded-xl">
                  Registrar negocio
                </Button>
              </Link>
            </div>
          }
        >
          <section className="rounded-2xl bg-surface-subtle/60 border border-border/70 p-3.5 space-y-2">
            <span className="block px-1 text-[11px] font-medium text-ink-subtle">
              Apariencia
            </span>
            <ThemeSelector variant="segmented" className="w-full" />
          </section>

          <section className="space-y-1.5">
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              Plataforma
            </div>
            <nav className="flex flex-col space-y-1" aria-label="Navegación móvil">
              {navLinks.map((item) =>
                item.isRoute ? (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={closeMenu}
                    className="flex items-center min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-semibold text-brand hover:bg-surface-subtle transition-colors"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={closeMenu}
                    className="flex items-center min-h-[44px] px-3 py-2.5 rounded-xl text-sm font-medium text-ink hover:bg-surface-subtle transition-colors"
                  >
                    {item.label}
                  </a>
                )
              )}
            </nav>
          </section>
        </MobileNavDrawer>
      </header>

      <main>
        {/* Spacious Institutional Hero */}
        <section className="py-14 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-8 border-b border-border/70 bg-surface">
          <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-brand">
                  Ecosistema digital para el comercio mexicano
                </p>
                <div className="h-1 w-16 rounded-full bg-brand-gradient" aria-hidden="true" />
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold text-ink leading-[1.08] tracking-tight">
                El futuro de tu negocio comienza aquí.
              </h1>

              <p className="text-base sm:text-lg text-ink-muted max-w-lg leading-relaxed">
                Descubre herramientas digitales para emprender, administrar y hacer crecer tu negocio desde un solo lugar.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link to="/" className="sm:w-auto">
                  <Button variant="brand" size="lg" className="w-full sm:w-auto px-6">
                    Explorar negocios
                  </Button>
                </Link>
                <Link to="/registrar-negocio" className="sm:w-auto">
                  <Button variant="outline" size="lg" className="w-full sm:w-auto px-6">
                    Registrar negocio
                  </Button>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <EcosystemPreview />
            </div>
          </div>
        </section>

        {/* Soluciones: Asymmetric Editorial Composition (1 featured panel + 4 clean divided rows) */}
        <section id="soluciones" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-semibold text-brand mb-2">Soluciones integradas</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">
                Cinco herramientas diseñadas para trabajar juntas
              </h2>
              <p className="text-ink-muted mt-3 text-base leading-relaxed">
                El directorio conecta a tus clientes contigo; el panel privado ordena tus ventas, inventario y finanzas.
              </p>
            </div>

            <div className="grid lg:grid-cols-12 gap-10 items-start">
              {/* Featured Directory Spotlight */}
              <div className="lg:col-span-5 rounded-2xl bg-rail text-rail-fg border border-rail-border overflow-hidden">
                <div className="h-1 w-full bg-brand-gradient" aria-hidden="true" />
                <div className="p-7 sm:p-8 space-y-5">
                  <BrandLogo symbolOnly size="md" />
                  <div>
                    <span className="text-xs font-medium text-cyan">Experiencia principal</span>
                    <h3 className="font-display text-2xl font-bold mt-1">
                      Directorio de negocios
                    </h3>
                    <p className="text-sm text-rail-muted mt-2.5 leading-relaxed">
                      Marketplace visual para descubrir establecimientos en México, con categorías, filtros avanzados, perfiles detallados, productos, servicios y contacto directo.
                    </p>
                  </div>
                  <ul className="space-y-2.5 pt-1 text-sm text-rail-fg/90">
                    {[
                      'Perfiles estilo ficha detallada con galería',
                      'Búsqueda por negocios, productos y servicios',
                      'Registro paso a paso con vista previa',
                    ].map((hl) => (
                      <li key={hl} className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-cyan shrink-0" />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="pt-2">
                    <Link to="/">
                      <Button variant="brand" size="md">
                        Explorar directorio
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>

              {/* Four Operational Modules as Clean Divided Rows (no repetitive boxes) */}
              <div className="lg:col-span-7 divide-y divide-border">
                {CORE_MODULES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="py-6 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <h3 className="font-display text-lg font-bold text-ink">
                              {item.title}
                            </h3>
                            <span className="text-xs text-ink-subtle">{item.subtitle}</span>
                          </div>
                          <p className="text-sm text-ink-muted leading-relaxed max-w-xl">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <Link
                        to={item.link}
                        className="text-xs font-semibold text-brand hover:underline shrink-0 sm:pt-1"
                      >
                        Abrir módulo
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Audience Segments: Clean Typographic Columns (no nested cards) */}
        <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 bg-surface border-y border-border/70">
          <div className="max-w-7xl mx-auto space-y-20">
            <div id="para-emprendedores" className="scroll-mt-24 grid lg:grid-cols-12 gap-8 lg:gap-12">
              <div className="lg:col-span-4 space-y-2">
                <p className="text-xs font-semibold text-brand">Para quienes inician</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                  Emprendedores y microempresas
                </h2>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Acompañamos tu arranque desde la formalización hasta tus primeras ventas.
                </p>
              </div>

              <div className="lg:col-span-8 grid sm:grid-cols-2 gap-8">
                <div className="pt-4 border-t-2 border-brand space-y-3">
                  <h3 className="font-display text-lg font-bold text-ink">Emprendedores</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Ruta clara para formalizar ante el SAT, checklists descargables y visibilidad temprana en el directorio local.
                  </p>
                </div>
                <div className="pt-4 border-t-2 border-border-strong space-y-3">
                  <h3 className="font-display text-lg font-bold text-ink">Microempresas</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Mostrador POS ágil para tablet o computadora, cobros presenciales con QR CoDi y registro diario en MXN.
                  </p>
                </div>
              </div>
            </div>

            <div id="para-negocios" className="scroll-mt-24 pt-14 border-t border-border/70 grid lg:grid-cols-12 gap-8 lg:gap-12">
              <div className="lg:col-span-4 space-y-2">
                <p className="text-xs font-semibold text-accent">Para negocios en operación</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                  Pequeños negocios y empresas en crecimiento
                </h2>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Unifica punto de venta, flujo de efectivo y análisis asistido sin instalaciones complejas.
                </p>
              </div>

              <div className="lg:col-span-8 grid sm:grid-cols-2 gap-8">
                <div className="pt-4 border-t-2 border-accent space-y-3">
                  <h3 className="font-display text-lg font-bold text-ink">Pequeños negocios</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Alertas de inventario mínimo, reportes financieros por categoría y contexto operativo con Asistente IA.
                  </p>
                </div>
                <div className="pt-4 border-t-2 border-border-strong space-y-3">
                  <h3 className="font-display text-lg font-bold text-ink">Empresas en crecimiento</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Enlaces de pago digital para pedidos a distancia, flujo mensual comparativo y arquitectura modular.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: Clean Horizontal Sequence */}
        <section id="como-funciona" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 scroll-mt-20">
          <div className="max-w-7xl mx-auto">
            <div className="max-w-xl mb-12">
              <p className="text-xs font-semibold text-brand mb-2">Cómo funciona</p>
              <h2 className="font-display text-3xl font-bold text-ink">
                Empieza a operar en tres pasos
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-10">
              {HOW_IT_WORKS.map((item) => (
                <div key={item.step} className="pt-5 border-t border-border space-y-2.5">
                  <span className="font-mono text-xs font-semibold text-brand">
                    Paso {item.step}
                  </span>
                  <h3 className="font-display text-lg font-bold text-ink">
                    {item.title}
                  </h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Nosotros */}
        <section
          id="nosotros"
          className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-surface border-y border-border/70 scroll-mt-20"
        >
          <div className="max-w-4xl mx-auto text-center space-y-4">
            <p className="text-xs font-semibold text-brand">Sobre DigitalizandoMX</p>
            <h2 className="font-display text-3xl font-bold text-ink">
              Tecnología diseñada para la realidad de los negocios en México
            </h2>
            <p className="text-base text-ink-muted leading-relaxed">
              Reunimos descubrimiento comercial, ventas con CoDi, control financiero y orientación práctica en una experiencia limpia, transparente y adaptable a cualquier pantalla.
            </p>
          </div>
        </section>

        {/* Final CTA */}
        <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
          <div className="max-w-5xl mx-auto rounded-2xl bg-rail text-rail-fg border border-rail-border p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="max-w-xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold">
                Prepara hoy el siguiente nivel de tu negocio
              </h2>
              <p className="text-rail-muted text-sm sm:text-base leading-relaxed">
                Explora el directorio de establecimientos o crea tu cuenta para probar el sistema POS con CoDi y el módulo de finanzas.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto shrink-0">
              <Link to="/register">
                <Button variant="brand" size="lg" className="w-full sm:w-auto px-6">
                  Crear mi cuenta
                </Button>
              </Link>
              <Link to="/">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto bg-transparent text-rail-fg border-rail-border hover:bg-white/10"
                >
                  Explorar negocios
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-surface border-t border-border/70 py-14 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-border/70">
          <div className="space-y-3">
            <BrandLogo size="sm" />
            <p className="text-xs text-ink-muted leading-relaxed">
              Directorio comercial y ecosistema digital para emprendedores y PyMEs en México.
            </p>
            <div className="space-y-1 text-xs text-ink-muted">
              <p className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brand" />
                Ciudad de México y Guadalajara, MX
              </p>
              <p className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-brand" />
                hola@digitalizandomx.com
              </p>
            </div>
          </div>

          <div>
            <h4 className="font-display text-xs font-bold text-ink mb-3">Navegación</h4>
            <ul className="space-y-2 text-xs text-ink-muted">
              {navLinks.map((item) => (
                <li key={item.href}>
                  {item.isRoute ? (
                    <Link to={item.href} className="hover:text-ink transition-colors">
                      {item.label}
                    </Link>
                  ) : (
                    <a href={item.href} className="hover:text-ink transition-colors">
                      {item.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-display text-xs font-bold text-ink mb-3">Soluciones</h4>
            <ul className="space-y-2 text-xs text-ink-muted">
              <li><Link to="/" className="hover:text-ink">Directorio de negocios</Link></li>
              <li><Link to="/registrar-negocio" className="hover:text-ink">Registrar negocio</Link></li>
              <li><Link to="/app/guide" className="hover:text-ink">Guía para emprender</Link></li>
              <li><Link to="/app/finance" className="hover:text-ink">Finanzas empresariales</Link></li>
              <li><Link to="/app/pos" className="hover:text-ink">Sistema POS y CoDi</Link></li>
              <li><Link to="/app" className="hover:text-ink">Panel empresarial</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-display text-xs font-bold text-ink mb-3">Institucional y legal</h4>
            <ul className="space-y-2 text-xs text-ink-muted">
              <li>
                <button type="button" onClick={() => setLegalModal('contact')} className="hover:text-ink cursor-pointer">
                  Contacto comercial
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-ink cursor-pointer">
                  Aviso de privacidad
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-ink cursor-pointer">
                  Términos y aviso legal
                </button>
              </li>
              <li>
                <Link to="/app" className="hover:text-ink">Acceso a plataforma demo</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-6 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-ink-subtle">
          <p>© {new Date().getFullYear()} DigitalizandoMX. Todos los derechos reservados.</p>
          <div className="flex items-center gap-5">
            <a href="https://www.linkedin.com" target="_blank" rel="noreferrer" className="hover:text-ink">LinkedIn</a>
            <a href="https://www.instagram.com" target="_blank" rel="noreferrer" className="hover:text-ink">Instagram</a>
            <a href="https://x.com" target="_blank" rel="noreferrer" className="hover:text-ink">X</a>
          </div>
        </div>
      </footer>

      <Modal
        open={legalModal !== null}
        onClose={() => setLegalModal(null)}
        title={
          legalModal === 'privacy'
            ? 'Aviso de Privacidad'
            : legalModal === 'terms'
            ? 'Términos de Uso y Aviso Legal'
            : 'Contacto DigitalizandoMX'
        }
      >
        {legalModal === 'privacy' && (
          <div className="space-y-3 text-sm text-ink-muted leading-relaxed">
            <p>
              DigitalizandoMX utiliza Firebase Authentication para administrar el acceso. El perfil básico de cuenta se guarda en Cloud Firestore; las contraseñas son administradas por Firebase Authentication y no se almacenan en el perfil.
            </p>
            <p>
              Este resumen no sustituye el aviso integral con identidad del responsable, finalidades, transferencias, conservación y medios para ejercer derechos. El aviso definitivo debe completarse y revisarse antes de operar públicamente.
            </p>
          </div>
        )}
        {legalModal === 'terms' && (
          <div className="space-y-3 text-sm text-ink-muted leading-relaxed">
            <p>
              Una cuenta permite acceder a las funciones disponibles de DigitalizandoMX y configurar negocios asociados a esa identidad. Cada usuario es responsable de la exactitud de la información que registra y de proteger el acceso a su cuenta.
            </p>
            <p>
              La disponibilidad de cobros depende de la configuración y confirmación de los proveedores correspondientes. La creación de una solicitud o la redirección del navegador no acredita por sí sola que un pago se haya recibido.
            </p>
            <p>Estos términos son un resumen operativo y requieren revisión legal antes de su publicación definitiva.</p>
          </div>
        )}
        {legalModal === 'contact' && (
          <div className="space-y-3 text-sm text-ink-muted leading-relaxed">
            <p>
              ¿Te interesa conocer alianzas institucionales, cámaras de comercio o programas para emprendedores?
            </p>
            <div className="rounded-lg bg-canvas border border-border p-4 space-y-1.5 text-ink">
              <p className="font-semibold">Equipo DigitalizandoMX</p>
              <p>Correo: hola@digitalizandomx.com</p>
              <p>Cobertura: República Mexicana</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default LandingPage;
