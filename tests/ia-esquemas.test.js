// Pruebas de la validación de lo que devuelve la IA (sin llamar a la IA real).
import { test } from "node:test";
import assert from "node:assert/strict";
import { procesarPrograma, procesarNotas, ErrorRespuestaIa, esquemaAplicarPropuesta } from "../servidor/ia/esquemas.js";

const programaBueno = {
    ramo: "Cálculo I",
    evaluaciones: [
        { nombre: "Controles", ponderacion: 20 },
        { nombre: "Solemnes", ponderacion: 60 },
        { nombre: "Laboratorios", ponderacion: 20 },
    ],
    examen: { existe: true, ponderacion: 30, eximicion: 5.0 },
    reglas_especiales: ["Se elimina la peor nota de controles"],
    no_encontrado: ["nota mínima para dar examen"],
    confianza: "alta",
};

test("programa válido: pasa sin avisos", () => {
    const { propuesta, avisos } = procesarPrograma(JSON.stringify(programaBueno));
    assert.equal(propuesta.ramo, "Cálculo I");
    assert.equal(propuesta.evaluaciones.length, 3);
    assert.deepEqual(propuesta.examen, { existe: true, ponderacion: 30, eximicion: 5.0 });
    assert.deepEqual(avisos, []);
});

test("programa: % que no suman 100 no se corrigen, solo se avisa", () => {
    const datos = { ...programaBueno, evaluaciones: [{ nombre: "A", ponderacion: 50 }, { nombre: "B", ponderacion: 40 }] };
    const { propuesta, avisos } = procesarPrograma(JSON.stringify(datos));
    assert.deepEqual(propuesta.evaluaciones.map((e) => e.ponderacion), [50, 40]);
    assert.ok(avisos.some((aviso) => aviso.includes("suman 90%")));
});

test("programa: eximición con coma se convierte", () => {
    const datos = { ...programaBueno, examen: { existe: true, ponderacion: 40, eximicion: "5,5" } };
    assert.equal(procesarPrograma(JSON.stringify(datos)).propuesta.examen.eximicion, 5.5);
});

test("programa: examen sin % ni eximición genera avisos", () => {
    const datos = { ...programaBueno, examen: { existe: true, ponderacion: null, eximicion: null }, confianza: "baja" };
    const { avisos } = procesarPrograma(JSON.stringify(datos));
    assert.ok(avisos.some((a) => a.includes("% del examen")));
    assert.ok(avisos.some((a) => a.includes("eximición")));
    assert.ok(avisos.some((a) => a.includes("no está segura")));
});

test("programa inválido lanza ErrorRespuestaIa (para reintentar)", () => {
    const malos = [
        "no es json",
        "```json\n{}\n```",
        JSON.stringify({ ...programaBueno, evaluaciones: [{ nombre: "A", ponderacion: 150 }] }),
        JSON.stringify({ ...programaBueno, evaluaciones: [{ nombre: "A", ponderacion: 12.5 }] }),
        JSON.stringify({ ...programaBueno, examen: { existe: true, ponderacion: 30, eximicion: 9 } }),
        JSON.stringify({ ...programaBueno, confianza: "total" }),
        JSON.stringify({ ...programaBueno, evaluaciones: [{ nombre: "", ponderacion: 10 }] }),
    ];
    for (const texto of malos) assert.throws(() => procesarPrograma(texto), ErrorRespuestaIa, texto);
});

const evaluaciones = [
    { id: "11", nombre: "Controles" },
    { id: "12", nombre: "Solemnes" },
    { id: "13", nombre: "Laboratorios" },
];

test("notas: se asignan a la evaluación sugerida y aceptan coma", () => {
    const respuesta = {
        notas: [
            { etiqueta: "Control 1", valor: "5,5", evaluacion_sugerida: "Controles" },
            { etiqueta: "Solemne 1", valor: 3.8, evaluacion_sugerida: "solemnes" }, // sin importar mayúsculas
            { etiqueta: "Lab 1", valor: 6.5, evaluacion_sugerida: "Laboratórios" }, // sin importar tildes
        ],
        no_asignadas: [{ etiqueta: "Bonus", valor: 0.3 }],
        confianza: "media",
    };
    const { propuesta } = procesarNotas(JSON.stringify(respuesta), evaluaciones);
    assert.deepEqual(propuesta.notas.map((n) => [n.etiqueta, n.valor, n.evaluacionId]), [
        ["Control 1", 5.5, "11"],
        ["Solemne 1", 3.8, "12"],
        ["Lab 1", 6.5, "13"],
    ]);
    assert.equal(propuesta.no_asignadas.length, 1);
    assert.equal(propuesta.no_asignadas[0].etiqueta, "Bonus");
});

test("notas: evaluación sugerida que no existe pasa a no_asignadas", () => {
    const respuesta = {
        notas: [{ etiqueta: "Quiz 1", valor: 6.0, evaluacion_sugerida: "Quices" }, { etiqueta: "Otra", valor: 5, evaluacion_sugerida: null }],
        no_asignadas: [],
        confianza: "alta",
    };
    const { propuesta } = procesarNotas(JSON.stringify(respuesta), evaluaciones);
    assert.equal(propuesta.notas.length, 0);
    assert.deepEqual(propuesta.no_asignadas.map((n) => [n.etiqueta, n.valorNota, n.motivo]), [
        ["Quiz 1", 6, "sin evaluación"],
        ["Otra", 5, "sin evaluación"],
    ]);
});

test("notas: valores fuera de 1,0–7,0 no se aceptan como nota", () => {
    const respuesta = {
        notas: [
            { etiqueta: "Puntaje", valor: 85, evaluacion_sugerida: "Controles" },
            { etiqueta: "Cero", valor: "0,5", evaluacion_sugerida: "Controles" },
            { etiqueta: "Texto", valor: "aprobado", evaluacion_sugerida: "Controles" },
        ],
        no_asignadas: [],
        confianza: "alta",
    };
    const { propuesta } = procesarNotas(JSON.stringify(respuesta), evaluaciones);
    assert.equal(propuesta.notas.length, 0);
    assert.ok(propuesta.no_asignadas.every((n) => n.motivo === "fuera de 1,0 a 7,0"));
});

test("notas inválidas en estructura lanzan ErrorRespuestaIa", () => {
    assert.throws(() => procesarNotas("{}", evaluaciones), ErrorRespuestaIa);
    assert.throws(() => procesarNotas(JSON.stringify({ notas: "x", no_asignadas: [], confianza: "alta" }), evaluaciones), ErrorRespuestaIa);
});

test("aplicar-propuesta: valida lo que confirma el usuario", () => {
    const programa = esquemaAplicarPropuesta.parse({
        tipo: "programa",
        nombre: "Cálculo I",
        evaluaciones: [{ nombre: "Controles", ponderacion: "20" }],
        examen: { activo: true, eximicion: "5,0", ponderacion: "" },
    });
    assert.deepEqual(programa.examen, { activo: true, eximicion: 5, ponderacion: null });
    assert.equal(programa.evaluaciones[0].ponderacion, 20);

    assert.equal(esquemaAplicarPropuesta.safeParse({ tipo: "notas", notas: [] }).success, false);
    assert.equal(esquemaAplicarPropuesta.safeParse({ tipo: "notas", notas: [{ evaluacionId: "5", valor: 8 }] }).success, false);
    assert.equal(esquemaAplicarPropuesta.safeParse({ tipo: "otra" }).success, false);
    assert.equal(esquemaAplicarPropuesta.parse({ tipo: "notas", notas: [{ evaluacionId: "5", valor: "6,2" }] }).notas[0].valor, 6.2);
});
