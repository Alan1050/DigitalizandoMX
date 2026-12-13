import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { AuthShell } from './AuthShell';
import { signUp } from '../../lib/firebase/auth';
import { firebaseAuth } from '../../lib/firebase/client';
import { getAuthErrorMessage, isValidEmail, validateNewPassword } from '../../lib/firebase/authMessages';

const RegisterPage = () => {
  const navigate = useNavigate();
  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const validate = () => {
    const next: Record<string, string> = {};
    if (!firstName.trim()) next.firstName = 'Ingresa tu nombre.';
    if (!lastName.trim()) next.lastName = 'Ingresa tus apellidos.';
    if (!isValidEmail(email)) next.email = 'Ingresa un correo electrónico válido.';
    const passwordError = validateNewPassword(password);
    if (passwordError) next.password = passwordError;
    if (!confirmPassword || password !== confirmPassword) next.confirmPassword = 'Las contraseñas no coinciden.';
    if (!acceptTerms) next.terms = 'Confirma que leíste los términos de uso.';
    if (!acceptPrivacy) next.privacy = 'Confirma que leíste el aviso de privacidad.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading || !validate()) return;
    setIsLoading(true);
    setErrors({});
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await signUp(normalizedEmail, password, `${firstName.trim()} ${lastName.trim()}`, { terms: acceptTerms, privacy: acceptPrivacy });
      navigate('/verify-email', { replace: true, state: { email: normalizedEmail } });
    } catch (error) {
      // Firebase may have created the account before profile persistence or the
      // verification email failed. Continue to the recovery screen for that user.
      if (firebaseAuth?.currentUser?.email?.toLowerCase() === normalizedEmail) {
        navigate('/verify-email', { replace: true, state: { email: normalizedEmail, setupPending: true } });
      } else {
        setErrors({ form: getAuthErrorMessage(error, 'register') });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell
      title="Crea tu cuenta"
      subtitle="Tu cuenta te permitirá administrar tu perfil y configurar tus negocios."
      footer={<>¿Ya tienes una cuenta? <Link to="/login" className="font-semibold text-brand hover:underline">Inicia sesión</Link></>}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errors.form && <Alert variant="danger" title="No pudimos crear tu cuenta">{errors.form}</Alert>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Nombre" value={firstName} onChange={(event) => setFirstName(event.target.value)} autoComplete="given-name" leftIcon={<User className="w-4 h-4" />} error={errors.firstName} required />
          <Input label="Apellidos" value={lastName} onChange={(event) => setLastName(event.target.value)} autoComplete="family-name" error={errors.lastName} required />
        </div>
        <Input label="Correo electrónico" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@correo.mx" autoComplete="email" inputMode="email" leftIcon={<Mail className="w-4 h-4" />} error={errors.email} required />
        <Input label="Contraseña" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" placeholder="Al menos 8 caracteres, una letra y un número" leftIcon={<Lock className="w-4 h-4" />} error={errors.password} rightSlot={<button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="p-1 text-ink-muted hover:text-ink">{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>} required />
        <Input label="Confirmar contraseña" type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" leftIcon={<Lock className="w-4 h-4" />} error={errors.confirmPassword} rightSlot={<button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? 'Ocultar confirmación' : 'Mostrar confirmación'} className="p-1 text-ink-muted hover:text-ink">{showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>} required />

        <div className="space-y-3 rounded-xl border border-border bg-canvas p-3.5">
          <div>
            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-muted">
              <input type="checkbox" checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} className="mt-0.5 accent-brand" aria-describedby={errors.terms ? 'terms-error' : undefined} />
              <span>Acepto los <Link to="/ecosistema" state={{ openLegal: 'terms' }} className="font-semibold text-brand underline">Términos de uso</Link>.</span>
            </label>
            {errors.terms && <p id="terms-error" className="ml-6 mt-1 text-xs text-danger" role="alert">{errors.terms}</p>}
          </div>
          <div>
            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-muted">
              <input type="checkbox" checked={acceptPrivacy} onChange={(event) => setAcceptPrivacy(event.target.checked)} className="mt-0.5 accent-brand" aria-describedby={errors.privacy ? 'privacy-error' : undefined} />
              <span>Acepto el <Link to="/ecosistema" state={{ openLegal: 'privacy' }} className="font-semibold text-brand underline">Aviso de privacidad</Link>.</span>
            </label>
            {errors.privacy && <p id="privacy-error" className="ml-6 mt-1 text-xs text-danger" role="alert">{errors.privacy}</p>}
          </div>
        </div>

        <p className="text-xs text-ink-subtle">Tu contraseña se gestiona mediante Firebase Authentication; no se guarda en el perfil de Firestore.</p>
        <Button type="submit" variant="brand" size="lg" isLoading={isLoading} className="w-full">Crear cuenta</Button>
      </form>
    </AuthShell>
  );
};

export default RegisterPage;
