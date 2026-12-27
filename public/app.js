// =========================================================
// Calculadora de notas · interfaz y eventos
// Los cálculos viven en calculos.js; los datos en almacen.js.
// Regla: nunca innerHTML con datos del usuario (solo textContent).
// =========================================================

import {
    calcularRamo,
    leerNota,
    leerNumero,
    leerPonderacion,
    formatearNota,
    redondear,
    promedioEvaluacion,
    NOTA_APROBACION,
} from "./calculos.js";
import { examenVacio } from "./almacen.js";
import { iniciarCuenta } from "./cuenta.js";
import { iniciarPwa } from "./pwa.js";

const CLAVE_RAMO_ACTUAL = "calculadora-notas-ramo-actual";
const TIEMPO_CONFIRMAR = 3000; // ms que dura el "¿seguro?" antes de volver atrás

// ---------- Estado ----------
// El almacén se elige al iniciar (con o sin cuenta). Mientras, uno vacío.
let almacen = { ramos: [] };
let ramoActualId = null;
// Última evaluación elegida en "Agregar nota", por ramo
const evaluacionElegida = new Map();

// ---------- Elementos fijos ----------
const $ = (id) => document.getElementById(id);
const vistaVacia = $("vistaVacia");
const vistaRamo = $("vistaRamo");
const campoNombreRamo = $("campoNombreRamo");
const filasEvaluaciones = $("filasEvaluaciones");
const tablaVacia = $("tablaVacia");
const filaTotal = $("filaTotal");
const formularioNota = $("formularioNota");
const selectEvaluacion = $("selectEvaluacion");
const campoNota = $("campoNota");
const errorNota = $("errorNota");
const botonExamen = $("botonExamen");
const panelExamen = $("panelExamen");
const examenActivo = $("examenActivo");
const dialogoRamos = $("dialogoRamos");
const listaRamos = $("listaRamos");
const moldeEvaluacion = $("moldeEvaluacion");
const moldeNota = $("moldeNota");
const moldeRamoLista = $("moldeRamoLista");

const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");


// =========================================================
// Utilidades
// =========================================================

function ramoActual() {
    return almacen.ramos.find((ramo) => ramo.id === ramoActualId) || null;
}

function textoNota(numero) {
    return formatearNota(numero);
}

// Botón que se usa en dos toques: el primero pide confirmación,
// el segundo ejecuta la acción. Vuelve atrás solo a los 3 segundos.
function confirmarEnDosToques(boton, etiquetaNormal, etiquetaConfirmar, accion) {
    let temporizador;
    boton.setAttribute("aria-label", etiquetaNormal);
    boton.addEventListener("click", (evento) => {
        evento.stopPropagation();
        if (boton.dataset.confirmar === "true") {
            clearTimeout(temporizador);
            // Se desarma antes de actuar: si la acción falla, el botón no queda pidiendo confirmación
            boton.dataset.confirmar = "false";
            boton.setAttribute("aria-label", etiquetaNormal);
            accion();
            return;
        }
        boton.dataset.confirmar = "true";
        boton.setAttribute("aria-label", etiquetaConfirmar);
        temporizador = setTimeout(() => {
            boton.dataset.confirmar = "false";
            boton.setAttribute("aria-label", etiquetaNormal);
        }, TIEMPO_CONFIRMAR);
    });
}

