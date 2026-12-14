// Consultas de ramos, evaluaciones y notas.
// Regla: cada consulta filtra por el usuario dueño (usuario_id).
// Si un id no es del usuario, la consulta no encuentra nada → la ruta responde 404.

import { consultar } from "./db.js";

// ---------- Filas de la base → forma del modelo de datos ----------

function examenDesdeFila(fila) {
    return {
        activo: fila.examen_activo,
        eximicion: fila.examen_eximicion ?? "",
        ponderacion: fila.examen_ponderacion ?? "",
        nota: fila.examen_nota ?? "",
    };
}

function notaDesdeFila(fila) {
    const nota = { id: String(fila.id), valor: fila.valor };
    if (fila.etiqueta) nota.etiqueta = fila.etiqueta;
    return nota;
}

function evaluacionDesdeFila(fila) {
    return { id: String(fila.id), nombre: fila.nombre, ponderacion: fila.ponderacion, notas: [] };
}

// Devuelve los ramos del usuario (o uno solo si se pasa ramoId), con evaluaciones y notas.
export async function listarRamos(usuarioId, ramoId = null, db = { query: consultar }) {
    const filtroRamo = ramoId === null ? "" : " AND r.id = $2";
    const parametros = ramoId === null ? [usuarioId] : [usuarioId, ramoId];

    const [ramos, evaluaciones, notas] = await Promise.all([
        db.query(
            "SELECT r.* FROM ramos r WHERE r.usuario_id = $1" + filtroRamo + " ORDER BY r.creado_en, r.id",
            parametros,
        ),
        db.query(
            "SELECT e.* FROM evaluaciones e JOIN ramos r ON r.id = e.ramo_id WHERE r.usuario_id = $1" +
                filtroRamo + " ORDER BY e.orden, e.id",
            parametros,
        ),
        db.query(
            "SELECT n.*, e.ramo_id FROM notas n JOIN evaluaciones e ON e.id = n.evaluacion_id " +
                "JOIN ramos r ON r.id = e.ramo_id WHERE r.usuario_id = $1" + filtroRamo + " ORDER BY n.id",
            parametros,
        ),
    ]);

    const porId = new Map();
    const lista = ramos.rows.map((fila) => {
        const ramo = { id: String(fila.id), nombre: fila.nombre, evaluaciones: [], examen: examenDesdeFila(fila) };
        porId.set(fila.id, ramo);
        return ramo;
    });

    const evaluacionesPorId = new Map();
    for (const fila of evaluaciones.rows) {
        const evaluacion = evaluacionDesdeFila(fila);
        evaluacionesPorId.set(fila.id, evaluacion);
        porId.get(fila.ramo_id)?.evaluaciones.push(evaluacion);
    }
    for (const fila of notas.rows) {
        evaluacionesPorId.get(fila.evaluacion_id)?.notas.push(notaDesdeFila(fila));
    }
    return lista;
}

export async function obtenerRamo(usuarioId, ramoId, db) {
    const [ramo] = await listarRamos(usuarioId, ramoId, db);
    return ramo || null;
}

// ---------- Crear ----------

// Crea un ramo con todo adentro. Debe llamarse dentro de una transacción (cliente).
export async function insertarRamoCompleto(cliente, usuarioId, datos) {
    const examen = datos.examen || {};
    const { rows } = await cliente.query(
        "INSERT INTO ramos (usuario_id, nombre, examen_activo, examen_eximicion, examen_ponderacion, examen_nota) " +
            "VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
        [usuarioId, datos.nombre, examen.activo ?? false, examen.eximicion ?? null, examen.ponderacion ?? null, examen.nota ?? null],
    );
    const ramoId = rows[0].id;
    await insertarEvaluaciones(cliente, ramoId, datos.evaluaciones || []);
    return ramoId;
}

// Agrega evaluaciones (con sus notas) al final de un ramo cuyo dueño ya se verificó.
export async function insertarEvaluaciones(cliente, ramoId, evaluaciones) {
    const { rows } = await cliente.query(
        "SELECT COALESCE(max(orden) + 1, 0) AS siguiente FROM evaluaciones WHERE ramo_id = $1",
        [ramoId],
    );
    let orden = rows[0].siguiente;
    const creadas = [];
    for (const evaluacion of evaluaciones) {
        const resultado = await cliente.query(
            "INSERT INTO evaluaciones (ramo_id, nombre, ponderacion, orden) VALUES ($1, $2, $3, $4) RETURNING id",
            [ramoId, evaluacion.nombre, evaluacion.ponderacion, orden++],
        );
        const evaluacionId = resultado.rows[0].id;
        for (const nota of evaluacion.notas || []) {
            await cliente.query(
                "INSERT INTO notas (evaluacion_id, valor, etiqueta) VALUES ($1, $2, $3)",
                [evaluacionId, nota.valor, nota.etiqueta || null],
            );
        }
        creadas.push(evaluacionId);
    }
    return creadas;
}

export async function crearEvaluacion(usuarioId, ramoId, { nombre, ponderacion }) {
    // INSERT … SELECT: solo inserta si el ramo es del usuario.
    const { rows } = await consultar(
        "INSERT INTO evaluaciones (ramo_id, nombre, ponderacion, orden) " +
            "SELECT r.id, $3, $4, COALESCE((SELECT max(orden) + 1 FROM evaluaciones WHERE ramo_id = r.id), 0) " +
            "FROM ramos r WHERE r.id = $1 AND r.usuario_id = $2 RETURNING *",
        [ramoId, usuarioId, nombre, ponderacion],
    );
    return rows[0] ? evaluacionDesdeFila(rows[0]) : null;
}

