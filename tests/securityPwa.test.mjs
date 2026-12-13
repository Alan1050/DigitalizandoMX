import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { generatePosServiceWorker } from '../scripts/pwa-service-worker.mjs'
import worker from '../backend/src/index.ts'
import { businessMedia } from '../backend/src/routes/businessMedia.ts'

test('PWA service worker caches declared static assets, excludes APIs, and gates updates', () => {
  const worker = generatePosServiceWorker(['/assets/app.js', '/assets/app.css'])
  assert.match(worker, /\/assets\/app\.js/)
  assert.match(worker, /request\.method !== 'GET'/)
  assert.match(worker, /url\.pathname\.startsWith\('\/api\/'\)/)
  assert.match(worker, /request\.mode === 'navigate'/)
  assert.match(worker, /SKIP_WAITING/)
  assert.doesNotMatch(worker, /cache\.put\(|runtime-cache/i)
})

test('PWA worker simulation serves only the offline app shell and leaves APIs unhandled', async () => {
  const listeners = new Map()
  const entries = new Map()
  const cacheNames = new Set(['dmx-pos-static-old'])
  let skipWaitingCalls = 0
  let claimCalls = 0
  const cache = {
    addAll: async (urls) => { for (const url of urls) entries.set(url, new Response(`cached:${url}`)) },
    match: async (request) => entries.get(new URL(typeof request === 'string' ? request : request.url, 'https://app.test').pathname),
  }
  const caches = {
    open: async (name) => { cacheNames.add(name); return cache },
    match: async (request) => cache.match(request),
    keys: async () => [...cacheNames],
    delete: async (name) => cacheNames.delete(name),
  }
  const self = {
    location: { origin: 'https://app.test' },
    clients: { claim: async () => { claimCalls++ } },
    addEventListener: (name, listener) => listeners.set(name, listener),
    skipWaiting: async () => { skipWaitingCalls++ },
  }
  runInNewContext(generatePosServiceWorker(['/assets/app.js']), { self, caches, URL, Response, fetch: async () => { throw new Error('offline') } })

  let installPromise
  listeners.get('install')({ waitUntil: (promise) => { installPromise = promise } })
  await installPromise
  assert.ok(entries.has('/index.html'))
  assert.ok(entries.has('/assets/app.js'))

  listeners.get('message')({ data: 'SKIP_WAITING' })
  assert.equal(skipWaitingCalls, 1)
  let activationPromise
  listeners.get('activate')({ waitUntil: (promise) => { activationPromise = promise } })
  await activationPromise
  assert.equal(cacheNames.has('dmx-pos-static-old'), false)
  assert.equal(claimCalls, 1)

  let shellResponse
  listeners.get('fetch')({
    request: { method: 'GET', url: 'https://app.test/app/pos', mode: 'navigate' },
    respondWith: (promise) => { shellResponse = promise },
  })
  assert.equal(await (await shellResponse).text(), 'cached:/index.html')

  let apiIntercepted = false
  listeners.get('fetch')({
    request: { method: 'GET', url: 'https://app.test/api/orders', mode: 'cors' },
    respondWith: () => { apiIntercepted = true },
  })
  assert.equal(apiIntercepted, false)
})

test('POS manifest has expected install metadata and icon purposes', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'))
  assert.equal(manifest.name, 'DigitalizandoMX POS')
  assert.equal(manifest.short_name, 'D-MX POS')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.start_url, '/app/pos')
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'))
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'))
})

test('PWA icon assets are real PNG files with the declared dimensions', async () => {
  for (const [path, size] of [
    ['../public/icons/dmx-pos-192.png', 192],
    ['../public/icons/dmx-pos-512.png', 512],
    ['../public/icons/dmx-pos-maskable-512.png', 512],
    ['../public/apple-touch-icon.png', 180],
  ]) {
    const png = await readFile(new URL(path, import.meta.url))
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
})

test('Firestore financial and reservation documents remain server-only', async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
  for (const collection of ['posSales', 'payments', 'inventoryReservations', 'paymentEvents', 'auditLogs']) {
    assert.ok(rules.includes(`match /${collection}/`), `${collection} rule exists`)
    assert.match(rules, new RegExp(`match /${collection}/\\{[^}]+\\} \\{ allow read, write: if false;`), `${collection} remains server-only`)
  }
  assert.match(rules, /match \/orders\/\{orderId\}[\s\S]*?allow create, update, delete: if false/)
  assert.doesNotMatch(rules, /allow\s+read\s*,\s*write\s*:\s*if\s+true/)
})

