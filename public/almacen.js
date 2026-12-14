// =========================================================
// Almacén de datos
//
// La interfaz (app.js) nunca guarda directo: siempre pasa por un almacén.
// Así el modo sin cuenta (localStorage) y el modo con cuenta (API)
// se usan igual. Todos los métodos son async y devuelven el objeto creado.
//
// Forma de los datos (igual en todo el proyecto):
// { id, nombre, evaluaciones: [ { id, nombre, ponderacion, notas: [ { id, valor } ] } ],
//   examen: { activo, eximicion, ponderacion, nota } }
// =========================================================

import { ramosApi } from "./api.js";

export const CLAVE_GUARDADO = "calculadora-notas-v1";
const ESPERA_GUARDADO = 500; // ms sin escribir antes de mandar un cambio al servidor

export function crearId(prefijo) {
    return prefijo + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function examenVacio() {
    return { activo: false, eximicion: "", ponderacion: "", nota: "" };
}

// Asegura que un ramo leído de localStorage tenga todas sus partes
// (por si viene de una versión anterior o está incompleto).
function normalizarRamo(ramo) {
    return {
        id: String(ramo.id || crearId("r")),
        nombre: String(ramo.nombre ?? ""),
        evaluaciones: (Array.isArray(ramo.evaluaciones) ? ramo.evaluaciones : []).map((evaluacion) => ({
            id: String(evaluacion.id || crearId("e")),
            nombre: String(evaluacion.nombre ?? ""),
            ponderacion: Number(evaluacion.ponderacion) || 0,
            notas: (Array.isArray(evaluacion.notas) ? evaluacion.notas : [])
                .filter((nota) => Number.isFinite(Number(nota.valor)))
                .map((nota) => ({
                    id: String(nota.id || crearId("n")),
                    valor: Number(nota.valor),
                    ...(nota.etiqueta ? { etiqueta: String(nota.etiqueta) } : {}),
                })),
        })),
        examen: { ...examenVacio(), ...(ramo.examen || {}) },
    };
}

export function leerRamosLocales() {
    try {
        const texto = localStorage.getItem(CLAVE_GUARDADO);
        const datos = texto ? JSON.parse(texto) : [];
        return Array.isArray(datos) ? datos.map(normalizarRamo) : [];
    } catch {
        return []; // si el guardado está dañado, partimos de cero
    }
}

// Busca un ramo, evaluación o nota por id dentro de la lista.
// Hay que decir el tipo: en la base de datos los ids son números por tabla,
// así que la evaluación "20" y la nota "20" pueden existir a la vez.
export function buscar(ramos, id, tipo) {
    for (const ramo of ramos) {
        if (tipo === "ramo") {
            if (ramo.id === id) return { ramo };
            continue;
        }
        for (const evaluacion of ramo.evaluaciones) {
            if (tipo === "evaluacion") {
                if (evaluacion.id === id) return { ramo, evaluacion };
                continue;
            }
            for (const nota of evaluacion.notas) {
                if (nota.id === id) return { ramo, evaluacion, nota };
            }
        }
    }
    return {};
}

// ---------------------------------------------------------
// Almacén local: todo vive en localStorage de este navegador.
// ---------------------------------------------------------
export class AlmacenLocal {
    constructor() {
        this.tipo = "local";
        this.ramos = [];
    }

    guardar() {
        localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(this.ramos));
    }

    async cargar() {
        this.ramos = leerRamosLocales();
        return this.ramos;
    }

    async crearRamo({ nombre = "", examen = examenVacio(), evaluaciones = [] } = {}) {
        const ramo = normalizarRamo({ id: crearId("r"), nombre, examen, evaluaciones });
        this.ramos.push(ramo);
        this.guardar();
        return ramo;
    }

    async editarRamo(ramoId, cambios) {
        const { ramo } = buscar(this.ramos, ramoId, "ramo");
        if (!ramo) return null;
        if (cambios.nombre !== undefined) ramo.nombre = cambios.nombre;
        if (cambios.examen) ramo.examen = { ...ramo.examen, ...cambios.examen };
        this.guardar();
        return ramo;
    }

    async eliminarRamo(ramoId) {
        this.ramos = this.ramos.filter((ramo) => ramo.id !== ramoId);
        this.guardar();
    }

    async crearEvaluacion(ramoId, { nombre = "", ponderacion = 0 } = {}) {
        const { ramo } = buscar(this.ramos, ramoId, "ramo");
        if (!ramo) return null;
        const evaluacion = { id: crearId("e"), nombre, ponderacion, notas: [] };
        ramo.evaluaciones.push(evaluacion);
        this.guardar();
        return evaluacion;
    }

    async editarEvaluacion(evaluacionId, cambios) {
        const { evaluacion } = buscar(this.ramos, evaluacionId, "evaluacion");
        if (!evaluacion) return null;
        if (cambios.nombre !== undefined) evaluacion.nombre = cambios.nombre;
        if (cambios.ponderacion !== undefined) evaluacion.ponderacion = cambios.ponderacion;
        this.guardar();
        return evaluacion;
    }

    async eliminarEvaluacion(evaluacionId) {
        const { ramo } = buscar(this.ramos, evaluacionId, "evaluacion");
        if (!ramo) return;
        ramo.evaluaciones = ramo.evaluaciones.filter((evaluacion) => evaluacion.id !== evaluacionId);
        this.guardar();
    }

    async crearNota(evaluacionId, { valor, etiqueta }) {
        const { evaluacion } = buscar(this.ramos, evaluacionId, "evaluacion");
        if (!evaluacion) return null;
        const nota = { id: crearId("n"), valor, ...(etiqueta ? { etiqueta } : {}) };
        evaluacion.notas.push(nota);
        this.guardar();
        return nota;
    }

    async eliminarNota(notaId) {
        const { evaluacion } = buscar(this.ramos, notaId, "nota");
        if (!evaluacion) return;
        evaluacion.notas = evaluacion.notas.filter((nota) => nota.id !== notaId);
        this.guardar();
    }
}

