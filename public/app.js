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
    leerExamen,
    formatearNota,
    redondear,
    promedioEvaluacion,
    NOTA_APROBACION,
} from "./calculos.js";
import { Almacen } from "./almacen.js";
import { iniciarPwa } from "./pwa.js";

// ---------- Estado ----------
const almacen = new Almacen(() => {
    // El navegador no deja usar sessionStorage: los datos quedan solo en memoria
    document.getElementById("textoDatos").textContent = "Tus datos se borran al cerrar o recargar";
});
let ramoActualId = almacen.leerRamoActual();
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

// Botón que se usa en dos toques: el primero pide confirmación, el segundo ejecuta la acción.
// Queda esperando sin límite de tiempo (con teclado o lector de pantalla 3 segundos no alcanzan)
// y se cancela al tocar otra parte, cambiar el foco o apretar Escape.
let cancelarConfirmacion = null;

function confirmarEnDosToques(boton, etiquetaNormal, etiquetaConfirmar, accion) {
    const armar = (armado) => {
        boton.dataset.confirmar = String(armado);
        boton.setAttribute("aria-label", armado ? etiquetaConfirmar : etiquetaNormal);
        cancelarConfirmacion = armado ? () => armar(false) : null;
    };
    boton.setAttribute("aria-label", etiquetaNormal);
    boton.addEventListener("click", () => {
        if (boton.dataset.confirmar === "true") {
            armar(false);
            ocultarAviso();
            accion();
            return;
        }
        cancelarConfirmacion?.();
        armar(true);
        // Dentro de un diálogo el aviso queda tapado; ahí el propio botón dice "¿Borrar?"
        if (!boton.closest("dialog")) mostrarAviso("Toca de nuevo para borrar.");
    });
    boton.addEventListener("blur", () => {
        if (boton.dataset.confirmar === "true") armar(false);
    });
}

document.addEventListener("pointerdown", (evento) => {
    if (!evento.target.closest?.('[data-confirmar="true"]')) cancelarConfirmacion?.();
});
document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape") cancelarConfirmacion?.();
});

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


// =========================================================
// Dibujar
// =========================================================

function dibujarTodo() {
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
    mostrarErrorGrupo($("errorPonderacion"), camposPonderacion());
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
    // Si los % no suman 100, falta o sobra algo: ningún resultado es definitivo
    const pie = (texto) => (r.sumaCorrecta ? texto : "por ahora");

    // ---- Promedio ----
    if (r.etapa === "sin-datos") {
        dibujarCuadro("Promedio", "sin-datos", "—", "sin notas aún");
    } else if (r.etapa === "en-curso") {
        dibujarCuadro("Promedio", "ok", textoNota(r.promedioActual), r.porcentajeEvaluado + "% evaluado");
    } else if (r.notaFinal !== null) {
        dibujarCuadro("Promedio", "ok", textoNota(r.notaFinal), r.sumaCorrecta ? "nota final" : "provisional");
    } else {
        dibujarCuadro("Promedio", "ok", textoNota(r.presentacion), r.sumaCorrecta ? "presentación" : "provisional");
    }

    // ---- Aprobar ----
    const aprobar = r.aprobar;
    const terminado = r.etapa === "terminado";
    if (aprobar.estado === "sin-datos") {
        dibujarCuadro("Aprobar", "sin-datos", "—", "sin notas aún");
    } else if (aprobar.estado === "necesita") {
        dibujarCuadro("Aprobar", "necesita", textoNota(aprobar.nota), aprobar.donde === "examen" ? "en el examen" : "en lo pendiente");
    } else if (aprobar.estado === "logrado") {
        dibujarCuadro("Aprobar", "logrado", "✓", pie(terminado && r.notaFinal !== null ? "aprobado" : "ya apruebas"));
    } else if (aprobar.nota !== null) {
        dibujarCuadro("Aprobar", "imposible", textoNota(aprobar.nota), pie("no alcanza"));
    } else {
        dibujarCuadro("Aprobar", "imposible", "✗", pie("reprobado"));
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
        dibujarCuadro("Eximirse", "logrado", "✓", pie(terminado ? "eximido" : "ya te eximes"));
    } else if (eximirse.nota !== null) {
        dibujarCuadro("Eximirse", "imposible", textoNota(eximirse.nota), pie("no alcanza"));
    } else {
        dibujarCuadro("Eximirse", "imposible", "✗", pie("vas a examen"));
    }

    $("textoResultados").textContent = textoBajoCuadros(r);
}

