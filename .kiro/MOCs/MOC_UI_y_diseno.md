---
area: UI y diseño
tipo: MOC
resumen: "Sistema de diseño, tema conmutable, rediseño 2026-09, auditorías y correcciones de diseño."
---

# UI y diseño

Vuelve al [[00_Index]]. Notas en `.kiro/knowledge/` salvo que la ruta diga otra cosa.

| Nota | Tipo | Resumen |
|---|---|---|
| `.kiro/steering/design.md` | Canónico | Identidad visual: paleta, estados de cita, tipografía, agenda, voz y microcopy, elemento de firma. Cargar solo al tocar UI. |
| [[ui-redesign-2026-09]] | Observación | Historia del rediseño (27 rutas, 14 paletas, ~51 componentes), la trampa de `StyleSheet.create`, decisiones que no se reabren, sesiones de reconexión. |
| [[design-audit-2026-11]] | Verificación | Auditoría de contraste de las 14 paletas, glifo por estado, apilamiento de popovers, áreas táctiles, formato de dinero y fechas, paletas teñidas. |
| [[appointment-statuses]] | Canónico | Nombres y glifos de estado, y los cinco archivos que los repiten. |
| `docs/plan-correcciones-diseno.md` | Pendiente | Correcciones de la revisión en S25/Xiaomi del 2026-12-08 (fases 1–5 hechas) y revisión final crítica con 10 hallazgos abiertos. |
| `.kiro/workflows/fase3-encargo-componentes.md` | Operativo | Encargo histórico de la Fase 3 de componentes (referencia, ya ejecutado). |

Procedimientos: skills `turnos-theme-ui` (siempre al tocar UI) y `turnos-web-review`.

Herramientas: `npm run audit:contrast` (en `apps/mobile`, enganchado al build) y
`npm run review:mobile`.
