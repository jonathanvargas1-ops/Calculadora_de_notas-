// =========================================================
// Almacén de datos
//
// No hay cuentas ni servidor: los ramos viven en sessionStorage, una memoria
// del navegador que dura mientras la pestaña o la app está abierta.
// Recargar la página no borra nada; cerrarla, sí.
//
// Forma de los datos (igual en todo el proyecto):
// { id, nombre, evaluaciones: [ { id, nombre, ponderacion, notas: [ { id, valor } ] } ],
//   examen: { activo, eximicion, ponderacion, nota } }
// =========================================================

const CLAVE_RAMOS = "calculadora-notas-ramos";
const CLAVE_RAMO_ACTUAL = "calculadora-notas-ramo-actual";

export function crearId(prefijo) {
    return prefijo + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function examenVacio() {
    return { activo: false, eximicion: "", ponderacion: "", nota: "" };
}

// Si el navegador bloquea sessionStorage, la calculadora igual funciona:
// los datos quedan en memoria y solo se pierden al recargar.
function leer(clave) {
    try {
        return sessionStorage.getItem(clave);
    } catch {
        return null;
    }
}

// Devuelve false si el navegador no dejó escribir
function escribir(clave, texto) {
    try {
        sessionStorage.setItem(clave, texto);
        return true;
    } catch {
        return false;
    }
}

// Asegura que un ramo tenga todas sus partes y un id en cada una.
function normalizarRamo(ramo) {
    return {
        id: String(ramo.id || crearId("r")),
        nombre: String(ramo.nombre ?? ""),
        evaluaciones: (Array.isArray(ramo.evaluaciones) ? ramo.evaluaciones : []).map((evaluacion) => ({
            id: String(evaluacion.id || crearId("e")),
            nombre: String(evaluacion.nombre ?? ""),
            // "" = todavía sin escribir (para el cálculo vale 0); 0 = el usuario escribió 0
            ponderacion: evaluacion.ponderacion === "" ? "" : Number(evaluacion.ponderacion) || 0,
            notas: (Array.isArray(evaluacion.notas) ? evaluacion.notas : [])
                .filter((nota) => Number.isFinite(Number(nota.valor)))
                .map((nota) => ({ id: String(nota.id || crearId("n")), valor: Number(nota.valor) })),
        })),
        examen: { ...examenVacio(), ...(ramo.examen || {}) },
    };
}

function leerRamos() {
    try {
        const datos = JSON.parse(leer(CLAVE_RAMOS) || "[]");
        return Array.isArray(datos) ? datos.map(normalizarRamo) : [];
    } catch {
        return []; // si lo guardado está dañado, partimos de cero
    }
}

export class Almacen {
    // alFallar: se llama si los datos quedan solo en memoria (se perderían al recargar)
    constructor(alFallar = () => {}) {
        this.alFallar = alFallar;
        this.ramos = leerRamos();
        this.guardar(); // así se sabe desde el inicio si el navegador deja escribir
    }

    guardar() {
        if (!escribir(CLAVE_RAMOS, JSON.stringify(this.ramos))) this.alFallar();
    }

    // ---------- Ramo que se está viendo ----------

    leerRamoActual() {
        return leer(CLAVE_RAMO_ACTUAL);
    }

    recordarRamoActual(ramoId) {
        escribir(CLAVE_RAMO_ACTUAL, ramoId);
    }

    // ---------- Ramos ----------

    crearRamo(datos = {}) {
        const ramo = normalizarRamo(datos);
        this.ramos.push(ramo);
        this.guardar();
        return ramo;
    }

    editarRamo(ramoId, cambios) {
        const ramo = this.ramos.find((r) => r.id === ramoId);
        if (!ramo) return;
        if (cambios.nombre !== undefined) ramo.nombre = cambios.nombre;
        if (cambios.examen) ramo.examen = { ...ramo.examen, ...cambios.examen };
        this.guardar();
    }

    eliminarRamo(ramoId) {
        this.ramos = this.ramos.filter((ramo) => ramo.id !== ramoId);
        this.guardar();
    }

    // ---------- Evaluaciones ----------

    buscarEvaluacion(evaluacionId) {
        return this.ramos.flatMap((ramo) => ramo.evaluaciones).find((evaluacion) => evaluacion.id === evaluacionId);
    }

    crearEvaluacion(ramoId) {
        const ramo = this.ramos.find((r) => r.id === ramoId);
        if (!ramo) return null;
        const evaluacion = { id: crearId("e"), nombre: "", ponderacion: "", notas: [] };
        ramo.evaluaciones.push(evaluacion);
        this.guardar();
        return evaluacion;
    }

    editarEvaluacion(evaluacionId, cambios) {
        const evaluacion = this.buscarEvaluacion(evaluacionId);
        if (!evaluacion) return;
        if (cambios.nombre !== undefined) evaluacion.nombre = cambios.nombre;
        if (cambios.ponderacion !== undefined) evaluacion.ponderacion = cambios.ponderacion;
        this.guardar();
    }

    eliminarEvaluacion(evaluacionId) {
        for (const ramo of this.ramos) {
            ramo.evaluaciones = ramo.evaluaciones.filter((evaluacion) => evaluacion.id !== evaluacionId);
        }
        this.guardar();
    }

    // ---------- Notas ----------

    crearNota(evaluacionId, valor) {
        const evaluacion = this.buscarEvaluacion(evaluacionId);
        if (!evaluacion) return null;
        const nota = { id: crearId("n"), valor };
        evaluacion.notas.push(nota);
        this.guardar();
        return nota;
    }

    eliminarNota(evaluacionId, notaId) {
        const evaluacion = this.buscarEvaluacion(evaluacionId);
        if (!evaluacion) return;
        evaluacion.notas = evaluacion.notas.filter((nota) => nota.id !== notaId);
        this.guardar();
    }
}
