import { createHash } from 'node:crypto';

const PROJECT = 'demo-digitalizandomx';
const FIXTURE = 'digitalizandomx-mvp-demo-v1';

function encode(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (value && typeof value === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) } };
  throw new Error('El fixture contiene un valor de Firestore no compatible.');
}

function documentFields(value) {
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]));
}

function decode(value) {
  if (!value || typeof value !== 'object') return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if (value.mapValue) return Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, decode(item)]));
  return undefined;
}

function assertDemoEnvironment(env = process.env) {
  const validHost = (value) => {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(`http://${value}`);
      return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
        && url.port !== '' && Number(url.port) >= 1 && Number(url.port) <= 65_535
        && url.pathname === '/' && !url.username && !url.password;
    } catch { return false; }
  };
  if (env.APP_ENV !== 'development' || env.FIREBASE_PROJECT_ID !== PROJECT
    || !validHost(env.FIRESTORE_EMULATOR_HOST) || !validHost(env.FIREBASE_AUTH_EMULATOR_HOST)) {
    throw new Error('Seed bloqueado: exige APP_ENV=development, proyecto demo-digitalizandomx y hosts loopback de Auth/Firestore Emulator. No se permite Firebase remoto.');
  }
  for (const host of [env.FIRESTORE_EMULATOR_HOST, env.FIREBASE_AUTH_EMULATOR_HOST]) {
    const port = Number(host.split(':').at(-1));
    if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('El puerto configurado para Emulator no es válido.');
  }
}

const categories = [
  { id: 'restaurantes', name: 'Comida mexicana', sortOrder: 1, demoFixtureId: FIXTURE },
  { id: 'tiendas', name: 'Panadería', sortOrder: 2, demoFixtureId: FIXTURE },
  { id: 'cafeterias', name: 'Cafetería', sortOrder: 3, demoFixtureId: FIXTURE },
];

const businessSeeds = [
  {
    id: 'demo-taqueria-tecuala', name: 'Taquería Tecuala', categoryId: 'restaurantes', categoryLabel: 'Comida mexicana',
    city: 'Tepic', state: 'Nayarit', zone: 'Centro', address: 'Av. Demo 123, Zona Centro, Tepic, Nayarit · Dirección ficticia DEMO',
    shortDescription: 'Tacos y antojitos preparados al momento. Negocio de demostración.',
    about: 'Perfil ficticio para explorar DigitalizandoMX. No representa un establecimiento ni ofrece venta real.',
    logo: '/demo/businesses/taqueria-logo.svg', coverImage: '/demo/businesses/taqueria-cover.svg',
    products: [
      ['taco-asada', 'Taco de asada', 35, 40], ['taco-pastor', 'Taco de pastor', 30, 40], ['taco-adobada', 'Taco de adobada', 32, 32],
      ['quesadilla', 'Quesadilla', 55, 18], ['vampiro', 'Vampiro', 50, 16], ['orden-tacos', 'Orden de tacos', 100, 20],
      ['agua-fresca', 'Agua fresca', 25, 35], ['refresco', 'Refresco', 28, 28],
    ],
  },
  {
    id: 'demo-panaderia-la-espiga', name: 'Panadería La Espiga', categoryId: 'tiendas', categoryLabel: 'Panadería',
    city: 'Tepic', state: 'Nayarit', zone: 'San Juan', address: 'Calle Demo 45, Colonia San Juan, Tepic, Nayarit · Dirección ficticia DEMO',
    shortDescription: 'Pan recién horneado para acompañar el día. Negocio de demostración.',
    about: 'Perfil ficticio para explorar DigitalizandoMX. No representa un establecimiento ni ofrece venta real.',
    logo: '/demo/businesses/espiga-logo.svg', coverImage: '/demo/businesses/espiga-cover.svg',
    products: [
      ['concha', 'Concha', 18, 50], ['cuernito', 'Cuernito', 24, 28], ['dona', 'Dona', 20, 24], ['bolillo', 'Bolillo', 5, 80],
      ['pan-elote', 'Pan de elote', 32, 20], ['empanada', 'Empanada', 22, 24], ['pastel-individual', 'Pastel individual', 48, 12], ['cafe', 'Café', 30, 35],
    ],
  },
  {
    id: 'demo-cafe-nayar', name: 'Café Nayar', categoryId: 'cafeterias', categoryLabel: 'Cafetería',
    city: 'Tepic', state: 'Nayarit', zone: 'Ciudad del Valle', address: 'Boulevard Demo 89, Ciudad del Valle, Tepic, Nayarit · Dirección ficticia DEMO',
    shortDescription: 'Café, bebidas y opciones ligeras. Negocio de demostración.',
    about: 'Perfil ficticio para explorar DigitalizandoMX. No representa un establecimiento ni ofrece venta real.',
    logo: '/demo/businesses/cafe-logo.svg', coverImage: '/demo/businesses/cafe-cover.svg',
    products: [
      ['americano', 'Americano', 38, 40], ['capuchino', 'Capuchino', 55, 28], ['latte', 'Latte', 58, 26], ['frappe', 'Frappé', 68, 18],
      ['chocolate', 'Chocolate caliente', 52, 20], ['te', 'Té', 35, 24], ['sandwich', 'Sándwich', 85, 16], ['rebanada-pastel', 'Rebanada de pastel', 62, 14],
    ],
  },
];

