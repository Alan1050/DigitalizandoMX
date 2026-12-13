export interface StoredImageReference {
  storageProvider: 'cloudflare_r2'; objectKey: string; publicUrl?: string;
  fileName: string; contentType: string; size: number; uploadedAt: string; imageType: string;
}

/** Upload through the authenticated Worker; browser never receives R2 credentials. */
export async function uploadBusinessImage(
  businessId: string, imageType: 'cover' | 'gallery', file: File,
  onProgress?: (progress: number) => void
): Promise<StoredImageReference> {
  const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '');
  if (!apiBase) throw new Error('La API de DigitalizandoMX no está configurada.');
  const token = await getFirebaseIdToken();
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${apiBase}/api/businesses/${encodeURIComponent(businessId)}/media`);
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('Content-Type', file.type);
    request.setRequestHeader('X-Image-Type', imageType);
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(Math.round(event.loaded / event.total * 100)); };
    request.onerror = () => reject(new Error('Error de conexión durante la subida.'));
    request.onabort = () => reject(new Error('La subida fue cancelada.'));
    request.onload = () => {
      let body: { data?: StoredImageReference; error?: { message?: string } } | undefined;
      try { body = JSON.parse(request.responseText) as typeof body; } catch { /* Response may not be JSON. */ }
      if (request.status < 200 || request.status >= 300 || !body?.data) reject(new Error(body?.error?.message ?? `La API respondió HTTP ${request.status}.`));
      else { onProgress?.(100); resolve(body.data); }
    };
    request.send(file);
  });
}

export async function deleteBusinessImage(businessId: string, objectKey: string): Promise<void> {
  const apiBase = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '');
  if (!apiBase) throw new Error('La API de DigitalizandoMX no está configurada.');
  const response = await fetch(`${apiBase}/api/businesses/${encodeURIComponent(businessId)}/media?objectKey=${encodeURIComponent(objectKey)}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${await getFirebaseIdToken()}` },
  });
  if (!response.ok) throw new Error('No fue posible eliminar la fotografía del almacenamiento.');
}
import { getFirebaseIdToken } from '../../lib/firebase/auth';

