// =========================================================
// Calculadora de notas · lógica
// Escala chilena: 1.0 a 7.0, se aprueba con 4.0
// =========================================================

// ---------- Constantes ----------
const NOTA_MINIMA = 1.0;
const NOTA_MAXIMA = 7.0;
const NOTA_APROBACION = 4.0;
const EXIMICION_POR_DEFECTO = 5.0;
const EXAMEN_POR_DEFECTO = 30; // porcentaje
const CLAVE_GUARDADO = "calculadora-notas-v1";

// ---------- Datos ----------
// "ramos" es un arreglo de objetos. Cada ramo se ve así:
// {
//   id: "r-abc",
//   nombre: "Cálculo I",
//   evaluaciones: [
//     { id: "e-xyz", nombre: "Laboratorios", ponderacion: 30, notas: [ { id: "n-1", valor: 5.5 } ] }
//   ],
//   examen: { activo: false, eximicion: "", ponderacion: "", nota: "" }
// }
// En C++ sería algo como un std::vector<Ramo>, donde Ramo es un struct.
let ramos = cargarRamos();

// ---------- Elementos fijos de la página ----------
const listaRamos = document.getElementById("listaRamos");
const estadoVacio = document.getElementById("estadoVacio");
const botonAgregarRamo = document.getElementById("botonAgregarRamo");
const moldeRamo = document.getElementById("moldeRamo");
const moldeEvaluacion = document.getElementById("moldeEvaluacion");
const moldeNota = document.getElementById("moldeNota");

const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");


// =========================================================
// Utilidades
// =========================================================

// Crea un identificador único, por ejemplo "r-lq2k9x3a"
function crearId(prefijo) {
    return prefijo + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Convierte el texto de un campo en número. Acepta "5,5" y "5.5".
// Devuelve null si el texto está vacío o no es un número.
function leerNumero(texto) {
    const limpio = String(texto).trim().replace(",", ".");
    if (limpio === "") return null;
    const numero = Number(limpio);
    return Number.isFinite(numero) ? numero : null;
}

function esNotaValida(numero) {
    return numero !== null && numero >= NOTA_MINIMA && numero <= NOTA_MAXIMA;
}

// Redondea a un decimal (4.45 -> 4.5)
function redondear(numero) {
    return Math.round((numero + Number.EPSILON) * 10) / 10;
}

// Redondea hacia arriba a un decimal (4.41 -> 4.5).
// Lo usamos para la "nota necesaria": mejor pedir un poco más que quedarse corto.
function redondearArriba(numero) {
    return Math.ceil(numero * 10 - 1e-9) / 10;
}

// Muestra una nota siempre con un decimal: 5 -> "5.0"
function formatearNota(numero) {
    return numero.toFixed(1);
}

function promedio(lista) {
    if (lista.length === 0) return null;
    let suma = 0;
    for (const valor of lista) suma += valor;
    return suma / lista.length;
}


// =========================================================
// Guardar y cargar (localStorage)
// =========================================================

function guardarRamos() {
    localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(ramos));
}

function cargarRamos() {
    try {
        const texto = localStorage.getItem(CLAVE_GUARDADO);
        return texto ? JSON.parse(texto) : [];
    } catch {
        return []; // si el guardado está dañado, partimos de cero
    }
}


// =========================================================
// Cálculos
// =========================================================