// Pequeño desenfoque cuando cambia un número grande (se nota que cambió)
function animarCambio(elemento) {
    if (document.body.classList.contains("sin-animacion") || !elemento.animate) return;
    const desde = movimientoReducido.matches
        ? { opacity: 0.4 }
        : { opacity: 0.4, filter: "blur(2px)", transform: "translateY(2px)" };
    const hasta = movimientoReducido.matches
        ? { opacity: 1 }
        : { opacity: 1, filter: "blur(0)", transform: "translateY(0)" };
    elemento.animate([desde, hasta], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
}

function ponerTexto(elemento, texto) {
    if (elemento.textContent === texto) return;
    const habiaTexto = elemento.textContent !== "" && elemento.textContent !== "—";
    elemento.textContent = texto;
    if (habiaTexto && elemento.classList.contains("cuadro-valor")) animarCambio(elemento);
}

// Escribe en un campo solo si el usuario no lo está editando
// (así no le movemos el cursor mientras escribe).
function ponerValor(campo, valor) {
    if (document.activeElement === campo) return;
    campo.value = valor;
}

// Avisa un error de guardado (lo usa el modo con cuenta)
function avisarError(error) {
    console.error(error);
    window.dispatchEvent(new CustomEvent("error-guardado", { detail: error }));
}

// Ejecuta una acción del almacén y avisa si falla
async function intentar(promesa) {
    try {
        return await promesa;
    } catch (error) {
        avisarError(error);
        return null;
    }
}


// =========================================================
// Dibujar
// =========================================================

export function dibujarTodo() {
    const hayRamos = almacen.ramos.length > 0;
    vistaVacia.hidden = hayRamos;
    vistaRamo.hidden = !hayRamos;
    if (!hayRamos) return;

    if (!ramoActual()) ramoActualId = almacen.ramos[0].id;
    const ramo = ramoActual();

    ponerValor(campoNombreRamo, ramo.nombre);
    dibujarFilas(ramo);
    dibujarExamen(ramo);
    actualizarCalculos(ramo);
}

function dibujarFilas(ramo) {
    filasEvaluaciones.replaceChildren(...ramo.evaluaciones.map((evaluacion) => crearFila(ramo, evaluacion)));
}

// Todo lo que cambia cuando cambia una nota o un %: cuadros, total, promedios y select.
function actualizarCalculos(ramo) {
    const r = calcularRamo(ramo);
    dibujarResultados(r);
    dibujarTotal(r);
    dibujarSelect(ramo);
    tablaVacia.hidden = ramo.evaluaciones.length > 0;

    for (const fila of filasEvaluaciones.children) {
        const evaluacion = ramo.evaluaciones.find((e) => e.id === fila.dataset.id);
        if (evaluacion) dibujarPromedioFila(fila, evaluacion);
    }
}

function dibujarCuadro(nombre, estado, valor, pie) {
    const cuadro = $("valor" + nombre).parentElement;
    cuadro.dataset.estado = estado;
    ponerTexto($("valor" + nombre), valor);
    $("pie" + nombre).textContent = pie;
}

function dibujarResultados(r) {
    // ---- Promedio ----
    if (r.etapa === "sin-datos") {
        dibujarCuadro("Promedio", "sin-datos", "—", "sin notas aún");
    } else if (r.etapa === "en-curso") {
        dibujarCuadro("Promedio", "ok", textoNota(r.promedioActual), r.porcentajeEvaluado + "% evaluado");
    } else if (r.notaFinal !== null) {
        dibujarCuadro("Promedio", "ok", textoNota(r.notaFinal), "nota final");
    } else {
        dibujarCuadro("Promedio", "ok", textoNota(r.presentacion), "presentación");
    }

    // ---- Aprobar ----
    const aprobar = r.aprobar;
    const terminado = r.etapa === "terminado";
    if (aprobar.estado === "sin-datos") {
        dibujarCuadro("Aprobar", "sin-datos", "—", "sin notas aún");
    } else if (aprobar.estado === "necesita") {
        dibujarCuadro("Aprobar", "necesita", textoNota(aprobar.nota), aprobar.donde === "examen" ? "en el examen" : "en lo pendiente");
    } else if (aprobar.estado === "logrado") {
        dibujarCuadro("Aprobar", "logrado", "✓", terminado && r.notaFinal !== null ? "aprobado" : "ya apruebas");
    } else if (aprobar.nota !== null) {
        dibujarCuadro("Aprobar", "imposible", textoNota(aprobar.nota), "no alcanza");
    } else {
        dibujarCuadro("Aprobar", "imposible", "✗", "reprobado");
    }

    // ---- Eximirte ----
    const eximirse = r.eximirse;
    const meta = textoNota(eximirse.meta);
    if (eximirse.estado === "sin-examen") {
        dibujarCuadro("Eximirse", "sin-examen", "—", "sin examen");
    } else if (eximirse.estado === "sin-datos") {
        dibujarCuadro("Eximirse", "sin-datos", "—", "con " + meta);
    } else if (eximirse.estado === "necesita") {
        dibujarCuadro("Eximirse", "necesita", textoNota(eximirse.nota), "para " + meta);
    } else if (eximirse.estado === "logrado") {
        dibujarCuadro("Eximirse", "logrado", "✓", terminado ? "eximido" : "ya te eximes");
    } else if (eximirse.nota !== null) {
        dibujarCuadro("Eximirse", "imposible", textoNota(eximirse.nota), "no alcanza");
    } else {
        dibujarCuadro("Eximirse", "imposible", "✗", "vas a examen");
    }

    $("textoResultados").textContent = textoBajoCuadros(r);
}

function textoBajoCuadros(r) {
    if (r.etapa === "sin-datos") {
        return r.sumaPonderaciones === 0
            ? "Agrega tus evaluaciones con su % y tus notas."
            : "Agrega tus notas para ver cuánto te falta.";
    }
    if (r.etapa === "en-curso") {
        const colores = r.examen.activo ? "Lo de verde y amarillo es" : "Lo verde es";
        return colores + " lo que necesitas en el " + r.porcentajePendiente + "% pendiente.";
    }
    if (r.aprobar.donde === "examen") {
        return "Todo evaluado. Lo verde es lo que necesitas en el examen (vale " + r.examen.ponderacion + "%).";
    }
    if (r.examen.activo && r.examen.nota !== null && r.eximirse.estado === "imposible") {
        return "Presentación " + textoNota(r.presentacion) + " · examen " + textoNota(r.examen.nota) + ".";
    }
    return "Todo evaluado.";
}

function dibujarTotal(r) {
    const suma = r.sumaPonderaciones;
    filaTotal.dataset.estado = r.sumaCorrecta ? "ok" : "mal";
    $("totalPonderacion").textContent = suma + "%";
    $("totalAviso").textContent = suma < 100 ? "faltan " + (100 - suma) + "%" : suma > 100 ? "sobran " + (suma - 100) + "%" : "";
    $("totalPromedio").textContent = r.promedioActual === null ? "" : textoNota(r.promedioActual);
}

function dibujarSelect(ramo) {
    const anterior = selectEvaluacion.value || evaluacionElegida.get(ramo.id);
    const opciones = ramo.evaluaciones.map((evaluacion) => {
        const opcion = document.createElement("option");
        opcion.value = evaluacion.id;
        opcion.textContent = evaluacion.nombre.trim() || "Sin nombre";
        return opcion;
    });
    if (opciones.length === 0) {
        const opcion = document.createElement("option");
        opcion.value = "";
        opcion.textContent = "Sin evaluaciones";
        opciones.push(opcion);
    }
    selectEvaluacion.replaceChildren(...opciones);
    selectEvaluacion.disabled = ramo.evaluaciones.length === 0;

    // Mantener lo elegido; si no hay nada elegido, la primera evaluación pendiente.
    const existe = ramo.evaluaciones.some((e) => e.id === anterior);
    const pendiente = ramo.evaluaciones.find((e) => e.notas.length === 0);
    selectEvaluacion.value = existe ? anterior : (pendiente || ramo.evaluaciones[0] || { id: "" }).id;
}

function dibujarExamen(ramo) {
    const examen = ramo.examen;
    examenActivo.checked = Boolean(examen.activo);
    ponerValor($("examenEximicion"), textoCampoNota(examen.eximicion));
    ponerValor($("examenPonderacion"), leerNumero(examen.ponderacion) === null ? "" : String(leerNumero(examen.ponderacion)));
    ponerValor($("examenNota"), textoCampoNota(examen.nota));
    actualizarBotonExamen(ramo);
}

// Nota para mostrar en un campo, con coma como se escribe en Chile: 5 -> "5,0"
function textoCampoNota(valor) {
    const numero = leerNumero(valor);
    return numero === null ? "" : formatearNota(numero).replace(".", ",");
}

function actualizarBotonExamen(ramo) {
    const ponderacion = leerNumero(ramo.examen.ponderacion);
    // Si el examen está activo pero sin %, se marca para completarlo a mano (se calcula con 30% mientras)
    const falta = ramo.examen.activo && ponderacion === null;
    botonExamen.dataset.falta = falta ? "true" : "false";
    botonExamen.textContent = !ramo.examen.activo ? "Examen · no" : falta ? "Examen · falta %" : "Examen · " + ponderacion + "%";
}


// =========================================================
// Filas de la tabla
// =========================================================

function crearFila(ramo, evaluacion) {
    const fila = moldeEvaluacion.content.firstElementChild.cloneNode(true);
    fila.dataset.id = evaluacion.id;

    const campoNombre = fila.querySelector(".evaluacion-nombre");
    const campoPonderacion = fila.querySelector(".evaluacion-ponderacion");
    campoNombre.value = evaluacion.nombre;
    campoPonderacion.value = evaluacion.ponderacion ? String(evaluacion.ponderacion) : "";

    campoNombre.addEventListener("input", () => {
        intentar(almacen.editarEvaluacion(evaluacion.id, { nombre: campoNombre.value }));
        dibujarSelect(ramo);
    });

    campoPonderacion.addEventListener("input", () => {
        const texto = campoPonderacion.value.trim();
        const numero = leerPonderacion(texto);
        const valido = texto === "" || numero !== null;
        campoPonderacion.setAttribute("aria-invalid", valido ? "false" : "true");
        if (!valido) return; // no guardamos algo inválido
        intentar(almacen.editarEvaluacion(evaluacion.id, { ponderacion: numero ?? 0 }));
        actualizarCalculos(ramo);
    });

    confirmarEnDosToques(
        fila.querySelector(".evaluacion-eliminar"),
        "Eliminar evaluación",
        "Confirmar: eliminar evaluación y sus notas",
        async () => {
            const resultado = await intentar(almacen.eliminarEvaluacion(evaluacion.id));
            if (resultado === null) return; // si el servidor falla, no ocultamos una fila que sigue guardada
            fila.remove();
            actualizarCalculos(ramo);
        },
    );

    dibujarNotasFila(fila, ramo, evaluacion);
    return fila;
}

function dibujarNotasFila(fila, ramo, evaluacion, idNueva = null) {
    const lista = fila.querySelector(".notas-lista");
    lista.replaceChildren(...evaluacion.notas.map((nota) => crearChipNota(ramo, evaluacion, nota, nota.id === idNueva)));
    dibujarPromedioFila(fila, evaluacion);
}

function dibujarPromedioFila(fila, evaluacion) {
    const prom = promedioEvaluacion(evaluacion);
    const celda = fila.querySelector(".evaluacion-promedio");
    fila.dataset.pendiente = prom === null ? "true" : "false";
    celda.textContent = prom === null ? "—" : textoNota(redondear(prom));
    celda.dataset.roja = prom !== null && redondear(prom) < NOTA_APROBACION ? "true" : "false";
}

function crearChipNota(ramo, evaluacion, nota, esNueva) {
    const chip = moldeNota.content.firstElementChild.cloneNode(true);
    chip.textContent = textoNota(nota.valor);
    chip.dataset.roja = nota.valor < NOTA_APROBACION ? "true" : "false";
    if (nota.etiqueta) chip.title = nota.etiqueta;
    if (esNueva) chip.classList.add("nota-nueva");

    const nombre = textoNota(nota.valor) + (nota.etiqueta ? " (" + nota.etiqueta + ")" : "");
    confirmarEnDosToques(chip, "Nota " + nombre + ". Toca para borrar", "Confirmar: borrar nota " + nombre, async () => {
        if ((await intentar(almacen.eliminarNota(nota.id))) === null) return; // falló: la nota sigue guardada
        const fila = chip.closest(".fila-evaluacion");
        dibujarNotasFila(fila, ramo, evaluacion);
        actualizarCalculos(ramo);
    });
    return chip;
}


// =========================================================
// Eventos de la vista del ramo
// =========================================================

campoNombreRamo.addEventListener("input", () => {
    intentar(almacen.editarRamo(ramoActualId, { nombre: campoNombreRamo.value }));
});

$("botonAgregarEvaluacion").addEventListener("click", async () => {
    const ramo = ramoActual();
    const evaluacion = await intentar(almacen.crearEvaluacion(ramo.id, { nombre: "", ponderacion: 0 }));
    if (!evaluacion) return;
    const fila = crearFila(ramo, evaluacion);
    fila.classList.add("entrando");
    filasEvaluaciones.append(fila);
    actualizarCalculos(ramo);
    fila.querySelector(".evaluacion-nombre").focus();
});

// ---- Formulario único "Agregar nota" ----
function mostrarErrorNota(texto) {
    errorNota.textContent = texto;
    errorNota.hidden = false;
    campoNota.setAttribute("aria-invalid", "true");
}

function limpiarErrorNota() {
    errorNota.hidden = true;
    campoNota.setAttribute("aria-invalid", "false");
}

formularioNota.addEventListener("submit", async (evento) => {
    evento.preventDefault(); // evita que la página se recargue
    const ramo = ramoActual();
    const evaluacion = ramo.evaluaciones.find((e) => e.id === selectEvaluacion.value);
    if (!evaluacion) {
        mostrarErrorNota("Primero agrega una evaluación.");
        return;
    }
    const valor = leerNota(campoNota.value);
    if (valor === null) {
        mostrarErrorNota("Escribe una nota entre 1,0 y 7,0.");
        campoNota.focus();
        return;
    }

    const nota = await intentar(almacen.crearNota(evaluacion.id, { valor }));
    if (!nota) return;
    evaluacionElegida.set(ramo.id, evaluacion.id);
    const fila = filasEvaluaciones.querySelector('[data-id="' + CSS.escape(evaluacion.id) + '"]');
    if (fila) dibujarNotasFila(fila, ramo, evaluacion, nota.id);
    actualizarCalculos(ramo);
    campoNota.value = "";
    campoNota.focus(); // listo para la siguiente nota
});

campoNota.addEventListener("input", limpiarErrorNota);
selectEvaluacion.addEventListener("change", () => {
    evaluacionElegida.set(ramoActualId, selectEvaluacion.value);
    limpiarErrorNota();
});

// ---- Examen ----
botonExamen.addEventListener("click", () => {
    const abrir = panelExamen.hidden;
    panelExamen.hidden = !abrir;
    botonExamen.setAttribute("aria-expanded", String(abrir));
    if (abrir) {
        panelExamen.scrollIntoView({ behavior: movimientoReducido.matches ? "auto" : "smooth", block: "nearest" });
    }
});

examenActivo.addEventListener("change", async () => {
    const ramo = ramoActual();
    const cambios = { activo: examenActivo.checked };
    // Al activarlo por primera vez, dejamos los valores típicos escritos.
    if (examenActivo.checked) {
        if (leerNumero(ramo.examen.eximicion) === null) cambios.eximicion = 5.0;
        if (leerNumero(ramo.examen.ponderacion) === null) cambios.ponderacion = 30;
    }
    await intentar(almacen.editarRamo(ramo.id, { examen: cambios }));
    dibujarExamen(ramo);
    actualizarCalculos(ramo);
});

// Los tres campos del examen se manejan igual
const camposExamen = [
    { campo: $("examenEximicion"), propiedad: "eximicion", leer: leerNota },
    { campo: $("examenPonderacion"), propiedad: "ponderacion", leer: (texto) => {
        const numero = leerPonderacion(texto);
        return numero !== null && numero > 0 && numero < 100 ? numero : null;
    } },
    { campo: $("examenNota"), propiedad: "nota", leer: leerNota },
];

for (const { campo, propiedad, leer } of camposExamen) {
    campo.addEventListener("input", () => {
        const ramo = ramoActual();
        const texto = campo.value.trim();
        const numero = texto === "" ? null : leer(texto);
        const valido = texto === "" || numero !== null;
        campo.setAttribute("aria-invalid", valido ? "false" : "true");
        if (!valido) return;
        intentar(almacen.editarRamo(ramo.id, { examen: { [propiedad]: numero ?? "" } }));
        actualizarBotonExamen(ramo);
        actualizarCalculos(ramo);
    });
}


// =========================================================
// Ramos: cambiar, crear, eliminar
// =========================================================

export function elegirRamo(id) {
    ramoActualId = id;
    localStorage.setItem(CLAVE_RAMO_ACTUAL, id);
    panelExamen.hidden = true;
    botonExamen.setAttribute("aria-expanded", "false");
    limpiarErrorNota();
    campoNota.value = "";
    selectEvaluacion.value = "";
    campoNombreRamo.value = ramoActual()?.nombre ?? "";
    dibujarTodo();
}

function dibujarListaRamos() {
    const items = almacen.ramos.map((ramo) => {
        const item = moldeRamoLista.content.firstElementChild.cloneNode(true);
        const r = calcularRamo(ramo);
        const nota = r.notaFinal ?? r.promedioActual;
        item.dataset.actual = ramo.id === ramoActualId ? "true" : "false";
        item.querySelector(".item-ramo-nombre").textContent = ramo.nombre.trim() || "Sin nombre";
        item.querySelector(".item-ramo-promedio").textContent = nota === null ? "—" : textoNota(nota);
        item.querySelector(".item-ramo-abrir").addEventListener("click", () => {
            elegirRamo(ramo.id);
            dialogoRamos.close();
        });
        confirmarEnDosToques(
            item.querySelector(".item-ramo-eliminar"),
            "Eliminar " + (ramo.nombre.trim() || "ramo sin nombre"),
            "Confirmar: eliminar " + (ramo.nombre.trim() || "ramo sin nombre") + " con todas sus notas",
            async () => {
                if ((await intentar(almacen.eliminarRamo(ramo.id))) === null) return; // falló: el ramo sigue guardado
                if (ramo.id === ramoActualId) ramoActualId = null;
                dibujarListaRamos();
                dibujarTodo();
                if (almacen.ramos.length === 0) dialogoRamos.close();
            },
        );
        return item;
    });
    listaRamos.replaceChildren(...items);
}

async function crearRamoNuevo(datos = {}) {
    const ramo = await intentar(almacen.crearRamo({ nombre: "", evaluaciones: [], examen: examenVacio(), ...datos }));
    if (!ramo) return null;
    elegirRamo(ramo.id);
    return ramo;
}

$("botonCambiarRamo").addEventListener("click", () => {
    dibujarListaRamos();
    dialogoRamos.showModal();
});

$("botonNuevoRamo").addEventListener("click", async () => {
    dialogoRamos.close();
    if (await crearRamoNuevo()) campoNombreRamo.focus();
});

$("botonPrimerRamo").addEventListener("click", async () => {
    if (await crearRamoNuevo()) campoNombreRamo.focus();
});

// Ejemplo: el caso de prueba del proyecto, marcado como "ejemplo"
$("botonEjemplo").addEventListener("click", () => {
    crearRamoNuevo({
        nombre: "Cálculo I (ejemplo)",
        evaluaciones: [
            { nombre: "Laboratorios", ponderacion: 30, notas: [{ valor: 5.5 }, { valor: 6.0 }] },
            { nombre: "Entrega final", ponderacion: 20, notas: [] },
            { nombre: "Pruebas", ponderacion: 50, notas: [{ valor: 3.8 }] },
        ],
        examen: { activo: true, eximicion: 5.0, ponderacion: 30, nota: "" },
    });
});

// Cerrar diálogos con su botón o tocando fuera
for (const dialogo of document.querySelectorAll("dialog")) {
    dialogo.addEventListener("click", (evento) => {
        if (evento.target === dialogo || evento.target.closest("[data-cerrar]")) dialogo.close();
    });
}


// =========================================================
// Inicio
// =========================================================

// Cambia el almacén (lo usa el modo con cuenta) y vuelve a dibujar
export async function usarAlmacen(nuevoAlmacen) {
    await nuevoAlmacen.cargar(); // si falla, seguimos con el almacén anterior
    almacen = nuevoAlmacen;
    for (const dialogo of [dialogoRamos]) if (dialogo.open) dialogo.close();
    panelExamen.hidden = true;
    botonExamen.setAttribute("aria-expanded", "false");
    const guardado = localStorage.getItem(CLAVE_RAMO_ACTUAL);
    ramoActualId = almacen.ramos.some((r) => r.id === guardado) ? guardado : almacen.ramos[0]?.id ?? null;
    selectEvaluacion.value = "";
    campoNombreRamo.value = "";
    dibujarTodo();
}

export function almacenActual() {
    return almacen;
}

// Aviso flotante abajo (se va solo)
let temporizadorAviso;
export function mostrarAviso(texto, esError = false) {
    const aviso = $("aviso");
    aviso.textContent = texto;
    aviso.dataset.tipo = esError ? "error" : "ok";
    aviso.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => (aviso.hidden = true), esError ? 6000 : 3500);
}

async function iniciar() {
    iniciarPwa({ mostrarAviso });
    await iniciarCuenta({ usarAlmacen, almacenActual, mostrarAviso });
    // Esperamos dos cuadros antes de activar las animaciones,
    // así lo que ya estaba guardado no "aparece" con animación al cargar.
    requestAnimationFrame(() => {
        requestAnimationFrame(() => document.body.classList.remove("sin-animacion"));
    });
}

iniciar();
