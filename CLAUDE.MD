# CLAUDE.md · Calculadora de notas

Este archivo es la guía completa del proyecto. Léelo entero antes de hacer cualquier cambio
y sigue las fases en orden. Al terminar cada fase, actualiza la sección **Estado** (al final).

---

## 1. Visión del producto

Aplicación web (y luego app instalable) para que estudiantes universitarios en Chile calculen
sus notas con la **escala chilena** (1.0 a 7.0, se aprueba con 4.0).

- El usuario crea una cuenta y guarda sus **ramos**. Cada ramo tiene **evaluaciones**
  (controles, solemnes, laboratorios…) con su **ponderación** (%), y cada evaluación tiene **notas**.
- La app calcula el promedio actual, la nota que falta para aprobar y si el estudiante se exime del examen.
- Interfaz en **español de Chile**. Uso en celular y notebook por igual.

### Regla de oro

> Los cálculos los hace siempre `public/calculos.js`: es determinista, no toca la pantalla y tiene tests.
> Ninguna otra parte del código calcula notas.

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

| Parte | Tecnología | Por qué |
|---|---|---|
| Frontend | HTML + CSS + JavaScript puro, **sin frameworks ni build** | Ya está hecho así; simple de mantener |
| Backend | **Node.js + Express** | Sirve la página y la API |
| Base de datos | **PostgreSQL** (librería `pg`, consultas parametrizadas) | Relacional, encaja con ramos → evaluaciones → notas |
| Login | Sesiones con cookie `httpOnly` + contraseñas con **bcrypt** (o argon2id) | Simple y seguro |
| Validación | **zod** en el servidor | Valida todo lo que entra |
| Tests | `node:test` (incluido en Node) | Sin dependencias extra |

### Estructura de carpetas

```
├── render.yaml           ← publicación en Render
├── public/               ← frontend (lo sirve Express)
│   ├── index.html, privacidad.html, style.css
│   ├── app.js            ← interfaz y eventos
│   ├── cuenta.js         ← entrar, crear cuenta, salir, borrar
│   ├── almacen.js        ← dónde viven los datos: navegador o servidor
│   ├── api.js            ← llamadas fetch al backend
│   ├── calculos.js       ← funciones puras de cálculo (compartidas con el servidor)
│   └── pwa.js, sw.js, manifest.json, iconos/
├── servidor/
│   ├── index.js          ← arranque de Express y seguridad
│   ├── config.js, db.js, validacion.js, ramosDatos.js
│   ├── rutas/            ← auth.js, ramos.js
│   └── middleware/       ← requiereLogin.js, limites.js
├── db/                   ← schema.sql, aplicar-esquema.js
└── tests/                ← calculos.test.js, api.test.js, base-pruebas.js
```

### Variables de entorno (`.env.example`)

```
PORT=3000
DATABASE_URL=postgres://usuario:clave@localhost:5432/calculadora_notas
SESSION_SECRET=cambia-esto-por-un-texto-largo-y-aleatorio
DATABASE_URL_PRUEBAS=   # base aparte para los tests (opcional en local)
DATABASE_CA=            # solo producción, si el hosting lo pide
DATABASE_SSL=           # "no" solo en redes privadas sin SSL
NODE_ENV=development
```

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

### Fase 2 · Servidor, base de datos y usuarios

1. Crear `package.json`, mover el frontend a `public/` y servirlo con Express.
2. Crear `db/schema.sql`:

```sql
CREATE TABLE usuarios (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  hash_clave    TEXT NOT NULL,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ramos (
  id                 SERIAL PRIMARY KEY,
  usuario_id         INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre             TEXT NOT NULL,
  examen_activo      BOOLEAN NOT NULL DEFAULT false,
  examen_eximicion   NUMERIC(2,1) CHECK (examen_eximicion BETWEEN 1.0 AND 7.0),
  examen_ponderacion INTEGER CHECK (examen_ponderacion BETWEEN 0 AND 100),
  examen_nota        NUMERIC(2,1) CHECK (examen_nota BETWEEN 1.0 AND 7.0),
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE evaluaciones (
  id          SERIAL PRIMARY KEY,
  ramo_id     INTEGER NOT NULL REFERENCES ramos(id) ON DELETE CASCADE,
  nombre      TEXT NOT NULL,
  ponderacion INTEGER NOT NULL CHECK (ponderacion BETWEEN 0 AND 100),
  orden       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notas (
  id            SERIAL PRIMARY KEY,
  evaluacion_id INTEGER NOT NULL REFERENCES evaluaciones(id) ON DELETE CASCADE,
  valor         NUMERIC(2,1) NOT NULL CHECK (valor BETWEEN 1.0 AND 7.0),
  etiqueta      TEXT            -- ej. "Control 2"
);
```

