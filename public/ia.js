// =========================================================
// IA que lee PDFs (solo con cuenta).
// La IA devuelve una PROPUESTA: aquí se muestra, el usuario la corrige
// y solo al confirmar se guarda. Todo con textContent (nunca innerHTML).
// =========================================================

import { iaApi, ramosApi } from "./api.js";
import { leerNota, leerPonderacion, formatearNota } from "./calculos.js";

const $ = (id) => document.getElementById(id);
const DESCARTAR = "";

let app = null; // funciones que entrega app.js
let tipoPedido = null; // "programa" | "notas"
let lectura = null; // AbortController de la lectura en curso
let propuestaNotas = null;
// Lo que leyó la IA cuando el usuario eligió "Lo hago yo" (por ramo, solo en esta sesión)
const infoPorRamo = new Map();

// ---------- Elegir archivo ----------

document.addEventListener("click", (evento) => {
    const boton = evento.target.closest("[data-ia]");
    if (!boton) return;
    if (!app.usuario()) {
        app.abrirEntrar(true, "Para leer PDFs con IA necesitas una cuenta (es gratis).");
        return;
    }
    tipoPedido = boton.dataset.ia;
    if (tipoPedido === "notas") {
        const ramo = app.ramoActual();
        if (!ramo || ramo.evaluaciones.length === 0) {
            app.mostrarAviso("Primero agrega las evaluaciones del ramo (a mano o con el programa).", true);
            return;
        }
    }
    $("archivoIa").value = "";
    $("archivoIa").click();
});

$("archivoIa").addEventListener("change", async () => {
    const archivo = $("archivoIa").files[0];
    if (!archivo) return;
    // Revisión rápida en el navegador; el servidor vuelve a revisar todo.
    if (!/\.pdf$/i.test(archivo.name) || (archivo.type && archivo.type !== "application/pdf")) {
        app.mostrarAviso("Solo se aceptan archivos PDF.", true);
        return;
    }
    if (archivo.size > 10 * 1024 * 1024) {
        app.mostrarAviso("El PDF pesa más de 10 MB.", true);
        return;
    }
    if (tipoPedido === "programa") await leerPrograma(archivo);
    else await leerNotas(archivo);
});

async function conLectura(trabajo) {
    lectura = new AbortController();
    $("dialogoLeyendo").showModal();
    try {
        return await trabajo(lectura.signal);
    } catch (error) {
        if (error.name !== "AbortError") app.mostrarAviso(error.message, true);
        return null;
    } finally {
        lectura = null;
        if ($("dialogoLeyendo").open) $("dialogoLeyendo").close();
    }
}

$("botonCancelarLectura").addEventListener("click", () => lectura?.abort());
// Esc en el diálogo de lectura también cancela
$("dialogoLeyendo").addEventListener("cancel", () => lectura?.abort());

// =========================================================
// Programa del curso
// =========================================================

async function leerPrograma(archivo) {
    const respuesta = await conLectura((signal) => iaApi.programa(archivo, signal));
    if (!respuesta) return;
    mostrarPrograma(respuesta.propuesta, respuesta.avisos);
}

function llenarLista(lista, textos) {
    lista.replaceChildren(...textos.map((texto) => {
        const item = document.createElement("li");
        item.textContent = texto;
        return item;
    }));
}

function mostrarPrograma(propuesta, avisos) {
    $("programaNombre").value = propuesta.ramo || app.ramoActual()?.nombre || "";
    $("filasPrograma").replaceChildren(...propuesta.evaluaciones.map((evaluacion) => crearFilaPrograma(evaluacion)));
    $("programaExamenExiste").checked = propuesta.examen.existe;
    $("programaExamenPonderacion").value = propuesta.examen.ponderacion ?? "";
    $("programaExamenEximicion").value = propuesta.examen.eximicion === null ? "" : formatearNota(propuesta.examen.eximicion).replace(".", ",");
    llenarLista($("avisosPrograma"), avisos);
    llenarLista($("listaReglas"), propuesta.reglas_especiales);
    llenarLista($("listaNoEncontrado"), propuesta.no_encontrado);
    $("bloqueReglas").hidden = propuesta.reglas_especiales.length === 0;
    $("bloqueNoEncontrado").hidden = propuesta.no_encontrado.length === 0;
    $("errorPrograma").hidden = true;
    actualizarSumaPrograma();
    $("dialogoPrograma").showModal();
}

function crearFilaPrograma(evaluacion = { nombre: "", ponderacion: "" }) {
    const fila = $("moldeFilaPrograma").content.firstElementChild.cloneNode(true);
    fila.querySelector(".previa-nombre").value = evaluacion.nombre;
    fila.querySelector(".previa-ponderacion").value = evaluacion.ponderacion === "" ? "" : String(evaluacion.ponderacion);
    fila.querySelector(".previa-ponderacion").addEventListener("input", actualizarSumaPrograma);
    fila.querySelector(".previa-quitar").addEventListener("click", () => {
        fila.remove();
        actualizarSumaPrograma();
    });
    return fila;
}

