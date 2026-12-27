// Conexión a PostgreSQL.
// Regla: TODAS las consultas son parametrizadas ($1, $2…). Nunca concatenar texto del usuario.

import pg from "pg";
import { config } from "./config.js";

// NUMERIC llega como texto desde pg ("5.5"); lo convertimos a número de JS.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (valor) => (valor === null ? null : Number(valor)));

// En producción la conexión va cifrada y se verifica el certificado (así nadie se hace pasar por la base).
// DATABASE_CA: certificado del hosting, si no lo firma una entidad pública.
// DATABASE_SSL=no: solo para redes privadas del hosting que no usan SSL.
const usarSsl = config.enProduccion && config.sslBaseDatos !== "no" && !/localhost|127\.0\.0\.1/.test(config.urlBaseDatos);

export const pool = new pg.Pool({
    connectionString: config.urlBaseDatos,
    max: 10,
    ssl: usarSsl ? { rejectUnauthorized: true, ...(config.caBaseDatos ? { ca: config.caBaseDatos } : {}) } : undefined,
});

pool.on("error", (error) => {
    console.error("Error inesperado en la conexión a la base:", error.message);
});

export function consultar(texto, parametros = []) {
    return pool.query(texto, parametros);
}

// Ejecuta varias consultas como una sola: si una falla, no queda nada a medias.
export async function enTransaccion(trabajo) {
    const cliente = await pool.connect();
    try {
        await cliente.query("BEGIN");
        const resultado = await trabajo(cliente);
        await cliente.query("COMMIT");
        return resultado;
    } catch (error) {
        await cliente.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        cliente.release();
    }
}
