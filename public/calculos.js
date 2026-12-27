// =========================================================
// Calculadora de notas · cálculos
// Escala chilena: 1.0 a 7.0, se aprueba con 4.0
//
// Funciones puras: no tocan el DOM ni guardan nada.
// Las usa el navegador (app.js) y los tests (node --test).
// Todo cálculo de notas vive aquí y en ningún otro lugar.
// =========================================================

export const NOTA_MINIMA = 1.0;
export const NOTA_MAXIMA = 7.0;
export const NOTA_APROBACION = 4.0;
export const EXIMICION_POR_DEFECTO = 5.0;
export const EXAMEN_POR_DEFECTO = 30; // porcentaje

// ---------- Utilidades numéricas ----------

// Convierte texto en número. Acepta "5,5" y "5.5".
// Devuelve null si está vacío o no es un número.
export function leerNumero(texto) {
    if (typeof texto === "number") return Number.isFinite(texto) ? texto : null;
    if (texto === null || texto === undefined) return null;
    const limpio = String(texto).trim().replace(",", ".");
    if (limpio === "") return null;
    const numero = Number(limpio);
    return Number.isFinite(numero) ? numero : null;
}

export function esNotaValida(numero) {
    return typeof numero === "number" && numero >= NOTA_MINIMA && numero <= NOTA_MAXIMA;
}

// Lee una nota escrita por el usuario: devuelve el número con 1 decimal o null si no sirve.
export function leerNota(texto) {
    const numero = leerNumero(texto);
    // Revisamos el rango antes de redondear: 7.04 no debe convertirse en 7.0
    // ni 0.96 en 1.0 y pasar como nota válida.
    if (numero === null || numero < NOTA_MINIMA || numero > NOTA_MAXIMA) return null;
    const redondeada = redondear(numero);
    return esNotaValida(redondeada) ? redondeada : null;
}

// Lee una ponderación (entero de 0 a 100). Devuelve null si no sirve.
export function leerPonderacion(texto) {
    const numero = leerNumero(texto);
    if (numero === null || !Number.isInteger(numero) || numero < 0 || numero > 100) return null;
    return numero;
}

// Redondea a un decimal (4.45 -> 4.5).
// El 1e-9 corrige errores de coma flotante: un 4.65 exacto puede llegar como 4.6499999999
// y sin esto bajaría a 4.6 (o un 3.95 a 3.9, que cambia aprobado por reprobado).
export function redondear(numero) {
    return Math.round(numero * 10 + 1e-9) / 10;
}

// Redondea hacia arriba a un decimal (4.41 -> 4.5).
// Para la "nota necesaria": mejor pedir un poco más que quedarse corto.
// El -1e-9 evita que errores de coma flotante (1.8750000001) suban una décima de más.
export function redondearArriba(numero) {
    return Math.ceil(numero * 10 - 1e-9) / 10;
}

// Muestra una nota siempre con un decimal: 5 -> "5.0"
export function formatearNota(numero) {
    return numero.toFixed(1);
}

export function promedio(lista) {
    if (lista.length === 0) return null;
    let suma = 0;
    for (const valor of lista) suma += valor;
    return suma / lista.length;
}

export function promedioEvaluacion(evaluacion) {
    return promedio(evaluacion.notas.map((nota) => nota.valor));
}

// ---------- Cálculo de la nota que falta ----------

// Clasifica una "nota necesaria" cruda:
// - "logrado": ya se cumple con cualquier nota (≤ 1.0)
// - "imposible": haría falta más de 7.0
// - "necesita": hay que sacar `nota` (redondeada hacia arriba)
function clasificarNecesaria(necesaria) {
    if (necesaria <= NOTA_MINIMA) return { estado: "logrado", nota: null };
    if (necesaria > NOTA_MAXIMA) return { estado: "imposible", nota: redondearArriba(necesaria) };
    return { estado: "necesita", nota: redondearArriba(necesaria) };
}

// Lee la configuración del examen con sus valores por defecto.
export function leerExamen(examen) {
    const activo = Boolean(examen && examen.activo);
    const eximicion = leerNumero(examen?.eximicion);
    const ponderacion = leerNumero(examen?.ponderacion);
    const nota = leerNumero(examen?.nota);
    return {
        activo,
        eximicion: esNotaValida(eximicion) ? eximicion : EXIMICION_POR_DEFECTO,
        ponderacion: ponderacion !== null && ponderacion > 0 && ponderacion < 100 ? ponderacion : EXAMEN_POR_DEFECTO,
        nota: esNotaValida(nota) ? nota : null,
    };
}

