import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Almacen } from "../public/almacen.js";

// sessionStorage de mentira: el de verdad solo existe en el navegador
let memoria;
beforeEach(() => {
    memoria = new Map();
    globalThis.sessionStorage = {
        getItem: (clave) => memoria.get(clave) ?? null,
        setItem: (clave, texto) => memoria.set(clave, String(texto)),
    };
});

test("lo escrito sigue ahí al recargar la página", () => {
    const almacen = new Almacen();
    const ramo = almacen.crearRamo({ nombre: "Cálculo I" });
    const evaluacion = almacen.crearEvaluacion(ramo.id);
    almacen.editarEvaluacion(evaluacion.id, { nombre: "Pruebas", ponderacion: 50 });
    almacen.crearNota(evaluacion.id, 3.8);
    almacen.editarRamo(ramo.id, { examen: { activo: true } });
    almacen.recordarRamoActual(ramo.id);

    const recargado = new Almacen();
    assert.deepEqual(recargado.ramos, almacen.ramos);
    assert.equal(recargado.ramos[0].evaluaciones[0].notas[0].valor, 3.8);
    assert.equal(recargado.leerRamoActual(), ramo.id);
});

test("al cerrar la app (memoria vacía) se parte de cero", () => {
    new Almacen().crearRamo({ nombre: "Cálculo I" });
    memoria.clear();
    assert.deepEqual(new Almacen().ramos, []);
});

test("eliminar nota, evaluación y ramo solo toca lo pedido", () => {
    const almacen = new Almacen();
    const uno = almacen.crearRamo({ evaluaciones: [{ nombre: "A", notas: [{ valor: 5 }, { valor: 6 }] }, { nombre: "B" }] });
    const dos = almacen.crearRamo({ nombre: "Otro", evaluaciones: [{ nombre: "C" }] });
    const [a, b] = uno.evaluaciones;

    almacen.eliminarNota(a.id, a.notas[0].id);
    assert.deepEqual(a.notas.map((nota) => nota.valor), [6]);
    almacen.eliminarEvaluacion(a.id);
    assert.deepEqual(uno.evaluaciones, [b]);
    almacen.eliminarRamo(uno.id);
    assert.deepEqual(new Almacen().ramos, [dos]);
});

test("datos dañados: parte de cero en vez de fallar", () => {
    const almacen = new Almacen();
    almacen.crearRamo({ nombre: "X" });
    for (const clave of memoria.keys()) memoria.set(clave, "{esto no es json");
    assert.deepEqual(new Almacen().ramos, []);
});

test("% sin escribir y % en 0 no son lo mismo", () => {
    const almacen = new Almacen();
    const ramo = almacen.crearRamo();
    almacen.crearEvaluacion(ramo.id);
    almacen.editarEvaluacion(almacen.crearEvaluacion(ramo.id).id, { ponderacion: 0 });
    assert.deepEqual(new Almacen().ramos[0].evaluaciones.map((evaluacion) => evaluacion.ponderacion), ["", 0]);
});

test("si el navegador bloquea sessionStorage, funciona en memoria y avisa", () => {
    const bloqueado = () => { throw new Error("bloqueado"); };
    globalThis.sessionStorage = { getItem: bloqueado, setItem: bloqueado };
    let avisos = 0;
    const almacen = new Almacen(() => avisos++);
    assert.equal(avisos, 1);
    almacen.crearRamo({ nombre: "Física" });
    assert.equal(almacen.ramos[0].nombre, "Física");
});