// Recibe un ramo y devuelve todo lo que hay que mostrar en su tarjeta.
function calcularRamo(ramo) {
    let sumaPonderaciones = 0; // suma de todos los %
    let ponderacionConNotas = 0; // % de las evaluaciones que ya tienen notas
    let acumulado = 0; // suma de (promedio * %)

    for (const evaluacion of ramo.evaluaciones) {
        const peso = evaluacion.ponderacion || 0;
        sumaPonderaciones += peso;

        const promedioEvaluacion = promedio(evaluacion.notas.map((nota) => nota.valor));
        if (promedioEvaluacion !== null) {
            ponderacionConNotas += peso;
            acumulado += promedioEvaluacion * peso;
        }
    }

    const resultado = {
        sumaPonderaciones,
        ponderacionConNotas,
        tipo: "vacio",
        etiqueta: "",
        valor: "",
        detalle: "",
    };

    // Caso 1: todavía no hay nada que calcular
    if (ramo.evaluaciones.length === 0) {
        resultado.etiqueta = "Sin evaluaciones";
        resultado.valor = "–";
        resultado.detalle = "Agrega una evaluación para empezar.";
        return resultado;
    }
    if (sumaPonderaciones === 0) {
        resultado.etiqueta = "Faltan los porcentajes";
        resultado.valor = "–";
        resultado.detalle = "Escribe cuánto vale cada evaluación.";
        return resultado;
    }
    if (ponderacionConNotas === 0) {
        resultado.etiqueta = "Sin notas todavía";
        resultado.valor = "–";
        resultado.detalle = "Agrega tu primera nota en una evaluación.";
        return resultado;
    }

    // Datos del examen (si el ramo lo tiene)
    const examen = ramo.examen;
    const usaExamen = examen.activo;
    const notaEximicion = leerNumero(examen.eximicion) ?? EXIMICION_POR_DEFECTO;
    const pesoExamen = (leerNumero(examen.ponderacion) ?? EXAMEN_POR_DEFECTO) / 100;
    const notaExamen = leerNumero(examen.nota);

    // Usamos la suma real de porcentajes como base (por si aún no llega a 100)
    const promedioActual = acumulado / ponderacionConNotas;
    const ponderacionPendiente = sumaPonderaciones - ponderacionConNotas;

    // Caso 2: quedan evaluaciones sin notas
    if (ponderacionPendiente > 0) {
        const meta = usaExamen ? notaEximicion : NOTA_APROBACION;
        // Despejamos x en: (acumulado + x * pendiente) / suma = meta
        const necesaria = (meta * sumaPonderaciones - acumulado) / ponderacionPendiente;
        const porcentajePendiente = Math.round((ponderacionPendiente / sumaPonderaciones) * 100);
        const textoPromedio = "promedio actual " + formatearNota(redondear(promedioActual));

        if (necesaria <= NOTA_MINIMA) {
            resultado.tipo = usaExamen ? "eximido" : "aprobado";
            resultado.etiqueta = usaExamen ? "Ya te eximes" : "Ya apruebas";
            resultado.valor = formatearNota(redondear(promedioActual));
            resultado.detalle = "Con cualquier nota en el " + porcentajePendiente + "% que falta.";
        } else if (necesaria > NOTA_MAXIMA) {
            resultado.tipo = usaExamen ? "falta" : "reprobado";
            resultado.etiqueta = usaExamen ? "No alcanzas a eximirte" : "Ya no alcanza";
            resultado.valor = formatearNota(redondear(promedioActual));
            resultado.detalle = usaExamen
                ? "Te tocará dar examen. " + capitalizar(textoPromedio) + "."
                : "Necesitarías " + formatearNota(redondearArriba(necesaria)) + " en lo que falta.";
        } else {
            resultado.tipo = "falta";
            resultado.etiqueta = usaExamen ? "Para eximirte necesitas" : "Necesitas";
            resultado.valor = formatearNota(redondearArriba(necesaria));
            resultado.detalle = "En el " + porcentajePendiente + "% que falta · " + textoPromedio;
        }
        return resultado;
    }

    // Caso 3: todas las evaluaciones tienen notas
    const presentacion = redondear(acumulado / sumaPonderaciones);

    if (!usaExamen) {
        const aprobado = presentacion >= NOTA_APROBACION;
        resultado.tipo = aprobado ? "aprobado" : "reprobado";
        resultado.etiqueta = "Nota final";
        resultado.valor = formatearNota(presentacion);
        resultado.detalle = aprobado ? "Aprobaste el ramo." : "No alcanzaste el 4.0.";
        return resultado;
    }

    if (presentacion >= notaEximicion) {
        resultado.tipo = "eximido";
        resultado.etiqueta = "Te eximiste";
        resultado.valor = formatearNota(presentacion);
        resultado.detalle = "Tu nota de presentación es tu nota final.";
        return resultado;
    }

    // Con examen: final = presentación * (1 - pesoExamen) + examen * pesoExamen
    if (esNotaValida(notaExamen)) {
        const final = redondear(presentacion * (1 - pesoExamen) + notaExamen * pesoExamen);
        const aprobado = final >= NOTA_APROBACION;
        resultado.tipo = aprobado ? "aprobado" : "reprobado";
        resultado.etiqueta = "Nota final";
        resultado.valor = formatearNota(final);
        resultado.detalle = "Presentación " + formatearNota(presentacion) + " · examen " + formatearNota(notaExamen);
        return resultado;
    }

    const necesariaExamen = (NOTA_APROBACION - presentacion * (1 - pesoExamen)) / pesoExamen;
    const textoPresentacion = "Presentación " + formatearNota(presentacion) + " · el examen vale " + Math.round(pesoExamen * 100) + "%";

    if (necesariaExamen <= NOTA_MINIMA) {
        resultado.tipo = "aprobado";
        resultado.etiqueta = "Apruebas con cualquier nota en el examen";
        resultado.valor = formatearNota(presentacion);
        resultado.detalle = textoPresentacion;
    } else if (necesariaExamen > NOTA_MAXIMA) {
        resultado.tipo = "reprobado";
        resultado.etiqueta = "No alcanza con el examen";
        resultado.valor = formatearNota(presentacion);
        resultado.detalle = textoPresentacion;
    } else {
        resultado.tipo = "falta";
        resultado.etiqueta = "En el examen necesitas";
        resultado.valor = formatearNota(redondearArriba(necesariaExamen));
        resultado.detalle = textoPresentacion;
    }
    return resultado;
}

