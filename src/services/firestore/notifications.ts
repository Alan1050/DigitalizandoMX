import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { requireFirestore } from '../../lib/firebase/client';
import type { NotificationItem } from '../../types';
import { COLLECTIONS } from './collections';

type NotificationRecord = { title?: unknown; description?: unknown; read?: unknown; type?: unknown; createdAt?: unknown };
function dateValue(value: unknown) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') return (value.toDate as () => Date)().toISOString();
  return new Date().toISOString();
}
function mapNotification(id: string, data: NotificationRecord): NotificationItem {
  return { id, title: typeof data.title === 'string' ? data.title : 'Notificación', description: typeof data.description === 'string' ? data.description : '', time: dateValue(data.createdAt), read: data.read === true, module: 'directory' };
}

export function subscribeToUserNotifications(uid: string, onChange: (items: NotificationItem[]) => void, onError?: (error: Error) => void) {
  const database = requireFirestore();
  const notificationsQuery = query(collection(database, COLLECTIONS.notifications), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(notificationsQuery, (snapshot) => onChange(snapshot.docs.map((item) => mapNotification(item.id, item.data() as NotificationRecord))), (error) => onError?.(error));
}

export async function markNotificationRead(id: string, read = true) {
  await updateDoc(doc(requireFirestore(), COLLECTIONS.notifications, id), { read });
}
