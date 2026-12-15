// Stint's service worker. It does two things only:
//   1. /build/assets/* come from the cache first: their names change when they do.
//   2. Opening a page with no connection shows /offline.html.
// Everything else goes to the network untouched. Pages, /data/* and /api/* must never be
// cached: they belong to whoever is signed in, and a timer that is wrong is worse than none.

const ASSETS = 'stint-assets-v1';
const OFFLINE = 'stint-offline-v1';
const OFFLINE_PAGE = '/offline.html';
// A build has about 50 files, so this keeps the last few builds.
const MAX_ASSETS = 200;

const saveOfflinePage = async () => {
    const cache = await caches.open(OFFLINE);
    await cache.add(new Request(OFFLINE_PAGE, { cache: 'reload' }));
};

self.addEventListener('install', (event) => {
    // No skipWaiting: an update takes over once every Stint window is closed.
    event.waitUntil(saveOfflinePage());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            for (const name of await caches.keys()) {
                if (name !== ASSETS && name !== OFFLINE) {
                    await caches.delete(name);
                }
            }

            await self.clients.claim();
        })(),
    );
});

// Sent by pwa.ts on log out.
self.addEventListener('message', (event) => {
    if (event.data === 'clear') {
        event.waitUntil(
            (async () => {
                await caches.delete(ASSETS);
                await saveOfflinePage();
            })(),
        );
    }
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(page(request));
    } else if (url.pathname.startsWith('/build/assets/')) {
        event.respondWith(asset(event));
    }
});

async function page(request) {
    try {
        return await fetch(request);
    } catch {
        return (await caches.match(OFFLINE_PAGE)) ?? Response.error();
    }
}

async function asset(event) {
    const cache = await caches.open(ASSETS);
    const saved = await cache.match(event.request);

    if (saved) {
        return saved;
    }

    const response = await fetch(event.request);

    if (response.status === 200) {
        event.waitUntil(save(cache, event.request, response.clone()));
    }

    return response;
}

async function save(cache, request, response) {
    await cache.put(request, response);
    const keys = await cache.keys(); // oldest first

    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) {
        await cache.delete(key);
    }
}
