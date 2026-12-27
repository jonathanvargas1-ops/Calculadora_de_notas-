# Calculadora de notas

Calcula tus notas universitarias con la **escala chilena** (1.0 a 7.0, se aprueba con 4.0):
promedio actual, nota que te falta para aprobar y para eximirte del examen.

<img src="docs/captura.png" alt="Ramo de ejemplo con promedio 4.5, aprobar 1.9 y eximirte 6.9" width="320">

## Funciones

- Ramos con evaluaciones (controles, solemnes, laboratorios…), su % y sus notas.
- Tres resultados a la vista: **Promedio**, nota para **Aprobar** y para **Eximirte**.
- Examen opcional: eximición, % del examen y nota final.
- Aviso si los % no suman 100. Acepta "5,5" y "5.5".
- **Sin cuenta:** todo se guarda en el navegador. **Con cuenta:** se guarda en línea y puedes subir tus ramos del dispositivo.
- App instalable (PWA): abre sin conexión.

## Stack

| Parte | Tecnología |
|---|---|
| Frontend | HTML + CSS + JavaScript (módulos), sin frameworks ni build |
| Backend | Node.js + Express 5 |
| Base de datos | PostgreSQL (`pg`, consultas parametrizadas) |
| Login | Sesiones con cookie `httpOnly` guardadas en Postgres, claves con bcrypt |
| Validación | zod |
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

### Tests

```bash
npm test
```

- `tests/calculos.test.js`: cálculos, incluido el caso obligatorio (promedio 4.5 · aprobar 1.9 · eximirte 6.9).
- `tests/api.test.js`: API y que un usuario no pueda ver ni tocar datos de otro.

Los tests de API usan `DATABASE_URL_PRUEBAS` o, si no está, la base de `DATABASE_URL` solo cuando es de este computador.
Borran sus usuarios de prueba al terminar.

## Publicarlo gratis

1. Crea una base en [Neon](https://neon.com) y copia su `DATABASE_URL`.
2. En [Render](https://render.com): **New → Blueprint**, elige este repositorio y pega la `DATABASE_URL`.
   `render.yaml` configura el resto y las tablas se crean solas.

En el plan gratis el servidor se duerme tras 15 minutos sin visitas; la siguiente tarda cerca de 1 minuto en abrir.

## Estructura

```
public/      página (index.html, style.css, app.js, calculos.js, almacen.js, api.js, cuenta.js, sw.js…)
servidor/    Express: index.js, db.js, rutas/, middleware/
db/          schema.sql y aplicar-esquema.js
tests/       pruebas con node:test
```

## Privacidad

Sin cuenta, los datos no salen del navegador. Detalle en [`public/privacidad.html`](public/privacidad.html).
