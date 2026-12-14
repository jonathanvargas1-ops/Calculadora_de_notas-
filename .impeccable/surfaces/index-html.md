---
version: 2
slug: "index-html"
primary_target: "index.html"
related_targets: ["public/style.css", "public/app.js"]
---

# Surface: calculadora principal

La dirección visual vigente está en `CLAUDE.MD`, Fase 1: **Tabla clara**. Este archivo reemplaza la guía inicial estilo Apple/Linear.

Audience/job: estudiantes universitarios en Chile, principalmente en celular; registrar ramos, porcentajes y notas, y entender cuánto necesitan para aprobar o eximirse.

## Contrato de diseño

- Una página clara, compacta y de una columna.
- Fondo gris muy claro, superficies blancas, texto oscuro y líneas finas.
- Una sola tinta azul para acciones; verde, ámbar y rojo solo comunican estados.
- Números de notas en fuente monoespaciada y tabulares.
- La respuesta aparece arriba: promedio, nota para aprobar y nota para eximirse.
- Tabla simple con Evaluación, Vale, Notas y Prom; formulario único para agregar notas.
- Interfaz en español de Chile. Primero móvil, ajustada desde 360 px y revisada a 390 px.
- Inputs editables deben verse editables y tener un foco visible. Conserva controles grandes para toque y etiquetas accesibles.
- Mantén el diseño sin decoración gratuita; movimiento corto y respetuoso de `prefers-reduced-motion`.

## IA y confianza

La IA propone extracción de datos; no calcula ni guarda sin confirmación. Informa junto a la acción que el texto del PDF se envía a NVIDIA y advierte que no se suban documentos con datos personales identificables.

## Criterios de acabado

- Mantén la página útil con cuenta y sin cuenta.
- No cambies las reglas de cálculo sin actualizar `CLAUDE.MD`, los ejemplos y las pruebas.
- Al terminar un cambio, informa archivos afectados, decisión visual, verificación y limitaciones.
