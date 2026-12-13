import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button } from '../../components/ui';
import { AuthShell } from './AuthShell';

/** Dispatches Firebase's single configured action URL to our operation-specific pages. */
export default function AuthActionHandlerPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const mode = params.get('mode');
  const code = params.get('oobCode');
  const destination = mode === 'verifyEmail' || mode === 'recoverEmail'
    ? '/verify-email'
    : mode === 'resetPassword'
      ? '/reset-password'
      : undefined;
  const error = !code
    ? 'El enlace no contiene un código de acción. Solicita uno nuevo.'
    : !destination
      ? 'Este tipo de acción de cuenta no está habilitado en DigitalizandoMX.'
      : '';

  React.useEffect(() => {
    if (!code || !destination) return;
    const query = new URLSearchParams({ mode: mode!, oobCode: code });
    navigate(`${destination}?${query.toString()}`, { replace: true });
  }, [code, destination, mode, navigate]);

  return <AuthShell title="Enlace de cuenta" subtitle="Estamos validando la acción solicitada con Firebase Authentication.">
    {error ? <div className="space-y-4"><Alert variant="danger" title="No se pudo abrir el enlace">{error}</Alert><Link to="/login"><Button variant="brand" className="w-full">Volver al inicio de sesión</Button></Link></div> : <p className="py-4 text-center text-sm text-ink-muted" role="status">Abriendo el flujo seguro de DigitalizandoMX…</p>}
  </AuthShell>;
}
