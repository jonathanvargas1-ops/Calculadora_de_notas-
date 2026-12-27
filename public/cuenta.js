// =========================================================
// Cuenta: entrar, crear cuenta, salir, borrar cuenta.
// Sin cuenta la app sigue funcionando con localStorage.
// =========================================================

import { cuenta, ramosApi } from "./api.js";
import { AlmacenLocal, AlmacenRemoto, leerRamosLocales, ramosLocalesParaSubir, CLAVE_GUARDADO } from "./almacen.js";

const $ = (id) => document.getElementById(id);

let usuarioActual = null;
let modoRegistro = false;
let app = null; // { usarAlmacen, almacenActual, mostrarAviso }

// ---------- Barra de cuenta ----------

function dibujarBarra() {
    $("textoCuenta").textContent = usuarioActual ? usuarioActual.email : "Guardado en este dispositivo";
    $("botonCuenta").textContent = usuarioActual ? "Mi cuenta" : "Entrar";
    document.body.dataset.sesion = usuarioActual ? "si" : "no";
}

$("botonCuenta").addEventListener("click", () => {
    if (usuarioActual) {
        $("emailMiCuenta").textContent = usuarioActual.email;
        $("formularioBorrarCuenta").reset();
        $("errorBorrar").hidden = true;
        $("dialogoMiCuenta").showModal();
    } else {
        abrirEntrar(false);
    }
});

// ---------- Entrar / crear cuenta ----------

function abrirEntrar(registro = false, mensaje = "") {
    cambiarModo(registro);
    $("formularioCuenta").reset();
    mostrarErrorCuenta(mensaje);
    $("dialogoEntrar").showModal();
    $("campoEmail").focus();
}

function cambiarModo(registro) {
    modoRegistro = registro;
    $("tituloEntrar").textContent = registro ? "Crear cuenta" : "Entrar";
    $("botonEnviarCuenta").textContent = registro ? "Crear cuenta" : "Entrar";
    $("pestanaEntrar").setAttribute("aria-selected", String(!registro));
    $("pestanaRegistro").setAttribute("aria-selected", String(registro));
    $("campoClave").setAttribute("autocomplete", registro ? "new-password" : "current-password");
    $("ayudaClave").hidden = !registro;
    mostrarErrorCuenta("");
}

$("pestanaEntrar").addEventListener("click", () => cambiarModo(false));
$("pestanaRegistro").addEventListener("click", () => cambiarModo(true));

function mostrarErrorCuenta(texto) {
    $("errorCuenta").textContent = texto;
    $("errorCuenta").hidden = !texto;
}

$("formularioCuenta").addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const email = $("campoEmail").value.trim();
    const clave = $("campoClave").value;
    if (!email.includes("@")) return mostrarErrorCuenta("Escribe un correo válido.");
    if (clave.length < 8) return mostrarErrorCuenta("La clave debe tener al menos 8 caracteres.");

    const boton = $("botonEnviarCuenta");
    boton.disabled = true;
    try {
        const respuesta = modoRegistro ? await cuenta.registro(email, clave) : await cuenta.login(email, clave);
        usuarioActual = respuesta.usuario;
        $("dialogoEntrar").close();
    } catch (error) {
        mostrarErrorCuenta(error.message);
        return;
    } finally {
        boton.disabled = false;
    }
    // El diálogo ya se cerró: si falla la carga de los ramos, el error va en el aviso de abajo
    try {
        await entrarConCuenta();
    } catch (error) {
        app.mostrarAviso(error.message, true);
    }
});

// Pasa al modo con cuenta. Si hay ramos guardados en el dispositivo, ofrece subirlos.
async function entrarConCuenta() {
    dibujarBarra();
    await app.usarAlmacen(new AlmacenRemoto());
    const locales = leerRamosLocales();
    if (locales.length > 0) {
        $("textoSubirLocales").textContent =
            "Tienes " + locales.length + (locales.length === 1 ? " ramo guardado" : " ramos guardados") +
            " sin cuenta. Si los subes, quedan en tu cuenta y se borran de este dispositivo.";
        $("dialogoSubirLocales").showModal();
    }
}

$("botonNoSubir").addEventListener("click", () => $("dialogoSubirLocales").close());

$("botonSubirLocales").addEventListener("click", async () => {
    const boton = $("botonSubirLocales");
    boton.disabled = true;
    try {
        await ramosApi.importar(ramosLocalesParaSubir(leerRamosLocales()));
        localStorage.removeItem(CLAVE_GUARDADO);
        $("dialogoSubirLocales").close();
        await app.usarAlmacen(new AlmacenRemoto());
        app.mostrarAviso("Listo: tus ramos están en tu cuenta.");
    } catch (error) {
        app.mostrarAviso(error.message, true);
    } finally {
        boton.disabled = false;
    }
});

// ---------- Salir y borrar cuenta ----------

async function volverASinCuenta(mensaje) {
    usuarioActual = null;
    dibujarBarra();
    await app.usarAlmacen(new AlmacenLocal());
    if (mensaje) app.mostrarAviso(mensaje);
}

$("botonSalir").addEventListener("click", async () => {
    const almacen = app.almacenActual();
    if (almacen.vaciarPendientes) await almacen.vaciarPendientes();
    try {
        await cuenta.logout();
    } catch {
        // si no hay conexión igual salimos en este dispositivo
    }
    $("dialogoMiCuenta").close();
    await volverASinCuenta("Cerraste sesión.");
});

$("formularioBorrarCuenta").addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const clave = $("campoClaveBorrar").value;
    try {
        await cuenta.borrar(clave);
        $("dialogoMiCuenta").close();
        await volverASinCuenta("Tu cuenta y tus datos fueron borrados.");
    } catch (error) {
        $("errorBorrar").textContent = error.message;
        $("errorBorrar").hidden = false;
    }
});

// ---------- Errores de guardado ----------

window.addEventListener("error-guardado", (evento) => {
    const error = evento.detail;
    if (error?.estado === 401) {
        // La sesión venció: volvemos a pedir el login
        usuarioActual = null;
        dibujarBarra();
        abrirEntrar(false, "Tu sesión se cerró. Entra de nuevo para seguir guardando.");
        return;
    }
    app.mostrarAviso(error?.message || "No se pudo guardar. Intenta de nuevo.", true);
});

// Antes de cerrar la pestaña, mandar lo que falte guardar
window.addEventListener("pagehide", () => {
    const almacen = app?.almacenActual();
    if (almacen?.vaciarPendientes) almacen.vaciarPendientes({ alCerrar: true });
});

// ---------- Inicio ----------

// Decide el modo: con cuenta (si hay sesión) o sin cuenta.
export async function iniciarCuenta(funcionesApp) {
    app = funcionesApp;
    try {
        const respuesta = await cuenta.yo();
        usuarioActual = respuesta.usuario;
    } catch {
        usuarioActual = null; // sin servidor (o sin internet): modo sin cuenta
        if (!navigator.onLine) {
            app.mostrarAviso("Sin conexión: ves lo guardado en este dispositivo. Tus ramos de la cuenta vuelven con internet.");
        }
    }
    dibujarBarra();
    if (usuarioActual) {
        try {
            await app.usarAlmacen(new AlmacenRemoto());
            return;
        } catch (error) {
            app.mostrarAviso(error.message, true);
        }
    }
    await app.usarAlmacen(new AlmacenLocal());
}
