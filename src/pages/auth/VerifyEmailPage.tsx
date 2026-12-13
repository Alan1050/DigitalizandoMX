import React from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { Alert, Button } from '../../components/ui';
import { firebaseAuth } from '../../lib/firebase/client';
import { applyEmailActionCode, ensureCurrentUserProfile, refreshCurrentUser, sendVerificationEmail, signOutUser } from '../../lib/firebase/auth';
import { getAuthErrorMessage, maskEmail } from '../../lib/firebase/authMessages';
import { recordRegistrationConsents } from '../../services/auth/registrationConsents';
import { syncUserEmail } from '../../services/firestore/users';
import { AuthShell } from './AuthShell';
import { useApp } from '../../store/AppContext';

const VerifyEmailPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshOwnedBusinesses } = useApp();
  const locationState = location.state as { email?: string; setupPending?: boolean; verified?: boolean } | null;
  const [email, setEmail] = React.useState(locationState?.email ?? firebaseAuth?.currentUser?.email ?? '');
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState(locationState?.verified ? 'El correo quedó verificado. Inicia sesión para continuar con tu cuenta.' : '');
  const [errorMessage, setErrorMessage] = React.useState('');
  const [resendSeconds, setResendSeconds] = React.useState(0);
  const [consentPending, setConsentPending] = React.useState(Boolean(locationState?.setupPending));
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = React.useState(false);
  const [verifiedWithoutSession, setVerifiedWithoutSession] = React.useState(Boolean(locationState?.verified));
  const actionCode = searchParams.get('oobCode') ?? '';
  const actionMode = searchParams.get('mode');
  const hasVerificationAction = ['verifyEmail', 'recoverEmail'].includes(actionMode ?? '') && Boolean(actionCode);

  const persistConsentsIfNeeded = async () => {
    if (!consentPending) return;
    if (!acceptTerms || !acceptPrivacy) throw new Error('Confirma los términos y el aviso para completar el registro.');
    await recordRegistrationConsents();
    setConsentPending(false);
  };

  React.useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  const confirmActionCode = async () => {
    if (!hasVerificationAction || busy) return;
    setBusy(true); setErrorMessage(''); setMessage('');
    try {
      // Require a deliberate user gesture. Mail security scanners may prefetch
      // links; consuming an OOB code during page load would verify prematurely.
      const verifiedEmail = await applyEmailActionCode(actionCode);
      if (verifiedEmail) setEmail(verifiedEmail);
      const current = firebaseAuth?.currentUser;
      if (current) {
        const refreshedUser = await refreshCurrentUser();
        if (refreshedUser.emailVerified && refreshedUser.email?.toLowerCase() === verifiedEmail.toLowerCase()) {
          await ensureCurrentUserProfile();
          await syncUserEmail(refreshedUser);
          await refreshOwnedBusinesses();
          navigate('/app', { replace: true });
          return;
        }
      }
      setVerifiedWithoutSession(true);
      setMessage('La dirección quedó verificada. Inicia sesión con la cuenta correspondiente para continuar.');
      navigate('/verify-email', { replace: true, state: { ...(verifiedEmail ? { email: verifiedEmail } : {}), verified: true } });
    } catch (error) {
      setErrorMessage(getAuthErrorMessage(error, 'action'));
    } finally { setBusy(false); }
  };

  const checkVerification = async () => {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) { setErrorMessage('Inicia sesión con la cuenta registrada para comprobar la verificación.'); return; }
    setBusy(true); setErrorMessage(''); setMessage('');
    try {
      await persistConsentsIfNeeded();
      await ensureCurrentUserProfile();
      const refreshedUser = await refreshCurrentUser();
      setEmail(refreshedUser.email ?? email);
      if (!refreshedUser.emailVerified) { setMessage('Firebase todavía indica que el correo no está verificado. Abre el enlace recibido y vuelve a comprobar.'); return; }
      await syncUserEmail(refreshedUser);
      await refreshOwnedBusinesses();
      navigate('/app', { replace: true });
    } catch (error) { setErrorMessage(getAuthErrorMessage(error, 'general')); }
    finally { setBusy(false); }
  };

  const resend = async () => {
    const currentUser = firebaseAuth?.currentUser;
    if (!currentUser) { setErrorMessage('Inicia sesión con esta cuenta para solicitar otro correo de verificación.'); return; }
    if (resendSeconds > 0) return;
    setBusy(true); setErrorMessage(''); setMessage('');
    try { await persistConsentsIfNeeded(); await ensureCurrentUserProfile(); await sendVerificationEmail(currentUser); setEmail(currentUser.email ?? email); setResendSeconds(60); setMessage('Si esta cuenta aún necesita verificación, Firebase envió un nuevo correo.'); }
    catch (error) { setErrorMessage(getAuthErrorMessage(error, 'general')); }
    finally { setBusy(false); }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try { await signOutUser(); navigate('/login', { replace: true }); }
    catch (error) { setErrorMessage(getAuthErrorMessage(error)); }
    finally { setBusy(false); }
  };

  return (
    <AuthShell title={hasVerificationAction ? actionMode === 'recoverEmail' ? 'Recupera el correo de tu cuenta' : 'Confirma tu correo' : 'Verifica tu correo'} subtitle="Confirma la dirección asociada a tu cuenta para proteger el acceso al panel." footer={<Link to="/login" className="font-semibold text-brand hover:underline">Volver a iniciar sesión</Link>}>
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-canvas p-4 flex items-start gap-3"><MailCheck className="w-5 h-5 text-brand shrink-0" /><div><p className="text-sm text-ink">Correo de la cuenta</p><p className="text-sm font-medium text-ink-muted">{email ? maskEmail(email) : 'Inicia sesión para consultar el estado.'}</p></div></div>
        {locationState?.setupPending && <Alert variant="warning" title="Terminando la configuración">La cuenta ya se creó. Confirma las aceptaciones pendientes para guardar su constancia y continuar con la verificación del correo.</Alert>}
        {consentPending && <div className="space-y-3 rounded-xl border border-border bg-canvas p-3.5 text-xs leading-relaxed text-ink-muted">
          <p>Para completar el registro, vuelve a confirmar ambas aceptaciones. Guardaremos una constancia técnica de la versión mostrada.</p>
          <label className="flex items-start gap-2"><input type="checkbox" checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} className="mt-0.5 accent-brand" /><span>Acepto los <Link to="/ecosistema" state={{ openLegal: 'terms' }} className="font-semibold text-brand underline">Términos de uso</Link>.</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" checked={acceptPrivacy} onChange={(event) => setAcceptPrivacy(event.target.checked)} className="mt-0.5 accent-brand" /><span>Acepto el <Link to="/ecosistema" state={{ openLegal: 'privacy' }} className="font-semibold text-brand underline">Aviso de privacidad</Link>.</span></label>
        </div>}
        {verifiedWithoutSession && <Alert variant="success" title="Correo verificado">Inicia sesión para continuar.</Alert>}
        {message && <Alert variant={verifiedWithoutSession ? 'success' : 'info'}>{message}</Alert>}
        {errorMessage && <Alert variant="danger" title="No se pudo completar la solicitud">{errorMessage}</Alert>}
        {!verifiedWithoutSession && hasVerificationAction && <Button type="button" variant="brand" size="lg" className="w-full" isLoading={busy} onClick={() => void confirmActionCode()}>{actionMode === 'recoverEmail' ? 'Confirmar recuperación' : 'Confirmar correo'}</Button>}
        {!verifiedWithoutSession && !hasVerificationAction && <>
          <Button type="button" variant="brand" size="lg" className="w-full" isLoading={busy} onClick={() => void checkVerification()}>Comprobar verificación</Button>
          <Button type="button" variant="outline" size="lg" className="w-full" disabled={busy || resendSeconds > 0} onClick={() => void resend()}>{resendSeconds > 0 ? `Reenviar en ${resendSeconds} s` : 'Reenviar correo de verificación'}</Button>
        </>}
        {firebaseAuth?.currentUser && <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => void handleSignOut()}>Cerrar sesión</Button>}
      </div>
    </AuthShell>
  );
};

export default VerifyEmailPage;
