// Límites de uso: contra fuerza bruta en el login y abuso de la IA.

import { rateLimit } from "express-rate-limit";
import { consultar } from "../db.js";
import { config } from "../config.js";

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

// IA: 5 solicitudes por minuto por usuario (además del límite diario).
export const limiteIa = rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    keyGenerator: (req) => "usuario-" + req.usuarioId,
    ...respuesta("Vas muy rápido. Espera un minuto antes de subir otro PDF."),
});

// Límite diario de IA por usuario, contado en la tabla usos_ia (últimas 24 horas).
export async function usosIaHoy(usuarioId) {
    const { rows } = await consultar(
        "SELECT count(*)::int AS usos FROM usos_ia WHERE usuario_id = $1 AND creado_en > now() - interval '1 day'",
        [usuarioId],
    );
    return rows[0].usos;
}

export async function limiteDiarioIa(req, res, next) {
    try {
        const usos = await usosIaHoy(req.usuarioId);
        if (usos >= config.limiteDiarioIa) {
            return res.status(429).json({
                error: "Llegaste al límite de " + config.limiteDiarioIa + " lecturas con IA por día. Mañana puedes seguir; mientras, puedes llenar todo a mano.",
            });
        }
        next();
    } catch (error) {
        next(error);
    }
}

export function registrarUsoIa(usuarioId, tipo) {
    return consultar("INSERT INTO usos_ia (usuario_id, tipo) VALUES ($1, $2)", [usuarioId, tipo]);
}
