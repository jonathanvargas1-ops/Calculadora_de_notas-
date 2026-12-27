// Servidor mínimo para ver la página en este computador: npm start
// (los módulos de JavaScript no funcionan abriendo el index.html con doble clic).
// Solo se usa en local; la página publicada no necesita servidor propio.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const CARPETA = fileURLToPath(new URL("../public", import.meta.url));
const PUERTO = Number(process.env.PORT) || 3000;
const TIPOS = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
};

const servidor = createServer(async (pedido, respuesta) => {
    try {
        const ruta = decodeURIComponent(new URL(pedido.url, "http://localhost").pathname);
        const archivo = normalize(join(CARPETA, ruta.endsWith("/") ? ruta + "index.html" : ruta));
        if (!archivo.startsWith(CARPETA + sep)) throw new Error("fuera de la carpeta public");
        const contenido = await readFile(archivo);
        respuesta.writeHead(200, {
            "Content-Type": TIPOS[extname(archivo)] || "application/octet-stream",
            "Cache-Control": "no-cache",
        });
        respuesta.end(contenido);
    } catch {
        respuesta.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        respuesta.end("No encontrado");
    }
});

// 127.0.0.1: solo se puede abrir desde este computador
servidor.listen(PUERTO, "127.0.0.1", () => console.log("Calculadora lista en http://localhost:" + PUERTO));
