import type { DirectoryBusiness } from '../../types';
import { publicApiRequest } from '../api/client';

type PublicRecord = Record<string, unknown> & { id?: string };
type DirectoryResponse = { data: { businesses: PublicRecord[]; products: PublicRecord[] } };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function string(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }
function list(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function publicImage(value: unknown): string {
  if (typeof value === 'string') return value;
  const image = record(value);
  return string(image.publicUrl) || string(image.url);
}
function isStringList(value: unknown) { return list(value).filter((item): item is string => typeof item === 'string'); }
function timestampString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    const date = (value.toDate as () => Date)();
    return Number.isNaN(date.valueOf()) ? '' : date.toISOString();
  }
  return '';
}

/** Public directory data is projected and read by the Worker; the browser never queries private collections. */
export async function listPublishedBusinesses(): Promise<DirectoryBusiness[]> {
  const response = await publicApiRequest<DirectoryResponse>('/api/directory');
  const productsByBusiness = new Map<string, DirectoryBusiness['products']>();
  for (const product of response.data.products) {
    const businessId = string(product.businessId);
    if (!businessId || product.archived === true || product.available === false || product.active === false) continue;
    const images = list(product.images).map(publicImage).filter(Boolean);
    const image = publicImage(product.image) || images[0];
    const availableStock = Number(product.availableStock);
    const productRows = productsByBusiness.get(businessId) ?? [];
    productRows.push({
      id: string(product.id),
      name: string(product.name),
      description: string(product.description),
      category: string(product.category),
      unitPrice: Number.isFinite(Number(product.unitPrice ?? product.price)) ? Number(product.unitPrice ?? product.price) : undefined,
      available: Number.isFinite(availableStock) ? availableStock > 0 : product.available !== false,
      ...(Number.isFinite(availableStock) ? { stock: availableStock } : {}),
      ...(image ? { image } : {}),
      ...(Array.isArray(product.variants) ? { variants: product.variants as DirectoryBusiness['products'][number]['variants'] } : {}),
    });
    productsByBusiness.set(businessId, productRows);
  }

  return response.data.businesses.flatMap((source): DirectoryBusiness[] => {
    const location = record(source.location);
    const categoryId = string(source.categoryId);
    const name = string(source.name);
    const city = string(source.city) || string(location.localityName) || string(location.municipalityName);
    if (!string(source.id) || !name || !categoryId || !city) return [];
    const schedule = list(source.schedule).flatMap((row) => {
      const value = record(row);
      const day = string(value.day);
      const hours = string(value.hours);
      return day && hours ? [{ day, hours }] : [];
    });
    const gallery = list(source.galleryImages).map(publicImage).filter(Boolean);
    const coverImage = publicImage(source.coverImage);
    const socials = record(source.socials);
    const publicLocation = typeof location.countryCode === 'string' && typeof location.countryName === 'string'
      ? location as unknown as DirectoryBusiness['location']
      : undefined;
    const services = list(source.services).flatMap((row, index) => {
      const value = record(row);
      const serviceName = string(value.name);
      if (!serviceName) return [];
      return [{
        id: string(value.id) || `service-${index}`,
        name: serviceName,
        description: string(value.description),
        features: isStringList(value.features),
        ...(string(value.price) ? { price: string(value.price) } : {}),
        requestInstructions: string(value.requestInstructions),
      }];
    });
    return [{
      id: string(source.id),
      name,
      categoryId: categoryId as DirectoryBusiness['categoryId'],
      categoryLabel: string(source.categoryLabel) || categoryId,
      ...(typeof source.businessType === 'string' ? { businessType: source.businessType as DirectoryBusiness['businessType'] } : {}),
      ...(typeof source.modality === 'string' ? { modality: source.modality as DirectoryBusiness['modality'] } : {}),
      city,
      state: string(source.state) || string(location.stateName),
      zone: string(source.zone) || string(location.settlementName),
      address: string(source.address) || [location.street, location.exteriorNumber, location.settlementName].map(string).filter(Boolean).join(', '),
      ...(publicLocation ? { location: publicLocation } : {}),
      ...(typeof source.openNow === 'boolean' ? { openNow: source.openNow } : {}),
      phone: string(source.phone),
      whatsapp: string(source.whatsapp),
      email: string(source.email),
      ...(string(source.website) ? { website: string(source.website) } : {}),
      socials: {
        ...(string(socials.instagram) ? { instagram: string(socials.instagram) } : {}),
        ...(string(socials.facebook) ? { facebook: string(socials.facebook) } : {}),
        ...(string(socials.tiktok) ? { tiktok: string(socials.tiktok) } : {}),
        ...(string(socials.linkedin) ? { linkedin: string(socials.linkedin) } : {}),
      },
      shortDescription: string(source.shortDescription),
      about: string(source.about),
      features: isStringList(source.features),
      schedule,
      products: productsByBusiness.get(string(source.id)) ?? [],
      services,
      tags: isStringList(source.tags),
      coverImage,
      galleryImages: gallery,
      createdAt: timestampString(source.createdAt),
      ...(typeof source.rating === 'number' ? { rating: source.rating } : {}),
      ...(typeof source.reviewsCount === 'number' ? { reviewsCount: source.reviewsCount } : {}),
      ...(source.featured === true ? { featured: true } : {}),
      ...(source.isDemoData === true ? { isDemoData: true } : {}),
    }];
  });
}