// ---------------------------------------------------------
// Almacén remoto: los datos viven en el servidor (modo con cuenta).
// Los cambios se aplican al tiro en memoria (la pantalla responde rápido)
// y se mandan al servidor. Lo que se escribe tecla a tecla (nombres, %)
// se agrupa y se manda medio segundo después de dejar de escribir.
// ---------------------------------------------------------
export class AlmacenRemoto {
    constructor() {
        this.tipo = "remoto";
        this.ramos = [];
        this.pendientes = new Map(); // clave → { temporizador, cambios, enviar }
    }

    async cargar() {
        const { ramos } = await ramosApi.listar();
        this.ramos = ramos;
        return this.ramos;
    }

    // Agrupa cambios del mismo objeto y los manda después de una pausa.
    // No devuelve promesa: si falla, se avisa con el evento "error-guardado".
    programar(clave, cambios, enviar) {
        const anterior = this.pendientes.get(clave);
        if (anterior) clearTimeout(anterior.temporizador);
        const juntos = mezclarCambios(anterior?.cambios || {}, cambios);
        const temporizador = setTimeout(() => {
            this.pendientes.delete(clave);
            enviar(juntos).catch(avisarErrorGuardado);
        }, ESPERA_GUARDADO);
        this.pendientes.set(clave, { temporizador, cambios: juntos, enviar });
    }

    // Manda al tiro lo que quede pendiente (al cerrar la pestaña o antes de salir).
    vaciarPendientes({ alCerrar = false } = {}) {
        const envios = [];
        for (const [clave, pendiente] of this.pendientes) {
            clearTimeout(pendiente.temporizador);
            envios.push(pendiente.enviar(pendiente.cambios, alCerrar ? { keepalive: true } : undefined).catch(avisarErrorGuardado));
            this.pendientes.delete(clave);
        }
        return Promise.all(envios);
    }

    async crearRamo({ nombre = "", examen = examenVacio(), evaluaciones = [] } = {}) {
        const { ramo } = await ramosApi.crear({ nombre, examen: examenParaApi(examen), evaluaciones: evaluacionesParaApi(evaluaciones) });
        this.ramos.push(ramo);
        return ramo;
    }

    async editarRamo(ramoId, cambios) {
        const { ramo } = buscar(this.ramos, ramoId, "ramo");
        if (!ramo) return null;
        if (cambios.nombre !== undefined) ramo.nombre = cambios.nombre;
        if (cambios.examen) ramo.examen = { ...ramo.examen, ...cambios.examen };
        this.programar("ramo-" + ramoId, cambios, (juntos, opciones) =>
            ramosApi.editar(ramoId, { ...juntos, ...(juntos.examen ? { examen: examenParaApi(juntos.examen) } : {}) }, opciones));
        return ramo;
    }