function capitalizar(texto) {
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}


// =========================================================
// Mostrar en pantalla
// =========================================================

// Actualiza la parte de "respuesta" de un ramo (estado, medidor, promedios)
// sin volver a crear la tarjeta completa.
function actualizarRamo(ramo, elementoRamo) {
    const calculo = calcularRamo(ramo);

    // Estado (la respuesta grande)
    const estado = elementoRamo.querySelector(".estado");
    const valor = elementoRamo.querySelector(".estado-valor");
    estado.dataset.tipo = calculo.tipo;
    elementoRamo.querySelector(".estado-etiqueta").textContent = calculo.etiqueta;
    elementoRamo.querySelector(".estado-detalle").textContent = calculo.detalle;
    if (valor.textContent !== calculo.valor) {
        const habiaValor = valor.textContent !== "";
        valor.textContent = calculo.valor;
        if (habiaValor) animarCambio(valor);
    }

    // Medidor de ponderaciones
    const suma = calculo.sumaPonderaciones;
    const ponderacion = elementoRamo.querySelector(".ponderacion");
    const texto = elementoRamo.querySelector(".ponderacion-texto");
    elementoRamo.querySelector(".medidor-total").style.transform = "scaleX(" + Math.min(suma, 100) / 100 + ")";
    elementoRamo.querySelector(".medidor-con-nota").style.transform =
        "scaleX(" + Math.min(calculo.ponderacionConNotas, 100) / 100 + ")";

    if (suma === 100) {
        ponderacion.dataset.estado = "ok";
        texto.textContent = "Porcentajes: 100% · " + calculo.ponderacionConNotas + "% con notas";
    } else if (suma < 100) {
        ponderacion.dataset.estado = "falta";
        texto.textContent = "Porcentajes: " + suma + "% · faltan " + (100 - suma) + "% para llegar a 100%";
    } else {
        ponderacion.dataset.estado = "sobra";
        texto.textContent = "Porcentajes: " + suma + "% · sobran " + (suma - 100) + "%";
    }

    // Promedio de cada evaluación y si está pendiente
    for (const evaluacion of ramo.evaluaciones) {
        const elementoEvaluacion = elementoRamo.querySelector('[data-id="' + evaluacion.id + '"]');
        if (!elementoEvaluacion) continue;
        const promedioEvaluacion = promedio(evaluacion.notas.map((nota) => nota.valor));
        const textoPromedio = elementoEvaluacion.querySelector(".evaluacion-promedio");
        elementoEvaluacion.dataset.pendiente = promedioEvaluacion === null ? "true" : "false";

        if (promedioEvaluacion === null) {
            textoPromedio.textContent = "Pendiente";
        } else if (evaluacion.notas.length === 1) {
            textoPromedio.textContent = "";
        } else {
            textoPromedio.textContent = "Promedio ";
            const numero = document.createElement("strong");
            numero.textContent = formatearNota(redondear(promedioEvaluacion));
            textoPromedio.append(numero);
        }
    }
}