3. Login: registro, inicio y cierre de sesión. Contraseñas con bcrypt (costo ≥ 12).
   Sesión en cookie `httpOnly`, `secure` en producción, `sameSite: "lax"`.
4. API REST (todas bajo `/api`, todas protegidas con `requiereLogin` salvo auth):

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/api/auth/registro` | Crea usuario |
| POST | `/api/auth/login` | Inicia sesión |
| POST | `/api/auth/logout` | Cierra sesión |
| GET | `/api/auth/yo` | Usuario actual |
| GET | `/api/ramos` | Lista de ramos del usuario, con evaluaciones y notas (misma forma del modelo de datos) |
| POST | `/api/ramos` | Crea ramo |
| PATCH | `/api/ramos/:id` | Edita nombre o examen |
| DELETE | `/api/ramos/:id` | Elimina ramo |
| POST | `/api/ramos/:id/evaluaciones` | Crea evaluación |
| PATCH / DELETE | `/api/evaluaciones/:id` | Edita / elimina evaluación |
| POST | `/api/evaluaciones/:id/notas` | Agrega nota |
| DELETE | `/api/notas/:id` | Elimina nota |

5. **Cada consulta filtra por el usuario de la sesión** (ej. `WHERE ramos.usuario_id = $1`).
   Si alguien pide un id que no es suyo → responder 404 (no 403, para no revelar que existe).
6. Frontend: pantallas de registro e inicio de sesión. `api.js` reemplaza a `localStorage`.
7. **Modo sin cuenta:** quien no inicia sesión puede seguir usando la calculadora con `localStorage`.
   Al crear cuenta, ofrecer "Subir mis ramos guardados en este dispositivo".

**Listo cuando:** dos usuarios distintos no pueden ver ni tocar los datos del otro (probarlo),
y el caso de prueba da los mismos resultados que en la Fase 1.

### Fase 3 · IA que lee PDFs — DESCARTADA

Ver "Sin IA" en la sección 1.

### Fase 4 · Seguridad (revisión completa antes de publicar)

Revisar y dejar funcionando:
- [x] `helmet` activado y Content-Security-Policy sin `unsafe-inline` para scripts.
- [x] Rate limiting en `/api/auth/*` (contra fuerza bruta) y límite general en `/api`.
- [x] CORS cerrado: solo el dominio propio.
- [x] Todas las consultas SQL parametrizadas (nunca concatenar texto del usuario).
- [x] Todo `req.body`, `req.params` validado con zod / reglas antes de usarse.
- [x] Nunca usar `innerHTML` con datos del usuario (usar `textContent`).
- [x] `.env` en `.gitignore`. Ninguna clave en el código ni en el frontend.
- [x] Errores al usuario sin detalles internos. Logs sin contraseñas ni notas.
- [x] Cookies `httpOnly`, `secure` en producción, `sameSite`.
- [x] Prueba manual: usuario A no puede leer, editar ni borrar datos de usuario B (cambiando ids a mano).
- [x] `npm audit` sin vulnerabilidades altas.
- [x] Página de privacidad simple: qué se guarda (correo, ramos y notas) y cómo borrar la cuenta
      (`DELETE /api/auth/cuenta`).
- [x] HTTPS obligatorio en producción y certificado de PostgreSQL verificado.
- [x] Los tests se niegan a correr contra una base remota (salvo `DATABASE_URL_PRUEBAS`).

### Fase 5 · App instalable (PWA)

1. `manifest.json` con nombre, íconos (192 y 512 px), colores de la paleta y `display: standalone`.
2. `sw.js`: guardar en caché los archivos estáticos para que la página abra rápido y sin conexión
   (los datos de la API siempre se piden en línea).
3. Botón o aviso "Instalar app".

**Listo cuando:** se puede instalar desde el navegador del celular y abre como app.
(Publicar en Play Store o App Store queda para después.)

### Fase 6 · Publicación

Opción elegida por simple y gratis: **Render** (servidor) + **Neon** (PostgreSQL). La base gratuita de Render
se borra al mes; la de Neon no vence. `render.yaml` ya trae la configuración.

1. [ ] Crear la base en Neon y copiar su `DATABASE_URL`.
2. [ ] En Render: New → Blueprint → este repositorio, y pegar `DATABASE_URL`. Las tablas se crean solas al publicar.
3. [ ] Probar en producción: registro → crear ramo → notas → cálculos → borrar cuenta.
4. [ ] Instalar la app en un Android y un iPhone reales.
5. [ ] Respaldo: el plan gratis de Neon solo permite volver 6 horas atrás. Con usuarios reales, programar un `pg_dump`.

Límites del plan gratis: tras 15 minutos sin visitas el servidor se duerme y la primera visita tarda cerca de 1 minuto.

---

## 5. Convenciones de código

- Nombres de variables, funciones, archivos y rutas **en español**, claros y sin abreviar
  (`ponderacion`, `notaNecesaria`, `evaluacionSugerida`).
- Comentarios en español simple. Explicar el **porqué** cuando no es obvio.
- Funciones cortas y reutilizables. No duplicar lógica: los cálculos viven solo en `calculos.js`.
- Mantener siempre la forma del modelo de datos (`nombre`, `ponderacion`, `notas`, `examen`)
  entre frontend y API.
- Textos de la interfaz en español de Chile, cortos y directos.
- Datos de ejemplo siempre marcados como "ejemplo".
- Después de cada cambio, correr `node --test` y probar a mano el caso de prueba obligatorio.

---

## 6. Estado

> Actualizar esta sección al terminar cada fase.

- [x] Fase 1 · Tabla clara — `public/calculos.js` (puro) + `tests/calculos.test.js` (20 tests).
      Nota: la "nota necesaria" usa la suma real de % como base; con 100% da lo mismo que la fórmula de la regla 3.
- [x] Fase 2 · Servidor, base de datos y usuarios — Express 5 + pg + sesiones en Postgres (tabla `sesiones`).
      `bcryptjs` (costo 12). Extra: `POST /api/ramos/importar` (subir ramos del dispositivo).
      `tests/api.test.js` (7 tests) prueba que A no puede tocar datos de B.
      Comandos: `npm run dev`, `npm test`, `npm run db:esquema`.
- [x] Fase 3 · IA — descartada y retirada del código. Las bases antiguas pueden conservar la tabla `usos_ia`, sin uso.
- [x] Fase 4 · Seguridad — checklist completo arriba.
      Nota: el registro responde 409 si el correo ya existe (revela que existe; se aceptó por claridad para el usuario).
- [x] Fase 5 · PWA — `manifest.json`, `sw.js` (la API nunca se guarda en caché), `pwa.js` (botón "Instalar app").
      Chrome la marca instalable y abre sin conexión. Al cambiar archivos estáticos, subir `VERSION` en `sw.js`.
- [ ] Fase 6 · Publicación — `render.yaml` y `README.md` listos. Faltan los pasos de la Fase 6 (piden cuentas del dueño).

### Pendientes conocidos

- No hay "olvidé mi clave": requiere un servicio para enviar correos. Hoy, quien la olvida pierde el acceso.
- Falta probar con un lector de pantalla y en celulares reales.

---

## 7. Revisión externa (ChatGPT, PR #1) · verificada contra el código

ChatGPT revisó el proyecto el 14-12-2026. Su apartado llegó cortado; esto es lo que quedó tras comprobar cada punto:

- [x] La nota se valida antes de redondear: 0.96 y 7.04 se rechazan.
- [x] Si el servidor falla al borrar, el dato no desaparece de la pantalla (él lo arregló en evaluaciones; se extendió a notas y ramos).
- [x] Certificado de PostgreSQL verificado, HTTPS obligatorio y tests lejos de producción.
- [x] El % del examen va de 1 a 99 en la interfaz y en el servidor; un 0 o un 100 se toman como vacío.
- [x] Accesibilidad básica revisada en Chrome: contraste de textos, nombres de botones y campos, agregar notas con teclado, anchos de 320 a 1280 px.
- [x] Sus puntos sobre IA ya no aplican.
- [ ] Respaldos: ver Fase 6.

Además se corrigió un error que nadie había visto: por la coma flotante, cerca de 2 de cada 1.000 promedios
terminados en 5 bajaban una décima (4.65 → 4.6). Arreglado en `redondear`, con test.
