import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User, Store, Mail, Lock, MapPin } from 'lucide-react';
import { Alert, Button, Input, Select } from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { AuthShell } from './AuthShell';

const RegisterPage = () => {
  const navigate = useNavigate();
  const { loginDemo } = useApp();

  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [businessName, setBusinessName] = React.useState('');
  const [businessCategory, setBusinessCategory] = React.useState('Cafetería y Alimentos');
  const [city, setCity] = React.useState('Guadalajara, JAL');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [acceptTerms, setAcceptTerms] = React.useState(true);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = 'Ingresa tu nombre.';
    if (!lastName.trim()) nextErrors.lastName = 'Ingresa tu apellido.';
    if (!businessName.trim()) nextErrors.businessName = 'Ingresa el nombre de tu negocio o proyecto.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = 'Ingresa un correo electrónico válido.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Usa al menos 8 caracteres para tu contraseña.';
    }
    if (!acceptTerms) {
      nextErrors.terms = 'Debes aceptar los términos de demostración para continuar.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    window.setTimeout(() => {
      setIsLoading(false);
      loginDemo({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        businessName: businessName.trim(),
        businessCategory,
        city: city.trim() || 'México',
        email: email.trim(),
        emailVerified: false,
      });
      navigate('/verify-email', { state: { email: email.trim() } });
    }, 600);
  };

  return (
    <AuthShell
      title="Crea tu cuenta"
      subtitle="Prepara el espacio de trabajo de tu negocio en menos de un minuto."
      footer={
        <>
          ¿Ya tienes una cuenta?{' '}
          <Link to="/login" className="font-semibold text-brand hover:underline">
            Inicia sesión
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Nombre"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Sofía"
            leftIcon={<User className="w-4 h-4" />}
            error={errors.firstName}
          />
          <Input
            label="Apellido"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Hernández"
            error={errors.lastName}
          />
        </div>

        <Input
          label="Nombre del negocio o proyecto"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder="Ej. Panadería La Espiga"
          leftIcon={<Store className="w-4 h-4" />}
          error={errors.businessName}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Giro principal"
            value={businessCategory}
            onChange={(e) => setBusinessCategory(e.target.value)}
          >
            <option value="Cafetería y Alimentos">Cafetería y Alimentos</option>
            <option value="Comercio Local">Comercio Local</option>
            <option value="Servicios Técnicos">Servicios Técnicos</option>
            <option value="Salud y Bienestar">Salud y Bienestar</option>
            <option value="Artesanía y Diseño">Artesanía y Diseño</option>
          </Select>

          <Input
            label="Ciudad"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="CDMX, Monterrey..."
            leftIcon={<MapPin className="w-4 h-4" />}
          />
        </div>

        <Input
          label="Correo electrónico"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="hola@tunegocio.mx"
          leftIcon={<Mail className="w-4 h-4" />}
          error={errors.email}
        />

        <Input
          label="Contraseña"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mínimo 8 caracteres"
          leftIcon={<Lock className="w-4 h-4" />}
          error={errors.password}
        />

        <div className="space-y-1">
          <label className="inline-flex items-start gap-2 text-xs text-ink-muted cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 rounded border-border-strong text-brand focus:ring-brand"
            />
            <span>
              Entiendo que este registro funciona en modo demostración local y no persiste datos en servidor.
            </span>
          </label>
          {errors.terms && <p className="text-xs text-danger">{errors.terms}</p>}
        </div>

        {Object.keys(errors).length > 0 && (
          <Alert variant="warning">
            Revisa los campos marcados antes de continuar.
          </Alert>
        )}

        <Button
          type="submit"
          variant="brand"
          size="lg"
          isLoading={isLoading}
          className="w-full"
        >
          Continuar a verificación
        </Button>
      </form>
    </AuthShell>
  );
};

export default RegisterPage;
