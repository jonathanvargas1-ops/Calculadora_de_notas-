// API de ramos, evaluaciones y notas. Todas las rutas exigen sesión (ver index.js).
// Un id que no existe o que es de otro usuario responde 404 (no 403), para no revelar que existe.

import { Router } from "express";
import { enTransaccion } from "../db.js";
import {
    esquemaId,
    esquemaRamoNuevo,
    esquemaRamoCambios,
    esquemaVariosRamos,
    esquemaEvaluacionNueva,
    esquemaEvaluacionCambios,
    esquemaNotaNueva,
    validar,
} from "../validacion.js";
import * as datos from "../ramosDatos.js";
import { esquemaAplicarPropuesta } from "../ia/esquemas.js";

const rutas = Router();

const NO_ENCONTRADO = { error: "No encontrado." };

// Lee el :id de la ruta. Si no es un número válido, se trata igual que "no existe".
function leerId(req) {
    const resultado = esquemaId.safeParse(req.params.id);
    return resultado.success ? resultado.data : null;
}

// Envuelve una ruta que usa :id: si el id no sirve, responde 404 sin tocar la base.
function conId(manejador) {
    return async (req, res) => {
        const id = leerId(req);
        if (id === null) return res.status(404).json(NO_ENCONTRADO);
        return manejador(req, res, id);
    };
}

// ---------- Ramos ----------

rutas.get("/ramos", async (req, res) => {
    res.json({ ramos: await datos.listarRamos(req.usuarioId) });
});

rutas.post("/ramos", async (req, res) => {
    const nuevo = validar(esquemaRamoNuevo, req.body);
    const ramo = await enTransaccion(async (cliente) => {
        const id = await datos.insertarRamoCompleto(cliente, req.usuarioId, nuevo);
        return datos.obtenerRamo(req.usuarioId, id, cliente);
    });
    res.status(201).json({ ramo });
});

// Subir de una vez los ramos guardados en el dispositivo (modo sin cuenta → cuenta)
rutas.post("/ramos/importar", async (req, res) => {
    const { ramos } = validar(esquemaVariosRamos, req.body);
    await enTransaccion(async (cliente) => {
        for (const ramo of ramos) await datos.insertarRamoCompleto(cliente, req.usuarioId, ramo);
    });
    res.status(201).json({ ramos: await datos.listarRamos(req.usuarioId) });
});

rutas.patch("/ramos/:id", conId(async (req, res, id) => {
    const cambios = validar(esquemaRamoCambios, req.body);
    const ramo = await datos.editarRamo(req.usuarioId, id, cambios);
    if (!ramo) return res.status(404).json(NO_ENCONTRADO);
    res.json({ ramo });
}));

rutas.delete("/ramos/:id", conId(async (req, res, id) => {
    if (!(await datos.eliminarRamo(req.usuarioId, id))) return res.status(404).json(NO_ENCONTRADO);
    res.json({ ok: true });
}));

// Guarda una propuesta de la IA que el usuario ya revisó y confirmó.
rutas.post("/ramos/:id/aplicar-propuesta", conId(async (req, res, id) => {
    const propuesta = validar(esquemaAplicarPropuesta, req.body);
    const ramo = await enTransaccion((cliente) => datos.aplicarPropuesta(cliente, req.usuarioId, id, propuesta));
    if (!ramo) return res.status(404).json(NO_ENCONTRADO);
    res.json({ ramo });
}));

// ---------- Evaluaciones ----------

rutas.post("/ramos/:id/evaluaciones", conId(async (req, res, id) => {
    const nueva = validar(esquemaEvaluacionNueva, req.body);
    const evaluacion = await datos.crearEvaluacion(req.usuarioId, id, nueva);
    if (!evaluacion) return res.status(404).json(NO_ENCONTRADO);
    res.status(201).json({ evaluacion });
}));

rutas.patch("/evaluaciones/:id", conId(async (req, res, id) => {
    const cambios = validar(esquemaEvaluacionCambios, req.body);
    const evaluacion = await datos.editarEvaluacion(req.usuarioId, id, cambios);
    if (!evaluacion) return res.status(404).json(NO_ENCONTRADO);
    res.json({ evaluacion });
}));

rutas.delete("/evaluaciones/:id", conId(async (req, res, id) => {
    if (!(await datos.eliminarEvaluacion(req.usuarioId, id))) return res.status(404).json(NO_ENCONTRADO);
    res.json({ ok: true });
}));

// ---------- Notas ----------

rutas.post("/evaluaciones/:id/notas", conId(async (req, res, id) => {
    const nueva = validar(esquemaNotaNueva, req.body);
    const nota = await datos.crearNota(req.usuarioId, id, nueva);
    if (!nota) return res.status(404).json(NO_ENCONTRADO);
    res.status(201).json({ nota });
}));

rutas.delete("/notas/:id", conId(async (req, res, id) => {
    if (!(await datos.eliminarNota(req.usuarioId, id))) return res.status(404).json(NO_ENCONTRADO);
    res.json({ ok: true });
}));

export default rutas;
