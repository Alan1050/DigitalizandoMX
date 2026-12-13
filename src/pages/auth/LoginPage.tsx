import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { AuthShell } from './AuthShell';
import { signIn } from '../../lib/firebase/auth';
import { getAuthErrorMessage, isValidEmail } from '../../lib/firebase/authMessages';

const LoginPage = () => {
  const navigate = useNavigate();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [isOnline, setIsOnline] = React.useState(() => typeof navigator === 'undefined' || navigator.onLine);

  React.useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => { window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isValidEmail(email)) {
      setErrorMsg('Ingresa un correo electrónico válido.');
      return;
    }
    if (!password) {
      setErrorMsg('Ingresa tu contraseña.');
      return;
    }

    setIsLoading(true);
    try {
      const user = await signIn(email.trim(), password, rememberMe);
      if (user.emailVerified) navigate('/app', { replace: true });
      else navigate('/verify-email', { replace: true, state: { email: user.email ?? email.trim() } });
    } catch (error) {
      setErrorMsg(getAuthErrorMessage(error, 'login'));
    } finally { setIsLoading(false); }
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
        {!isOnline && <Alert variant="warning" title="Sin conexión">Necesitas conexión a internet para iniciar sesión.</Alert>}

        {errorMsg && (
          <Alert variant="danger" title="No fue posible iniciar sesión">
            {errorMsg}
          </Alert>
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
              <label htmlFor="login-password" className="text-xs font-medium text-ink">Contraseña</label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-brand hover:underline"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <Input
              type={showPassword ? 'text' : 'password'}
              id="login-password"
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
            disabled={!isOnline}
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
