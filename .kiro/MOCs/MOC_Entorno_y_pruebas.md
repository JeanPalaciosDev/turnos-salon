---
area: Entorno y pruebas
tipo: MOC
resumen: "Levantar y probar: Supabase local, teléfono Android por USB, revisión web, tests y checklist."
---

# Entorno y pruebas

Vuelve al [[00_Index]]. Notas en `.kiro/knowledge/` salvo que la ruta diga otra cosa.

| Nota | Tipo | Resumen |
|---|---|---|
| [[local-dev-environment]] | Operativo | Secuencia que funciona (Docker, Supabase, edge runtime, migraciones, Metro), gotchas del CLI, puertos de Hyper-V, desfase de reloj, límites del harness. |
| [[android-device-live-testing]] | Operativo | Development build por USB: instalar APK, Metro con `localhost`, `adb reverse`, sync caído, JSI de WatermelonDB. |
| [[playwright-review-setup]] | Operativo | Setup original de revisión visual con Playwright y Chrome del sistema. |
| `docs/checklist-dispositivo.md` | Verificación | Qué está confirmado en el teléfono (`[X]`) y qué falta, por sección. Fuente de verdad de lo probado. |
| `.kiro/workflows/impl-test-design-pipeline.md` | Operativo | Variantes de trabajo (UI, lógica, bug, schema) con sus fases de verificación. |

Dispositivos de prueba: S25 (dueño) y Xiaomi (trabajador); seriales y puertos en la memoria de
Claude Code del proyecto, no en el repo.

Procedimientos: skills `turnos-windows-env`, `turnos-web-review` y `turnos-vitest-testing`.

Herramientas: `npm run doctor` (raíz) diagnostica Docker, contenedores, edge runtime,
migraciones pendientes, gate de `sync_pull`, reloj, puerto de Metro y `.env.local`.

Verificación mínima: `npm run build` + `npm run test` tras tocar `packages/`;
`npx tsc --noEmit` en `apps/mobile` tras tocar la app.
