// Rutas de IA con un modelo SIMULADO (no gasta llamadas reales). Usa la base de DATABASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { crearPdf, EJEMPLOS } from "./pdfs/crear-pdfs.js";

process.env.NODE_ENV = "test";
process.env.IA_LIMITE_DIARIO = "4";
const hayBase = Boolean(process.env.DATABASE_URL);
const DOMINIO_PRUEBA = "@prueba-ia.calculadora.test";

let servidor, base, pool, usarModeloDePrueba;
let respuestasSimuladas = []; // cola de textos que "devuelve" el modelo
let llamadas = 0;

function crearCliente() {
    let cookie = "";
    return async function pedir(metodo, ruta, cuerpo) {
        const esFormulario = cuerpo instanceof FormData;
        const respuesta = await fetch(base + ruta, {
            method: metodo,
            headers: {
                ...(cuerpo !== undefined && !esFormulario ? { "Content-Type": "application/json" } : {}),
                ...(cookie ? { Cookie: cookie } : {}),
            },
            body: cuerpo === undefined ? undefined : esFormulario ? cuerpo : JSON.stringify(cuerpo),
        });
        const nueva = respuesta.headers.get("set-cookie");
        if (nueva) cookie = nueva.split(";")[0];
        let datos = null;
        try {
            datos = await respuesta.json();
        } catch {
            // sin JSON
        }
        return { estado: respuesta.status, datos };
    };
}

function formularioPdf(contenido, nombre = "archivo.pdf", tipo = "application/pdf", campos = {}) {
    const formulario = new FormData();
    formulario.append("pdf", new Blob([contenido], { type: tipo }), nombre);
    for (const [clave, valor] of Object.entries(campos)) formulario.append(clave, valor);
    return formulario;
}

async function registrar(nombre) {
    const cliente = crearCliente();
    const email = nombre + "-" + Math.random().toString(36).slice(2, 8) + DOMINIO_PRUEBA;
    await cliente("POST", "/api/auth/registro", { email, clave: "clave-segura-1" });
    return cliente;
}

const programaSimulado = JSON.stringify({
    ramo: "Cálculo I",
    evaluaciones: [
        { nombre: "Controles", ponderacion: 20 },
        { nombre: "Solemnes", ponderacion: 60 },
        { nombre: "Laboratorios", ponderacion: 20 },
    ],
    examen: { existe: true, ponderacion: 30, eximicion: 5.0 },
    reglas_especiales: ["Se elimina la peor nota de controles"],
    no_encontrado: [],
    confianza: "alta",
});

before(async () => {
    if (!hayBase) return;
    const { crearApp } = await import("../servidor/index.js");
    ({ pool } = await import("../servidor/db.js"));
    ({ usarModeloDePrueba } = await import("../servidor/ia/cliente.js"));
    usarModeloDePrueba(async ({ textoPdf, instruccion }) => {
        llamadas++;
        // Al modelo le llega el TEXTO del PDF (no el archivo)
        assert.match(textoPdf, /Cálculo I/);
        assert.ok(typeof instruccion === "string");
        return respuestasSimuladas.shift();
    });
    const app = await crearApp({ ia: true });
    await new Promise((resolver) => {
        servidor = app.listen(0, resolver);
    });
    base = "http://localhost:" + servidor.address().port;
});

after(async () => {
    if (!hayBase) return;
    usarModeloDePrueba(null);
    await pool.query("DELETE FROM usuarios WHERE email LIKE $1", ["%" + DOMINIO_PRUEBA]);
    await new Promise((resolver) => servidor.close(resolver));
    await pool.end();
});

const pdfPrograma = crearPdf(EJEMPLOS["programa-ejemplo.pdf"]);

test("IA solo con sesión iniciada", { skip: !hayBase }, async () => {
    const anonimo = crearCliente();
    assert.equal((await anonimo("POST", "/api/ia/programa", formularioPdf(pdfPrograma))).estado, 401);
});

