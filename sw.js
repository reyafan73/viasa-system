/**
 * ==============================================================================
 * VIASA SYSTEM - ENTERPRISE PWA SERVICE WORKER (v2.6.0)
 * PanaderÃ­a y PastelerÃ­a Nueva Viasa, C.A. (RIF: J-31163165-8)
 * ==============================================================================
 * Arquitectura Multi-Capa:
 *  1. App Shell & Activos EstÃ¡ticos (JS, CSS, Fuentes, Logos) -> Cache First (< 1s)
 *  2. Consultas DinÃ¡micas y Tasas API -> Network First con Timeout + Fallback a CachÃ©
 *  3. NavegaciÃ³n SPA -> Stale-While-Revalidate con Fallback Offline a index.html
 *  4. Background Sync -> Cola de operaciones crÃ­ticas (POS, ProducciÃ³n, Respaldos)
 *  5. Control de Versiones -> skipWaiting + clientsClaim + NotificaciÃ³n Interactiva
 */

const SW_VERSION = '4.37.0';
const STATIC_CACHE = `viasa-static-v${SW_VERSION}`;
const DYNAMIC_CACHE = `viasa-dynamic-v${SW_VERSION}`;
const MEDIA_CACHE = `viasa-media-v${SW_VERSION}`;
const PERSISTENT_MEDIA_CACHE = 'viasa-media-cache-v1';

const APP_SHELL_ASSETS = [
    './',
    './index.html',
    './mobile_scanner.html',
    './manifest.json',
    './favicon.png',
    './assets/css/main.css',
    './assets/css/main.css?v=4.23.0',
    './assets/js/storage-engine.js',
    './assets/js/storage-engine.js?v=4.23.0',
    './assets/js/viasa-media-storage-service.js',
    './assets/js/database.js',
    './assets/js/barcode-qr-engine.js',
    './assets/js/driver-fiscal-multi.js',
    './assets/js/driver-aclas-cr2050.js',
    './assets/js/audio-engine.js',
    './assets/js/vendor/xlsx.full.min.js',
    './assets/js/guardias-engine.js',
    './assets/js/guardias-engine.js?v=4.23.0',
    './assets/js/excel-migration-assistant.js',
    './assets/js/excel-migration-assistant.js?v=4.23.0',
    './assets/js/contabilidad-seniat-engine.js',
    './assets/js/contabilidad-seniat-engine.js?v=4.23.0',
    './assets/js/contabilidad-crud-engine.js',
    './assets/js/contabilidad-crud-engine.js?v=4.23.0',
    './assets/js/cashea-viasa-engine.js',
    './assets/js/cashea-viasa-engine.js?v=4.32.0',
    './assets/js/contabilidad-fiscal-engine.js',
    './assets/js/contabilidad-fiscal-engine.js?v=4.36.0',
    './assets/js/contabilidad-inventarios-legal-engine.js',
    './assets/js/contabilidad-inventarios-legal-engine.js?v=4.36.0',
    './assets/js/contabilidad-ncu-engine.js',
    './assets/js/contabilidad-ncu-engine.js?v=4.36.0',
    './assets/js/contabilidad-bancos-cierres-engine.js',
    './assets/js/contabilidad-bancos-cierres-engine.js?v=4.36.0',
    './assets/js/contabilidad-viasa-engine.js',
    './assets/js/contabilidad-viasa-engine.js?v=4.36.0',
    './assets/js/contabilidad-sync-bridge.js',
    './assets/js/contabilidad-sync-bridge.js?v=4.35.0',
    './assets/js/contabilidad-metas-kpi-engine.js',
    './assets/js/contabilidad-metas-kpi-engine.js?v=4.37.0',
    './assets/js/productos-nueva-viasa-engine.js',
    './assets/js/productos-nueva-viasa-engine.js?v=4.31.0',
    './data/viveres_nueva_viasa_seed.js',
    './data/viveres_nueva_viasa_seed.js?v=4.29.0',
    './data/vision_index.json',
    './assets/js/viveres-pos-engine.js',
    './assets/js/viveres-pos-engine.js?v=4.31.2',
    './assets/js/vendor/jsqr.min.js',
    './assets/js/vendor/jsqr.min.js?v=4.26.0',
    './assets/vendor/zxing/zxing-js.min.js',
    './assets/vendor/zxing/zxing-js.min.js?v=4.28.0',
    './assets/vendor/zxing/zxing-wasm-reader.iife.js',
    './assets/vendor/zxing/zxing-wasm-reader.iife.js?v=4.28.0',
    './assets/vendor/zxing/zxing_reader.wasm',
    './assets/js/pos-hid-scanner.js',
    './assets/js/pos-hid-scanner.js?v=4.30.0',
    './assets/js/pos-vision-engine.js',
    './assets/js/pos-vision-engine.js?v=4.30.0',
    './assets/js/carnets-personal-engine.js?v=4.23.0',
    './assets/js/cloud-data-sync-engine.js',
    './assets/js/cloud-data-sync-engine.js?v=4.23.0',
    './assets/js/global-save-engine.js',
    './assets/js/global-save-engine.js?v=4.23.0',
    './assets/js/supabase-cloud.js',
    './assets/js/auth.js',
    './assets/js/app.js',
    './assets/js/app.js?v=4.23.0',
    './assets/js/provider-categories-engine.js',
    './assets/js/provider-categories-engine.js?v=4.23.0',
    './assets/js/provider-payment-methods-engine.js',
    './assets/js/provider-payment-methods-engine.js?v=4.23.0',
    './assets/js/client-payment-methods-engine.js',
    './assets/js/client-payment-methods-engine.js?v=4.23.0',
    './assets/icons/favicon-16x16.png',
    './assets/icons/favicon-32x32.png',
    './assets/icons/favicon-48x48.png',
    './assets/icons/apple-touch-icon.png',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png',
    './assets/img/viasa_isotipo.png',
    './assets/img/viasa_logo_oficial.png'
];

