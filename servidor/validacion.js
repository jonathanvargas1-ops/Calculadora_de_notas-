// Esquemas zod para TODO lo que entra al servidor (req.body y req.params).
// Las reglas de notas y % son las mismas del frontend: vienen de calculos.js.

import { z } from "zod";
import { leerNota, leerPonderacion } from "../public/calculos.js";

// Mensajes de error de zod en español
z.config(z.locales.es());

// ---------- Piezas ----------

// Id numérico de la base (los ids viajan como texto: "12").
export const esquemaId = z.coerce.number().int().positive().max(2147483647);

export const esquemaParamId = z.object({ id: esquemaId });

// Nota 1.0–7.0 con 1 decimal. Acepta 5.5, "5.5" y "5,5".
export const esquemaNota = z
    .union([z.number(), z.string()])
    .transform((valor, contexto) => {
        const nota = leerNota(valor);
        if (nota === null) {
            contexto.addIssue({ code: "custom", message: "La nota debe estar entre 1,0 y 7,0" });
            return z.NEVER;
        }
        return nota;
    });

// Ponderación: entero 0–100.
export const esquemaPonderacion = z
    .union([z.number(), z.string()])
    .transform((valor, contexto) => {
        const numero = leerPonderacion(valor);
        if (numero === null) {
            contexto.addIssue({ code: "custom", message: "El % debe ser un entero entre 0 y 100" });
            return z.NEVER;
        }
        return numero;
    });

// % del examen: de 1 a 99. Un 0 o un 100 no tienen sentido y se toman como "vacío"
// (igual que la interfaz, que no los guarda).
export const esquemaPonderacionExamen = esquemaPonderacion.transform((numero) => (numero === 0 || numero === 100 ? null : numero));

// Campo opcional del examen: "" o null significan "vacío".
const vacioANull = (esquema) =>
    z.union([z.literal(""), z.null(), esquema]).transform((valor) => (valor === "" ? null : valor));

const textoCorto = (maximo) => z.string().trim().max(maximo);

export const esquemaExamen = z.object({
    activo: z.boolean().optional(),
    eximicion: vacioANull(esquemaNota).optional(),
    ponderacion: vacioANull(esquemaPonderacionExamen).optional(),
    nota: vacioANull(esquemaNota).optional(),
});

// ---------- Cuerpos de las rutas ----------

export const esquemaCredenciales = z.object({
    email: z.string().trim().toLowerCase().pipe(z.email({ message: "Escribe un correo válido" }).max(254)),
    // bcrypt solo usa los primeros 72 bytes: limitamos para que no haya sorpresas
    clave: z
        .string()
        .min(8, "La clave debe tener al menos 8 caracteres")
        .refine((clave) => new TextEncoder().encode(clave).length <= 72, "La clave es demasiado larga"),
});

export const esquemaNotaNueva = z.object({
    valor: esquemaNota,
    etiqueta: textoCorto(80).optional().nullable(),
});

export const esquemaEvaluacionNueva = z.object({
    nombre: textoCorto(120).default(""),
    ponderacion: esquemaPonderacion.default(0),
});

export const esquemaEvaluacionCambios = z
    .object({
        nombre: textoCorto(120).optional(),
        ponderacion: esquemaPonderacion.optional(),
    })
    .refine((cambios) => Object.keys(cambios).length > 0, "No hay cambios");

// Un ramo completo (para crear con todo adentro: ejemplo, subir ramos locales)
export const esquemaRamoNuevo = z.object({
    nombre: textoCorto(120).default(""),
    examen: esquemaExamen.optional(),
    evaluaciones: z
        .array(
            z.object({
                nombre: textoCorto(120).default(""),
                ponderacion: esquemaPonderacion.default(0),
                notas: z.array(esquemaNotaNueva).max(100).default([]),
            }),
        )
        .max(50)
        .default([]),
});

export const esquemaRamoCambios = z
    .object({
        nombre: textoCorto(120).optional(),
        examen: esquemaExamen.optional(),
    })
    .refine((cambios) => Object.keys(cambios).length > 0, "No hay cambios");

// Para subir varios ramos guardados en el dispositivo de una vez
export const esquemaVariosRamos = z.object({
    ramos: z.array(esquemaRamoNuevo).min(1).max(50),
});

// Lee y valida; si no cumple, lanza un error 400 con un mensaje amable.
export function validar(esquema, datos) {
    const resultado = esquema.safeParse(datos);
    if (!resultado.success) {
        const error = new Error(resultado.error.issues[0]?.message || "Datos no válidos");
        error.estado = 400;
        error.publico = true;
        throw error;
    }
    return resultado.data;
}