function schedule() {
  return ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((day) => ({ day, hours: '09:00–18:00' }));
}

function enabledSystems() { return ['pos', 'customerManagement']; }
function systemConfiguration() {
  return {
    pos: { enabled: true, inventoryIncluded: true },
    customerManagement: { enabled: true }, inventory: { enabled: false }, crm: { enabled: false }, planning: { enabled: false },
  };
}

function businessDocument(seed, ownerUid, now) {
  return {
    businessId: seed.id, ownerId: ownerUid, name: seed.name, categoryId: seed.categoryId, categoryLabel: seed.categoryLabel,
    city: seed.city, state: seed.state, zone: seed.zone, address: seed.address,
    shortDescription: seed.shortDescription, about: seed.about,
    ...(seed.phone ? { phone: seed.phone } : {}), ...(seed.whatsapp ? { whatsapp: seed.whatsapp } : {}), ...(seed.email ? { email: seed.email } : {}),
    logo: seed.logo, coverImage: seed.coverImage, galleryImages: [seed.coverImage],
    schedule: schedule(), status: 'published', openNow: true, featured: true, isDemoData: true,
    acceptsOrders: true, onlineOrderingEnabled: true, paymentMethods: { cashOnPickup: true, peyCodi: false, peyPaymentLink: false },
    enabledSystems: enabledSystems(), systemConfiguration: systemConfiguration(), systemsConfigurationVersion: 1,
    demoFixtureId: FIXTURE, createdAt: now, updatedAt: now,
  };
}

function productDocuments(seed, now) {
  return seed.products.map(([suffix, name, unitPrice, stock]) => {
    const id = `${seed.id}-${suffix}`;
    return {
      id,
      data: {
        productId: id, businessId: seed.id, name, description: `${name} · producto ficticio de demostración`,
        category: seed.categoryLabel, categoryId: seed.categoryId, sku: `DEMO-${suffix.toUpperCase()}`,
        unitPrice, price: unitPrice, stock, reservedStock: 0, available: true, active: true, archived: false,
        status: 'published', isDemoData: true, demoFixtureId: FIXTURE, createdAt: now, updatedAt: now,
      },
    };
  });
}

const encodeDoc = (data) => ({ fields: documentFields(data) });
function apiUrl(host, resource) { return `http://${host}/v1/projects/${PROJECT}/databases/(default)/documents/${resource}`; }