    async eliminarRamo(ramoId) {
        this.cancelarPendiente("ramo-" + ramoId);
        await ramosApi.eliminar(ramoId);
        this.ramos = this.ramos.filter((ramo) => ramo.id !== ramoId);
    }

    async crearEvaluacion(ramoId, { nombre = "", ponderacion = 0 } = {}) {
        const { ramo } = buscar(this.ramos, ramoId, "ramo");
        if (!ramo) return null;
        const { evaluacion } = await ramosApi.crearEvaluacion(ramoId, { nombre, ponderacion });
        ramo.evaluaciones.push(evaluacion);
        return evaluacion;
    }

    async editarEvaluacion(evaluacionId, cambios) {
        const { evaluacion } = buscar(this.ramos, evaluacionId, "evaluacion");
        if (!evaluacion) return null;
        if (cambios.nombre !== undefined) evaluacion.nombre = cambios.nombre;
        if (cambios.ponderacion !== undefined) evaluacion.ponderacion = cambios.ponderacion;
        this.programar("evaluacion-" + evaluacionId, cambios, (juntos, opciones) =>
            ramosApi.editarEvaluacion(evaluacionId, juntos, opciones));
        return evaluacion;
    }

    async eliminarEvaluacion(evaluacionId) {
        const { ramo } = buscar(this.ramos, evaluacionId, "evaluacion");
        if (!ramo) return;
        this.cancelarPendiente("evaluacion-" + evaluacionId);
        await ramosApi.eliminarEvaluacion(evaluacionId);
        ramo.evaluaciones = ramo.evaluaciones.filter((evaluacion) => evaluacion.id !== evaluacionId);
    }

    async crearNota(evaluacionId, { valor, etiqueta }) {
        const { evaluacion } = buscar(this.ramos, evaluacionId, "evaluacion");
        if (!evaluacion) return null;
        // Si el nombre de la evaluación se está escribiendo, primero se guarda eso
        await this.vaciarPendientes();
        const { nota } = await ramosApi.crearNota(evaluacionId, { valor, ...(etiqueta ? { etiqueta } : {}) });
        evaluacion.notas.push(nota);
        return nota;
    }

    async eliminarNota(notaId) {
        const { evaluacion } = buscar(this.ramos, notaId, "nota");
        if (!evaluacion) return;
        await ramosApi.eliminarNota(notaId);
        evaluacion.notas = evaluacion.notas.filter((nota) => nota.id !== notaId);
    }

    // Reemplaza un ramo con la versión que devolvió el servidor (después de aplicar una propuesta de la IA)
    reemplazarRamo(ramoNuevo) {
        const indice = this.ramos.findIndex((ramo) => ramo.id === ramoNuevo.id);
        if (indice === -1) this.ramos.push(ramoNuevo);
        else this.ramos[indice] = ramoNuevo;
        return ramoNuevo;
    }

    cancelarPendiente(clave) {
        const pendiente = this.pendientes.get(clave);
        if (pendiente) clearTimeout(pendiente.temporizador);
        this.pendientes.delete(clave);
    }
}

function avisarErrorGuardado(error) {
    window.dispatchEvent(new CustomEvent("error-guardado", { detail: error }));
}

function mezclarCambios(anteriores, nuevos) {
    const juntos = { ...anteriores, ...nuevos };
    if (anteriores.examen || nuevos.examen) juntos.examen = { ...anteriores.examen, ...nuevos.examen };
    return juntos;
}

// El servidor espera números o "" en el examen
function examenParaApi(examen) {
    const salida = {};
    for (const campo of ["activo", "eximicion", "ponderacion", "nota"]) {
        if (examen[campo] !== undefined) salida[campo] = examen[campo];
    }
    return salida;
}

function evaluacionesParaApi(evaluaciones) {
    return evaluaciones.map((evaluacion) => ({
        nombre: evaluacion.nombre || "",
        ponderacion: Number(evaluacion.ponderacion) || 0,
        notas: (evaluacion.notas || []).map((nota) => ({ valor: nota.valor, ...(nota.etiqueta ? { etiqueta: nota.etiqueta } : {}) })),
    }));
}

// Prepara los ramos del dispositivo para subirlos a la cuenta
export function ramosLocalesParaSubir(ramos) {
    return ramos.map((ramo) => ({
        nombre: (ramo.nombre || "").slice(0, 120),
        examen: examenParaApi(ramo.examen || {}),
        evaluaciones: evaluacionesParaApi(ramo.evaluaciones || []),
    }));
}
