// Esquemas de lo que devuelve la IA.
// 1) JSON Schema: va dentro del mensaje a la IA para que sepa la forma exacta de la respuesta.
// 2) zod: el servidor vuelve a revisar todo (rangos, decimales, nombres) antes de mostrarlo.
// Todo es una PROPUESTA: el usuario la revisa y confirma antes de guardar.

import { z } from "zod";
import { esquemaNota, esquemaPonderacion } from "../validacion.js";
import { leerNota } from "../../public/calculos.js";

// ---------- JSON Schema para la IA ----------

const numeroOTexto = { anyOf: [{ type: "number" }, { type: "string" }] };
const confianza = { type: "string", enum: ["alta", "media", "baja"] };

export const FORMATO_PROGRAMA = {
    type: "json_schema",
    schema: {
        type: "object",
        additionalProperties: false,
        required: ["ramo", "evaluaciones", "examen", "reglas_especiales", "no_encontrado", "confianza"],
        properties: {
            ramo: { type: "string" },
            evaluaciones: {
                type: "array",
                items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["nombre", "ponderacion"],
                    properties: { nombre: { type: "string" }, ponderacion: { type: "integer" } },
                },
            },
            examen: {
                type: "object",
                additionalProperties: false,
                required: ["existe", "ponderacion", "eximicion"],
                properties: {
                    existe: { type: "boolean" },
                    ponderacion: { anyOf: [{ type: "integer" }, { type: "null" }] },
                    eximicion: { anyOf: [{ type: "number" }, { type: "null" }] },
                },
            },
            reglas_especiales: { type: "array", items: { type: "string" } },
            no_encontrado: { type: "array", items: { type: "string" } },
            confianza,
        },
    },
};

export const FORMATO_NOTAS = {
    type: "json_schema",
    schema: {
        type: "object",
        additionalProperties: false,
        required: ["notas", "no_asignadas", "confianza"],
        properties: {
            notas: {
                type: "array",
                items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["etiqueta", "valor", "evaluacion_sugerida"],
                    properties: {
                        etiqueta: { type: "string" },
                        valor: numeroOTexto,
                        evaluacion_sugerida: { anyOf: [{ type: "string" }, { type: "null" }] },
                    },
                },
            },
            no_asignadas: {
                type: "array",
                items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["etiqueta", "valor"],
                    properties: { etiqueta: { type: "string" }, valor: numeroOTexto },
                },
            },
            confianza,
        },
    },
};

// ---------- Validación con zod ----------

const texto = (maximo) => z.string().trim().max(maximo);
const esquemaConfianza = z.enum(["alta", "media", "baja"]);

export const esquemaRespuestaPrograma = z.object({
    ramo: texto(120).default(""),
    evaluaciones: z.array(z.object({ nombre: texto(120).min(1), ponderacion: esquemaPonderacion })).max(30),
    examen: z.object({
        existe: z.boolean(),
        ponderacion: esquemaPonderacion.nullable(),
        eximicion: esquemaNota.nullable(),
    }),
    reglas_especiales: z.array(texto(300)).max(20).default([]),
    no_encontrado: z.array(texto(200)).max(20).default([]),
    confianza: esquemaConfianza,
});

// Las notas se revisan una por una más abajo (una nota rara no debe tumbar todo el PDF)
export const esquemaRespuestaNotas = z.object({
    notas: z
        .array(
            z.object({
                etiqueta: texto(80).default(""),
                valor: z.union([z.number(), z.string().max(20)]),
                evaluacion_sugerida: texto(120).nullable(),
            }),
        )
        .max(200),
    no_asignadas: z
        .array(z.object({ etiqueta: texto(80).default(""), valor: z.union([z.number(), z.string().max(20)]) }))
        .max(200)
        .default([]),
    confianza: esquemaConfianza,
});

// Error de validación de la respuesta de la IA (sirve para decidir el reintento)
export class ErrorRespuestaIa extends Error {}

function leerJson(textoRespuesta) {
    try {
        return JSON.parse(textoRespuesta);
    } catch {
        throw new ErrorRespuestaIa("La respuesta no es JSON");
    }
}

// ---------- Programa del curso ----------