// 1. INSTALACIÃ“N: Pre-cachear App Shell de forma resiliente
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(STATIC_CACHE).then(async (cache) => {
            await Promise.allSettled(
                APP_SHELL_ASSETS.map((url) =>
                    cache.add(url).catch((err) => {
                        console.warn(`[VIASA SW] Omitido en pre-cache (${url}):`, err);
                    })
                )
            );
        }).then(() => self.skipWaiting())
    );
});

// 2. ACTIVACIÃ“N: Purgar cachÃ©s de versiones anteriores y reclamar clientes
self.addEventListener('activate', (event) => {
    const allowedCaches = new Set([STATIC_CACHE, DYNAMIC_CACHE, MEDIA_CACHE, PERSISTENT_MEDIA_CACHE]);
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys.map((key) => {
                    if (!allowedCaches.has(key)) {
                        console.log(`[VIASA SW] Eliminando cachÃ© obsoleto: ${key}`);
                        return caches.delete(key);
                    }
                })
            )
        ).then(() => self.clients.claim())
    );
});

// 3. ESTRATEGIAS DE CACHÃ‰ ESPECIALIZADAS
async function cacheFirstStrategy(request, cacheName = STATIC_CACHE) {
    const cached = await caches.match(request, { ignoreVary: true });
    if (cached) {
        // RevalidaciÃ³n silenciosa en segundo plano para mantener frescos los activos
        fetch(request).then((netRes) => {
            if (netRes && netRes.status === 200) {
                caches.open(cacheName).then((c) => c.put(request, netRes.clone()));
            }
        }).catch(() => {});
        return cached;
    }

    try {
        const netRes = await fetch(request);
        if (netRes && netRes.status === 200) {
            const cache = await caches.open(cacheName);
            cache.put(request, netRes.clone());
        }
        return netRes;
    } catch (err) {
        return caches.match('./index.html');
    }
}

async function networkFirstWithTimeout(request, timeoutMs = 3500) {
    const cache = await caches.open(DYNAMIC_CACHE);
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const netRes = await fetch(request, { signal: controller.signal });
        clearTimeout(timer);

        if (netRes && netRes.status === 200) {
            cache.put(request, netRes.clone());
        }
        return netRes;
    } catch (err) {
        const cached = await cache.match(request);
        if (cached) return cached;
        // 503 explícito: jamás devolver un 200 falso que la app pueda confundir con datos reales y guardar encima
        return new Response(
            JSON.stringify({ offline: true, timestamp: new Date().toISOString(), source: 'VIASA_SW_FALLBACK' }),
            { status: 503, headers: { 'Content-Type': 'application/json', 'X-VIASA-Offline': '1' } }
        );
    }
}

// Código de la app (HTML/JS/CSS/JSON): RED PRIMERO. Así una recarga siempre ejecuta la versión vigente
// y nunca un snapshot viejo del código (p. ej. lógica de guardado ya corregida). La caché solo es respaldo offline.
async function networkFirstAppCode(request, { navigation = false, timeoutMs = 4000 } = {}) {
    const cacheKey = navigation ? './index.html' : request;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const netRes = await fetch(request, { cache: 'no-cache', signal: controller.signal });
        clearTimeout(timer);
        if (netRes && netRes.status === 200) {
            const cache = await caches.open(STATIC_CACHE);
            cache.put(cacheKey, netRes.clone());
        }
        return netRes;
    } catch (err) {
        const cached = await caches.match(cacheKey, { ignoreVary: true }) || await caches.match(request, { ignoreVary: true });
        if (cached) return cached;
        if (navigation) return caches.match('./index.html');
        return new Response('', { status: 504 });
    }
}

async function staleWhileRevalidateNavigation(request) {
    return networkFirstAppCode(request, { navigation: true });
}

