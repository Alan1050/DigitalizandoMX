import {
  applyActionCode,
  browserLocalPersistence,
  browserSessionPersistence,
  checkActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import { firebaseAuth } from './client';
import { ensureUserDocument, syncUserEmail } from '../../services/firestore/users';
import { recordRegistrationConsents } from '../../services/auth/registrationConsents';

function requireAuth() {
  if (!firebaseAuth) throw new Error('Firebase Authentication no está configurado.');
  return firebaseAuth;
}

function actionCodeSettings(path: '/verify-email' | '/reset-password') {
  return { url: `${window.location.origin}${path}` };
}

/** Auth state listener. No authentication operation is attempted until Firebase is configured. */
export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  if (!firebaseAuth) {
    callback(null);
    return () => undefined;
  }
  return onIdTokenChanged(firebaseAuth, callback);
}

/** Obtain a short-lived Firebase ID token for authenticated Worker API requests. */
export async function getFirebaseIdToken(): Promise<string> {
  if (!firebaseAuth?.currentUser) throw new Error('Se requiere una sesión autenticada.');
  return firebaseAuth.currentUser.getIdToken();
}

export async function signIn(email: string, password: string, rememberSession = true) {
  const auth = requireAuth();
  await setPersistence(auth, rememberSession ? browserLocalPersistence : browserSessionPersistence);
  const user = (await signInWithEmailAndPassword(auth, email.trim(), password)).user;
  await ensureUserDocument(user);
  await syncUserEmail(user);
  return user;
}
export async function signUp(email: string, password: string, displayName: string, consent: { terms: boolean; privacy: boolean }) {
  if (!consent.terms || !consent.privacy) throw new Error('Se requiere aceptar los términos y el aviso de privacidad.');
  const auth = requireAuth();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(credential.user, { displayName: displayName.trim() });
  await ensureUserDocument(credential.user);
  await recordRegistrationConsents();
  await sendEmailVerification(credential.user, actionCodeSettings('/verify-email'));
  return credential.user;
}

export async function sendVerificationEmail(user = requireAuth().currentUser) {
  if (!user) throw new Error('Inicia sesión con la cuenta que deseas verificar.');
  await sendEmailVerification(user, actionCodeSettings('/verify-email'));
}

export async function refreshCurrentUser() {
  const auth = requireAuth();
  const user = auth.currentUser;
  if (!user) throw new Error('Inicia sesión para comprobar el estado de tu cuenta.');
  await reload(user);
  await user.getIdToken(true);
  return user;
}

export async function ensureCurrentUserProfile() {
  const user = requireAuth().currentUser;
  if (!user) throw new Error('Inicia sesión para sincronizar tu perfil.');
  await ensureUserDocument(user);
  return user;
}

export async function applyEmailActionCode(code: string) {
  const auth = requireAuth();
  const info = await checkActionCode(auth, code);
  if (!['VERIFY_EMAIL', 'VERIFY_AND_CHANGE_EMAIL', 'RECOVER_EMAIL'].includes(info.operation)) {
    throw new Error('El enlace no corresponde a una acción de correo permitida.');
  }
  await applyActionCode(auth, code);
  return info.data.email ?? '';
}

export async function sendPasswordReset(email: string) {
  const auth = requireAuth();
  await sendPasswordResetEmail(auth, email.trim(), actionCodeSettings('/reset-password'));
}

export async function validatePasswordResetCode(code: string) {
  return verifyPasswordResetCode(requireAuth(), code);
}

export async function resetPassword(code: string, password: string) {
  await confirmPasswordReset(requireAuth(), code, password);
}

export async function signOutUser() {
  const auth = firebaseAuth;
  if (auth) await signOut(auth);
}
