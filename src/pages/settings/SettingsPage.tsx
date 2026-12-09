import React from 'react';
import { Sun, Moon, Monitor, Check } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Input,
  Select,
  useToast,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { useTheme, type ThemeMode } from '../../store/ThemeContext';
import { cn } from '../../utils/cn';

const APPEARANCE_CARDS: {
  id: ThemeMode;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  previewBg: string;
  previewCard: string;
  previewText: string;
  previewAccent: string;
}[] = [
  {
    id: 'light',
    title: 'Light Mode',
    description: 'Fondos claros #F1F3F6, superficies blancas y acentos azul marino y morado.',
    icon: Sun,
    previewBg: '#F1F3F6',
    previewCard: '#FFFFFF',
    previewText: '#0B0F2B',
    previewAccent: '#6A00FF',
  },
  {
    id: 'dark',
    title: 'Black Mode',
    description: 'Identidad nocturna basada en azul marino #0B0F2B con acentos cian y magenta.',
    icon: Moon,
    previewBg: '#070A1D',
    previewCard: '#0B0F2B',
    previewText: '#FFFFFF',
    previewAccent: '#00D4FF',
  },
  {
    id: 'system',
    title: 'Automático (Sistema)',
    description: 'Sincroniza automáticamente entre Light y Black Mode según tu dispositivo.',
    icon: Monitor,
    previewBg: 'linear-gradient(135deg, #F1F3F6 50%, #0B0F2B 50%)',
    previewCard: '#13193C',
    previewText: '#FFFFFF',
    previewAccent: '#FF00B8',
  },
];

const SettingsPage = () => {
  const { user, updateUserProfile } = useApp();
  const { themeMode, resolvedTheme, systemTheme, setThemeMode } = useTheme();
  const { showToast } = useToast();

  const [firstName, setFirstName] = React.useState(user.firstName);
  const [lastName, setLastName] = React.useState(user.lastName);
  const [email, setEmail] = React.useState(user.email);
  const [businessName, setBusinessName] = React.useState(user.businessName);
  const [businessCategory, setBusinessCategory] = React.useState(user.businessCategory);
  const [city, setCity] = React.useState(user.city);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !businessName.trim()) {
      showToast({
        variant: 'danger',
        title: 'Campos requeridos',
        description: 'El nombre de contacto y el nombre del negocio son obligatorios.',
      });
      return;
    }

    updateUserProfile({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      businessName: businessName.trim(),
      businessCategory,
      city: city.trim(),
    });

    showToast({
      variant: 'success',
      title: 'Cambios aplicados en sesión local',
      description: 'La información del negocio se actualizó en la interfaz (modo demo, sin servidor).',
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
          Configuración
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          Personaliza la apariencia de DigitalizandoMX y administra los datos visibles de tu negocio.
        </p>
      </div>

      {/* Appearance / Display Preferences Section */}
      <Card padding="lg" className="space-y-5">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Apariencia</CardTitle>
            <p className="text-xs text-ink-muted mt-0.5">
              Preferencias de visualización guardadas localmente en este dispositivo.
            </p>
          </div>
          <Badge variant="brand">
            Activo: {resolvedTheme === 'dark' ? 'Black Mode' : 'Light Mode'}
            {themeMode === 'system' ? ' (Sistema)' : ''}
          </Badge>
        </CardHeader>

        <div
          role="radiogroup"
          aria-label="Modo de apariencia global"
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          {APPEARANCE_CARDS.map((card) => {
            const Icon = card.icon;
            const active = themeMode === card.id;
            return (
              <button
                key={card.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setThemeMode(card.id);
                  showToast({
                    variant: 'info',
                    title: `Apariencia: ${card.title}`,
                    description:
                      card.id === 'system'
                        ? `Siguiendo preferencia del sistema (${
                            systemTheme === 'dark' ? 'Black Mode' : 'Light Mode'
                          }).`
                        : 'Preferencia guardada en este navegador.',
                  });
                }}
                className={cn(
                  'text-left rounded-xl border p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3',
                  active
                    ? 'border-brand bg-brand-soft/45 ring-1 ring-brand/25'
                    : 'border-border bg-canvas hover:border-border-strong'
                )}
              >
                <div className="space-y-3 w-full">
                  {/* Mini theme preview */}
                  <div
                    className="h-20 rounded-lg border border-border p-2.5 flex flex-col justify-between overflow-hidden"
                    style={{ background: card.previewBg }}
                    aria-hidden="true"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="h-2 w-10 rounded-full"
                        style={{ backgroundColor: card.previewAccent }}
                      />
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: card.previewText, opacity: 0.45 }}
                      />
                    </div>
                    <div
                      className="h-8 rounded border border-white/15 p-1.5 flex items-center gap-1.5"
                      style={{ backgroundColor: card.previewCard }}
                    >
                      <span
                        className="h-2 w-12 rounded-full"
                        style={{ backgroundColor: card.previewText, opacity: 0.85 }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-ink">
                      <Icon className={cn('w-4 h-4', active ? 'text-brand' : 'text-ink-muted')} />
                      {card.title}
                    </span>
                    {active && (
                      <span className="w-5 h-5 rounded-full bg-brand-solid text-brand-fg flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-ink-muted leading-relaxed">
                    {card.description}
                    {card.id === 'system' &&
                      ` Detectado actualmente: ${
                        systemTheme === 'dark' ? 'Black Mode' : 'Light Mode'
                      }.`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Alert variant="info">
        Los cambios de perfil realizados abajo actualizan únicamente el estado local del navegador mientras no exista un servidor conectado.
      </Alert>

      <Card padding="lg">
        <CardHeader>
          <div>
            <CardTitle>Perfil del propietario y negocio</CardTitle>
            <p className="text-xs text-ink-muted mt-0.5">
              Esta información se refleja en el saludo del dashboard, el menú lateral y el contexto del asistente IA.
            </p>
          </div>
          <Badge variant={user.emailVerified ? 'success' : 'warning'}>
            {user.emailVerified ? 'Correo verificado' : 'Verificación pendiente'}
          </Badge>
        </CardHeader>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Nombre"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
            <Input
              label="Apellido"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>

          <Input
            label="Correo electrónico"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Nombre comercial del negocio"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              required
            />
            <Select
              label="Giro comercial"
              value={businessCategory}
              onChange={(e) => setBusinessCategory(e.target.value)}
            >
              <option value="Cafeterías">Cafeterías</option>
              <option value="Restaurantes">Restaurantes</option>
              <option value="Tiendas">Tiendas</option>
              <option value="Servicios profesionales">Servicios profesionales</option>
              <option value="Salud">Salud</option>
              <option value="Otros servicios">Otros servicios</option>
            </Select>
          </div>

          <Input
            label="Ciudad y estado"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />

          <div className="pt-2 flex justify-end">
            <Button type="submit" variant="brand" size="md">
              Guardar preferencias locales
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};

export default SettingsPage;
