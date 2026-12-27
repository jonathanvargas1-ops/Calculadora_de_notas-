# Calculadora de notas

Calcula tus notas universitarias con la **escala chilena** (1.0 a 7.0, se aprueba con 4.0):
promedio actual, nota que te falta para aprobar y para eximirte del examen.

**Úsala aquí:** https://jonathanvargas1-ops.github.io/Calculadora_de_notas-/

<img src="docs/captura.png" alt="Ramo de ejemplo con promedio 4.5, aprobar 1.9 y eximirte 6.9" width="320">

## Funciones

- Ramos con evaluaciones (controles, solemnes, laboratorios…), su % y sus notas.
- Tres resultados a la vista: **Promedio**, nota para **Aprobar** y para **Eximirte**.
- Examen opcional: eximición, % del examen y nota final.
- Aviso si los % no suman 100. Acepta "5,5" y "5.5".
- **Abierta y sin cuentas:** no guarda nada. Los datos se borran al cerrar la página o la app.
- App instalable (PWA): abre sin conexión.

## Correrla en local

Necesitas Node.js 22 o más nuevo. No hay nada que instalar.

```bash
npm start    # http://localhost:3000
npm test
```

## Publicarla

En GitHub, una sola vez: **Settings → Pages → Source: GitHub Actions**.
Desde ahí, cada cambio en `main` corre los tests y publica la carpeta `public/`.

## Estructura

```
public/        la página: index.html, style.css, app.js, calculos.js, almacen.js, pwa.js, sw.js…
herramientas/  servidor local para verla en tu computador
tests/         pruebas con node:test
```

Hecha con HTML, CSS y JavaScript, sin frameworks ni dependencias.

## Privacidad

Los ramos y las notas no salen de tu dispositivo. Detalle en [`public/privacidad.html`](public/privacidad.html).
