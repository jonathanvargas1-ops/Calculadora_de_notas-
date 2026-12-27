# CLAUDE.md · Calculadora de notas

Este archivo es la guía completa del proyecto. Léelo entero antes de hacer cualquier cambio
y sigue las fases en orden. Al terminar cada fase, actualiza la sección **Estado** (al final).

---

## 1. Visión del producto

Aplicación web (y luego app instalable) para que estudiantes universitarios en Chile calculen
sus notas con la **escala chilena** (1.0 a 7.0, se aprueba con 4.0).

- Es **abierta**: se entra y se usa, sin cuenta. El usuario anota sus **ramos**. Cada ramo tiene **evaluaciones**
  (controles, solemnes, laboratorios…) con su **ponderación** (%), y cada evaluación tiene **notas**.
- La app calcula el promedio actual, la nota que falta para aprobar y si el estudiante se exime del examen.
- Interfaz en **español de Chile**. Uso en celular y notebook por igual.

### Regla de oro

> Los cálculos los hace siempre `public/calculos.js`: es determinista, no toca la pantalla y tiene tests.
> Ninguna otra parte del código calcula notas.

### Sin cuentas ni guardado (decisión del dueño, 27-12-2026)

La app no guarda nada: los datos duran mientras la pestaña o la app está abierta, en un solo dispositivo.
Por eso usa `sessionStorage` (aguanta recargar la página) y **no** `localStorage`, cookies ni servidor.
No volver a agregar cuentas, base de datos ni guardado permanente sin que el dueño lo pida.
El código con cuentas (Express + PostgreSQL) quedó en el commit `bcb74df`.

### Sin IA (decisión del dueño, 26-12-2026)

La lectura de PDFs con IA se construyó, se probó y **se sacó**. No volver a agregarla sin que el dueño lo pida.
Motivo: la clave gratuita de NVIDIA es solo para pruebas (no para una app pública), no permite enviar datos
personales y NVIDIA puede usar el texto para mejorar sus modelos. El código quedó en el commit `25bdcf4`.

---

## 2. Datos y cálculos

### Modelo de datos actual (se mantiene la misma forma en todo el proyecto)

```js
{
  id: "r-abc",
  nombre: "Cálculo I",
  evaluaciones: [
    { id: "e-xyz", nombre: "Laboratorios", ponderacion: 30,
      notas: [ { id: "n-1", valor: 5.5 } ] }
  ],
  examen: { activo: false, eximicion: "", ponderacion: "", nota: "" }
}
```

### Reglas de cálculo (no cambiarlas sin pedirlo)

1. Promedio de una evaluación = promedio simple de sus notas.
2. Promedio actual del ramo = Σ(promedio × %) / Σ(% de las evaluaciones que ya tienen notas).
3. Evaluaciones sin notas = **pendientes**. Nota necesaria en lo pendiente para llegar a 4.0:
   `(4.0 × 100 − acumulado) / % pendiente`, redondeada **hacia arriba** a 1 decimal.
4. Examen (opcional): si presentación ≥ eximición → eximido, final = presentación.
   Si no: `final = presentación × (1 − %ex) + examen × %ex`, y se muestra la nota de examen necesaria para 4.0.
5. Aviso si los % no suman 100. Notas con 1 decimal, entre 1.0 y 7.0.

**Caso de prueba obligatorio:** Laboratorios 30% (5.5, 6.0) · Entrega final 20% (sin notas) · Pruebas 50% (3.8)
→ promedio actual **4.5** (80% evaluado) · para aprobar **1.9** · para eximirse con 5.0 **6.9**.

---

## 3. Stack y arquitectura

HTML + CSS + JavaScript puro, **sin frameworks, sin build y sin dependencias**. Todo corre en el navegador.
Se publica en **GitHub Pages**. Los tests usan `node:test`, incluido en Node.

