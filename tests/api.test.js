// Pruebas de la API contra la base real de DATABASE_URL.
// Se saltan si no hay base configurada. Borran los usuarios de prueba al terminar.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { elegirBaseDePruebas } from "./base-pruebas.js";

process.env.NODE_ENV = "test";
const hayBase = elegirBaseDePruebas();
const DOMINIO_PRUEBA = "@prueba.calculadora.test";

let servidor;
let base;
let pool;

// Cliente HTTP con su propia cookie de sesión (como un navegador distinto)
function crearCliente() {
    let cookie = "";
    return async function pedir(metodo, ruta, cuerpo, cabeceras = {}) {
        const respuesta = await fetch(base + ruta, {
            method: metodo,
            headers: {
                ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
                ...(cookie ? { Cookie: cookie } : {}),
                ...cabeceras,
            },
            body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
        });
        const nueva = respuesta.headers.get("set-cookie");
        if (nueva) cookie = nueva.split(";")[0];
        let datos = null;
        try {
            datos = await respuesta.json();
        } catch {
            // sin cuerpo JSON
        }
        return { estado: respuesta.status, datos, cabeceras: respuesta.headers };
    };
}

const correo = (nombre) => nombre + "-" + Math.random().toString(36).slice(2, 8) + DOMINIO_PRUEBA;

before(async () => {
    if (!hayBase) return;
    const { crearApp } = await import("../servidor/index.js");
    ({ pool } = await import("../servidor/db.js"));
    const app = await crearApp();
    await new Promise((resolver) => {
        servidor = app.listen(0, resolver);
    });
    base = "http://localhost:" + servidor.address().port;
});

after(async () => {
    if (!hayBase) return;
    await pool.query("DELETE FROM usuarios WHERE email LIKE $1", ["%" + DOMINIO_PRUEBA]);
    await new Promise((resolver) => servidor.close(resolver));
    await pool.end();
});

test("registro, sesión, logout y login", { skip: !hayBase }, async () => {
    const a = crearCliente();
    const email = correo("ana");

    assert.equal((await a("GET", "/api/ramos")).estado, 401);
    assert.deepEqual((await a("GET", "/api/auth/yo")).datos, { usuario: null });

    const registro = await a("POST", "/api/auth/registro", { email: email.toUpperCase(), clave: "clave-segura-1" });
    assert.equal(registro.estado, 201);
    assert.equal(registro.datos.usuario.email, email); // se guarda en minúsculas
    assert.match(registro.cabeceras.get("set-cookie"), /HttpOnly/i);
    assert.match(registro.cabeceras.get("set-cookie"), /SameSite=Lax/i);

    assert.equal((await a("GET", "/api/auth/yo")).datos.usuario.email, email);
    assert.equal((await a("POST", "/api/auth/registro", { email, clave: "otra-clave-123" })).estado, 409);

    await a("POST", "/api/auth/logout");
    assert.equal((await a("GET", "/api/ramos")).estado, 401);

    assert.equal((await a("POST", "/api/auth/login", { email, clave: "mala-clave-123" })).estado, 401);
    assert.equal((await a("POST", "/api/auth/login", { email: correo("nadie"), clave: "mala-clave-123" })).estado, 401);
    assert.equal((await a("POST", "/api/auth/login", { email, clave: "clave-segura-1" })).estado, 200);
    assert.equal((await a("GET", "/api/ramos")).estado, 200);
});

test("validación de registro", { skip: !hayBase }, async () => {
    const a = crearCliente();
    assert.equal((await a("POST", "/api/auth/registro", { email: "no-es-correo", clave: "clave-segura-1" })).estado, 400);
    const corta = await a("POST", "/api/auth/registro", { email: correo("x"), clave: "corta" });
    assert.equal(corta.estado, 400);
    assert.match(corta.datos.error, /8 caracteres/);
});