function textoBajoCuadros(r) {
    if (r.etapa === "sin-datos") {
        return r.sumaPonderaciones === 0
            ? "Agrega tus evaluaciones con su % y tus notas."
            : "Agrega tus notas para ver cuánto te falta.";
    }
    if (!r.sumaCorrecta) {
        const diferencia = 100 - r.sumaPonderaciones;
        return "Resultado provisional: " + (diferencia > 0 ? "falta agregar un " + diferencia : "sobra un " + -diferencia) + "% en la tabla.";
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
    for (const { campo } of camposExamen) {
        if (document.activeElement !== campo) marcarCampo(campo, "", $("errorExamen"), camposExamen.map((c) => c.campo));
    }
    actualizarBotonExamen(ramo);
}

// Nota para mostrar en un campo, con coma como se escribe en Chile: 5 -> "5,0"
function textoCampoNota(valor) {
    const numero = leerNumero(valor);
    return numero === null ? "" : formatearNota(numero).replace(".", ",");
}

function actualizarBotonExamen(ramo) {
    const examen = leerExamen(ramo.examen);
    botonExamen.textContent = examen.activo ? "Examen · " + examen.ponderacion + "%" : "Examen · no";

    // Con un campo vacío se calcula con el valor típico: hay que decirlo
    const usados = [];
    if (leerNumero(ramo.examen.eximicion) === null) usados.push(textoCampoNota(examen.eximicion) + " para eximirte");
    if (leerNumero(ramo.examen.ponderacion) === null) usados.push(examen.ponderacion + "% de examen");
    $("ayudaExamen").textContent = "Como está vacío, se usa " + usados.join(" y ") + ".";
    $("ayudaExamen").hidden = !examen.activo || usados.length === 0;
}

// Marca un campo como válido o inválido. Si no sirve, explica por qué y qué valor se sigue usando.
// "grupo" son los campos que comparten el mismo texto de error.
function marcarCampo(campo, error, textoError, grupo) {
    campo.setAttribute("aria-invalid", error ? "true" : "false");
    campo.dataset.error = error;
    if (error) campo.setAttribute("aria-describedby", textoError.id);
    else campo.removeAttribute("aria-describedby");
    mostrarErrorGrupo(textoError, grupo);
}

function mostrarErrorGrupo(textoError, grupo) {
    const conError = [...grupo].find((campo) => campo.dataset.error);
    const texto = conError ? conError.dataset.error : "";
    if (textoError.textContent !== texto) textoError.textContent = texto;
    textoError.hidden = !texto;
}

function camposPonderacion() {
    return filasEvaluaciones.querySelectorAll(".evaluacion-ponderacion");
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
    campoPonderacion.value = String(evaluacion.ponderacion);

    campoNombre.addEventListener("input", () => {
        almacen.editarEvaluacion(evaluacion.id, { nombre: campoNombre.value });
        dibujarSelect(ramo);
    });

    campoPonderacion.addEventListener("input", () => {
        const texto = campoPonderacion.value.trim();
        const numero = leerPonderacion(texto);
        const valido = texto === "" || numero !== null;
        const usado = evaluacion.ponderacion === "" ? "" : " Se sigue usando " + evaluacion.ponderacion + "%.";
        marcarCampo(campoPonderacion, valido ? "" : "El % va de 0 a 100, sin decimales." + usado, $("errorPonderacion"), camposPonderacion());
        if (!valido) return; // no guardamos algo inválido
        almacen.editarEvaluacion(evaluacion.id, { ponderacion: numero ?? "" });
        actualizarCalculos(ramo);
    });

    confirmarEnDosToques(
        fila.querySelector(".evaluacion-eliminar"),
        "Eliminar evaluación",
        "Confirmar: eliminar evaluación y sus notas",
        () => {
            almacen.eliminarEvaluacion(evaluacion.id);
            fila.remove();
            mostrarErrorGrupo($("errorPonderacion"), camposPonderacion());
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
    if (esNueva) chip.classList.add("nota-nueva");

    const nombre = textoNota(nota.valor);
    confirmarEnDosToques(chip, "Nota " + nombre + ". Toca para borrar", "Confirmar: borrar nota " + nombre, () => {
        almacen.eliminarNota(evaluacion.id, nota.id);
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
    almacen.editarRamo(ramoActualId, { nombre: campoNombreRamo.value });
});

$("botonAgregarEvaluacion").addEventListener("click", () => {
    const ramo = ramoActual();
    const evaluacion = almacen.crearEvaluacion(ramo.id);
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

formularioNota.addEventListener("submit", (evento) => {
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

    const nota = almacen.crearNota(evaluacion.id, valor);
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

examenActivo.addEventListener("change", () => {
    const ramo = ramoActual();
    const cambios = { activo: examenActivo.checked };
    // Al activarlo por primera vez, dejamos los valores típicos escritos.
    if (examenActivo.checked) {
        if (leerNumero(ramo.examen.eximicion) === null) cambios.eximicion = 5.0;
        if (leerNumero(ramo.examen.ponderacion) === null) cambios.ponderacion = 30;
    }
    almacen.editarRamo(ramo.id, { examen: cambios });
    dibujarExamen(ramo);
    actualizarCalculos(ramo);
});

// Los tres campos del examen se manejan igual
const camposExamen = [
    { campo: $("examenEximicion"), propiedad: "eximicion", leer: leerNota, rango: "La nota para eximirte va de 1,0 a 7,0." },
    { campo: $("examenPonderacion"), propiedad: "ponderacion", leer: (texto) => {
        const numero = leerPonderacion(texto);
        return numero !== null && numero > 0 && numero < 100 ? numero : null;
    }, rango: "El % del examen va de 1 a 99, sin decimales." },
    { campo: $("examenNota"), propiedad: "nota", leer: leerNota, rango: "La nota del examen va de 1,0 a 7,0." },
];

for (const { campo, propiedad, leer, rango } of camposExamen) {
    campo.addEventListener("input", () => {
        const ramo = ramoActual();
        const texto = campo.value.trim();
        const numero = texto === "" ? null : leer(texto);
        const valido = texto === "" || numero !== null;
        const anterior = leerExamen(ramo.examen)[propiedad];
        const usado = anterior === null ? "" : " Se sigue usando " + (propiedad === "ponderacion" ? anterior + "%" : textoCampoNota(anterior)) + ".";
        marcarCampo(campo, valido ? "" : rango + usado, $("errorExamen"), camposExamen.map((c) => c.campo));
        if (!valido) return;
        almacen.editarRamo(ramo.id, { examen: { [propiedad]: numero ?? "" } });
        actualizarBotonExamen(ramo);
        actualizarCalculos(ramo);
    });
}


// =========================================================
// Ramos: cambiar, crear, eliminar
// =========================================================

function elegirRamo(id) {
    ramoActualId = id;
    almacen.recordarRamoActual(id);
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
            () => {
                almacen.eliminarRamo(ramo.id);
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

function crearRamoNuevo(datos) {
    elegirRamo(almacen.crearRamo(datos).id);
}

$("botonCambiarRamo").addEventListener("click", () => {
    dibujarListaRamos();
    dialogoRamos.showModal();
});

$("botonNuevoRamo").addEventListener("click", () => {
    dialogoRamos.close();
    crearRamoNuevo();
    campoNombreRamo.focus();
});

$("botonPrimerRamo").addEventListener("click", () => {
    crearRamoNuevo();
    campoNombreRamo.focus();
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

// Aviso flotante abajo (se va solo)
let temporizadorAviso;
function mostrarAviso(texto) {
    const aviso = $("aviso");
    aviso.textContent = texto;
    aviso.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(ocultarAviso, 5000);
}

function ocultarAviso() {
    $("aviso").hidden = true;
}

iniciarPwa({ mostrarAviso });
dibujarTodo();
// Esperamos dos cuadros antes de activar las animaciones,
// así lo que ya estaba escrito no "aparece" con animación al recargar.
requestAnimationFrame(() => {
    requestAnimationFrame(() => document.body.classList.remove("sin-animacion"));
});
