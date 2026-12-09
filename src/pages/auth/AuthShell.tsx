import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { BrandLogo, ThemeSelector } from '../../components/ui';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-canvas flex flex-col lg:flex-row">
      {/* Left institutional panel (desktop) */}
      <aside className="hidden lg:flex lg:w-[420px] xl:w-[460px] bg-rail text-rail-fg border-r border-rail-border flex-col justify-between shrink-0 overflow-hidden">
        <div className="h-1 w-full bg-brand-gradient shrink-0" aria-hidden="true" />
        <div className="p-10 flex-1 flex flex-col justify-between">
          <div>
            <Link to="/" className="inline-block">
              <BrandLogo variant="light" size="md" showTagline />
            </Link>

            <div className="mt-14 space-y-5">
              <h2 className="font-display text-2xl font-bold leading-snug">
                Tu operación comercial, finanzas y cobros desde un solo entorno.
              </h2>
              <p className="text-sm text-rail-muted leading-relaxed">
                Accede al entorno de demostración de DigitalizandoMX. Los formularios validan tus datos en pantalla y están listos para conectarse a tu proveedor de autenticación.
              </p>
              <ul className="space-y-3 pt-2">
                {[
                  'Directorio público y perfil de negocio',
                  'Guía práctica con checklists de formalización',
                  'Finanzas en MXN y Sistema POS con CoDi',
                  'Asistente IA integrado al contexto operativo',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-rail-fg/90">
                    <Check className="w-4 h-4 text-cyan shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-xl bg-white/5 border border-rail-border p-4 text-xs text-rail-muted leading-relaxed">
            Entorno de demostración frontend: no se almacenan contraseñas ni se envían credenciales a servidores externos.
          </div>
        </div>
      </aside>

      {/* Main auth form column */}
      <main className="flex-1 flex flex-col justify-between p-4 sm:p-8 lg:p-12">
        <div className="max-w-md w-full mx-auto flex items-center justify-between gap-2">
          <Link to="/" className="lg:hidden">
            <BrandLogo size="sm" />
          </Link>
          <div className="flex items-center gap-2 ml-auto">
            <ThemeSelector variant="dropdown" />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Explorar negocios
            </Link>
          </div>
        </div>

        <div className="max-w-md w-full mx-auto my-8">
          <div className="bg-surface rounded-2xl border border-border p-6 sm:p-8 shadow-xs">
            <div className="mb-6">
              <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
              <p className="text-sm text-ink-muted mt-1 leading-relaxed">{subtitle}</p>
            </div>
            {children}
          </div>
          {footer && <div className="mt-5 text-center text-sm text-ink-muted">{footer}</div>}
        </div>

        <div className="max-w-md w-full mx-auto text-center text-xs text-ink-subtle">
          DigitalizandoMX · Plataforma preparada para integración de identidad
        </div>
      </main>
    </div>
  );
}
