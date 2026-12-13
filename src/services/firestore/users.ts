import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { requireFirestore } from '../../lib/firebase/client';
import { COLLECTIONS } from './collections';

export async function ensureUserDocument(user: User): Promise<void> {
  const database = requireFirestore();
  const reference = doc(database, COLLECTIONS.users, user.uid);
  const existing = await getDoc(reference);
  if (existing.exists()) return;
  const now = new Date().toISOString();
  await setDoc(reference, {
    uid: user.uid,
    displayName: user.displayName ?? '',
    email: user.email ?? '',
    ...(user.phoneNumber ? { phone: user.phoneNumber } : {}),
    createdAt: now,
    updatedAt: now,
  });
}

/** Synchronize an Auth email after Firebase has confirmed an email action. */
export async function syncUserEmail(user: User): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const database = requireFirestore();
  const reference = doc(database, COLLECTIONS.users, user.uid);
  const existing = await getDoc(reference);
  if (!existing.exists()) return ensureUserDocument(user);
  if (existing.data().email !== user.email) {
    await updateDoc(reference, { email: user.email, updatedAt: new Date().toISOString() });
  }
}

