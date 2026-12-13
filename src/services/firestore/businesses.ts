import { collection, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, setDoc, where, type DocumentData } from 'firebase/firestore';
import { firebaseAuth, requireFirestore } from '../../lib/firebase/client';
import type { DirectoryBusiness } from '../../types';
import { COLLECTIONS } from './collections';
import type { BusinessSystemConfiguration, BusinessSystemId } from '../../types/systems';
import { buildSystemConfiguration, normalizeEnabledSystems } from '../systems/systemSelection';

export interface BusinessDocument extends Omit<
  DirectoryBusiness,
  "coverImage" | "galleryImages"
> {
  businessId: string;
  ownerId: string;
  status: "draft" | "pending_review" | "published";
  coverImage?: Record<string, unknown>;
  galleryImages?: Record<string, unknown>[];
  enabledSystems?: BusinessSystemId[];
  systemConfiguration?: BusinessSystemConfiguration;
  systemsConfigurationVersion?: number;
  createdAt: string;
  updatedAt: string;
  publicationEnabled?: boolean;
}

export function isBusinessConfigured(business: BusinessDocument): boolean {
  return Boolean(business.name?.trim() && business.categoryId && business.city?.trim() && business.address?.trim());
}

export async function createBusinessDraft(ownerId: string, businessId: string, initial: Pick<BusinessDocument, 'name' | 'categoryId' | 'categoryLabel'> & Partial<Pick<BusinessDocument, 'city' | 'state'>>) {
  assertCurrentOwner(ownerId);
  const database = requireFirestore();
  const ref = doc(database, COLLECTIONS.businesses, businessId);
  const data = { businessId, ownerId, ...initial, status: 'draft', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  try {
    await runTransaction(database, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (snapshot.exists()) throw new Error(snapshot.data().ownerId === ownerId ? 'El borrador ya existe; continúa guardándolo.' : 'Este identificador pertenece a otro negocio.');
      transaction.set(ref, data);
    });
    return data;
  } catch (error) {
    throw firestoreOperationError('crear el borrador', error);
  }
}
export async function saveBusiness(ownerId: string, businessId: string, fields: DocumentData) {
  assertCurrentOwner(ownerId);
  const database = requireFirestore();
  const ref = doc(database, COLLECTIONS.businesses, businessId);
  const editableFields = cleanFirestoreValue({ ...fields }) as DocumentData;
  for (const protectedField of ['businessId', 'ownerId', 'status', 'createdAt', 'verified', 'verificationStatus', 'paymentStatus', 'adminNotes', 'role', 'isAdmin', 'isPlatformAdmin', 'permissions', 'payoutAccount', 'bankAccountId', 'beneficiaryId', 'providerAccountId', 'paymentAccountStatus', 'enabledPaymentMethods', 'businessPaymentAccountId']) {
    delete editableFields[protectedField];
  }
  if (Object.hasOwn(editableFields, 'enabledSystems')) {
    const suppliedSystems = editableFields.enabledSystems;
    const normalized = normalizeEnabledSystems(suppliedSystems);
    if (normalized.length < 1 || normalized.length > 2 || !Array.isArray(suppliedSystems) || normalized.length !== suppliedSystems.length || normalized.some((system, index) => system !== suppliedSystems[index])) {
      throw new Error('Selecciona uno o dos sistemas compatibles antes de guardar.');
    }
    editableFields.enabledSystems = normalized;
    editableFields.systemConfiguration = buildSystemConfiguration(normalized);
    editableFields.systemsConfigurationVersion = 1;
  }
  try {
    await runTransaction(database, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (snapshot.exists() && snapshot.data().ownerId !== ownerId) throw new Error('OWNER_MISMATCH');
      const previous = snapshot.exists() ? snapshot.data() : undefined;
      transaction.set(ref, {
        ...editableFields,
        businessId,
        ownerId,
        status: previous?.status ?? 'draft',
        createdAt: previous?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'OWNER_MISMATCH') throw new Error('El UID de la sesión no es propietario de este negocio. No se guardó ningún cambio.', { cause: error });
    throw firestoreOperationError('guardar el perfil del negocio', error);
  }
}
export async function updateBusinessSystems(ownerId: string, businessId: string, systemsValue: unknown) {
  assertCurrentOwner(ownerId);
  const enabledSystems = normalizeEnabledSystems(systemsValue);
  if (enabledSystems.length < 1 || enabledSystems.length > 2) throw new Error('Selecciona uno o dos sistemas para este negocio.');
  if (Array.isArray(systemsValue) && systemsValue.length !== enabledSystems.length) throw new Error('La selección contiene sistemas repetidos o incompatibles.');
  const database = requireFirestore();
  const ref = doc(database, COLLECTIONS.businesses, businessId);
  const snapshot = await getDoc(ref);
  if (!snapshot.exists() || snapshot.data().ownerId !== ownerId) throw new Error('No tienes permiso para cambiar los sistemas de este negocio.');
  await setDoc(ref, {
    enabledSystems,
    systemConfiguration: buildSystemConfiguration(enabledSystems),
    systemsConfigurationVersion: 1,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  return enabledSystems;
}

function assertCurrentOwner(ownerId: string) {
  const authenticatedUid = firebaseAuth?.currentUser?.uid;
  if (!authenticatedUid) throw new Error('La sesión de Firebase expiró. Inicia sesión y vuelve a intentarlo.');
  if (authenticatedUid !== ownerId) throw new Error('La sesión Firebase y el propietario del negocio no coinciden.');
  return authenticatedUid;
}

function cleanFirestoreValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((item) => item !== undefined).map(cleanFirestoreValue);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, cleanFirestoreValue(item)]));
  }
  return value;
}

function firestoreOperationError(operation: string, error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  const detail = error instanceof Error ? error.message : 'Error desconocido de Firestore.';
  return new Error(`No se pudo ${operation}${code ? ` (${code})` : ''}: ${detail}`, { cause: error });
}
export async function listOwnedBusinesses(ownerId: string) {
  assertCurrentOwner(ownerId);
  const result = await getDocs(query(collection(requireFirestore(), COLLECTIONS.businesses), where('ownerId', '==', ownerId)));
  return result.docs.map((item) => ({ ...item.data(), businessId: item.id } as BusinessDocument));
}