test("caso obligatorio por la API da los mismos resultados", { skip: !hayBase }, async () => {
    const { calcularRamo } = await import("../public/calculos.js");
    const a = crearCliente();
    await a("POST", "/api/auth/registro", { email: correo("caso"), clave: "clave-segura-1" });

    const creado = await a("POST", "/api/ramos", {
        nombre: "Cálculo I (ejemplo)",
        examen: { activo: true, eximicion: "5,0", ponderacion: 30, nota: "" },
        evaluaciones: [
            { nombre: "Laboratorios", ponderacion: 30, notas: [{ valor: 5.5 }, { valor: "6,0" }] },
            { nombre: "Entrega final", ponderacion: 20, notas: [] },
            { nombre: "Pruebas", ponderacion: 50, notas: [{ valor: 3.8 }] },
        ],
    });
    assert.equal(creado.estado, 201);

    const { datos } = await a("GET", "/api/ramos");
    assert.equal(datos.ramos.length, 1);
    const ramo = datos.ramos[0];
    assert.deepEqual(ramo.examen, { activo: true, eximicion: 5, ponderacion: 30, nota: "" });
    assert.deepEqual(ramo.evaluaciones.map((e) => [e.nombre, e.ponderacion, e.notas.map((n) => n.valor)]), [
        ["Laboratorios", 30, [5.5, 6]],
        ["Entrega final", 20, []],
        ["Pruebas", 50, [3.8]],
    ]);
    assert.equal(typeof ramo.id, "string");

    const r = calcularRamo(ramo);
    assert.equal(r.promedioActual, 4.5);
    assert.equal(r.porcentajeEvaluado, 80);
    assert.equal(r.aprobar.nota, 1.9);
    assert.equal(r.eximirse.nota, 6.9);
});

test("CRUD de evaluaciones y notas con validación", { skip: !hayBase }, async () => {
    const a = crearCliente();
    await a("POST", "/api/auth/registro", { email: correo("crud"), clave: "clave-segura-1" });
    const { datos: { ramo } } = await a("POST", "/api/ramos", { nombre: "Física" });

    const ev = await a("POST", "/api/ramos/" + ramo.id + "/evaluaciones", { nombre: "Controles", ponderacion: 40 });
    assert.equal(ev.estado, 201);
    const evaluacionId = ev.datos.evaluacion.id;

    assert.equal((await a("PATCH", "/api/evaluaciones/" + evaluacionId, { ponderacion: 101 })).estado, 400);
    assert.equal((await a("PATCH", "/api/evaluaciones/" + evaluacionId, { ponderacion: 12.5 })).estado, 400);
    assert.equal((await a("PATCH", "/api/evaluaciones/" + evaluacionId, {})).estado, 400);
    const editada = await a("PATCH", "/api/evaluaciones/" + evaluacionId, { nombre: "Controles 1-3", ponderacion: 45 });
    assert.deepEqual([editada.datos.evaluacion.nombre, editada.datos.evaluacion.ponderacion], ["Controles 1-3", 45]);

    assert.equal((await a("POST", "/api/evaluaciones/" + evaluacionId + "/notas", { valor: 7.5 })).estado, 400);
    assert.equal((await a("POST", "/api/evaluaciones/" + evaluacionId + "/notas", { valor: "0,9" })).estado, 400);
    assert.equal((await a("POST", "/api/evaluaciones/" + evaluacionId + "/notas", { valor: "abc" })).estado, 400);
    const nota = await a("POST", "/api/evaluaciones/" + evaluacionId + "/notas", { valor: "5,55", etiqueta: "Control 1" });
    assert.equal(nota.estado, 201);
    assert.deepEqual(nota.datos.nota, { id: nota.datos.nota.id, valor: 5.6, etiqueta: "Control 1" });

    const examen = await a("PATCH", "/api/ramos/" + ramo.id, { examen: { activo: true, eximicion: 5, ponderacion: "", nota: "4,2" } });
    assert.deepEqual(examen.datos.ramo.examen, { activo: true, eximicion: 5, ponderacion: "", nota: 4.2 });
    assert.equal((await a("PATCH", "/api/ramos/" + ramo.id, { examen: { eximicion: 8 } })).estado, 400);

    assert.equal((await a("DELETE", "/api/notas/" + nota.datos.nota.id)).estado, 200);
    assert.equal((await a("DELETE", "/api/notas/" + nota.datos.nota.id)).estado, 404);
    assert.equal((await a("DELETE", "/api/evaluaciones/" + evaluacionId)).estado, 200);
    assert.equal((await a("DELETE", "/api/ramos/" + ramo.id)).estado, 200);
    assert.equal((await a("GET", "/api/ramos")).datos.ramos.length, 0);
});

