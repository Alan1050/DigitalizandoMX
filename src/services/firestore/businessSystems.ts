import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { firebaseAuth, requireFirestore } from '../../lib/firebase/client';
import type { BusinessSystemId } from '../../types/systems';
import { COLLECTIONS } from './collections';

const COLLECTION_BY_SYSTEM: Record<Exclude<BusinessSystemId, 'pos' | 'inventory'>, string> = {
  customerManagement: COLLECTIONS.customers,
  crm: COLLECTIONS.crmLeads,
  planning: COLLECTIONS.planningTasks,
};

function assertActor(ownerId: string) {
  const actor = firebaseAuth?.currentUser;
  if (!actor || actor.uid !== ownerId) throw new Error('Tu sesión no autoriza esta operación.');
  return actor.uid;
}

export async function listBusinessRecords<T extends DocumentData>(collectionName: string, businessId: string, max = 100): Promise<(T & { id: string })[]> {
  const database = requireFirestore();
  const result = await getDocs(query(collection(database, collectionName), where('businessId', '==', businessId), orderBy('updatedAt', 'desc'), limit(max)));
  return result.docs.map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }) as T & { id: string });
}

export async function listInventoryMovements(businessId: string, max = 50) {
  const result = await getDocs(query(collection(requireFirestore(), COLLECTIONS.inventoryMovements), where('businessId', '==', businessId), orderBy('createdAt', 'desc'), limit(max)));
  return result.docs.map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }));
}

export async function createBusinessRecord(system: Exclude<BusinessSystemId, 'pos' | 'inventory'>, businessId: string, fields: DocumentData) {
  const actorId = assertActor(firebaseAuth?.currentUser?.uid ?? '');
  if (system === 'customerManagement') {
    const database = requireFirestore();
    const emailNormalized = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '';
    const phoneNormalized = typeof fields.phone === 'string' ? fields.phone.replace(/\D/g, '') : '';
    const checks = await Promise.all([
      emailNormalized ? getDocs(query(collection(database, COLLECTIONS.customers), where('businessId', '==', businessId), where('emailNormalized', '==', emailNormalized), limit(1))) : Promise.resolve(undefined),
      phoneNormalized ? getDocs(query(collection(database, COLLECTIONS.customers), where('businessId', '==', businessId), where('phoneNormalized', '==', phoneNormalized), limit(1))) : Promise.resolve(undefined),
    ]);
    if (checks.some((result) => result && !result.empty)) throw new Error('Ya existe un cliente con ese correo o teléfono. Revisa el registro antes de crear otro.');
  }
  const normalizedFields = system === 'customerManagement' ? {
    ...fields,
    emailNormalized: typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '',
    phoneNormalized: typeof fields.phone === 'string' ? fields.phone.replace(/\D/g, '') : '',
  } : fields;
  const database = requireFirestore();
  const record = {
    ...normalizedFields,
    businessId,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    archived: false,
  };
  if (system !== 'customerManagement') return addDoc(collection(database, COLLECTION_BY_SYSTEM[system]), record);
  const identity = (typeof normalizedFields.emailNormalized === 'string' && normalizedFields.emailNormalized)
    || (typeof normalizedFields.phoneNormalized === 'string' && normalizedFields.phoneNormalized)
    || crypto.randomUUID();
  const digest = Array.from(new TextEncoder().encode(`${businessId}:${identity}`)).reduce((hash, byte) => Math.imul(hash ^ byte, 16777619) >>> 0, 2166136261).toString(16);
  const reference = doc(database, COLLECTIONS.customers, `customer_${digest}`);
  await runTransaction(database, async (transaction) => {
    if ((await transaction.get(reference)).exists()) throw new Error('Ya existe un cliente con ese correo o teléfono. Revisa el registro antes de crear otro.');
    transaction.set(reference, record);
  });
  return reference;
}

export async function updateBusinessRecord(collectionName: string, recordId: string, businessId: string, fields: DocumentData) {
  const actorId = assertActor(firebaseAuth?.currentUser?.uid ?? '');
  const database = requireFirestore();
  await runTransaction(database, async (transaction) => {
    const reference = doc(database, collectionName, recordId);
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists() || snapshot.data().businessId !== businessId) throw new Error('El registro no pertenece al negocio activo.');
    const normalized = collectionName === COLLECTIONS.customers ? {
      ...fields,
      emailNormalized: typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '',
      phoneNormalized: typeof fields.phone === 'string' ? fields.phone.replace(/\D/g, '') : '',
    } : fields;
    transaction.update(reference, { ...normalized, updatedBy: actorId, updatedAt: serverTimestamp() });
  });
}

export async function createInventoryProduct(businessId: string, fields: DocumentData) {
  const actorId = assertActor(firebaseAuth?.currentUser?.uid ?? '');
  const database = requireFirestore();
  const reference = doc(collection(database, COLLECTIONS.products));
  await runTransaction(database, async (transaction) => {
    transaction.set(reference, {
      ...fields,
      businessId,
      status: 'draft',
      stock: 0,
      minStock: Number(fields.minStock ?? 0),
      createdBy: actorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      archived: false,
    });
  });
  return reference.id;
}

export async function adjustInventoryStock(params: { businessId: string; productId: string; quantityDelta: number; reason: string }) {
  const actorId = assertActor(firebaseAuth?.currentUser?.uid ?? '');
  if (!Number.isInteger(params.quantityDelta) || params.quantityDelta === 0) throw new Error('El ajuste debe ser una cantidad entera distinta de cero.');
  if (!params.reason.trim() || params.reason.trim().length > 240) throw new Error('Indica un motivo de hasta 240 caracteres.');
  const database = requireFirestore();
  const productRef = doc(database, COLLECTIONS.products, params.productId);
  const movementRef = doc(collection(database, COLLECTIONS.inventoryMovements));
  await runTransaction(database, async (transaction) => {
    const productSnapshot = await transaction.get(productRef);
    if (!productSnapshot.exists() || productSnapshot.data().businessId !== params.businessId) throw new Error('Producto no encontrado en el negocio activo.');
    const currentStock = Number(productSnapshot.data().stock ?? 0);
    const newStock = currentStock + params.quantityDelta;
    const reservedStock = Number(productSnapshot.data().reservedStock ?? 0);
    if (newStock < reservedStock) throw new Error('El ajuste no puede dejar menos existencias que las reservadas para cobros pendientes.');
    if (newStock < 0) throw new Error('El ajuste no puede dejar existencias negativas.');
    transaction.update(productRef, { stock: newStock, lastMovementId: movementRef.id, updatedAt: serverTimestamp() });
    transaction.set(movementRef, {
      businessId: params.businessId,
      productId: params.productId,
      actorId,
      oldStock: currentStock,
      newStock,
      quantityDelta: params.quantityDelta,
      reason: params.reason.trim(),
      createdAt: serverTimestamp(),
    });
  });
  return movementRef.id;
}