test("solo PDF: extensión, tipo y firma %PDF; máximo 10 MB", { skip: !hayBase }, async () => {
    const a = await registrar("archivos");
    llamadas = 0;
    assert.equal((await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma, "foto.png"))).estado, 400);
    assert.equal((await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma, "doc.pdf", "image/png"))).estado, 400);
    const falso = await a("POST", "/api/ia/programa", formularioPdf("hola, no soy un pdf", "falso.pdf"));
    assert.equal(falso.estado, 400);
    assert.match(falso.datos.error, /PDF válido/);
    const grande = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(10 * 1024 * 1024 + 10)]);
    const respuestaGrande = await a("POST", "/api/ia/programa", formularioPdf(grande, "grande.pdf"));
    assert.equal(respuestaGrande.estado, 413);
    assert.equal((await a("POST", "/api/ia/programa", new FormData())).estado, 400);
    // PDF sin texto (como uno escaneado): error claro y no gasta un uso del día
    const escaneado = await a("POST", "/api/ia/programa", formularioPdf(crearPdf([]), "escaneado.pdf"));
    assert.equal(escaneado.estado, 422);
    assert.match(escaneado.datos.error, /escaneado/);
    assert.equal((await a("GET", "/api/ia/estado")).datos.restantes, 4);
    assert.equal(llamadas, 0, "ningún archivo inválido llega a la IA");
});

test("programa: propuesta validada, no guarda nada; reintenta una vez", { skip: !hayBase }, async () => {
    const a = await registrar("programa");
    llamadas = 0;
    respuestasSimuladas = ["esto no es json", programaSimulado];
    const respuesta = await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma));
    assert.equal(respuesta.estado, 200);
    assert.equal(llamadas, 2);
    assert.equal(respuesta.datos.propuesta.ramo, "Cálculo I");
    assert.deepEqual(respuesta.datos.avisos, []);
    assert.deepEqual((await a("GET", "/api/ramos")).datos.ramos, [], "no se guardó nada");

    // Dos respuestas malas → error amable
    respuestasSimuladas = ["{}", JSON.stringify({ ramo: "x" })];
    const mala = await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma));
    assert.equal(mala.estado, 422);
    assert.match(mala.datos.error, /a mano/);
});

test("límite diario de IA", { skip: !hayBase }, async () => {
    const a = await registrar("limite");
    for (let i = 0; i < 4; i++) {
        respuestasSimuladas = [programaSimulado];
        assert.equal((await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma))).estado, 200);
    }
    respuestasSimuladas = [programaSimulado];
    const bloqueada = await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma));
    assert.equal(bloqueada.estado, 429);
    assert.match(bloqueada.datos.error, /límite de 4/);
    assert.equal((await a("GET", "/api/ia/estado")).datos.restantes, 0);
});