export async function crearNota(usuarioId, evaluacionId, { valor, etiqueta }) {
    const { rows } = await consultar(
        "INSERT INTO notas (evaluacion_id, valor, etiqueta) " +
            "SELECT e.id, $3, $4 FROM evaluaciones e JOIN ramos r ON r.id = e.ramo_id " +
            "WHERE e.id = $1 AND r.usuario_id = $2 RETURNING *",
        [evaluacionId, usuarioId, valor, etiqueta || null],
    );
    return rows[0] ? notaDesdeFila(rows[0]) : null;
}

// ---------- Editar ----------

// Arma "SET col1 = $3, col2 = $4" solo con las columnas permitidas que vienen en cambios.
// Los nombres de columna salen de esta lista fija, nunca del usuario.
function armarSet(cambios, columnas, desde) {
    const partes = [];
    const valores = [];
    for (const [campo, columna] of Object.entries(columnas)) {
        if (cambios[campo] !== undefined) {
            valores.push(cambios[campo]);
            partes.push(columna + " = $" + (desde + valores.length - 1));
        }
    }
    return { sql: partes.join(", "), valores };
}

export async function editarRamo(usuarioId, ramoId, cambios) {
    const plano = { nombre: cambios.nombre };
    if (cambios.examen) {
        plano.examenActivo = cambios.examen.activo;
        plano.examenEximicion = cambios.examen.eximicion;
        plano.examenPonderacion = cambios.examen.ponderacion;
        plano.examenNota = cambios.examen.nota;
    }
    const { sql, valores } = armarSet(
        plano,
        {
            nombre: "nombre",
            examenActivo: "examen_activo",
            examenEximicion: "examen_eximicion",
            examenPonderacion: "examen_ponderacion",
            examenNota: "examen_nota",
        },
        3,
    );
    if (!sql) return obtenerRamo(usuarioId, ramoId);
    const { rowCount } = await consultar(
        "UPDATE ramos SET " + sql + " WHERE id = $1 AND usuario_id = $2",
        [ramoId, usuarioId, ...valores],
    );
    return rowCount ? obtenerRamo(usuarioId, ramoId) : null;
}

export async function editarEvaluacion(usuarioId, evaluacionId, cambios) {
    const { sql, valores } = armarSet(cambios, { nombre: "nombre", ponderacion: "ponderacion" }, 3);
    const { rows } = await consultar(
        "UPDATE evaluaciones e SET " + sql + " FROM ramos r " +
            "WHERE e.id = $1 AND e.ramo_id = r.id AND r.usuario_id = $2 RETURNING e.*",
        [evaluacionId, usuarioId, ...valores],
    );
    return rows[0] ? evaluacionDesdeFila(rows[0]) : null;
}

// ---------- Eliminar ----------

export async function eliminarRamo(usuarioId, ramoId) {
    const { rowCount } = await consultar("DELETE FROM ramos WHERE id = $1 AND usuario_id = $2", [ramoId, usuarioId]);
    return rowCount > 0;
}

export async function eliminarEvaluacion(usuarioId, evaluacionId) {
    const { rowCount } = await consultar(
        "DELETE FROM evaluaciones e USING ramos r WHERE e.id = $1 AND e.ramo_id = r.id AND r.usuario_id = $2",
        [evaluacionId, usuarioId],
    );
    return rowCount > 0;
}

export async function eliminarNota(usuarioId, notaId) {
    const { rowCount } = await consultar(
        "DELETE FROM notas n USING evaluaciones e, ramos r " +
            "WHERE n.id = $1 AND n.evaluacion_id = e.id AND e.ramo_id = r.id AND r.usuario_id = $2",
        [notaId, usuarioId],
    );
    return rowCount > 0;
}

// ---------- Aplicar una propuesta de la IA ya confirmada por el usuario ----------

export async function aplicarPropuesta(cliente, usuarioId, ramoId, propuesta) {
    // Bloqueamos el ramo y verificamos que sea del usuario
    const { rows } = await cliente.query("SELECT id FROM ramos WHERE id = $1 AND usuario_id = $2 FOR UPDATE", [ramoId, usuarioId]);
    if (!rows[0]) return null;

    if (propuesta.tipo === "programa") {
        if (propuesta.nombre) {
            await cliente.query("UPDATE ramos SET nombre = $2 WHERE id = $1", [ramoId, propuesta.nombre]);
        }
        if (propuesta.examen) {
            await cliente.query(
                "UPDATE ramos SET examen_activo = $2, examen_eximicion = $3, examen_ponderacion = $4 WHERE id = $1",
                [ramoId, propuesta.examen.activo, propuesta.examen.eximicion ?? null, propuesta.examen.ponderacion ?? null],
            );
        }
        await insertarEvaluaciones(cliente, ramoId, propuesta.evaluaciones.map((e) => ({ ...e, notas: [] })));
    } else {
        // Cada nota debe ir a una evaluación de ESTE ramo
        const ids = [...new Set(propuesta.notas.map((nota) => nota.evaluacionId))];
        const validas = await cliente.query("SELECT id FROM evaluaciones WHERE ramo_id = $1 AND id = ANY($2::int[])", [ramoId, ids]);
        if (validas.rows.length !== ids.length) return null;
        for (const nota of propuesta.notas) {
            await cliente.query("INSERT INTO notas (evaluacion_id, valor, etiqueta) VALUES ($1, $2, $3)", [
                nota.evaluacionId,
                nota.valor,
                nota.etiqueta || null,
            ]);
        }
    }
    return obtenerRamo(usuarioId, ramoId, cliente);
}
