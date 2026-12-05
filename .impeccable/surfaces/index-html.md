---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface: index.html (calculadora de notas)

Scope: the whole app, one page. Mode: Operate.
Audience/job: Chilean university students on phone or laptop; add courses, evaluation groups with weights, grades; read presentation grade, exemption and the grade still needed.
Constraints: static HTML/CSS/JS, localStorage, Spanish UI, minimalist and simple, Emil-style motion.

## Direction contract

THESIS: The answer first. Each course is one warm card whose top slot always says what you need (or that you passed); the generic flat "grade + %" table is refused in favour of groups of grades that average themselves.

OWN-WORLD: Warm apricot-tinted ground, white cards with large soft radii and an offset soft shadow, a rounded humanist sans (Nunito) with tabular numerals, plain friendly Spanish labels. One saturated cobalt action colour only on things you can press; green/red only for pass/fail meaning. Pending groups are drawn with a dashed outline, graded ones solid.

STORY: The student sees each course's status at a glance, taps a group, types a number, and the status updates instantly; weights fill a meter that must land exactly on 100%.

FIRST VIEWPORT: Header "Mis ramos" with a one-line summary; a single column of course cards (max ~40rem), each: editable name, big status slot (Necesitas X / Aprobado / Eximido), weight meter, group rows with grade chips and an inline add field. A persistent thumb-reachable bottom bar holds the primary action "Agregar ramo". Empty state teaches the model with an example.

FORM: challenger digital-design-canon-warm-consumer-app-surface (chosen by user over assigned grounded direction 6 "pizarra"); seed:5bea3a906fd8142d. Signature interaction: grade chips pop in (scale .95 + opacity, ease-out 200ms) and the status number cross-fades with a 2px blur when it changes; press feedback scale .97.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