// 4. INTERCEPTOR DE PETICIONES (FETCH)
self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (!url.protocol.startsWith('http')) return;

    // 0. Bypass directo para canales en tiempo real y endpoints V1 de sincronización/medios/escaner/respaldos/proveedores
    if (
        url.pathname === '/mobile-scanner' ||
        url.pathname === '/mobile_scanner.html' ||
        url.pathname.startsWith('/api/v1/scanner/') ||
        url.pathname.startsWith('/api/v1/vision/') ||
        url.pathname.startsWith('/api/v1/sync/') ||
        url.pathname.startsWith('/api/v1/media/') ||
        url.pathname.startsWith('/api/v1/backups/') ||
        url.pathname.startsWith('/api/v1/provider-categories') ||
        url.pathname.startsWith('/api/v1/providers/') ||
        url.pathname.startsWith('/api/v1/clients/') ||
        url.pathname.startsWith('/api/cloud-sync/') ||
        url.pathname.startsWith('/ws/')
    ) {
        return;
    }

    // 0.5 Imágenes centralizadas en Servidor Cloud (/media/...) -> Cache-First (< 20ms) + Revalidación en segundo plano
    if (url.pathname.startsWith('/media/')) {
        event.respondWith(
            caches.open(PERSISTENT_MEDIA_CACHE).then(async (cache) => {
                const cached = await cache.match(request, { ignoreSearch: false }) || await cache.match(url.pathname);
                if (cached) {
                    // Revalidación silenciosa si no tiene query busting explícito
                    fetch(request).then((netRes) => {
                        if (netRes && netRes.status === 200) {
                            cache.put(request, netRes.clone());
                        }
                    }).catch(() => {});
                    return cached;
                }
                try {
                    const netRes = await fetch(request);
                    if (netRes && netRes.status === 200) {
                        cache.put(request, netRes.clone());
                    }
                    return netRes;
                } catch (_) {
                    return new Response('', { status: 404 });
                }
            })
        );
        return;
    }

    // A. NavegaciÃ³n de documentos HTML -> Instant App Shell + RevalidaciÃ³n
    if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
        event.respondWith(staleWhileRevalidateNavigation(request));
        return;
    }

    // B. Consultas de APIs externas (Tasas BCV / USDT / DolarApi / Supabase) -> Network First con Fallback
    if (
        url.hostname.includes('dolarapi.com') ||
        url.hostname.includes('pydolarve') ||
        url.hostname.includes('exchangerate') ||
        url.hostname.includes('supabase.co') ||
        url.pathname.includes('/api/')
    ) {
        event.respondWith(networkFirstWithTimeout(request, 3500));
        return;
    }

    // C. Fuentes y CDNs de Iconos (Google Fonts, FontAwesome) -> Cache First Inmutable
    if (
        url.hostname.includes('fonts.googleapis.com') ||
        url.hostname.includes('fonts.gstatic.com') ||
        url.hostname.includes('cdnjs.cloudflare.com')
    ) {
        event.respondWith(cacheFirstStrategy(request, STATIC_CACHE));
        return;
    }

    // D. Archivos Multimedia Pesados (Video/Audio) -> Cache bajo demanda
    if (url.pathname.endsWith('.mp4') || url.pathname.endsWith('.wav')) {
        event.respondWith(cacheFirstStrategy(request, MEDIA_CACHE));
        return;
    }

    // E. Activos EstÃ¡ticos del Sistema (JS, CSS, PNG, ICO, JSON) -> Cache First (< 1s)
    // E1. Código y datos de la app (JS, CSS, JSON, webmanifest) -> Network First (nunca código obsoleto)
    if (/\.(js|mjs|css|json|webmanifest)$/i.test(url.pathname) && url.origin === self.location.origin) {
        event.respondWith(networkFirstAppCode(request));
        return;
    }

    // E2. Activos binarios estáticos (PNG, ICO, WASM, fuentes) -> Cache First
    event.respondWith(cacheFirstStrategy(request, STATIC_CACHE));
});

// 5. BACKGROUND SYNC PARA OPERACIONES CRÃTICAS (POS, PRODUCCIÃ“N, RESPALDOS)
self.addEventListener('sync', (event) => {
    if (event.tag === 'viasa-sync-critical-ops') {
        event.waitUntil(
            self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
                clients.forEach((client) => {
                    client.postMessage({
                        type: 'VIASA_BG_SYNC_FLUSH',
                        version: SW_VERSION,
                        timestamp: new Date().toISOString()
                    });
                });
            })
        );
    }
});

// 6. CANAL DE MENSAJES PARA CONTROL DE VERSIONES E INSTALACIÃ“N
self.addEventListener('message', (event) => {
    if (!event.data) return;

    if (event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }

    if (event.data.type === 'GET_VERSION' && event.ports && event.ports[0]) {
        event.ports[0].postMessage({ version: SW_VERSION });
    }
});
