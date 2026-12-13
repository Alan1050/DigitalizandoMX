export type AuthOperation = 'login' | 'register' | 'recovery' | 'action' | 'general';

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateNewPassword(password: string): string | undefined {
  if (password.length < 8) return 'Usa al menos 8 caracteres.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Combina al menos una letra y un número.';
  return undefined;
}

export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!name || !domain) return '';
  return `${name.slice(0, 1)}•••@${domain}`;
}

function authCode(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  return String((error as { code?: unknown }).code ?? '');
}

export function getAuthErrorMessage(error: unknown, operation: AuthOperation = 'general'): string {
  const code = authCode(error);
  if (code === 'auth/network-request-failed' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return 'No hay conexión con el servicio de autenticación. Revisa tu conexión e inténtalo de nuevo.';
  }
  if (code === 'auth/too-many-requests') return 'Se alcanzó el límite temporal de solicitudes. Espera un momento e inténtalo de nuevo.';
  if (code === 'auth/user-disabled') return 'No fue posible acceder a esta cuenta. Contacta al equipo de soporte si necesitas ayuda.';
  if (code === 'auth/operation-not-allowed') return 'Este método de acceso aún no está habilitado en la configuración de Firebase.';

  if (operation === 'login' && ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(code)) {
    return 'El correo o la contraseña no son correctos.';
  }
  if (operation === 'register' && code === 'auth/email-already-in-use') return 'No fue posible crear la cuenta con esos datos. Si ya tienes una cuenta, intenta iniciar sesión.';
  if (operation === 'register' && code === 'auth/weak-password') return 'La contraseña no cumple los requisitos de seguridad.';
  if (operation === 'action' && ['auth/expired-action-code', 'auth/invalid-action-code', 'auth/missing-oob-code'].includes(code)) {
    return 'El enlace no es válido o ya expiró. Solicita uno nuevo para continuar.';
  }
  return 'No fue posible completar la solicitud. Inténtalo de nuevo más tarde.';
}