// =========================================================
// calcularRamo: todo lo que la pantalla necesita de un ramo
// =========================================================
//
// Devuelve:
// {
//   sumaPonderaciones, ponderacionEvaluada, ponderacionPendiente,
//   porcentajeEvaluado, porcentajePendiente,   // relativos a la suma (0–100)
//   sumaCorrecta,                                // ¿suman 100?
//   etapa: "sin-datos" | "en-curso" | "terminado",
//   promedioActual,          // número con 1 decimal o null
//   presentacion,            // nota de presentación (solo si "terminado")
//   notaFinal,               // nota final si ya se puede saber, o null
//   aprobar:   { estado, nota, donde },   // donde: "pendiente" | "examen" | null
//   eximirse:  { estado, nota, meta },    // estado incluye "sin-examen"
//   examen:    { activo, eximicion, ponderacion, nota }
// }
export function calcularRamo(ramo) {
    let sumaPonderaciones = 0;
    let ponderacionEvaluada = 0;
    let acumulado = 0; // Σ(promedio × %)

    for (const evaluacion of ramo.evaluaciones) {
        const peso = leerNumero(evaluacion.ponderacion) ?? 0;
        sumaPonderaciones += peso;
        const prom = promedioEvaluacion(evaluacion);
        if (prom !== null) {
            ponderacionEvaluada += peso;
            acumulado += prom * peso;
        }
    }

    const examen = leerExamen(ramo.examen);
    const ponderacionPendiente = sumaPonderaciones - ponderacionEvaluada;

    const resultado = {
        sumaPonderaciones,
        ponderacionEvaluada,
        ponderacionPendiente,
        porcentajeEvaluado: 0,
        porcentajePendiente: 0,
        sumaCorrecta: sumaPonderaciones === 100,
        etapa: "sin-datos",
        promedioActual: null,
        presentacion: null,
        notaFinal: null,
        aprobar: { estado: "sin-datos", nota: null, donde: null },
        eximirse: { estado: examen.activo ? "sin-datos" : "sin-examen", nota: null, meta: examen.eximicion },
        examen,
    };

    // Sin evaluaciones, sin porcentajes o sin notas: no hay nada que calcular.
    if (sumaPonderaciones === 0 || ponderacionEvaluada === 0) return resultado;

    resultado.porcentajeEvaluado = Math.round((ponderacionEvaluada / sumaPonderaciones) * 100);
    resultado.porcentajePendiente = 100 - resultado.porcentajeEvaluado;
    resultado.promedioActual = redondear(acumulado / ponderacionEvaluada);

    // ---- Quedan evaluaciones sin notas ----
    // Se usa la suma real de % como base (por si aún no llega a 100).
    // Despejamos x en: (acumulado + x · pendiente) / suma = meta
    if (ponderacionPendiente > 0) {
        resultado.etapa = "en-curso";
        const necesariaPara = (meta) => (meta * sumaPonderaciones - acumulado) / ponderacionPendiente;

        resultado.aprobar = { ...clasificarNecesaria(necesariaPara(NOTA_APROBACION)), donde: "pendiente" };
        if (examen.activo) {
            resultado.eximirse = { ...clasificarNecesaria(necesariaPara(examen.eximicion)), meta: examen.eximicion };
        }
        return resultado;
    }

    // ---- Todas las evaluaciones tienen notas ----
    resultado.etapa = "terminado";
    const presentacion = redondear(acumulado / sumaPonderaciones);
    resultado.presentacion = presentacion;

    if (!examen.activo) {
        resultado.notaFinal = presentacion;
        resultado.aprobar = estadoFinal(presentacion);
        return resultado;
    }

    // Eximido: la presentación es la nota final.
    if (presentacion >= examen.eximicion) {
        resultado.notaFinal = presentacion;
        resultado.eximirse = { estado: "logrado", nota: null, meta: examen.eximicion };
        resultado.aprobar = estadoFinal(presentacion);
        return resultado;
    }

    resultado.eximirse = { estado: "imposible", nota: null, meta: examen.eximicion };
    const pesoExamen = examen.ponderacion / 100;

    // Ya dio el examen: final = presentación × (1 − %ex) + examen × %ex
    if (examen.nota !== null) {
        const final = redondear(presentacion * (1 - pesoExamen) + examen.nota * pesoExamen);
        resultado.notaFinal = final;
        resultado.aprobar = estadoFinal(final);
        return resultado;
    }

    // Falta el examen: ¿cuánto necesita para llegar a 4.0?
    const necesariaExamen = (NOTA_APROBACION - presentacion * (1 - pesoExamen)) / pesoExamen;
    resultado.aprobar = { ...clasificarNecesaria(necesariaExamen), donde: "examen" };
    return resultado;
}

// Con la nota final ya conocida: aprobado o reprobado.
function estadoFinal(nota) {
    return nota >= NOTA_APROBACION
        ? { estado: "logrado", nota: null, donde: null }
        : { estado: "imposible", nota: null, donde: null };
}
