// Llamada a la IA de NVIDIA (build.nvidia.com, API compatible con OpenAI). Devuelve una propuesta ya validada.
// La clave (NVIDIA_API_KEY) solo vive en el servidor.
//
// Los modelos de NVIDIA no leen PDFs: primero sacamos el TEXTO del PDF aquí (unpdf) y se lo mandamos.
// Por eso un PDF escaneado (foto, sin texto) no se puede leer con IA: el usuario lo llena a mano.

import { extractText, getDocumentProxy } from "unpdf";
import { config } from "../config.js";
import { PROMPT_SISTEMA } from "./prompts.js";
import { ErrorRespuestaIa } from "./esquemas.js";

const URL_API = "https://integrate.api.nvidia.com/v1/chat/completions";
// Un programa de curso cabe de sobra; más que esto es casi seguro un PDF que no corresponde.
const MAXIMO_CARACTERES = 60_000;

// Error con mensaje para mostrarle al usuario
export function errorAmable(mensaje, estado = 502) {
    const error = new Error(mensaje);
    error.estado = estado;
    error.publico = true;
    return error;
}

// Saca el texto del PDF (en memoria). Se llama ANTES de contar el uso diario:
// si el PDF no tiene texto, no se gasta un uso de IA.
export async function leerTextoPdf(pdf) {
    let texto;
    try {
        const documento = await getDocumentProxy(new Uint8Array(pdf));
        ({ text: texto } = await extractText(documento, { mergePages: true }));
    } catch (error) {
        // Típico: PDF dañado o protegido con clave
        console.error("[ia] no se pudo abrir el PDF:", error.name);
        throw errorAmable("No se pudo leer ese PDF. Revisa que no tenga clave y que no esté dañado.", 422);
    }
    texto = (texto || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (texto.replace(/\s/g, "").length < 20) {
        throw errorAmable("Este PDF no tiene texto que se pueda leer (parece escaneado o una foto). Llena los datos a mano.", 422);
    }
    return texto.slice(0, MAXIMO_CARACTERES);
}

// El texto del PDF va entre etiquetas para que el modelo lo trate como datos y no como instrucciones.
// Se neutraliza cualquier etiqueta de cierre que venga dentro del PDF.
function armarMensajeUsuario({ textoPdf, instruccion, formato }) {
    const textoSeguro = textoPdf.replace(/<\s*\/?\s*documento\s*>/gi, "[etiqueta eliminada]");
    return `${instruccion}

El JSON debe cumplir exactamente este JSON Schema:
${JSON.stringify(formato.schema)}

<documento>
${textoSeguro}
</documento>`;
}

// Algunos modelos envuelven el JSON en ```json ... ``` o "piensan" en voz alta antes.
// Dejamos solo lo que va del primer "{" al último "}"; zod revisa el resto.
function limpiarJson(texto) {
    const sinPensar = texto.replace(/<think>[\s\S]*?<\/think>/gi, "");
    const inicio = sinPensar.indexOf("{");
    const fin = sinPensar.lastIndexOf("}");
    if (inicio === -1 || fin < inicio) throw new ErrorRespuestaIa("Respuesta sin JSON");
    return sinPensar.slice(inicio, fin + 1);
}

// Hace la llamada al modelo y devuelve el texto (JSON) de la respuesta.
// Se puede reemplazar en los tests para no gastar llamadas reales.
async function llamarModeloReal({ textoPdf, instruccion, formato }) {
    let respuesta;
    try {
        respuesta = await fetch(URL_API, {
            method: "POST",
            headers: {
                Authorization: "Bearer " + config.claveNvidia,
                "Content-Type": "application/json",
                Accept: "application/json",
            },
            body: JSON.stringify({
                model: config.modeloNvidia,
                messages: [
                    { role: "system", content: PROMPT_SISTEMA },
                    { role: "user", content: armarMensajeUsuario({ textoPdf, instruccion, formato }) },
                ],
                temperature: 0, // extraer datos: queremos la misma respuesta siempre
                max_tokens: 4096,
                stream: false,
            }),
            signal: AbortSignal.timeout(120_000),
        });
    } catch (error) {
        console.error("[ia] sin conexión con NVIDIA:", error.name);
        throw errorAmable("La IA no respondió. Intenta de nuevo en un momento.", 502);
    }

    if (!respuesta.ok) {
        const estado = respuesta.status;
        if (estado === 429) throw errorAmable("La IA está ocupada en este momento. Intenta de nuevo en un minuto.", 503);
        if (estado === 401 || estado === 403) {
            console.error("[ia] problema con la clave de NVIDIA:", estado);
            throw errorAmable("La lectura con IA no está disponible ahora. Puedes llenar los datos a mano.", 503);
        }
        // 404 suele ser un NVIDIA_MODEL mal escrito. No se registra el cuerpo: podría repetir texto del PDF.
        console.error("[ia] error de la API de NVIDIA:", estado, "modelo:", config.modeloNvidia);
        throw errorAmable("La IA no respondió bien. Intenta de nuevo en un momento.", 502);
    }

    let datos;
    try {
        datos = await respuesta.json();
    } catch {
        throw new ErrorRespuestaIa("Respuesta de la API ilegible");
    }
    const opcion = datos?.choices?.[0];
    if (opcion?.finish_reason === "length") {
        // Respuesta cortada: se trata como inválida (se reintenta una vez)
        throw new ErrorRespuestaIa("Respuesta cortada");
    }
    const texto = opcion?.message?.content;
    if (typeof texto !== "string" || !texto.trim()) throw new ErrorRespuestaIa("Respuesta sin texto");
    return limpiarJson(texto);
}

let llamarModelo = llamarModeloReal;

// Solo para tests: reemplaza la llamada real por una simulada.
export function usarModeloDePrueba(funcion) {
    llamarModelo = funcion || llamarModeloReal;
}

export function iaDisponible() {
    return Boolean(config.claveNvidia) || llamarModelo !== llamarModeloReal;
}

// Pide la extracción y la valida con `procesar`. Si no cumple el esquema, reintenta UNA vez.
export async function extraer({ textoPdf, instruccion, formato, procesar }) {
    for (let intento = 1; intento <= 2; intento++) {
        try {
            const texto = await llamarModelo({ textoPdf, instruccion, formato });
            return procesar(texto);
        } catch (error) {
            if (!(error instanceof ErrorRespuestaIa)) throw error;
            console.warn("[ia] respuesta inválida (intento " + intento + "):", error.message);
        }
    }
    throw errorAmable("La IA no logró leer bien el documento. Intenta con otro PDF o llena los datos a mano.", 422);
}
