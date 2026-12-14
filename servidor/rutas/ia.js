// IA que lee PDFs. Estas rutas NO guardan nada: devuelven una propuesta.
// Los PDFs se procesan en memoria y no se guardan nunca.

import { Router } from "express";
import multer from "multer";
import path from "node:path";
import { z } from "zod";
import { limiteIa, limiteDiarioIa, registrarUsoIa, usosIaHoy } from "../middleware/limites.js";
import { config } from "../config.js";
import { extraer, errorAmable, iaDisponible, leerTextoPdf } from "../ia/cliente.js";
import { FORMATO_PROGRAMA, FORMATO_NOTAS, procesarPrograma, procesarNotas } from "../ia/esquemas.js";
import { INSTRUCCION_PROGRAMA, instruccionNotas } from "../ia/prompts.js";
import { obtenerRamo } from "../ramosDatos.js";
import { validar } from "../validacion.js";

const TAMANO_MAXIMO = 10 * 1024 * 1024; // 10 MB

const subida = multer({
    storage: multer.memoryStorage(), // en memoria: el archivo nunca toca el disco
    limits: { fileSize: TAMANO_MAXIMO, files: 1, fields: 5, fieldSize: 1000 },
    fileFilter(req, archivo, listo) {
        const extensionOk = path.extname(archivo.originalname || "").toLowerCase() === ".pdf";
        const tipoOk = archivo.mimetype === "application/pdf";
        if (!extensionOk || !tipoOk) return listo(errorAmable("Solo se aceptan archivos PDF.", 400));
        listo(null, true);
    },
});

// Además de extensión y tipo, el archivo debe empezar con "%PDF" (la firma real de un PDF).
function revisarPdf(req) {
    const archivo = req.file;
    if (!archivo) throw errorAmable("Elige un archivo PDF.", 400);
    if (archivo.size < 5 || archivo.buffer.subarray(0, 4).toString("latin1") !== "%PDF") {
        throw errorAmable("El archivo no parece ser un PDF válido.", 400);
    }
    return archivo.buffer;
}

function exigirIaDisponible(req, res, next) {
    if (!iaDisponible()) {
        return res.status(503).json({ error: "La lectura con IA no está disponible ahora. Puedes llenar los datos a mano." });
    }
    next();
}

const rutas = Router();

// Cuántas lecturas le quedan hoy al usuario (para mostrarlo en la interfaz)
rutas.get("/estado", async (req, res) => {
    const usados = await usosIaHoy(req.usuarioId);
    res.json({ disponible: iaDisponible(), limite: config.limiteDiarioIa, restantes: Math.max(0, config.limiteDiarioIa - usados) });
});

rutas.post("/programa", exigirIaDisponible, limiteIa, limiteDiarioIa, subida.single("pdf"), async (req, res) => {
    const textoPdf = await leerTextoPdf(revisarPdf(req));
    try {
        const resultado = await extraer({ textoPdf, instruccion: INSTRUCCION_PROGRAMA, formato: FORMATO_PROGRAMA, procesar: procesarPrograma });
        res.json(resultado);
    } finally {
        // Se cuenta aunque falle: cada intento llega a la IA
        await registrarUsoIa(req.usuarioId, "programa");
    }
});

rutas.post("/notas", exigirIaDisponible, limiteIa, limiteDiarioIa, subida.single("pdf"), async (req, res) => {
    const { ramoId } = validar(z.object({ ramoId: z.coerce.number().int().positive().max(2147483647) }), req.body);
    const pdf = revisarPdf(req);
    // El ramo debe ser del usuario (si no, 404 igual que en el resto de la API)
    const ramo = await obtenerRamo(req.usuarioId, ramoId);
    if (!ramo) return res.status(404).json({ error: "No encontrado." });

    const textoPdf = await leerTextoPdf(pdf);
    const evaluaciones = ramo.evaluaciones.map((evaluacion) => ({ id: evaluacion.id, nombre: evaluacion.nombre.trim() })).filter((e) => e.nombre);
    try {
        const resultado = await extraer({
            textoPdf,
            instruccion: instruccionNotas(evaluaciones.map((evaluacion) => evaluacion.nombre)),
            formato: FORMATO_NOTAS,
            procesar: (texto) => procesarNotas(texto, evaluaciones),
        });
        res.json({ ...resultado, evaluaciones });
    } finally {
        await registrarUsoIa(req.usuarioId, "notas");
    }
});

export default rutas;
