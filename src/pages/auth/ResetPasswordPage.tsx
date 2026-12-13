import React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { AuthShell } from './AuthShell';
import { resetPassword, validatePasswordResetCode } from '../../lib/firebase/auth';
import { getAuthErrorMessage, maskEmail, validateNewPassword } from '../../lib/firebase/authMessages';

const ResetPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const code = searchParams.get('oobCode') ?? '';
  const mode = searchParams.get('mode');
  const [validationState, setValidationState] = React.useState<'checking' | 'valid' | 'invalid'>('checking');
  const codeState = !code || mode !== 'resetPassword' ? 'invalid' : validationState;
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [completed, setCompleted] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [passwordError, setPasswordError] = React.useState('');
  const [confirmError, setConfirmError] = React.useState('');
  React.useEffect(() => {
    let cancelled = false;
    if (!code || mode !== 'resetPassword') return;
    void validatePasswordResetCode(code).then((address) => {
      if (!cancelled) { setEmail(address); setValidationState('valid'); }
    }).catch((error: unknown) => {
      if (!cancelled) { setErrorMessage(getAuthErrorMessage(error, 'action')); setValidationState('invalid'); }
    });
    return () => { cancelled = true; };
  }, [code, mode]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    const nextPasswordError = validateNewPassword(password) ?? '';
    const nextConfirmError = confirmPassword === password ? '' : 'Las contraseñas no coinciden.';
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    if (codeState !== 'valid' || nextPasswordError || nextConfirmError || isLoading) return;
    setIsLoading(true);
    try {
      await resetPassword(code, password);
      setCompleted(true);
    } catch (error) {
      setErrorMessage(getAuthErrorMessage(error, 'action'));
      if (error && typeof error === 'object' && 'code' in error && ['auth/expired-action-code', 'auth/invalid-action-code'].includes(String((error as { code?: unknown }).code))) setValidationState('invalid');
    } finally { setIsLoading(false); }
  };

  return (
    <AuthShell title="Restablecer contraseña" subtitle="El enlace de recuperación se valida directamente con Firebase Authentication.">
      {completed ? (
        <div className="space-y-4">
          <Alert variant="success" title="Contraseña actualizada">La contraseña de {maskEmail(email)} se actualizó. El enlace de recuperación ya no se puede volver a usar.</Alert>
          <Button variant="brand" size="lg" className="w-full" onClick={() => navigate('/login', { replace: true })}>Ir a iniciar sesión</Button>
        </div>
      ) : codeState === 'checking' ? (
        <div className="py-5 text-center text-sm text-ink-muted" role="status">Comprobando el enlace de recuperación…</div>
      ) : codeState === 'invalid' ? (
        <div className="space-y-4">
          <Alert variant="danger" title="Enlace no válido">{errorMessage || 'El enlace no está completo o ya expiró. Solicita uno nuevo para continuar.'}</Alert>
          <Link to="/forgot-password"><Button variant="brand" size="lg" className="w-full">Solicitar otro enlace</Button></Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <p className="text-sm text-ink-muted">Cuenta: <span className="font-medium text-ink">{maskEmail(email)}</span></p>
          {errorMessage && <Alert variant="danger">{errorMessage}</Alert>}
          <Input label="Nueva contraseña" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" leftIcon={<Lock className="w-4 h-4" />} helperText="Al menos 8 caracteres, con una letra y un número." error={passwordError} rightSlot={<button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="p-1 text-ink-muted hover:text-ink">{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>} required />
          <Input label="Confirmar nueva contraseña" type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" leftIcon={<Lock className="w-4 h-4" />} error={confirmError} rightSlot={<button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? 'Ocultar confirmación' : 'Mostrar confirmación'} className="p-1 text-ink-muted hover:text-ink">{showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>} required />
          <Button type="submit" variant="brand" size="lg" isLoading={isLoading} className="w-full">Guardar nueva contraseña</Button>
        </form>
      )}
    </AuthShell>
  );
};

export default ResetPasswordPage;
