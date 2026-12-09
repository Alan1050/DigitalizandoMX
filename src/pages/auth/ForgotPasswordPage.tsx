import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { AuthShell } from './AuthShell';

const ForgotPasswordPage = () => {
  const [email, setEmail] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg('Ingresa un correo electrónico válido para continuar.');
      return;
    }

    setIsLoading(true);
    window.setTimeout(() => {
      setIsLoading(false);
      setSent(true);
    }, 550);
  };

  return (
    <AuthShell
      title="Recuperar contraseña"
      subtitle="Ingresa tu correo y te mostraremos el flujo de restablecimiento."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a iniciar sesión
        </Link>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <Alert variant="success" title="Solicitud preparada (vista previa)">
            En un entorno conectado, se enviaría un enlace de recuperación a{' '}
            <strong className="text-ink">{email}</strong>. Como no hay backend conectado, puedes continuar directamente al formulario de restablecimiento.
          </Alert>
          <div className="flex flex-col gap-2.5">
            <Link to="/reset-password">
              <Button variant="brand" size="lg" className="w-full">
                Abrir formulario de restablecimiento
              </Button>
            </Link>
            <Button
              variant="outline"
              size="md"
              onClick={() => setSent(false)}
              className="w-full"
            >
              Probar con otro correo
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}

          <Input
            label="Correo electrónico registrado"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@negocio.mx"
            leftIcon={<Mail className="w-4 h-4" />}
            required
          />

          <Button
            type="submit"
            variant="brand"
            size="lg"
            isLoading={isLoading}
            className="w-full"
          >
            Enviar instrucciones
          </Button>
        </form>
      )}
    </AuthShell>
  );
};

export default ForgotPasswordPage;
