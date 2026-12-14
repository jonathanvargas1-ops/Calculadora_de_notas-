// Arranque del servidor: sirve la página (public/) y la API (/api).

import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { config, revisarConfig } from "./config.js";
import { pool } from "./db.js";
import rutasAuth, { NOMBRE_COOKIE } from "./rutas/auth.js";
import rutasRamos from "./rutas/ramos.js";
import { requiereLogin } from "./middleware/requiereLogin.js";
import { limiteApi, limiteAuth } from "./middleware/limites.js";

const carpetaPublica = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

// CORS cerrado: la API solo acepta pedidos desde la propia página.
// Los navegadores mandan "Origin" en pedidos que cambian datos; si viene de otro sitio, se rechaza.
function soloMismoOrigen(req, res, next) {
    const origen = req.get("origin");
    if (!origen || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const propio = req.protocol + "://" + req.get("host");
    if (origen === propio || (config.origenPermitido && origen === config.origenPermitido)) return next();
    return res.status(403).json({ error: "Origen no permitido." });
}

// Los pedidos que cambian datos deben venir en JSON (o multipart para PDFs).
// Un formulario de otro sitio no puede mandar JSON sin permiso del navegador: corta ataques CSRF.
function exigirJson(req, res, next) {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (req.is("application/json") || req.is("multipart/form-data")) return next();
    if (!req.headers["content-length"] || req.headers["content-length"] === "0") {
        if (req.method === "DELETE" || req.path.endsWith("/logout")) return next();
    }
    return res.status(415).json({ error: "Formato no soportado." });
}

export async function crearApp({ ia = true } = {}) {
    const app = express();
    app.disable("x-powered-by");
    // Detrás del proxy del hosting (Render/Railway) para que "secure" y la IP funcionen.
    if (config.enProduccion) app.set("trust proxy", 1);

    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: {
                    defaultSrc: ["'self'"],
                    scriptSrc: ["'self'"], // sin 'unsafe-inline'
                    styleSrc: ["'self'"],
                    imgSrc: ["'self'", "data:"],
                    connectSrc: ["'self'"],
                    fontSrc: ["'self'"],
                    objectSrc: ["'none'"],
                    baseUri: ["'self'"],
                    formAction: ["'self'"],
                    frameAncestors: ["'none'"],
                    manifestSrc: ["'self'"],
                    workerSrc: ["'self'"],
                    upgradeInsecureRequests: config.enProduccion ? [] : null,
                },
            },
            // HSTS solo tiene sentido con HTTPS (producción)
            strictTransportSecurity: config.enProduccion ? { maxAge: 15552000, includeSubDomains: true } : false,
        }),
    );

    const AlmacenSesiones = connectPgSimple(session);
    app.use(
        session({
            name: NOMBRE_COOKIE,
            store: new AlmacenSesiones({ pool, tableName: "sesiones" }),
            secret: config.secretoSesion || "solo-para-desarrollo-cambiar",
            resave: false,
            saveUninitialized: false,
            rolling: true,
            cookie: {
                httpOnly: true,
                secure: config.enProduccion,
                sameSite: "lax",
                maxAge: 30 * 24 * 60 * 60 * 1000, // 30 días
            },
        }),
    );

    // ---------- API ----------
    const api = express.Router();
    api.use(limiteApi, soloMismoOrigen, exigirJson, express.json({ limit: "200kb" }));
    // Las respuestas de la API nunca se guardan en caché (tienen datos personales)
    api.use((req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });

    api.use("/auth/registro", limiteAuth);
    api.use("/auth/login", limiteAuth);
    api.use("/auth", rutasAuth);

    if (ia) {
        const { default: rutasIa } = await import("./rutas/ia.js");
        api.use("/ia", requiereLogin, rutasIa);
    }
    api.use(requiereLogin, rutasRamos);

    api.use((req, res) => res.status(404).json({ error: "No encontrado." }));
    app.use("/api", api);

    // ---------- Página ----------
    app.use(
        express.static(carpetaPublica, {
            extensions: ["html"],
            setHeaders(res, ruta) {
                // El service worker y el HTML siempre se revisan (para que lleguen las actualizaciones)
                if (ruta.endsWith("sw.js") || ruta.endsWith(".html")) res.set("Cache-Control", "no-cache");
            },
        }),
    );

    // ---------- Errores ----------
    // Al usuario: mensaje amable, sin detalles internos. En el log: sin contraseñas ni notas.
    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        let estado = error.estado || error.status || error.statusCode || 500;
        let mensaje = "Algo salió mal. Intenta de nuevo en un momento.";
        if (error.publico) mensaje = error.message;
        else if (error.type === "entity.too.large" || error.code === "LIMIT_FILE_SIZE") {
            estado = 413;
            mensaje = "El archivo es demasiado grande (máximo 10 MB).";
        } else if (error.type === "entity.parse.failed") {
            estado = 400;
            mensaje = "Datos no válidos.";
        } else if (error.name === "MulterError") {
            estado = 400;
            mensaje = "No se pudo leer el archivo. Sube un solo PDF.";
        }
        if (estado >= 500) {
            console.error("[error]", req.method, req.path, error.code || "", error.message);
        }
        res.status(estado).json({ error: mensaje });
    });

    return app;
}

// Arranca solo si se ejecuta directo (node servidor/index.js), no al importarlo en tests.
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
    revisarConfig();
    const app = await crearApp({ ia: true });
    app.listen(config.puerto, () => {
        console.log("Calculadora de notas en http://localhost:" + config.puerto);
    });
}
