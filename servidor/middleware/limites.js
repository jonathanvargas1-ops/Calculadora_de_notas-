// Límites de uso: contra fuerza bruta en el login y abuso de la API.

import { rateLimit } from "express-rate-limit";

const respuesta = (mensaje) => ({
    // En los tests automáticos no se limita (se registran muchos usuarios seguidos)
    skip: () => process.env.NODE_ENV === "test",
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: mensaje },
});

// Toda la API: generoso, solo frena abusos evidentes.
export const limiteApi = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    ...respuesta("Demasiadas solicitudes. Espera un momento."),
});

// Login y registro: 20 intentos cada 15 minutos por IP.
export const limiteAuth = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    ...respuesta("Demasiados intentos. Prueba de nuevo en unos minutos."),
});
