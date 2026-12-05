# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML, CSS and plain JavaScript, no framework or build step (set in CLAUDE.md). Data is kept in the browser with `localStorage`. May later be published on GitHub Pages so classmates can use it.

## Users

University students in Chile: the owner and their classmates. They open it on a phone right after a grade is published, or on a laptop while planning the semester, to answer "how am I doing in this course, and what do I still need?".

## Product Purpose

A grade calculator for the Chilean scale (1.0 to 7.0, passing grade 4.0). Students add their courses (ramos), each course's evaluation groups (laboratorios, entregas, pruebas…) with their weights, and the individual grades inside each group. The page computes the presentation grade, whether the student is exempt from the exam, and the grade still needed to pass. Success: a student never has to do the weighted average by hand again.

## Positioning

It models a course the way a Chilean university actually grades it: groups of grades averaged inside, groups weighted against each other, then an exemption threshold and an exam weight. Generic average calculators stop at a flat list of grade + percentage.

## Operating Context

- Grades arrive one at a time over the semester; the student comes back repeatedly to add one more grade to an existing group.
- Several courses are tracked at once during a semester.
- Used on phones and laptops about equally.

## Capabilities and Constraints

- Scale 1.0–7.0, one decimal; passing grade 4.0.
- Course → evaluation groups (name, weight %) → list of grades. A group with one grade is just a list of one; a group's grade is the simple average of its grades.
- Groups without grades are pending: the page computes the grade needed in the pending weight to reach 4.0.
- Optional per course: exemption grade (e.g. 5.0) and exam weight (e.g. 30%). Presentation grade ≥ exemption → exempt, final = presentation. Otherwise final = presentation × (1 − exam%) + exam × exam%, and the page shows the exam grade needed for 4.0.
- Warn when group weights do not add up to 100%.
- Owner is learning web development (knows C++ and Java); code should stay readable and commented in simple Spanish.
- UI copy is in Spanish (Chile).

## Brand Commitments

- Minimalist and simple, at the owner's explicit request.
- Visual direction: the category standard, played straight (owner chose it on 2026-12-05 after seeing a warm consumer-app build and two rounds of distinctive directions). Quality bar: Apple's own apps (Reminders, Health), Notion, Linear / Vercel.
- Every editable field must look editable (owner found the borderless % field unclear).
- Motion follows Emil Kowalski's design-engineering guidance (short, purposeful, ease-out, transform/opacity only), at the owner's explicit request.

## Evidence on Hand

None. No real course data; any sample data shown must be labeled as an example.

## Product Principles

1. The answer first: the grade you need, and whether you pass, is the most visible thing on a course.
2. Adding a grade is the most frequent action; it must take one tap and a number.
3. Mirror how the course is really graded; never make the student pre-average anything.
4. Nothing is lost: data persists between visits.
