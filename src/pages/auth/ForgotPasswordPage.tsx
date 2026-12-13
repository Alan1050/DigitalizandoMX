import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Mail } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { AuthShell } from './AuthShell';
import { sendPasswordReset } from '../../lib/firebase/auth';
import { getAuthErrorMessage, isValidEmail, maskEmail } from '../../lib/firebase/authMessages';

const ForgotPasswordPage = () => {
  const [email, setEmail] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [sent, setSent] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage('');
    if (!isValidEmail(email)) { setErrorMessage('Ingresa un correo electrónico válido.'); return; }
    setIsLoading(true);
    try {
      await sendPasswordReset(email.trim());
      setSent(true);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
      // Keep the same confirmation for addresses Firebase does not recognize.
      if (['auth/user-not-found', 'auth/invalid-email'].includes(code)) setSent(true);
      else setErrorMessage(getAuthErrorMessage(error, 'recovery'));
    } finally { setIsLoading(false); }
  };

  return (
    <AuthShell
      title="Recuperar contraseña"
      subtitle="Te enviaremos instrucciones al correo asociado a tu cuenta."
      footer={<Link to="/login" className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline"><ArrowLeft className="w-4 h-4" />Volver a iniciar sesión</Link>}
    >
      {sent ? (
        <div className="space-y-4">
          <Alert variant="success" title="Revisa tu correo">Si existe una cuenta asociada a {maskEmail(email)}, recibirás un enlace para restablecer la contraseña.</Alert>
          <p className="text-xs text-ink-muted">El enlace expira y solo puede utilizarse una vez. Revisa también la carpeta de correo no deseado.</p>
          <Button variant="outline" className="w-full" onClick={() => { setSent(false); setEmail(''); }}>Usar otro correo</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {errorMessage && <Alert variant="danger" title="No pudimos enviar las instrucciones">{errorMessage}</Alert>}
          <Input label="Correo electrónico" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" inputMode="email" placeholder="tu@correo.mx" leftIcon={<Mail className="w-4 h-4" />} required />
          <Button type="submit" variant="brand" size="lg" isLoading={isLoading} className="w-full">Enviar instrucciones</Button>
        </form>
      )}
    </AuthShell>
  );
};

export default ForgotPasswordPage;
