// Corre db/schema.sql en la base de DATABASE_URL (local o producción).
// Uso: npm run db:esquema
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../servidor/db.js";

const archivo = path.join(path.dirname(fileURLToPath(import.meta.url)), "schema.sql");

try {
    await pool.query(fs.readFileSync(archivo, "utf8"));
    console.log("Esquema aplicado.");
} catch (error) {
    console.error("No se pudo aplicar el esquema:", error.message);
    process.exitCode = 1;
} finally {
    await pool.end();
}
