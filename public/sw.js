// Service worker aplikacije Dobar Komšija.
//
// - /_next/static/* i /icons/*: prvo keš (fajlovi imaju heš u imenu ili se retko menjaju)
// - navigacija na / i /danas: prvo mreža (najviše 5 s), pa keširana stranica
// - ostale navigacije bez interneta: keširana stranica /offline
// - pločice mape (tile.openstreetmap.org): keš, pa osvežavanje u pozadini; najviše 1500
// - /api/*, RSC zahtevi i sve što nije GET: samo mreža
// - push: obaveštenje; dodir otvara aplikaciju na zadatoj adresi
// - poruka 'clear-user-data' (odjava): briše keširane stranice
//
// Posle izmene ovog fajla povećaj VERSION: stari keševi se brišu pri aktivaciji.

const VERSION = 'v1'
const STATIC_CACHE = `dk-static-${VERSION}`
const PAGES_CACHE = `dk-pages-${VERSION}`
const TILES_CACHE = 'dk-tiles-v1'
const KEEP = [STATIC_CACHE, PAGES_CACHE, TILES_CACHE]

const OFFLINE_URL = '/offline'
const OFFLINE_PAGES = new Set(['/', '/danas'])
const NETWORK_TIMEOUT_MS = 5000
const MAX_TILES = 1500
const MAX_STATIC = 400

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(PAGES_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !KEEP.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

/** Briše najstarije unose kad keš pređe granicu (keys() vraća redom upisa). */
async function trim(cacheName, max) {
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  if (keys.length <= max) return
  await Promise.all(keys.slice(0, keys.length - max).map((key) => cache.delete(key)))
}

async function cacheFirst(request, cacheName, max) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone())
    void trim(cacheName, max)
  }
  return response
}

/** Pločice: odmah iz keša, a u pozadini sveža verzija za sledeći put. */
async function staleWhileRevalidate(event, cacheName, max) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(event.request)
  const network = fetch(event.request)
    .then(async (response) => {
      // crossOrigin u Leaflet-u: odgovor je 'cors' (ne neproziran), pa zauzima pravu veličinu.
      if (response.ok && response.type === 'cors') {
        await cache.put(event.request, response.clone())
        await trim(cacheName, max)
      }
      return response
    })
    .catch(() => null)
  if (cached) {
    event.waitUntil(network)
    return cached
  }
  const response = await network
  return response || Response.error()
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** Stranica sme u keš samo kad je prava stranica (ne preusmerenje na prijavu ni greška). */
function cacheablePage(response) {
  if (!response.ok || response.type !== 'basic' || response.redirected) return false
  const path = new URL(response.url).pathname
  return OFFLINE_PAGES.has(path)
}

async function offlinePage() {
  const cache = await caches.open(PAGES_CACHE)
  return (await cache.match(OFFLINE_URL)) || Response.error()
}

/** Mapa i Danas: prvo mreža, a bez veze (ili posle 5 s) poslednja sačuvana verzija. */
async function networkFirstPage(event, path) {
  const cache = await caches.open(PAGES_CACHE)
  const network = fetch(event.request)
  try {
    const response = await withTimeout(network, NETWORK_TIMEOUT_MS)
    if (cacheablePage(response)) event.waitUntil(cache.put(path, response.clone()))
    return response
  } catch {
    const cached = await cache.match(path)
    if (cached) {
      // Spora mreža: kad odgovor ipak stigne, čuva se za sledeći put.
      event.waitUntil(
        network
          .then((response) => (cacheablePage(response) ? cache.put(path, response.clone()) : undefined))
          .catch(() => undefined),
      )
      return cached
    }
    try {
      return await network
    } catch {
      return offlinePage()
    }
  }
}

async function networkOrOffline(request) {
  try {
    return await fetch(request)
  } catch {
    return offlinePage()
  }
}

function isRscRequest(request, url) {
  return request.headers.get('RSC') === '1' || url.searchParams.has('_rsc')
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(staleWhileRevalidate(event, TILES_CACHE, MAX_TILES))
    return
  }
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || isRscRequest(request, url)) return

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(request, STATIC_CACHE, MAX_STATIC))
    return
  }

  if (request.mode === 'navigate') {
    if (OFFLINE_PAGES.has(url.pathname) && url.search === '') {
      event.respondWith(networkFirstPage(event, url.pathname))
    } else {
      event.respondWith(networkOrOffline(request))
    }
  }
})

self.addEventListener('message', (event) => {
  if (event.origin && event.origin !== self.location.origin) return
  if (event.data && event.data.type === 'clear-user-data') {
    event.waitUntil(
      caches
        .delete(PAGES_CACHE)
        .then(() => caches.open(PAGES_CACHE))
        .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
        .catch(() => undefined),
    )
  }
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Dobar Komšija'
  const options = {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    lang: 'sr-Latn',
    data: { url: typeof data.url === 'string' ? data.url : '/' },
  }
  if (typeof data.tag === 'string' && data.tag) {
    options.tag = data.tag
    options.renotify = true
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

/** Samo adrese ove aplikacije (obaveštenje ne sme da otvori tuđu stranicu). */
function targetUrl(raw) {
  try {
    const url = new URL(raw || '/', self.location.origin)
    return url.origin === self.location.origin ? url.href : self.location.origin + '/'
  } catch {
    return self.location.origin + '/'
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = targetUrl(event.notification.data && event.notification.data.url)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (existing) {
        await existing.focus()
        if ('navigate' in existing) {
          try {
            await existing.navigate(url)
          } catch {
            // Prozor nije pod ovim service worker-om: otvara se nov.
            await self.clients.openWindow(url)
          }
        }
        return
      }
      await self.clients.openWindow(url)
    }),
  )
})
