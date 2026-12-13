import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { requireFirestore } from '../../lib/firebase/client';
import { COLLECTIONS } from './collections';

function favoriteDocumentId(uid: string, businessId: string) {
  return `${encodeURIComponent(uid)}.${encodeURIComponent(businessId)}`;
}

export function subscribeToFavoriteBusinesses(uid: string, onChange: (ids: string[]) => void, onError?: (error: Error) => void) {
  const favorites = query(collection(requireFirestore(), COLLECTIONS.favorites), where('userId', '==', uid));
  return onSnapshot(favorites,
    (snapshot) => onChange(snapshot.docs.map((item) => item.data().businessId).filter((value): value is string => typeof value === 'string')),
    (error) => onError?.(error));
}

export async function setFavoriteBusiness(uid: string, businessId: string, enabled: boolean) {
  if (!uid || !businessId || businessId.includes('/')) throw new Error('El negocio seleccionado no es válido.');
  const database = requireFirestore();
  const reference = doc(database, COLLECTIONS.favorites, favoriteDocumentId(uid, businessId));
  await runTransaction(database, async (transaction) => {
    const existing = await transaction.get(reference);
    if (enabled && !existing.exists()) transaction.set(reference, { userId: uid, businessId, createdAt: serverTimestamp() });
    else if (!enabled && existing.exists()) transaction.delete(reference);
  });
}
