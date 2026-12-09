import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MailCheck, KeyRound } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { AuthShell } from './AuthShell';

const VerifyEmailPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, updateUserProfile, loginDemo } = useApp();

  const stateEmail = (location.state as { email?: string } | null)?.email;
  const targetEmail = stateEmail || user.email;

  const [code, setCode] = React.useState('482910');
  const [isLoading, setIsLoading] = React.useState(false);
  const [resent, setResent] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [verified, setVerified] = React.useState(false);

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setErrorMsg('Ingresa el código numérico de 6 dígitos (ejemplo demo: 482910).');
      return;
    }

    setIsLoading(true);
    window.setTimeout(() => {
      setIsLoading(false);
      updateUserProfile({ emailVerified: true });
      loginDemo();
      setVerified(true);
    }, 500);
  };

  return (
    <AuthShell
      title="Verifica tu correo"
      subtitle={`Confirma el acceso para ${targetEmail}`}
      footer={
        <Link to="/login" className="font-semibold text-brand hover:underline">
          Cambiar de cuenta
        </Link>
      }
    >
      {verified ? (
        <div className="space-y-4">
          <Alert variant="success" title="Correo verificado en sesión local">
            Tu perfil demo quedó marcado como verificado. Ya puedes explorar el dashboard privado.
          </Alert>
          <Button
            variant="brand"
            size="lg"
            className="w-full"
            onClick={() => navigate('/app')}
          >
            Entrar al Dashboard
          </Button>
        </div>
      ) : (
        <form onSubmit={handleVerify} className="space-y-4" noValidate>
          <div className="rounded-xl bg-canvas border border-border p-4 flex items-start gap-3">
            <MailCheck className="w-5 h-5 text-brand shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              Vista previa de verificación: usa el código de ejemplo <strong className="font-mono text-ink">482910</strong> o cualquier código de 6 dígitos para simular la confirmación.
            </p>
          </div>

          {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}
          {resent && (
            <Alert variant="info">
              Se generó un nuevo aviso de reenvío en pantalla (sin envío real de correo).
            </Alert>
          )}

          <Input
            label="Código de verificación (6 dígitos)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={6}
            leftIcon={<KeyRound className="w-4 h-4" />}
            className="font-mono tracking-widest"
          />

          <Button
            type="submit"
            variant="brand"
            size="lg"
            isLoading={isLoading}
            className="w-full"
          >
            Confirmar verificación
          </Button>

          <button
            type="button"
            onClick={() => setResent(true)}
            className="w-full text-xs font-medium text-ink-muted hover:text-ink py-1 cursor-pointer"
          >
            Reenviar código de verificación
          </button>
        </form>
      )}
    </AuthShell>
  );
};

export default VerifyEmailPage;