test('business create and update reject client supplied administrative and beneficiary fields', async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
  assert.match(rules, /function containsServerManagedBusinessFields\(data\)/)
  assert.match(rules, /function changesServerManagedBusinessFields\(\)/)
  assert.match(rules, /allow create:[\s\S]*?!containsServerManagedBusinessFields\(request\.resource\.data\)/)
  assert.match(rules, /allow update:[\s\S]*?!changesServerManagedBusinessFields\(\)/)
  for (const field of ['isAdmin', 'isPlatformAdmin', 'permissions', 'bankAccountId', 'beneficiaryId', 'providerAccountId']) {
    assert.match(rules, new RegExp(`'${field}'`), `${field} is restricted in Firestore Rules`)
  }
})

test('Worker applies security headers, exact-origin CORS, and preflight without authentication', async () => {
  const env = { CORS_ALLOWED_ORIGINS: 'https://app.test', FIREBASE_PROJECT_ID: 'test-project' }
  const health = await worker.fetch(new Request('https://api.test/api/health', { headers: { Origin: 'https://app.test' } }), env)
  assert.equal(health.status, 200)
  assert.equal(health.headers.get('Access-Control-Allow-Origin'), 'https://app.test')
  assert.equal(health.headers.get('X-Content-Type-Options'), 'nosniff')
  assert.equal(health.headers.get('X-Frame-Options'), 'DENY')
  assert.equal(health.headers.get('Referrer-Policy'), 'no-referrer')
  assert.match(health.headers.get('Permissions-Policy') ?? '', /geolocation=\(\)/)
  assert.match(health.headers.get('Content-Security-Policy') ?? '', /default-src 'none'/)
  assert.equal(health.headers.get('Cache-Control'), 'no-store')

  const rejected = await worker.fetch(new Request('https://api.test/api/health', { headers: { Origin: 'https://attacker.test' } }), env)
  assert.equal(rejected.status, 403)
  assert.equal(rejected.headers.get('Access-Control-Allow-Origin'), null)

  const preflight = await worker.fetch(new Request('https://api.test/api/private', { method: 'OPTIONS', headers: { Origin: 'https://app.test' } }), env)
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers.get('Access-Control-Allow-Headers') ?? '', /Authorization/)
})

test('media upload enforces the 8 MiB body cap before writing to R2', async () => {
  const originalFetch = globalThis.fetch
  let puts = 0
  globalThis.fetch = async () => Response.json({ fields: { ownerId: { stringValue: 'owner-a' }, status: { stringValue: 'draft' } } })
  const env = {
    FIREBASE_PROJECT_ID: 'test-project',
    R2_PUBLIC_BASE_URL: 'https://images.test',
    MEDIA_BUCKET: { put: async () => { puts++ } },
  }
  const claims = { sub: 'owner-a' }
  try {
    const tooLargeDeclared = new Request('https://api.test/api/businesses/biz-a/media', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'image/png', 'X-Image-Type': 'cover', 'Content-Length': String(8 * 1024 * 1024 + 1) },
      body: new Uint8Array([1]),
    })
    const result = await businessMedia(tooLargeDeclared, env, claims, 'biz-a')
    assert.equal(result.status, 413)

    const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1)); controller.close() } })
    const tooLargeStreamed = new Request('https://api.test/api/businesses/biz-a/media', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'image/png', 'X-Image-Type': 'cover' },
      body: stream,
      duplex: 'half',
    })
    const streamedResult = await businessMedia(tooLargeStreamed, env, claims, 'biz-a')
    assert.equal(streamedResult.status, 413)
    assert.equal(puts, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})
