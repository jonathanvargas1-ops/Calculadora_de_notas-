// Service worker: guarda los archivos de la página para que abra rápido y sin conexión.
// Los datos de la API (/api) NUNCA se guardan en caché: siempre se piden en línea.

// Cambiar la versión al publicar cambios en los archivos estáticos
const VERSION = "calculadora-v2";

const ARCHIVOS = [
    "/",
    "/index.html",
    "/privacidad.html",
    "/style.css",
    "/app.js",
    "/almacen.js",
    "/api.js",
    "/calculos.js",
    "/cuenta.js",
    "/ia.js",
    "/pwa.js",
    "/manifest.json",
    "/iconos/icono.svg",
    "/iconos/icono-192.png",
    "/iconos/icono-512.png",
    "/iconos/apple-touch-icon.png",
];

self.addEventListener("install", (evento) => {
    evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ARCHIVOS)));
    self.skipWaiting();
});

// Borra cachés de versiones anteriores
self.addEventListener("activate", (evento) => {
    evento.waitUntil(
        caches.keys()
            .then((claves) => Promise.all(claves.filter((clave) => clave !== VERSION).map((clave) => caches.delete(clave))))
            .then(() => self.clients.claim()),
    );
});

self.addEventListener("fetch", (evento) => {
    const pedido = evento.request;
    const url = new URL(pedido.url);
    // Solo GET del mismo sitio; la API y todo lo demás va directo a la red
    if (pedido.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

    // Páginas: primero la red (para recibir actualizaciones); sin conexión, la copia guardada
    if (pedido.mode === "navigate") {
        evento.respondWith(
            fetch(pedido)
                .then((respuesta) => {
                    const copia = respuesta.clone();
                    if (respuesta.ok) caches.open(VERSION).then((cache) => cache.put(pedido, copia));
                    return respuesta;
                })
                .catch(() => caches.match(pedido).then((guardada) => guardada || caches.match("/index.html"))),
        );
        return;
    }

    // Archivos estáticos: responde al tiro con la copia y la actualiza por detrás
    evento.respondWith(
        caches.open(VERSION).then(async (cache) => {
            const guardada = await cache.match(pedido);
            const desdeRed = fetch(pedido)
                .then((respuesta) => {
                    if (respuesta.ok) cache.put(pedido, respuesta.clone());
                    return respuesta;
                })
                .catch(() => guardada);
            return guardada || desdeRed;
        }),
    );
});
