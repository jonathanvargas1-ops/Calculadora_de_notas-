import { test } from "node:test";
import assert from "node:assert/strict";
import {
    calcularRamo,
    leerNumero,
    leerNota,
    leerPonderacion,
    esNotaValida,
    redondearArriba,
    formatearNota,
} from "../public/calculos.js";

// Ayuda para armar ramos de prueba sin repetir tanto código.
function ramo(evaluaciones, examen = {}) {
    return {
        id: "r-prueba",
        nombre: "Ramo de prueba",
        evaluaciones: evaluaciones.map(([nombre, ponderacion, notas], i) => ({
            id: "e-" + i,
            nombre,
            ponderacion,
            notas: notas.map((valor, j) => ({ id: "n-" + i + "-" + j, valor })),
        })),
        examen: { activo: false, eximicion: "", ponderacion: "", nota: "", ...examen },
    };
}

// Caso de prueba obligatorio (CLAUDE.md)
const casoObligatorio = [
    ["Laboratorios", 30, [5.5, 6.0]],
    ["Entrega final", 20, []],
    ["Pruebas", 50, [3.8]],
];

test("caso obligatorio: promedio 4.5 con 80% evaluado, aprobar 1.9", () => {
    const r = calcularRamo(ramo(casoObligatorio));
    assert.equal(r.etapa, "en-curso");
    assert.equal(r.promedioActual, 4.5);
    assert.equal(r.porcentajeEvaluado, 80);
    assert.equal(r.porcentajePendiente, 20);
    assert.deepEqual(r.aprobar, { estado: "necesita", nota: 1.9, donde: "pendiente" });
    assert.equal(r.eximirse.estado, "sin-examen");
});

test("caso obligatorio con examen: eximirse con 5.0 pide 6.9", () => {
    const r = calcularRamo(ramo(casoObligatorio, { activo: true, eximicion: "5.0", ponderacion: "30" }));
    assert.equal(r.promedioActual, 4.5);
    assert.deepEqual(r.aprobar, { estado: "necesita", nota: 1.9, donde: "pendiente" });
    assert.deepEqual(r.eximirse, { estado: "necesita", nota: 6.9, meta: 5.0 });
});

test("examen activo sin eximición escrita usa 5.0 por defecto", () => {
    const r = calcularRamo(ramo(casoObligatorio, { activo: true }));
    assert.equal(r.eximirse.nota, 6.9);
    assert.equal(r.examen.ponderacion, 30);
});

test("ramo sin evaluaciones: sin datos", () => {
    const r = calcularRamo(ramo([]));
    assert.equal(r.etapa, "sin-datos");
    assert.equal(r.promedioActual, null);
    assert.equal(r.aprobar.estado, "sin-datos");
});

test("evaluaciones sin notas: sin datos", () => {
    const r = calcularRamo(ramo([["Controles", 40, []], ["Solemnes", 60, []]]));
    assert.equal(r.etapa, "sin-datos");
    assert.equal(r.promedioActual, null);
    assert.equal(r.sumaPonderaciones, 100);
    assert.equal(r.sumaCorrecta, true);
});

test("todo evaluado sin examen: nota final y aprueba", () => {
    const r = calcularRamo(ramo([["Controles", 40, [4.0, 5.0]], ["Solemnes", 60, [5.0]]]));
    assert.equal(r.etapa, "terminado");
    assert.equal(r.presentacion, 4.8);
    assert.equal(r.notaFinal, 4.8);
    assert.equal(r.aprobar.estado, "logrado");
});

test("todo evaluado sin examen: reprueba", () => {
    const r = calcularRamo(ramo([["Controles", 50, [3.0]], ["Solemnes", 50, [3.5]]]));
    assert.equal(r.notaFinal, 3.3);
    assert.equal(r.aprobar.estado, "imposible");
});

test("eximido: presentación ≥ eximición es la nota final", () => {
    const r = calcularRamo(ramo([["Solemnes", 100, [5.5, 5.0]]], { activo: true, eximicion: "5,0" }));
    assert.equal(r.presentacion, 5.3);
    assert.equal(r.notaFinal, 5.3);
    assert.equal(r.eximirse.estado, "logrado");
    assert.equal(r.aprobar.estado, "logrado");
});

test("no eximido y sin nota de examen: muestra nota de examen necesaria", () => {
    // presentación 4.0, examen 30%: x = (4.0 − 4.0·0.7) / 0.3 = 4.0
    const r = calcularRamo(ramo([["Solemnes", 100, [4.0]]], { activo: true, eximicion: "5.0", ponderacion: "30" }));
    assert.equal(r.eximirse.estado, "imposible");
    assert.equal(r.notaFinal, null);
    assert.deepEqual(r.aprobar, { estado: "necesita", nota: 4.0, donde: "examen" });
});