```
├── .github/workflows/publicar.yml  ← corre los tests y publica public/ con cada cambio en main
├── public/                         ← la página completa
│   ├── index.html, privacidad.html, style.css
│   ├── app.js                      ← interfaz y eventos
│   ├── almacen.js                  ← los datos, en sessionStorage
│   ├── calculos.js                 ← funciones puras de cálculo
│   └── pwa.js, sw.js, manifest.json, iconos/
├── herramientas/servidor-local.js  ← para ver la página en el computador (npm start)
└── tests/                          ← calculos.test.js, almacen.test.js
```

GitHub Pages sirve la página en una subcarpeta: las rutas siempre **relativas** (`iconos/…`, nunca `/iconos/…`).

---

## 4. Plan de trabajo por fases

Haz las fases **en orden**. No empieces una fase sin terminar y probar la anterior.

### Fase 1 · Diseño "Tabla clara" (solo frontend)

Pasar la página al diseño elegido. Usar `tabla-clara.css` como base.

- **Cabecera:** etiqueta chica "RAMO", nombre del ramo grande, botón para cambiar de ramo.
- **3 cuadros de resultado lado a lado:** Promedio (negro) · Aprobar (verde) · Eximirte (ámbar),
  números en fuente monoespaciada. Debajo: "Lo de verde y amarillo es lo que necesitas en el X% pendiente."
- **Tabla de evaluaciones** con 4 columnas: `Evaluación | Vale | Notas | Prom` (grilla `1fr 52px 96px 44px`).
  Fila de títulos arriba y fila **Total** abajo (verde si suma 100%, rojo si no).
  Notas bajo 4.0 en rojo. Pendientes con texto "pendiente" y "—" en el promedio.
- Campo **Vale** (%) con borde visible (debe notarse que se puede editar).
- **Formulario único "Agregar nota":** `select` de evaluación + campo de nota + botón "Guardar nota".
- **Abajo:** botones "+ Evaluación" y "Examen · 30%" (abre la configuración del examen).
- Poco texto, directo al grano.

**Paleta:**
```css
--fondo: #f6f7f9;  --superficie: #ffffff;
--texto: #16181d;  --texto-suave: #3f4550;  --texto-tenue: #5f6672;
--linea: #e3e5e9;  --linea-fila: #eef0f3;   --borde-campo: #cfd3d9;
--accion: #3b5bdb; --exito: #15803d; --aviso: #b45309; --peligro: #c1121f;
```

Tareas:
1. Separar los cálculos de `script.js` en `calculos.js` (funciones puras, sin DOM).
2. Crear `tests/calculos.test.js` con el caso de prueba obligatorio y casos borde
   (sin notas, todo evaluado, eximido, no eximido, % ≠ 100, notas fuera de rango).
3. Rehacer los moldes del HTML y el CSS con el diseño nuevo.
4. Adaptar `app.js` para llenar los 3 cuadros, crear filas y manejar el formulario único.

**Listo cuando:** los tests pasan, el caso de prueba se ve bien en celular (390 px) y notebook,
y todo lo que funcionaba antes sigue funcionando.

### Fase 2 · Servidor, base de datos y usuarios — DESCARTADA

Ver "Sin cuentas ni guardado" en la sección 1.

### Fase 3 · IA que lee PDFs — DESCARTADA

Ver "Sin IA" en la sección 1.

### Fase 4 · Seguridad

- [x] Content-Security-Policy en cada HTML: solo archivos del propio sitio, sin scripts en línea.
- [x] Nunca usar `innerHTML` con datos del usuario (usar `textContent`).
- [x] Sin dependencias, cookies ni rastreadores. Ninguna clave en el código. `.env` en `.gitignore`.
- [x] El service worker guarda solo los archivos de la página y borra solo sus propias cachés
      (en GitHub Pages todos los proyectos de una cuenta comparten dominio).
- [x] Página de privacidad.

### Fase 5 · App instalable (PWA)

`manifest.json`, `sw.js` (abre sin conexión; con internet siempre usa la versión nueva) y botón "Instalar app".

### Fase 6 · Publicación en GitHub Pages

