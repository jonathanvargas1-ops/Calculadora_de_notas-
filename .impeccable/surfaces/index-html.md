---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface: index.html (calculadora de notas)

Scope: the whole app, one page. Mode: Operate.
Audience/job: Chilean university students on phone or laptop; add courses, evaluation groups with weights, grades; read presentation grade, exemption and the grade still needed.
Constraints: static HTML/CSS/JS, localStorage, Spanish UI. Owner rejected the warm consumer-app build as too plain and ugly, and found the % field unclear.

## Direction contract

THESIS: The category standard, played straight at the craft level of Apple's own apps, Notion and Linear: nothing invented, everything measured. Each course card answers first (Necesitas X / Aprobado / Eximido).

OWN-WORLD: Apple grouped-list grey ground (#f5f5f7), white inset groups with 14px radius and hairline borders, system font stack (SF / Segoe), tabular numerals, near-black ink with one measured grey for secondary text, a single blue for actions and focus, green/red only for pass/fail meaning. Linear-style hairlines and precise 4px spacing grid.

STORY: The student sees each course status at a glance, taps a clearly bordered field, types a number, and the status updates instantly; the weight meter must land on 100%.

FIRST VIEWPORT: Large title "Mis ramos" with a short subtitle; single column (max 42rem) of course cards: name, status block, weight meter, an inset grouped list of evaluations (name, "Vale [30 %]" bordered field, grade chips with an add field, average), exam settings row. Primary action "Agregar ramo" as a filled blue button in a floating bottom bar.

FORM: canon (standing exit, chosen by user in bolder round 2); seed:5bea3a906fd8142d. Signature: quiet, precise motion: chips and rows fade/scale in at 200ms ease-out, exits faster, status number cross-fades with 2px blur; press scale .97.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
