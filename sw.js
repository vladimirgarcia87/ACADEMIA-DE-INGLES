// Service worker propio: caché versionada, sin frameworks.
const VERSION = "linguabridge-v2";
const RUNTIME = "linguabridge-runtime-v1";

const APP_SHELL = [
  "./",
  "./index.html",
  "./app.html",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./css/base.css",
  "./css/landing.css",
  "./css/app.css",
  "./js/config.js",
  "./js/landing.js",
  "./js/placement.js",
  "./js/pwa.js",
  "./js/lib/supabase.js",
  "./js/lib/format.js",
  "./js/lib/ui.js",
  "./js/lib/charts.js",
  "./js/lib/crud.js",
  "./js/lib/push.js",
  "./js/app/main.js",
  "./js/app/auth.js",
  "./js/app/shell.js",
  "./js/app/router.js",
  "./js/app/notifications.js",
  "./js/app/views/dashboard.js",
  "./js/app/views/courses.js",
  "./js/app/views/schedule.js",
  "./js/app/views/attendance.js",
  "./js/app/views/assignments.js",
  "./js/app/views/payments.js",
  "./js/app/views/messages.js",
  "./js/app/views/certificates.js",
  "./js/app/views/profile.js",
  "./js/app/views/teacher-groups.js",
  "./js/app/views/teacher-students.js",
  "./js/app/views/admin-users.js",
  "./js/app/views/admin-courses.js",
  "./js/app/views/admin-groups.js",
  "./js/app/views/admin-sessions.js",
  "./js/app/views/admin-enrollments.js",
  "./js/app/views/admin-payments.js",
  "./js/app/views/admin-placement.js",
  "./js/app/views/admin-certificates.js",
  "./js/app/views/admin-settings.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // allSettled: si un recurso falla, la instalación no se rompe.
    await Promise.allSettled(
      APP_SHELL.map((url) => cache.add(new Request(url, { cache: "reload" }))),
    );
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => (key.startsWith("linguabridge-") || key === RUNTIME) && key !== VERSION && key !== RUNTIME)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // CDN de librerías y fuentes: caché de larga duración para modo offline.
  if (url.hostname === "cdn.jsdelivr.net" || url.hostname.endsWith("gstatic.com") || url.hostname.endsWith("googleapis.com")) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME);
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok || response.type === "opaque") cache.put(request, response.clone());
          return response;
        })
        .catch(() => null);
      return cached || (await network) || Response.error();
    })());
    return;
  }

  // Supabase y cualquier otro origen: directo a la red, nunca cachear datos privados.
  if (url.origin !== self.location.origin) return;

  // Navegación: network-first con fallback offline.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(VERSION);
        cache.put(request, fresh.clone());
        return fresh;
      } catch {
        const cache = await caches.open(VERSION);
        return (await cache.match(request))
          || (await cache.match("./app.html"))
          || (await cache.match("./index.html"))
          || Response.error();
      }
    })());
    return;
  }

  // Estáticos: stale-while-revalidate.
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(request);
    const network = fetch(request)
      .then((response) => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      })
      .catch(() => null);
    return cached || (await network) || new Response("", { status: 504 });
  })());
});

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data?.json() ?? {}; } catch { /* payload de texto */ }
  const title = data.title || "LinguaBridge Academy";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "Tienes una novedad en tu academia.",
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    data: { url: data.url || "./app.html" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "./app.html";
  event.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientList) {
      if ("focus" in client) {
        client.navigate?.(url);
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