1. [x] En GitHub: Settings → Pages → Source: **GitHub Actions** (una sola vez).
2. [x] Subir a `main`: los tests corren y la página se publica sola.
3. [x] Probar la dirección publicada con el caso de prueba obligatorio (27-12-2026, en Chrome).
4. [ ] Instalar la app en un Android y un iPhone reales.

(Publicar en Play Store o App Store queda para después.)

---

## 5. Convenciones de código

- Nombres de variables, funciones, archivos y rutas **en español**, claros y sin abreviar
  (`ponderacion`, `notaNecesaria`, `evaluacionSugerida`).
- Comentarios en español simple. Explicar el **porqué** cuando no es obvio.
- Funciones cortas y reutilizables. No duplicar lógica: los cálculos viven solo en `calculos.js`.
- Mantener siempre la forma del modelo de datos (`nombre`, `ponderacion`, `notas`, `examen`).
- Textos de la interfaz en español de Chile, cortos y directos.
- Datos de ejemplo siempre marcados como "ejemplo".
- Después de cada cambio, correr `npm test` y probar a mano el caso de prueba obligatorio.

---

## 6. Estado

> Actualizar esta sección al terminar cada fase.

- [x] Fase 1 · Tabla clara — `public/calculos.js` (puro) + `tests/calculos.test.js` (20 tests).
      Nota: la "nota necesaria" usa la suma real de % como base; con 100% da lo mismo que la fórmula de la regla 3.
- [x] Fases 2 y 3 · Cuentas e IA — descartadas y retiradas del código.
- [x] Fase 4 · Seguridad.
- [x] Fase 5 · PWA — Chrome la marca instalable y abre sin conexión.
- [ ] Fase 6 · Publicación — en línea en https://jonathanvargas1-ops.github.io/Calculadora_de_notas-/ · falta instalarla en celulares reales.

### Pendientes conocidos

- Falta probar con un lector de pantalla y en celulares reales.
- Si el celular cierra la app en segundo plano para ahorrar memoria, los datos se pueden perder.

---

## 7. Revisión externa (ChatGPT, PR #1) · verificada contra el código

ChatGPT revisó el proyecto el 14-12-2026. Sus puntos sobre IA, servidor y base de datos ya no aplican. Los vigentes:

- [x] La nota se valida antes de redondear: 0.96 y 7.04 se rechazan.
- [x] El % del examen va de 1 a 99 en la interfaz.
- [x] Accesibilidad básica revisada en Chrome: contraste de textos, nombres de botones y campos, agregar notas con teclado, anchos de 320 a 1280 px.

Además se corrigió un error que nadie había visto: por la coma flotante, cerca de 2 de cada 1.000 promedios
terminados en 5 bajaban una décima (4.65 → 4.6). Arreglado en `redondear`, con test.

### Segunda revisión de ChatGPT (27-12-2026, commit 59573fc)

Se comprobaron sus 6 hallazgos ejecutando el código; todos eran reales.

- [x] Si los % no suman 100, los cuadros dicen "provisional" / "por ahora". El cálculo no cambió.
- [x] Un % o un dato de examen inválido explica el rango y qué valor se sigue usando.
- [x] Con campos de examen vacíos se avisa que se usa 5,0 y 30%.
- [x] Si el navegador bloquea `sessionStorage`, arriba dice "se borran al cerrar o recargar".
- [x] El % en 0 se distingue de un % sin escribir (`""` en el modelo de datos).
- [x] Borrar en dos toques ya no vence a los 3 segundos; se cancela tocando fuera o con Escape.
- [x] El iPad también muestra "Instalar app" (falta confirmarlo en uno real).
- [ ] **Decisión del dueño:** la nota necesaria apunta a 4,0 exacto, pero la nota final se redondea (3,95 → 4,0).
      Por eso a veces se pide una o más décimas de más, y con presentación 2,7 y examen 30% dice "no alcanza"
      aunque un 7,0 da 3,99 → 4,0. No cambiar la regla 3 sin su respuesta.
- Idea para después: simulador de escenarios ("¿y si me saco un…?").