test("flujo completo: programa → aplicar → notas → aplicar → cálculos", { skip: !hayBase }, async () => {
    const { calcularRamo } = await import("../public/calculos.js");
    const a = await registrar("flujo");
    const { datos: { ramo } } = await a("POST", "/api/ramos", { nombre: "" });

    respuestasSimuladas = [programaSimulado];
    const { datos: programa } = await a("POST", "/api/ia/programa", formularioPdf(pdfPrograma));
    const p = programa.propuesta;
    const conEstructura = await a("POST", "/api/ramos/" + ramo.id + "/aplicar-propuesta", {
        tipo: "programa",
        nombre: p.ramo,
        evaluaciones: p.evaluaciones,
        examen: { activo: p.examen.existe, eximicion: p.examen.eximicion, ponderacion: p.examen.ponderacion },
    });
    assert.equal(conEstructura.estado, 200);
    assert.equal(conEstructura.datos.ramo.nombre, "Cálculo I");
    assert.deepEqual(conEstructura.datos.ramo.evaluaciones.map((e) => [e.nombre, e.ponderacion]), [["Controles", 20], ["Solemnes", 60], ["Laboratorios", 20]]);
    assert.deepEqual(conEstructura.datos.ramo.examen, { activo: true, eximicion: 5, ponderacion: 30, nota: "" });

    respuestasSimuladas = [JSON.stringify({
        notas: [
            { etiqueta: "Control 1", valor: "5,5", evaluacion_sugerida: "Controles" },
            { etiqueta: "Solemne 1", valor: 3.8, evaluacion_sugerida: "Solemnes" },
            { etiqueta: "Laboratorio 1", valor: 6.5, evaluacion_sugerida: "Laboratorios" },
            { etiqueta: "Quiz", valor: 6.0, evaluacion_sugerida: "Quices" },
        ],
        no_asignadas: [{ etiqueta: "Bonus", valor: "+0,3" }],
        confianza: "alta",
    })];
    const sinRamo = await a("POST", "/api/ia/notas", formularioPdf(pdfPrograma));
    assert.equal(sinRamo.estado, 400);
    const { datos: notas } = await a("POST", "/api/ia/notas", formularioPdf(pdfPrograma, "notas.pdf", "application/pdf", { ramoId: ramo.id }));
    assert.equal(notas.propuesta.notas.length, 3);
    assert.deepEqual(notas.propuesta.no_asignadas.map((n) => n.etiqueta), ["Bonus", "Quiz"]);

    const final = await a("POST", "/api/ramos/" + ramo.id + "/aplicar-propuesta", {
        tipo: "notas",
        notas: notas.propuesta.notas.map((n) => ({ evaluacionId: n.evaluacionId, valor: n.valor, etiqueta: n.etiqueta })),
    });
    assert.equal(final.estado, 200);
    const r = calcularRamo(final.datos.ramo);
    // (5.5·20 + 3.8·60 + 6.5·20) / 100 = 4.68 → 4.7
    assert.equal(r.etapa, "terminado");
    assert.equal(r.presentacion, 4.7);
    assert.equal(final.datos.ramo.evaluaciones[0].notas[0].etiqueta, "Control 1");
});

test("IA y aplicar-propuesta respetan al dueño del ramo", { skip: !hayBase }, async () => {
    const a = await registrar("dueno-a");
    const b = await registrar("dueno-b");
    const { datos: { ramo: ramoB } } = await b("POST", "/api/ramos", { nombre: "De B", evaluaciones: [{ nombre: "Pruebas", ponderacion: 100 }] });
    const { datos: { ramo: ramoA } } = await a("POST", "/api/ramos", { nombre: "De A", evaluaciones: [{ nombre: "Pruebas", ponderacion: 100 }] });

    llamadas = 0;
    respuestasSimuladas = ["{}"];
    const ajeno = await a("POST", "/api/ia/notas", formularioPdf(pdfPrograma, "n.pdf", "application/pdf", { ramoId: ramoB.id }));
    assert.equal(ajeno.estado, 404);
    assert.equal(llamadas, 0, "no se llama a la IA con un ramo ajeno");

    assert.equal((await a("POST", "/api/ramos/" + ramoB.id + "/aplicar-propuesta", { tipo: "programa", evaluaciones: [{ nombre: "x", ponderacion: 1 }] })).estado, 404);
    // Notas hacia una evaluación de B usando el ramo propio → 404 y nada se guarda
    const mezcla = await a("POST", "/api/ramos/" + ramoA.id + "/aplicar-propuesta", {
        tipo: "notas",
        notas: [{ evaluacionId: ramoA.evaluaciones[0].id, valor: 5 }, { evaluacionId: ramoB.evaluaciones[0].id, valor: 1 }],
    });
    assert.equal(mezcla.estado, 404);
    assert.equal((await a("GET", "/api/ramos")).datos.ramos[0].evaluaciones[0].notas.length, 0);
    assert.equal((await b("GET", "/api/ramos")).datos.ramos[0].evaluaciones[0].notas.length, 0);
});
