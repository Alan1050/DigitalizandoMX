import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { AuthShell } from './AuthShell';

const LoginPage = () => {
  const navigate = useNavigate();
  const { loginDemo } = useApp();

  const [email, setEmail] = React.useState('alan@cafetierra.mx');
  const [password, setPassword] = React.useState('demo1234');
  const [showPassword, setShowPassword] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg('Ingresa un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setIsLoading(true);
    window.setTimeout(() => {
      setIsLoading(false);
      if (email.toLowerCase().includes('error')) {
        setErrorMsg(
          'Simulación de error: el correo o contraseña no coinciden. Prueba con otra dirección.'
        );
        return;
      }
      loginDemo({ email: email.trim() });
      setStatusMsg('Acceso local validado. Entrando al panel...');
      navigate('/app');
    }, 550);
  };

  return (
    <AuthShell
      title="Iniciar sesión"
      subtitle="Ingresa a tu espacio de trabajo para gestionar tu negocio."
      footer={
        <>
          ¿Aún no tienes cuenta?{' '}
          <Link to="/register" className="font-semibold text-brand hover:underline">
            Regístrate gratis
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        <Alert variant="info">
          Acceso demostrativo local. No existe un servidor de autenticación conectado todavía.
        </Alert>

        {errorMsg && (
          <Alert variant="danger" title="No fue posible iniciar sesión">
            {errorMsg}
          </Alert>
        )}

        {statusMsg && (
          <Alert variant="success">{statusMsg}</Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Correo electrónico"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@negocio.mx"
            leftIcon={<Mail className="w-4 h-4" />}
            autoComplete="email"
            required
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink">Contraseña</span>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-brand hover:underline"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <Input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              leftIcon={<Lock className="w-4 h-4" />}
              autoComplete="current-password"
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="text-ink-muted hover:text-ink p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
              required
            />
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex items-center gap-2 text-ink-muted cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-border-strong text-brand focus:ring-brand"
              />
              Recordar en este dispositivo
            </label>
            <Link to="/verify-email" className="text-ink-muted hover:text-ink underline">
              Verificar correo
            </Link>
          </div>

          <Button
            type="submit"
            variant="brand"
            size="lg"
            isLoading={isLoading}
            className="w-full"
          >
            Entrar al panel
          </Button>
        </form>
      </div>
    </AuthShell>
  );
};

export default LoginPage;
