// Registro, inicio y cierre de sesión, usuario actual y borrar cuenta.

import { Router } from "express";
import bcrypt from "bcryptjs";
import { consultar } from "../db.js";
import { esquemaCredenciales, validar } from "../validacion.js";
import { requiereLogin } from "../middleware/requiereLogin.js";
import { z } from "zod";

const COSTO_BCRYPT = 12;
// Hash de relleno: si el correo no existe igual comparamos contra algo,
// así la respuesta tarda lo mismo y no se puede adivinar qué correos tienen cuenta.
const HASH_RELLENO = bcrypt.hashSync("clave-de-relleno-que-nadie-usa", COSTO_BCRYPT);

export const NOMBRE_COOKIE = "sesion";

const rutas = Router();

// express-session usa callbacks; los envolvemos en promesas.
function regenerarSesion(req) {
    return new Promise((resolver, rechazar) => req.session.regenerate((error) => (error ? rechazar(error) : resolver())));
}

function destruirSesion(req) {
    return new Promise((resolver) => req.session.destroy(() => resolver()));
}

// Inicia la sesión con una sesión nueva (evita fijación de sesión).
async function iniciarSesion(req, usuario) {
    await regenerarSesion(req);
    req.session.usuarioId = usuario.id;
}

function usuarioPublico(usuario) {
    return { id: String(usuario.id), email: usuario.email };
}

rutas.post("/registro", async (req, res) => {
    const { email, clave } = validar(esquemaCredenciales, req.body);
    const hash = await bcrypt.hash(clave, COSTO_BCRYPT);
    try {
        const { rows } = await consultar(
            "INSERT INTO usuarios (email, hash_clave) VALUES ($1, $2) RETURNING id, email",
            [email, hash],
        );
        await iniciarSesion(req, rows[0]);
        res.status(201).json({ usuario: usuarioPublico(rows[0]) });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(409).json({ error: "Ese correo ya tiene una cuenta. Prueba con \"Entrar\"." });
        }
        throw error;
    }
});

rutas.post("/login", async (req, res) => {
    const { email, clave } = validar(esquemaCredenciales, req.body);
    const { rows } = await consultar("SELECT id, email, hash_clave FROM usuarios WHERE email = $1", [email]);
    const usuario = rows[0];
    const coincide = await bcrypt.compare(clave, usuario ? usuario.hash_clave : HASH_RELLENO);
    if (!usuario || !coincide) {
        return res.status(401).json({ error: "Correo o clave incorrectos." });
    }
    await iniciarSesion(req, usuario);
    res.json({ usuario: usuarioPublico(usuario) });
});

rutas.post("/logout", async (req, res) => {
    await destruirSesion(req);
    res.clearCookie(NOMBRE_COOKIE);
    res.json({ ok: true });
});

rutas.get("/yo", async (req, res) => {
    const usuarioId = req.session?.usuarioId;
    if (!Number.isInteger(usuarioId)) return res.json({ usuario: null });
    const { rows } = await consultar("SELECT id, email FROM usuarios WHERE id = $1", [usuarioId]);
    if (!rows[0]) {
        await destruirSesion(req);
        return res.json({ usuario: null });
    }
    res.json({ usuario: usuarioPublico(rows[0]) });
});

// Borrar la cuenta y TODO lo asociado (ramos, evaluaciones, notas y usos de IA caen en cascada).
// Pide la clave otra vez para que nadie lo haga por accidente.
rutas.delete("/cuenta", requiereLogin, async (req, res) => {
    const { clave } = validar(z.object({ clave: z.string().min(1, "Escribe tu clave para confirmar") }), req.body);
    const { rows } = await consultar("SELECT hash_clave FROM usuarios WHERE id = $1", [req.usuarioId]);
    if (!rows[0] || !(await bcrypt.compare(clave, rows[0].hash_clave))) {
        return res.status(401).json({ error: "La clave no coincide." });
    }
    await consultar("DELETE FROM usuarios WHERE id = $1", [req.usuarioId]);
    // Cerrar también las otras sesiones abiertas de este usuario
    await consultar("DELETE FROM sesiones WHERE (sess ->> 'usuarioId')::int = $1", [req.usuarioId]);
    await destruirSesion(req);
    res.clearCookie(NOMBRE_COOKIE);
    res.json({ ok: true });
});

export default rutas;