$("agregarFilaPrograma").addEventListener("click", () => {
    const fila = crearFilaPrograma();
    $("filasPrograma").append(fila);
    fila.querySelector(".previa-nombre").focus();
});

function actualizarSumaPrograma() {
    let suma = 0;
    for (const campo of $("filasPrograma").querySelectorAll(".previa-ponderacion")) {
        const numero = leerPonderacion(campo.value);
        campo.setAttribute("aria-invalid", campo.value.trim() !== "" && numero === null ? "true" : "false");
        suma += numero ?? 0;
    }
    $("sumaPrograma").textContent = suma + "%";
    $("totalPrograma").dataset.estado = suma === 100 ? "ok" : "mal";
}

// Lee lo que quedó en la vista previa (con las correcciones del usuario)
function leerVistaPrograma() {
    const evaluaciones = [];
    for (const fila of $("filasPrograma").children) {
        const nombre = fila.querySelector(".previa-nombre").value.trim();
        const textoPonderacion = fila.querySelector(".previa-ponderacion").value.trim();
        if (!nombre && !textoPonderacion) continue;
        const ponderacion = textoPonderacion === "" ? 0 : leerPonderacion(textoPonderacion);
        if (ponderacion === null) throw new Error("Revisa los %: deben ser enteros de 0 a 100.");
        evaluaciones.push({ nombre, ponderacion });
    }
    const textoPonderacionExamen = $("programaExamenPonderacion").value.trim();
    const ponderacionExamen = textoPonderacionExamen === "" ? null : leerPonderacion(textoPonderacionExamen);
    if (textoPonderacionExamen !== "" && (ponderacionExamen === null || ponderacionExamen <= 0 || ponderacionExamen >= 100)) {
        throw new Error("El % del examen debe estar entre 1 y 99.");
    }
    const textoEximicion = $("programaExamenEximicion").value.trim();
    const eximicion = textoEximicion === "" ? null : leerNota(textoEximicion);
    if (textoEximicion !== "" && eximicion === null) throw new Error("La nota de eximición debe estar entre 1,0 y 7,0.");

    return {
        nombre: $("programaNombre").value.trim(),
        evaluaciones,
        examen: { activo: $("programaExamenExiste").checked, eximicion, ponderacion: ponderacionExamen },
        reglas: [...$("listaReglas").children].map((item) => item.textContent),
        noEncontrado: [...$("listaNoEncontrado").children].map((item) => item.textContent),
    };
}

// El programa va al ramo actual si está vacío; si no, a un ramo nuevo.
async function ramoDestino(nombre) {
    const actual = app.ramoActual();
    if (actual && actual.evaluaciones.length === 0) return actual;
    return app.almacenActual().crearRamo({ nombre });
}

function mostrarErrorPrograma(texto) {
    $("errorPrograma").textContent = texto;
    $("errorPrograma").hidden = false;
}

$("botonRellenar").addEventListener("click", async () => {
    let vista;
    try {
        vista = leerVistaPrograma();
    } catch (error) {
        return mostrarErrorPrograma(error.message);
    }
    const boton = $("botonRellenar");
    boton.disabled = true;
    try {
        const ramo = await ramoDestino(vista.nombre);
        const { ramo: actualizado } = await ramosApi.aplicarPropuesta(ramo.id, {
            tipo: "programa",
            ...(vista.nombre ? { nombre: vista.nombre } : {}),
            evaluaciones: vista.evaluaciones,
            examen: vista.examen,
        });
        app.almacenActual().reemplazarRamo(actualizado);
        guardarInfo(actualizado.id, vista, true);
        $("dialogoPrograma").close();
        app.elegirRamo(actualizado.id);
        app.mostrarAviso("Listo. Ahora agrega tus notas o súbelas con IA.");
    } catch (error) {
        mostrarErrorPrograma(error.message);
    } finally {
        boton.disabled = false;
    }
});

// "Lo hago yo": no se crean filas; solo queda la info a la vista para llenarla a mano.
$("botonLoHagoYo").addEventListener("click", async () => {
    let vista;
    try {
        vista = leerVistaPrograma();
    } catch {
        vista = { nombre: $("programaNombre").value.trim(), evaluaciones: [], examen: null, reglas: [], noEncontrado: [] };
    }
    try {
        const ramo = await ramoDestino(vista.nombre);
        if (vista.nombre && !ramo.nombre) await app.almacenActual().editarRamo(ramo.id, { nombre: vista.nombre });
        guardarInfo(ramo.id, vista, false);
        $("dialogoPrograma").close();
        app.elegirRamo(ramo.id);
    } catch (error) {
        mostrarErrorPrograma(error.message);
    }
});

// Guarda (solo en memoria) un resumen de lo leído para mostrarlo bajo la tabla
function guardarInfo(ramoId, vista, yaAplicado) {
    const lineas = [];
    if (!yaAplicado) {
        for (const evaluacion of vista.evaluaciones) lineas.push(evaluacion.nombre + ": " + evaluacion.ponderacion + "%");
        if (vista.examen?.activo) {
            lineas.push("Examen: " + (vista.examen.ponderacion ?? "?") + "% · eximición " +
                (vista.examen.eximicion === null ? "?" : formatearNota(vista.examen.eximicion)));
        }
    }
    for (const regla of vista.reglas) lineas.push("Regla: " + regla);
    for (const falta of vista.noEncontrado) lineas.push("No aparece: " + falta);
    if (lineas.length) infoPorRamo.set(ramoId, lineas);
    else infoPorRamo.delete(ramoId);
}

