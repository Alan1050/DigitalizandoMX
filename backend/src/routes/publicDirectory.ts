import { FirestoreAdmin, type FirestoreRecord } from '../services/firestoreAdmin.ts';
import type { Env } from '../types.ts';

function json(status: number, body: Record<string, unknown>) { return Response.json(body, { status }); }

function pick(record: FirestoreRecord, fields: string[]) {
  return Object.fromEntries(fields.filter((field) => record[field] !== undefined).map((field) => [field, record[field]]));
}

const BUSINESS_FIELDS = [
  'name', 'categoryId', 'categoryLabel', 'businessType', 'modality', 'city', 'state', 'zone', 'address', 'location',
  'openNow', 'phone', 'whatsapp', 'email', 'website', 'socials', 'shortDescription', 'about', 'features', 'schedule',
  'services', 'tags', 'coverImage', 'galleryImages', 'createdAt', 'rating', 'reviewsCount', 'featured', 'isDemoData',
];
const PRODUCT_FIELDS = [
  'businessId', 'name', 'description', 'category', 'categoryId', 'unitPrice', 'price', 'image', 'images', 'variants',
  'stock', 'reservedStock', 'available', 'active', 'archived', 'status', 'sku',
];

/** Public projection only. Ownership, payment, cost and private operational fields are never returned. */
export async function publicDirectory(request: Request, env: Env) {
  if (request.method !== 'GET') return json(405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Método no permitido.' } });
  const url = new URL(request.url);
  if (url.pathname !== '/api/directory') return json(404, { error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' } });
  try {
    const store = new FirestoreAdmin(env);
    const [businesses, products] = await Promise.all([
      store.findByField('businesses', 'status', 'published', { limit: 300 }),
      store.findByField('products', 'status', 'published', { limit: 1000 }),
    ]);
    const businessRows = businesses.filter((business) => {
      const city = typeof business.city === 'string' ? business.city : String((business.location as Record<string, unknown> | undefined)?.localityName ?? '');
      return typeof business.name === 'string' && typeof business.categoryId === 'string' && city.trim().length > 0;
    }).map((business) => ({
      id: business.id,
      ...pick(business, BUSINESS_FIELDS),
    }));
    const publishedBusinessIds = new Set(businessRows.map((business) => String(business.id)));
    const productRows: Record<string, unknown>[] = products.filter((product) => {
      const stock = Number(product.stock ?? 0);
      const reserved = Number(product.reservedStock ?? 0);
      return typeof product.businessId === 'string' && publishedBusinessIds.has(product.businessId)
        && product.archived !== true && product.available !== false
        && product.active !== false && Number.isInteger(stock) && stock >= 0 && Number.isInteger(reserved) && reserved >= 0;
    }).map((product) => {
      const row = pick(product, PRODUCT_FIELDS);
      row.availableStock = Math.max(0, Number(product.stock ?? 0) - Number(product.reservedStock ?? 0));
      delete row.reservedStock;
      delete row.stock;
      return { id: product.id, ...row };
    });
    const productCountByBusiness = new Map<string, number>();
    for (const product of productRows) {
      const businessId = typeof product.businessId === 'string' ? product.businessId : '';
      productCountByBusiness.set(businessId, (productCountByBusiness.get(businessId) ?? 0) + 1);
    }
    const directoryBusinesses = businessRows.map((business) => ({
      ...business,
      productCount: productCountByBusiness.get(String(business.id)) ?? 0,
    }));
    return json(200, { data: { businesses: directoryBusinesses, products: productRows } });
  } catch {
    return json(503, { error: { code: 'DIRECTORY_UNAVAILABLE', message: 'No fue posible consultar el directorio. Intenta nuevamente.' } });
  }
}

