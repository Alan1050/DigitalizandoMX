import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);
export const firebaseApp = getApps().length ? getApp() : firebaseConfigured ? initializeApp(config) : undefined;
export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : undefined;
export const firestore = firebaseApp ? getFirestore(firebaseApp) : undefined;

const authEmulatorHost = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST?.trim();
const firestoreEmulatorHost = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST?.trim();
const useFirebaseEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';
const isLoopbackHost = (value: string | undefined) => Boolean(value && /^(localhost|127\.0\.0\.1):\d{1,5}$/.test(value));

if (useFirebaseEmulators) {
  if (!import.meta.env.DEV || config.projectId !== 'demo-digitalizandomx'
    || !isLoopbackHost(authEmulatorHost) || !isLoopbackHost(firestoreEmulatorHost)
    || !firebaseAuth || !firestore) {
    throw new Error('Firebase Emulator solo puede usarse en desarrollo con demo-digitalizandomx y hosts loopback explícitos.');
  }
  const [authHost, authPort] = authEmulatorHost!.split(':');
  const [firestoreHost, firestorePort] = firestoreEmulatorHost!.split(':');
  connectAuthEmulator(firebaseAuth, `http://${authHost}:${authPort}`, { disableWarnings: true });
  connectFirestoreEmulator(firestore, firestoreHost!, Number(firestorePort));
}

export const firebaseEmulatorsEnabled = useFirebaseEmulators;

export function requireFirestore() {
  if (!firestore) throw new Error('Firebase no está configurado. Revisa las variables VITE_FIREBASE_* locales.');
  return firestore;
}