export function dibujarInfoPrograma(ramo) {
    const lineas = ramo ? infoPorRamo.get(ramo.id) : null;
    $("infoPrograma").hidden = !lineas;
    if (lineas) llenarLista($("listaInfoPrograma"), lineas);
}

$("cerrarInfoPrograma").addEventListener("click", () => {
    infoPorRamo.delete(app.ramoActual()?.id);
    $("infoPrograma").hidden = true;
});

// =========================================================
// Notas
// =========================================================

async function leerNotas(archivo) {
    const ramo = app.ramoActual();
    await app.almacenActual().vaciarPendientes?.(); // nombres de evaluaciones al día antes de leer
    const respuesta = await conLectura((signal) => iaApi.notas(archivo, ramo.id, signal));
    if (!respuesta) return;
    propuestaNotas = { ramoId: ramo.id, ...respuesta };
    mostrarNotas(respuesta);
}

function crearOpciones(evaluaciones, elegida) {
    const opciones = evaluaciones.map((evaluacion) => {
        const opcion = document.createElement("option");
        opcion.value = evaluacion.id;
        opcion.textContent = evaluacion.nombre;
        return opcion;
    });
    const descartar = document.createElement("option");
    descartar.value = DESCARTAR;
    descartar.textContent = "Descartar";
    opciones.push(descartar);
    return { opciones, valor: elegida ?? DESCARTAR };
}

function crearFilaNotaIa(nota, evaluaciones) {
    const fila = $("moldeFilaNotaIa").content.firstElementChild.cloneNode(true);
    fila.querySelector(".nota-ia-etiqueta").textContent = nota.etiqueta || "Sin nombre";
    const campoValor = fila.querySelector(".nota-ia-valor");
    campoValor.value = nota.valorNota !== undefined || typeof nota.valor === "number"
        ? formatearNota(nota.valorNota ?? nota.valor).replace(".", ",")
        : nota.valor;
    const select = fila.querySelector(".nota-ia-destino");
    const { opciones, valor } = crearOpciones(evaluaciones, nota.evaluacionId);
    select.replaceChildren(...opciones);
    select.value = valor;
    fila.querySelector(".nota-ia-motivo").textContent = nota.motivo ? "(" + nota.motivo + ")" : "";
    fila.dataset.etiqueta = nota.etiqueta || "";
    const marcar = () => {
        fila.dataset.descartada = select.value === DESCARTAR ? "true" : "false";
        campoValor.setAttribute("aria-invalid", select.value !== DESCARTAR && leerNota(campoValor.value) === null ? "true" : "false");
    };
    select.addEventListener("change", marcar);
    campoValor.addEventListener("input", marcar);
    marcar();
    return fila;
}

function mostrarNotas(respuesta) {
    const { propuesta, avisos, evaluaciones } = respuesta;
    const filas = [
        ...propuesta.notas.map((nota) => crearFilaNotaIa(nota, evaluaciones)),
        ...propuesta.no_asignadas.map((nota) => crearFilaNotaIa(nota, evaluaciones)),
    ];
    $("filasNotasIa").replaceChildren(...filas);
    llenarLista($("avisosNotas"), avisos);
    $("errorNotasIa").hidden = true;
    $("dialogoNotasIa").showModal();
}

$("botonGuardarNotasIa").addEventListener("click", async () => {
    const notas = [];
    for (const fila of $("filasNotasIa").children) {
        const destino = fila.querySelector(".nota-ia-destino").value;
        if (destino === DESCARTAR) continue;
        const valor = leerNota(fila.querySelector(".nota-ia-valor").value);
        if (valor === null) {
            $("errorNotasIa").textContent = "Hay notas fuera de 1,0 a 7,0: corrígelas o descártalas.";
            $("errorNotasIa").hidden = false;
            return;
        }
        notas.push({ evaluacionId: destino, valor, etiqueta: fila.dataset.etiqueta || undefined });
    }
    if (notas.length === 0) {
        $("dialogoNotasIa").close();
        return;
    }
    const boton = $("botonGuardarNotasIa");
    boton.disabled = true;
    try {
        const { ramo } = await ramosApi.aplicarPropuesta(propuestaNotas.ramoId, { tipo: "notas", notas });
        app.almacenActual().reemplazarRamo(ramo);
        $("dialogoNotasIa").close();
        app.elegirRamo(ramo.id);
        app.mostrarAviso(notas.length === 1 ? "1 nota guardada." : notas.length + " notas guardadas.");
    } catch (error) {
        $("errorNotasIa").textContent = error.message;
        $("errorNotasIa").hidden = false;
    } finally {
        boton.disabled = false;
    }
});

export function iniciarIa(funcionesApp) {
    app = funcionesApp;
}
