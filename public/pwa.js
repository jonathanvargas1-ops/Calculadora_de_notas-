// App instalable: registra el service worker y muestra el botón "Instalar app".

const botonInstalar = document.getElementById("botonInstalar");
let pedidoInstalacion = null;

const yaInstalada = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
// En iPhone/iPad no existe el aviso automático: se explica cómo hacerlo a mano.
// El iPad se presenta como un Mac: se distingue porque tiene pantalla táctil.
const esIos = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function iniciarPwa({ mostrarAviso }) {
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
        const registrar = () =>
            navigator.serviceWorker.register("sw.js").catch(() => {
                // sin service worker la página igual funciona (solo no abre sin conexión)
            });
        // Se registra después de cargar todo, para no competir con la carga de la página
        if (document.readyState === "complete") registrar();
        else window.addEventListener("load", registrar);
    }

    if (yaInstalada) return;

    // Chrome/Edge/Android: el navegador avisa cuando se puede instalar
    window.addEventListener("beforeinstallprompt", (evento) => {
        evento.preventDefault();
        pedidoInstalacion = evento;
        botonInstalar.hidden = false;
    });

    if (esIos) botonInstalar.hidden = false;

    botonInstalar.addEventListener("click", async () => {
        if (pedidoInstalacion) {
            pedidoInstalacion.prompt();
            await pedidoInstalacion.userChoice;
            pedidoInstalacion = null;
            botonInstalar.hidden = true;
        } else if (esIos) {
            mostrarAviso("En Safari: toca Compartir y luego \"Agregar a inicio\".");
        }
    });

    window.addEventListener("appinstalled", () => {
        botonInstalar.hidden = true;
        mostrarAviso("App instalada. Ábrela desde tu pantalla de inicio.");
    });
}