test("no eximido con presentación baja: examen necesario redondeado hacia arriba", () => {
    // presentación 3.5, examen 40%: x = (4.0 − 3.5·0.6) / 0.4 = 4.75 → 4.8
    const r = calcularRamo(ramo([["Solemnes", 100, [3.5]]], { activo: true, ponderacion: "40" }));
    assert.deepEqual(r.aprobar, { estado: "necesita", nota: 4.8, donde: "examen" });
});

test("no eximido con nota de examen: final = presentación·(1−%) + examen·%", () => {
    // 4.2·0.7 + 3.5·0.3 = 2.94 + 1.05 = 3.99 → 4.0
    const r = calcularRamo(ramo([["Solemnes", 100, [4.2]]], { activo: true, ponderacion: "30", nota: "3.5" }));
    assert.equal(r.notaFinal, 4.0);
    assert.equal(r.aprobar.estado, "logrado");
});

test("examen imposible: necesitaría más de 7.0", () => {
    const r = calcularRamo(ramo([["Solemnes", 100, [1.5]]], { activo: true, ponderacion: "30" }));
    assert.equal(r.aprobar.estado, "imposible");
    assert.equal(r.aprobar.donde, "examen");
});

test("ya aprueba con cualquier nota en lo pendiente", () => {
    const r = calcularRamo(ramo([["Solemnes", 80, [6.5]], ["Tareas", 20, []]]));
    assert.equal(r.aprobar.estado, "logrado");
});

test("ya no alcanza en lo pendiente", () => {
    const r = calcularRamo(ramo([["Solemnes", 90, [2.0]], ["Tareas", 10, []]]));
    assert.equal(r.aprobar.estado, "imposible");
});

test("% que no suman 100: aviso y se calcula sobre la suma real", () => {
    const r = calcularRamo(ramo([["Solemnes", 40, [5.0]], ["Tareas", 20, []]]));
    assert.equal(r.sumaPonderaciones, 60);
    assert.equal(r.sumaCorrecta, false);
    assert.equal(r.porcentajeEvaluado, 67);
    assert.equal(r.porcentajePendiente, 33);
    // (4.0·60 − 200) / 20 = 2.0
    assert.deepEqual(r.aprobar, { estado: "necesita", nota: 2.0, donde: "pendiente" });
});

test("% que suman más de 100 también avisan", () => {
    const r = calcularRamo(ramo([["Solemnes", 70, [5.0]], ["Tareas", 50, [5.0]]]));
    assert.equal(r.sumaPonderaciones, 120);
    assert.equal(r.sumaCorrecta, false);
});

test("redondeo: los errores de coma flotante no quitan una décima", () => {
    // Promedio exacto 4.65: antes daba 4.6
    const ramo = { evaluaciones: [{ ponderacion: 100, notas: [6.7, 2.9, 3.3, 5.7].map((valor) => ({ valor })) }], examen: { activo: false } };
    assert.equal(calcularRamo(ramo).presentacion, 4.7);
    // Examen: 1.0 × 25% + 2.8 × 75% = 2.35
    const conExamen = { evaluaciones: [{ ponderacion: 100, notas: [{ valor: 1 }] }], examen: { activo: true, eximicion: 5, ponderacion: 75, nota: 2.8 } };
    assert.equal(calcularRamo(conExamen).notaFinal, 2.4);
});

test("leerNota acepta coma y punto, rechaza fuera de rango", () => {
    assert.equal(leerNota("5,5"), 5.5);
    assert.equal(leerNota("5.5"), 5.5);
    assert.equal(leerNota(" 7 "), 7.0);
    assert.equal(leerNota("1"), 1.0);
    assert.equal(leerNota("0.9"), null);
    assert.equal(leerNota("0.96"), null); // el rango se valida antes del redondeo
    assert.equal(leerNota("7.04"), null);
    assert.equal(leerNota("7.1"), null);
    assert.equal(leerNota("8"), null);
    assert.equal(leerNota("-3"), null);
    assert.equal(leerNota("abc"), null);
    assert.equal(leerNota(""), null);
    assert.equal(leerNota("5.55"), 5.6); // se guarda con 1 decimal
});

test("leerPonderacion: enteros de 0 a 100", () => {
    assert.equal(leerPonderacion("30"), 30);
    assert.equal(leerPonderacion("0"), 0);
    assert.equal(leerPonderacion("100"), 100);
    assert.equal(leerPonderacion("101"), null);
    assert.equal(leerPonderacion("-1"), null);
    assert.equal(leerPonderacion("12.5"), null);
    assert.equal(leerPonderacion(""), null);
});

test("utilidades numéricas", () => {
    assert.equal(leerNumero("4,5"), 4.5);
    assert.equal(leerNumero(null), null);
    assert.equal(esNotaValida(4.0), true);
    assert.equal(esNotaValida(0.5), false);
    assert.equal(redondearArriba(1.875), 1.9);
    assert.equal(redondearArriba(2.0000000001), 2.0);
    assert.equal(formatearNota(5), "5.0");
});
