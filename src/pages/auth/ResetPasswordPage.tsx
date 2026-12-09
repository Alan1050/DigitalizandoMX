import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Alert, Button, Input } from '../../components/ui';
import { AuthShell } from './AuthShell';

const ResetPasswordPage = () => {
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [completed, setCompleted] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas ingresadas no coinciden.');
      return;
    }

    setIsLoading(true);
    window.setTimeout(() => {
      setIsLoading(false);
      setCompleted(true);
    }, 550);
  };

  return (
    <AuthShell
      title="Restablecer contraseña"
      subtitle="Define una nueva contraseña segura para tu cuenta empresarial."
    >
      {completed ? (
        <div className="space-y-4">
          <Alert variant="success" title="Contraseña validada (entorno demo)">
            La interfaz de restablecimiento finalizó correctamente. En producción, aquí se actualizaría tu credencial en el servidor.
          </Alert>
          <Link to="/login">
            <Button variant="brand" size="lg" className="w-full">
              Ir a iniciar sesión
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}

          <Input
            label="Nueva contraseña"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
            leftIcon={<Lock className="w-4 h-4" />}
            helperText="Combina letras y números para mayor seguridad."
            required
          />

          <Input
            label="Confirmar nueva contraseña"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repite la contraseña"
            leftIcon={<Lock className="w-4 h-4" />}
            required
          />

          <Button
            type="submit"
            variant="brand"
            size="lg"
            isLoading={isLoading}
            className="w-full"
          >
            Guardar nueva contraseña
          </Button>
        </form>
      )}
    </AuthShell>
  );
};

export default ResetPasswordPage;
