// =========================================================
// Llamadas al backend (fetch). La sesión va en una cookie httpOnly:
// el JavaScript nunca la ve, el navegador la manda solo.
// =========================================================

export class ErrorApi extends Error {
    constructor(mensaje, estado) {
        super(mensaje);
        this.estado = estado;
    }
}

const SIN_CONEXION = "No hay conexión con el servidor. Revisa tu internet.";

export async function pedir(metodo, ruta, cuerpo, opciones = {}) {
    const esArchivo = cuerpo instanceof FormData;
    let respuesta;
    try {
        respuesta = await fetch("/api" + ruta, {
            method: metodo,
            credentials: "same-origin",
            headers: cuerpo === undefined || esArchivo ? {} : { "Content-Type": "application/json" },
            body: cuerpo === undefined ? undefined : esArchivo ? cuerpo : JSON.stringify(cuerpo),
            keepalive: opciones.keepalive || false,
            signal: opciones.signal,
        });
    } catch (error) {
        if (error.name === "AbortError") throw error;
        throw new ErrorApi(SIN_CONEXION, 0);
    }

    let datos = null;
    try {
        datos = await respuesta.json();
    } catch {
        // respuesta sin JSON
    }
    if (!respuesta.ok) {
        throw new ErrorApi(datos?.error || "Algo salió mal. Intenta de nuevo.", respuesta.status);
    }
    return datos;
}

// ---------- Cuenta ----------
export const cuenta = {
    yo: () => pedir("GET", "/auth/yo"),
    registro: (email, clave) => pedir("POST", "/auth/registro", { email, clave }),
    login: (email, clave) => pedir("POST", "/auth/login", { email, clave }),
    logout: () => pedir("POST", "/auth/logout"),
    borrar: (clave) => pedir("DELETE", "/auth/cuenta", { clave }),
};

// ---------- Ramos ----------
export const ramosApi = {
    listar: () => pedir("GET", "/ramos"),
    crear: (ramo) => pedir("POST", "/ramos", ramo),
    importar: (ramos) => pedir("POST", "/ramos/importar", { ramos }),
    editar: (id, cambios, opciones) => pedir("PATCH", "/ramos/" + encodeURIComponent(id), cambios, opciones),
    eliminar: (id) => pedir("DELETE", "/ramos/" + encodeURIComponent(id)),
    crearEvaluacion: (ramoId, datos) => pedir("POST", "/ramos/" + encodeURIComponent(ramoId) + "/evaluaciones", datos),
    editarEvaluacion: (id, cambios, opciones) => pedir("PATCH", "/evaluaciones/" + encodeURIComponent(id), cambios, opciones),
    eliminarEvaluacion: (id) => pedir("DELETE", "/evaluaciones/" + encodeURIComponent(id)),
    crearNota: (evaluacionId, datos) => pedir("POST", "/evaluaciones/" + encodeURIComponent(evaluacionId) + "/notas", datos),
    eliminarNota: (id) => pedir("DELETE", "/notas/" + encodeURIComponent(id)),
    aplicarPropuesta: (ramoId, propuesta) => pedir("POST", "/ramos/" + encodeURIComponent(ramoId) + "/aplicar-propuesta", propuesta),
};

// ---------- IA (Fase 3) ----------
export const iaApi = {
    programa: (archivo, signal) => {
        const formulario = new FormData();
        formulario.append("pdf", archivo);
        return pedir("POST", "/ia/programa", formulario, { signal });
    },
    notas: (archivo, ramoId, signal) => {
        const formulario = new FormData();
        formulario.append("pdf", archivo);
        formulario.append("ramoId", ramoId);
        return pedir("POST", "/ia/notas", formulario, { signal });
    },
};
