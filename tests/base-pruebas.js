// Las pruebas crean y borran usuarios: nunca deben correr contra la base de producción.
// Usan DATABASE_URL_PRUEBAS; si no está, aceptan DATABASE_URL solo si es de este computador.
// Devuelve false si no hay ninguna base (las pruebas que la necesitan se saltan).

export function elegirBaseDePruebas() {
    if (process.env.DATABASE_URL_PRUEBAS) {
        process.env.DATABASE_URL = process.env.DATABASE_URL_PRUEBAS;
        return true;
    }
    if (!process.env.DATABASE_URL) return false;
    const servidor = new URL(process.env.DATABASE_URL).hostname;
    if (!["localhost", "127.0.0.1", "[::1]", ""].includes(servidor)) {
        throw new Error("DATABASE_URL no es de este computador. Define DATABASE_URL_PRUEBAS para correr los tests.");
    }
    return true;
}
