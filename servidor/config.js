// Lee y revisa las variables de entorno una sola vez.
// Las claves nunca van en el código: vienen de .env (local) o del hosting.

const enProduccion = process.env.NODE_ENV === "production";

function numero(nombre, porDefecto) {
    const valor = Number(process.env[nombre]);
    return Number.isFinite(valor) && valor > 0 ? valor : porDefecto;
}

export const config = {
    enProduccion,
    puerto: numero("PORT", 3000),
    urlBaseDatos: process.env.DATABASE_URL || "",
    secretoSesion: process.env.SESSION_SECRET || "",
    claveNvidia: process.env.NVIDIA_API_KEY || "",
    modeloNvidia: process.env.NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b",
    limiteDiarioIa: numero("IA_LIMITE_DIARIO", 10),
    // Dominio propio para CORS (ej. https://misnotas.cl). Vacío = solo mismo origen.
    origenPermitido: process.env.ORIGEN_PERMITIDO || "",
};

// Revisa lo mínimo para arrancar. Mejor fallar al inicio que a medio camino.
export function revisarConfig() {
    const problemas = [];
    if (!config.urlBaseDatos) problemas.push("Falta DATABASE_URL");
    if (config.secretoSesion.length < 32) {
        if (enProduccion) problemas.push("SESSION_SECRET debe tener al menos 32 caracteres");
        else console.warn("Aviso: SESSION_SECRET es corto o falta (solo aceptable en desarrollo).");
    }
    if (!config.claveNvidia) console.warn("Aviso: falta NVIDIA_API_KEY; la función de IA no estará disponible.");
    if (problemas.length) throw new Error("Configuración incompleta: " + problemas.join("; "));
}