// Pequeño desenfoque cuando cambia el número grande (se nota que cambió)
function animarCambio(elemento) {
    if (document.body.classList.contains("sin-animacion")) return;
    const desde = movimientoReducido.matches
        ? { opacity: 0.4 }
        : { opacity: 0.4, filter: "blur(2px)", transform: "translateY(2px)" };
    const hasta = movimientoReducido.matches
        ? { opacity: 1 }
        : { opacity: 1, filter: "blur(0)", transform: "translateY(0)" };
    elemento.animate([desde, hasta], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
}

// Quita un elemento con animación de salida y después lo borra del HTML
function quitarConAnimacion(elemento) {
    elemento.classList.add("saliendo");
    let listo = false;
    const borrar = () => {
        if (listo) return;
        listo = true;
        elemento.remove();
    };
    elemento.addEventListener("transitionend", borrar, { once: true });
    setTimeout(borrar, 250); // por si la transición no ocurre
}

function mostrarEstadoVacio() {
    estadoVacio.hidden = ramos.length > 0;
}


// =========================================================
// Crear elementos a partir de los moldes
// =========================================================

function crearElementoNota(ramo, evaluacion, nota, elementoRamo) {
    // cloneNode(true) copia el molde con todo lo que tiene adentro
    const elemento = moldeNota.content.firstElementChild.cloneNode(true);
    elemento.dataset.id = nota.id;
    elemento.dataset.roja = nota.valor < NOTA_APROBACION ? "true" : "false";
    elemento.querySelector(".nota-valor").textContent = formatearNota(nota.valor);

    const botonEliminar = elemento.querySelector(".nota-eliminar");
    botonEliminar.setAttribute("aria-label", "Eliminar nota " + formatearNota(nota.valor));
    botonEliminar.addEventListener("click", () => {
        evaluacion.notas = evaluacion.notas.filter((n) => n.id !== nota.id);
        guardarRamos();
        quitarConAnimacion(elemento);
        actualizarRamo(ramo, elementoRamo);
    });

    return elemento;
}

function crearElementoEvaluacion(ramo, evaluacion, elementoRamo) {
    const elemento = moldeEvaluacion.content.firstElementChild.cloneNode(true);
    elemento.dataset.id = evaluacion.id;

    const campoNombre = elemento.querySelector(".evaluacion-nombre");
    const campoPonderacion = elemento.querySelector(".evaluacion-ponderacion");
    const listaNotas = elemento.querySelector(".notas-lista");
    const formulario = elemento.querySelector(".nota-nueva");
    const campoNota = elemento.querySelector(".nota-nueva-campo");
    const mensajeError = elemento.querySelector(".nota-error");

    campoNombre.value = evaluacion.nombre;
    campoPonderacion.value = evaluacion.ponderacion || "";

    for (const nota of evaluacion.notas) {
        listaNotas.append(crearElementoNota(ramo, evaluacion, nota, elementoRamo));
    }

    campoNombre.addEventListener("input", () => {
        evaluacion.nombre = campoNombre.value;
        guardarRamos();
    });

    campoPonderacion.addEventListener("input", () => {
        const numero = leerNumero(campoPonderacion.value);
        const valido = numero === null || (numero >= 0 && numero <= 100);
        campoPonderacion.setAttribute("aria-invalid", valido ? "false" : "true");
        evaluacion.ponderacion = valido && numero !== null ? numero : 0;
        guardarRamos();
        actualizarRamo(ramo, elementoRamo);
    });

    // Agregar nota: con Enter o con el botón +
    formulario.addEventListener("submit", (evento) => {
        evento.preventDefault(); // evita que la página se recargue
        const numero = leerNumero(campoNota.value);

        if (!esNotaValida(numero)) {
            formulario.dataset.error = "true";
            campoNota.setAttribute("aria-invalid", "true");
            mensajeError.hidden = false;
            return;
        }

        const nota = { id: crearId("n"), valor: redondear(numero) };
        evaluacion.notas.push(nota);
        guardarRamos();
        listaNotas.append(crearElementoNota(ramo, evaluacion, nota, elementoRamo));
        campoNota.value = "";
        campoNota.focus(); // listo para escribir la siguiente nota
        actualizarRamo(ramo, elementoRamo);
    });

    campoNota.addEventListener("input", () => {
        formulario.dataset.error = "false";
        campoNota.setAttribute("aria-invalid", "false");
        mensajeError.hidden = true;
    });

    elemento.querySelector(".evaluacion-eliminar").addEventListener("click", () => {
        ramo.evaluaciones = ramo.evaluaciones.filter((e) => e.id !== evaluacion.id);
        guardarRamos();
        quitarConAnimacion(elemento);
        actualizarRamo(ramo, elementoRamo);
    });

    return elemento;
}

function crearElementoRamo(ramo) {
    const elemento = moldeRamo.content.firstElementChild.cloneNode(true);
    elemento.dataset.id = ramo.id;

    const campoNombre = elemento.querySelector(".ramo-nombre");
    const listaEvaluaciones = elemento.querySelector(".evaluaciones");
    const botonEliminar = elemento.querySelector(".ramo-eliminar");
    const interruptorExamen = elemento.querySelector(".examen-activo");
    const camposExamen = elemento.querySelector(".examen-campos");
    const campoEximicion = elemento.querySelector(".examen-eximicion");
    const campoPesoExamen = elemento.querySelector(".examen-ponderacion");
    const campoNotaExamen = elemento.querySelector(".examen-nota");

    // Rellenar con los datos guardados
    campoNombre.value = ramo.nombre;
    interruptorExamen.checked = ramo.examen.activo;
    camposExamen.hidden = !ramo.examen.activo;
    campoEximicion.value = ramo.examen.eximicion;
    campoPesoExamen.value = ramo.examen.ponderacion;
    campoNotaExamen.value = ramo.examen.nota;

    for (const evaluacion of ramo.evaluaciones) {
        listaEvaluaciones.append(crearElementoEvaluacion(ramo, evaluacion, elemento));
    }

    campoNombre.addEventListener("input", () => {
        ramo.nombre = campoNombre.value;
        guardarRamos();
    });

    elemento.querySelector(".agregar-evaluacion").addEventListener("click", () => {
        const evaluacion = { id: crearId("e"), nombre: "", ponderacion: 0, notas: [] };
        ramo.evaluaciones.push(evaluacion);
        guardarRamos();
        const nuevaEvaluacion = crearElementoEvaluacion(ramo, evaluacion, elemento);
        listaEvaluaciones.append(nuevaEvaluacion);
        nuevaEvaluacion.querySelector(".evaluacion-nombre").focus();
        actualizarRamo(ramo, elemento);
    });

    // Eliminar ramo en dos toques: el primero pide confirmación por 3 segundos
    let temporizador;
    botonEliminar.addEventListener("click", () => {
        if (botonEliminar.dataset.confirmar === "true") {
            ramos = ramos.filter((r) => r.id !== ramo.id);
            guardarRamos();
            quitarConAnimacion(elemento);
            mostrarEstadoVacio();
            return;
        }
        botonEliminar.dataset.confirmar = "true";
        botonEliminar.setAttribute("aria-label", "Confirmar: eliminar ramo");
        clearTimeout(temporizador);
        temporizador = setTimeout(() => {
            botonEliminar.dataset.confirmar = "false";
            botonEliminar.setAttribute("aria-label", "Eliminar ramo");
        }, 3000);
    });

    // Examen y eximición
    interruptorExamen.addEventListener("change", () => {
        ramo.examen.activo = interruptorExamen.checked;
        camposExamen.hidden = !interruptorExamen.checked;
        guardarRamos();
        actualizarRamo(ramo, elemento);
    });

    // Los tres campos del examen se manejan igual
    const camposDeExamen = [
        { campo: campoEximicion, propiedad: "eximicion", esValido: esNotaValida },
        { campo: campoPesoExamen, propiedad: "ponderacion", esValido: (n) => n > 0 && n < 100 },
        { campo: campoNotaExamen, propiedad: "nota", esValido: esNotaValida },
    ];
    for (const { campo, propiedad, esValido } of camposDeExamen) {
        campo.addEventListener("input", () => {
            const numero = leerNumero(campo.value);
            const valido = campo.value.trim() === "" || esValido(numero);
            campo.setAttribute("aria-invalid", valido ? "false" : "true");
            ramo.examen[propiedad] = valido ? campo.value.trim() : "";
            guardarRamos();
            actualizarRamo(ramo, elemento);
        });
    }

    actualizarRamo(ramo, elemento);
    return elemento;
}


// =========================================================
// Agregar ramo
// =========================================================

botonAgregarRamo.addEventListener("click", () => {
    const ramo = {
        id: crearId("r"),
        nombre: "",
        evaluaciones: [{ id: crearId("e"), nombre: "", ponderacion: 0, notas: [] }],
        examen: { activo: false, eximicion: "", ponderacion: "", nota: "" },
    };
    ramos.push(ramo);
    guardarRamos();

    const elemento = crearElementoRamo(ramo);
    listaRamos.append(elemento);
    mostrarEstadoVacio();

    const campoNombre = elemento.querySelector(".ramo-nombre");
    campoNombre.focus({ preventScroll: true });
    elemento.scrollIntoView({ behavior: movimientoReducido.matches ? "auto" : "smooth", block: "center" });
});


// =========================================================
// Inicio: dibujar lo que estaba guardado
// =========================================================

for (const ramo of ramos) {
    listaRamos.append(crearElementoRamo(ramo));
}
mostrarEstadoVacio();

// Esperamos dos cuadros antes de activar las animaciones,
// así lo que ya estaba guardado no "aparece" con animación al cargar.
requestAnimationFrame(() => {
    requestAnimationFrame(() => document.body.classList.remove("sin-animacion"));
});
