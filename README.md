# Calculadora de notas

Calcula tus notas universitarias con la **escala chilena** (1.0 a 7.0, se aprueba con 4.0):
promedio actual, nota que te falta para aprobar y para eximirte del examen.
Opcional: sube el programa del curso o tus notas en PDF y la IA te propone los datos.

<img src="docs/captura.png" alt="Ramo de ejemplo con promedio 4.5, aprobar 1.9 y eximirte 6.9" width="320">

## Funciones

- Ramos con evaluaciones (controles, solemnes, laboratorios…), su % y sus notas.
- Tres resultados a la vista: **Promedio**, nota para **Aprobar** y para **Eximirte**.
- Examen opcional: eximición, % del examen y nota final.
- Aviso si los % no suman 100. Acepta "5,5" y "5.5".
- **Sin cuenta:** todo se guarda en el navegador. **Con cuenta:** se guarda en línea y puedes subir tus ramos del dispositivo.
- **IA (con cuenta):** lee el PDF del programa (evaluaciones, %, examen) o el PDF de tus notas y te muestra una
  propuesta que revisas antes de guardar. La IA solo extrae datos: **los cálculos los hace siempre el código** (`public/calculos.js`).
- App instalable (PWA): abre sin conexión.

## Stack

| Parte | Tecnología |
|---|---|
| Frontend | HTML + CSS + JavaScript (módulos), sin frameworks ni build |
| Backend | Node.js + Express 5 |
| Base de datos | PostgreSQL (`pg`, consultas parametrizadas) |
| Login | Sesiones con cookie `httpOnly` guardadas en Postgres, claves con bcrypt |
| Validación | zod |
| IA | API de NVIDIA (build.nvidia.com, gratuita para probar): el servidor saca el texto del PDF (`unpdf`) y la IA lo ordena en JSON |
| Tests | `node:test` |

## Correrlo en local

Necesitas Node.js 22.9 o más nuevo y PostgreSQL.

```bash
npm install
cp .env.example .env          # y completa DATABASE_URL y SESSION_SECRET
createdb calculadora_notas    # o créala desde pgAdmin
npm run db:esquema            # crea las tablas
npm run dev                   # http://localhost:3000
```

Para la IA agrega `NVIDIA_API_KEY` en `.env` (se saca gratis en build.nvidia.com). Opcional: `NVIDIA_MODEL`,
por defecto `nvidia/nemotron-3-ultra-550b-a55b`, e `IA_LIMITE_DIARIO`, por defecto 10 lecturas por usuario al día.
Sin clave, todo lo demás funciona. Los PDFs escaneados (fotos, sin texto) no se pueden leer con IA: se llenan a mano.

### Tests

```bash
npm test
```

- `tests/calculos.test.js`: cálculos, incluido el caso obligatorio (promedio 4.5 · aprobar 1.9 · eximirte 6.9).
- `tests/api.test.js`: API y que un usuario no pueda ver ni tocar datos de otro.
- `tests/ia-*.test.js`: validación de lo que devuelve la IA y sus rutas (con una IA simulada, sin costo).

Los tests de API usan la base de `DATABASE_URL` y borran sus usuarios de prueba al terminar.
PDFs de ejemplo para probar la IA a mano: `node tests/pdfs/crear-pdfs.js`.

## Estructura

```
public/      página (index.html, style.css, app.js, calculos.js, almacen.js, api.js, cuenta.js, ia.js, sw.js…)
servidor/    Express: index.js, db.js, rutas/, ia/, middleware/
db/          schema.sql y aplicar-esquema.js
tests/       pruebas con node:test
```

## Privacidad

Los PDFs se procesan en memoria y no se guardan. Detalle en [`public/privacidad.html`](public/privacidad.html).
