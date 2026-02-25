// Service Worker for HMF Bible App
// Handles offline caching, asset management, and background sync

const CACHE_NAME = 'hmf-bible-v1';
const RUNTIME_CACHE = 'hmf-bible-runtime-v1';
const OFFLINE_URL = './index.html';

// Assets to cache on install
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

// Install event: cache essential assets
self.addEventListener('install', event => {
  console.log('✓ Service Worker installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('✓ Caching static assets');
        return cache.addAll(STATIC_ASSETS).catch(err => {
          console.warn('⚠ Some assets could not be cached:', err);
          // Don't fail the installation if some assets can't be cached
          return Promise.resolve();
        });
      })
      .then(() => self.skipWaiting()) // Activate immediately
  );
});

// Activate event: clean up old caches
self.addEventListener('activate', event => {
  console.log('✓ Service Worker activating...');
  
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME && cacheName !== RUNTIME_CACHE) {
            console.log('✓ Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim()) // Take control immediately
  );
});

// Fetch event: serve from cache, fallback to network
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Skip external URLs (different origin)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Cache-first strategy for HTML
  if (request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      caches.match(request)
        .then(response => {
          if (response) {
            console.log('✓ Served from cache (HTML):', url.pathname);
            return response;
          }
          
          return fetch(request)
            .then(response => {
              // Don't cache error responses
              if (!response || response.status !== 200 || response.type === 'error') {
                return response;
              }
              
              // Cache successful responses
              const responseToCache = response.clone();
              caches.open(RUNTIME_CACHE).then(cache => {
                cache.put(request, responseToCache);
              });
              
              return response;
            })
            .catch(() => {
              // Return cached page or offline page on network error
              console.log('⚠ Network failed for', url.pathname, '- using cached version');
              return caches.match(request)
                .then(response => response || caches.match(OFFLINE_URL));
            });
        })
    );
    return;
  }

  // Network-first strategy for JavaScript and other resources
  event.respondWith(
    fetch(request)
      .then(response => {
        // Don't cache error responses
        if (!response || response.status !== 200 || response.type === 'error') {
          return response;
        }

        // Cache successful responses
        const responseToCache = response.clone();
        caches.open(RUNTIME_CACHE).then(cache => {
          cache.put(request, responseToCache);
        });

        return response;
      })
      .catch(() => {
        // Fall back to cache on network error
        console.log('⚠ Network failed for', url.pathname, '- using cached version');
        return caches.match(request);
      })
  );
});

// Listen for messages from the app
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CLEAR_CACHE') {
    caches.delete(RUNTIME_CACHE).then(() => {
      console.log('✓ Runtime cache cleared');
      event.ports[0].postMessage({ cleared: true });
    });
  }
});

console.log('✓ Service Worker loaded');