test("usuario A no puede leer, editar ni borrar datos de usuario B", { skip: !hayBase }, async () => {
    const a = crearCliente();
    const b = crearCliente();
    await a("POST", "/api/auth/registro", { email: correo("a"), clave: "clave-segura-1" });
    await b("POST", "/api/auth/registro", { email: correo("b"), clave: "clave-segura-2" });

    const { datos: { ramo } } = await b("POST", "/api/ramos", {
        nombre: "Ramo secreto de B",
        evaluaciones: [{ nombre: "Solemnes", ponderacion: 100, notas: [{ valor: 6.5 }] }],
    });
    const evaluacionId = ramo.evaluaciones[0].id;
    const notaId = ramo.evaluaciones[0].notas[0].id;

    // A no ve nada de B
    assert.deepEqual((await a("GET", "/api/ramos")).datos.ramos, []);

    // A intenta tocar los ids de B → siempre 404 (no 403)
    const intentos = [
        ["PATCH", "/api/ramos/" + ramo.id, { nombre: "hackeado" }],
        ["DELETE", "/api/ramos/" + ramo.id],
        ["POST", "/api/ramos/" + ramo.id + "/evaluaciones", { nombre: "intrusa", ponderacion: 10 }],
        ["PATCH", "/api/evaluaciones/" + evaluacionId, { ponderacion: 1 }],
        ["DELETE", "/api/evaluaciones/" + evaluacionId],
        ["POST", "/api/evaluaciones/" + evaluacionId + "/notas", { valor: 1.0 }],
        ["DELETE", "/api/notas/" + notaId],
    ];
    for (const [metodo, ruta, cuerpo] of intentos) {
        const respuesta = await a(metodo, ruta, cuerpo);
        assert.equal(respuesta.estado, 404, metodo + " " + ruta);
    }

    // Ids raros también dan 404
    for (const id of ["abc", "-1", "0", "1.5", "99999999999", "1;DROP TABLE ramos"]) {
        assert.equal((await a("PATCH", "/api/ramos/" + encodeURIComponent(id), { nombre: "x" })).estado, 404, id);
    }

    // Los datos de B siguen intactos
    const deB = (await b("GET", "/api/ramos")).datos.ramos;
    assert.equal(deB.length, 1);
    assert.equal(deB[0].nombre, "Ramo secreto de B");
    assert.deepEqual(deB[0].evaluaciones[0].notas.map((n) => n.valor), [6.5]);
    assert.equal(deB[0].evaluaciones[0].ponderacion, 100);
    assert.equal(deB[0].evaluaciones.length, 1);
});

test("importar ramos del dispositivo", { skip: !hayBase }, async () => {
    const a = crearCliente();
    await a("POST", "/api/auth/registro", { email: correo("importa"), clave: "clave-segura-1" });
    const respuesta = await a("POST", "/api/ramos/importar", {
        ramos: [
            { nombre: "Uno", examen: { activo: false, eximicion: "", ponderacion: "", nota: "" }, evaluaciones: [{ nombre: "A", ponderacion: 100, notas: [{ valor: 4 }] }] },
            { nombre: "Dos", evaluaciones: [] },
        ],
    });
    assert.equal(respuesta.estado, 201);
    assert.deepEqual(respuesta.datos.ramos.map((r) => r.nombre), ["Uno", "Dos"]);
    // Un ramo inválido hace fallar todo (transacción): no queda nada a medias
    const mala = await a("POST", "/api/ramos/importar", { ramos: [{ nombre: "Tres" }, { nombre: "Cuatro", evaluaciones: [{ nombre: "X", ponderacion: 500 }] }] });
    assert.equal(mala.estado, 400);
    assert.equal((await a("GET", "/api/ramos")).datos.ramos.length, 2);
});

test("seguridad: CSP, origen ajeno, JSON obligatorio, borrar cuenta", { skip: !hayBase }, async () => {
    const a = crearCliente();
    const pagina = await fetch(base + "/");
    const csp = pagina.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    assert.equal(pagina.headers.get("x-powered-by"), null);

    await a("POST", "/api/auth/registro", { email: correo("borra"), clave: "clave-segura-1" });
    assert.equal((await a("POST", "/api/ramos", { nombre: "x" }, { Origin: "https://sitio-malo.example" })).estado, 403);
    const comoFormulario = await fetch(base + "/api/ramos", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "nombre=x" });
    assert.equal(comoFormulario.status, 415);
    assert.equal((await a("GET", "/api/ramos")).cabeceras.get("cache-control"), "no-store");

    assert.equal((await a("DELETE", "/api/auth/cuenta", { clave: "equivocada" })).estado, 401);
    assert.equal((await a("DELETE", "/api/auth/cuenta", { clave: "clave-segura-1" })).estado, 200);
    assert.equal((await a("GET", "/api/ramos")).estado, 401);
});
