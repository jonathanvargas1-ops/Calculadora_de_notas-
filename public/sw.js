// Service worker: guarda los archivos de la página para que abra sin conexión.
// Solo guarda la página, nunca los ramos ni las notas.

const PREFIJO = "calculadora-";
const VERSION = PREFIJO + "v4"; // subirla si cambia la lista de ARCHIVOS

// Rutas relativas: la página puede vivir en una subcarpeta (GitHub Pages)
const ARCHIVOS = [
    "./",
    "index.html",
    "privacidad.html",
    "style.css",
    "app.js",
    "almacen.js",
    "calculos.js",
    "pwa.js",
    "manifest.json",
    "iconos/icono.svg",
    "iconos/icono-192.png",
    "iconos/icono-512.png",
    "iconos/icono-maskable-512.png",
    "iconos/apple-touch-icon.png",
];

self.addEventListener("install", (evento) => {
    evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ARCHIVOS)));
    self.skipWaiting();
});

// Borra cachés de versiones anteriores. Solo las de esta app: en GitHub Pages
// todos los proyectos de una misma cuenta comparten dominio.
self.addEventListener("activate", (evento) => {
    evento.waitUntil(
        caches.keys()
            .then((claves) => claves.filter((clave) => clave.startsWith(PREFIJO) && clave !== VERSION))
            .then((viejas) => Promise.all(viejas.map((clave) => caches.delete(clave))))
            .then(() => self.clients.claim()),
    );
});

// Primero la red y, sin conexión, la copia guardada. Así nunca se mezclan
// un HTML nuevo con un JavaScript viejo después de publicar un cambio.
self.addEventListener("fetch", (evento) => {
    const pedido = evento.request;
    if (pedido.method !== "GET" || new URL(pedido.url).origin !== self.location.origin) return;

    evento.respondWith(
        caches.open(VERSION).then(async (cache) => {
            try {
                const respuesta = await fetch(pedido);
                if (respuesta.ok) evento.waitUntil(cache.put(pedido, respuesta.clone()));
                return respuesta;
            } catch {
                const guardada = await cache.match(pedido, { ignoreSearch: true });
                return guardada || (pedido.mode === "navigate" ? cache.match("index.html") : Response.error());
            }
        }),
    );
});