export function procesarPrograma(textoRespuesta) {
    const resultado = esquemaRespuestaPrograma.safeParse(leerJson(textoRespuesta));
    if (!resultado.success) throw new ErrorRespuestaIa("El programa no cumple el esquema");
    const datos = resultado.data;

    const avisos = [];
    const suma = datos.evaluaciones.reduce((total, evaluacion) => total + evaluacion.ponderacion, 0);
    // No corregimos los %: solo avisamos.
    if (datos.evaluaciones.length === 0) avisos.push("No se encontraron evaluaciones. Agrégalas a mano.");
    else if (suma !== 100) avisos.push("Los % suman " + suma + "%, no 100%. Revísalos antes de guardar.");
    if (datos.examen.existe && datos.examen.ponderacion === null) avisos.push("Falta el % del examen.");
    if (datos.examen.existe && datos.examen.eximicion === null) avisos.push("Falta la nota de eximición (se usará 5,0 si no la cambias).");
    if (datos.confianza === "baja") avisos.push("La IA no está segura de esta lectura. Revisa todo con calma.");

    return { propuesta: datos, avisos };
}

// ---------- Notas ----------

const normalizar = (texto) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

// evaluaciones: [{ id, nombre }] del ramo. La sugerencia debe existir en el ramo; si no, la nota pasa a no_asignadas.
export function procesarNotas(textoRespuesta, evaluaciones) {
    const resultado = esquemaRespuestaNotas.safeParse(leerJson(textoRespuesta));
    if (!resultado.success) throw new ErrorRespuestaIa("Las notas no cumplen el esquema");
    const datos = resultado.data;

    const porNombre = new Map(evaluaciones.map((evaluacion) => [normalizar(evaluacion.nombre), evaluacion]));
    const notas = [];
    const noAsignadas = datos.no_asignadas.map((nota) => ({ etiqueta: nota.etiqueta, valor: String(nota.valor), motivo: "no es una nota" }));

    for (const nota of datos.notas) {
        const valor = leerNota(nota.valor);
        if (valor === null) {
            noAsignadas.push({ etiqueta: nota.etiqueta, valor: String(nota.valor), motivo: "fuera de 1,0 a 7,0" });
            continue;
        }
        const evaluacion = nota.evaluacion_sugerida ? porNombre.get(normalizar(nota.evaluacion_sugerida)) : undefined;
        if (!evaluacion) {
            noAsignadas.push({ etiqueta: nota.etiqueta, valor: String(valor), valorNota: valor, motivo: "sin evaluación" });
            continue;
        }
        notas.push({ etiqueta: nota.etiqueta, valor, evaluacionId: evaluacion.id, evaluacionSugerida: evaluacion.nombre });
    }

    const avisos = [];
    if (notas.length === 0 && noAsignadas.length === 0) avisos.push("No se encontraron notas en el PDF.");
    if (evaluaciones.length === 0) avisos.push("Este ramo no tiene evaluaciones: crea primero las evaluaciones para asignar las notas.");
    if (datos.confianza === "baja") avisos.push("La IA no está segura de esta lectura. Revisa cada nota.");

    return { propuesta: { notas, no_asignadas: noAsignadas, confianza: datos.confianza }, avisos };
}

// ---------- Lo que el usuario confirma (aplicar-propuesta) ----------

export const esquemaAplicarPropuesta = z.discriminatedUnion("tipo", [
    z.object({
        tipo: z.literal("programa"),
        nombre: texto(120).optional(),
        evaluaciones: z
            .array(z.object({ nombre: texto(120), ponderacion: esquemaPonderacion }))
            .max(30)
            .default([]),
        examen: z
            .object({
                activo: z.boolean(),
                eximicion: z.union([z.literal(""), z.null(), esquemaNota]).transform((v) => (v === "" ? null : v)).optional(),
                ponderacion: z.union([z.literal(""), z.null(), esquemaPonderacion]).transform((v) => (v === "" ? null : v)).optional(),
            })
            .optional(),
    }),
    z.object({
        tipo: z.literal("notas"),
        notas: z
            .array(z.object({ evaluacionId: z.coerce.number().int().positive().max(2147483647), valor: esquemaNota, etiqueta: texto(80).optional().nullable() }))
            .min(1, "No hay notas para guardar")
            .max(200),
    }),
]);