async function readDoc(host, collection, id, fetcher) {
  const response = await fetcher(apiUrl(host, `${collection}/${encodeURIComponent(id)}`), { headers: { Authorization: 'Bearer owner' } });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Firestore Emulator rechazó la lectura de ${collection}/${id} (HTTP ${response.status}).`);
  const body = await response.json();
  return Object.fromEntries(Object.entries(body.fields ?? {}).map(([key, value]) => [key, decode(value)]));
}

async function writeFixture(host, collection, id, data, fetcher) {
  const existing = await readDoc(host, collection, id, fetcher);
  if (existing && existing.demoFixtureId !== FIXTURE) throw new Error(`Seed detenido: ${collection}/${id} ya existe y no pertenece a este fixture DEMO.`);
  if (existing && collection === 'businesses' && existing.ownerId !== data.ownerId) {
    throw new Error(`Seed detenido: ${collection}/${id} ya pertenece a otro UID. No se cambia el propietario automáticamente.`);
  }
  if (existing?.createdAt !== undefined && data.createdAt !== undefined) data = { ...data, createdAt: existing.createdAt };
  const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
  if (!existing) {
    const response = await fetcher(apiUrl(host, collection) + `?documentId=${encodeURIComponent(id)}`, { method: 'POST', headers, body: JSON.stringify(encodeDoc(data)) });
    if (!response.ok) throw new Error(`Firestore Emulator rechazó la creación de ${collection}/${id} (HTTP ${response.status}).`);
    return 'created';
  }
  const mask = Object.keys(data).map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`).join('&');
  const response = await fetcher(apiUrl(host, `${collection}/${encodeURIComponent(id)}`) + `?${mask}`, { method: 'PATCH', headers, body: JSON.stringify(encodeDoc(data)) });
  if (!response.ok) throw new Error(`Firestore Emulator rechazó la actualización de ${collection}/${id} (HTTP ${response.status}).`);
  return 'updated';
}

export async function seedDemo({ env = process.env, ownerUid, customerUid, fetcher = fetch } = {}) {
  assertDemoEnvironment(env);
  const validUid = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
  if ((ownerUid !== undefined && !validUid(ownerUid)) || (customerUid !== undefined && !validUid(customerUid))
    || (ownerUid && customerUid && ownerUid === customerUid)) throw new Error('Los UID opcionales deben ser válidos y distintos.');
  async function verifyEmulatorIdentity(uid, token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 8192) throw new Error('Falta un ID token temporal de Auth Emulator para validar cada UID. No se escribió Firestore.');
    const response = await fetcher(`http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=demo-api-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }),
    });
    if (!response.ok) throw new Error('Auth Emulator rechazó una identidad DEMO; no se escribió Firestore.');
    const payload = await response.json();
    const user = Array.isArray(payload.users) ? payload.users[0] : undefined;
    if (!validUid(user?.localId) || (uid && user.localId !== uid) || user.emailVerified !== true) throw new Error('Auth Emulator no confirmó el UID y correo verificado esperados; no se escribió Firestore.');
    return user.localId;
  }
  ownerUid = await verifyEmulatorIdentity(ownerUid, env.DEMO_OWNER_ID_TOKEN);
  customerUid = await verifyEmulatorIdentity(customerUid, env.DEMO_CUSTOMER_ID_TOKEN);
  if (ownerUid === customerUid) throw new Error('Propietario y cliente deben ser usuarios distintos. No se escribió Firestore.');
  const now = new Date().toISOString();
  const counts = { created: 0, updated: 0 };
  const apply = async (collection, id, data) => { const result = await writeFixture(env.FIRESTORE_EMULATOR_HOST, collection, id, data, fetcher); counts[result]++; };

  for (const category of categories) await apply('categories', category.id, category);
  for (const seed of businessSeeds) {
    await apply('businesses', seed.id, businessDocument(seed, ownerUid, now));
    for (const product of productDocuments(seed, now)) await apply('products', product.id, product.data);
  }
  const digest = createHash('sha256').update(`${ownerUid}:${customerUid}:${FIXTURE}`).digest('hex').slice(0, 12);
  return { fixture: FIXTURE, ownerUid, customerUid, businesses: businessSeeds.length, products: businessSeeds.reduce((sum, seed) => sum + seed.products.length, 0), counts, runId: digest };
}

function parseArgs(args) {
  const values = Object.fromEntries(args.flatMap((arg) => {
    const match = /^--(owner-uid|customer-uid)=(.+)$/.exec(arg);
    return match ? [[match[1], match[2]]] : [];
  }));
  return { ownerUid: values['owner-uid'], customerUid: values['customer-uid'] };
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  try {
    const result = await seedDemo(parseArgs(process.argv.slice(2)));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Falló el seed DEMO.');
    process.exitCode = 1;
  }
}
