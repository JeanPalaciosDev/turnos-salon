---
area: Despliegue
tipo: MOC
resumen: "Release: EAS, OTA, migraciones en el host Supabase y bloqueantes del despliegue."
---

# Despliegue

Vuelve al [[00_Index]].

| Nota | Tipo | Resumen |
|---|---|---|
| `.kiro/specs/deploy-y-mejoras/requirements.md` | Canónico | Hechos verificados al 2026-11-04 y requisitos RD1–RD4, RM1. |
| `.kiro/specs/deploy-y-mejoras/design.md` | Diseño | OTA vs binario, versionado de migraciones, plan de bloqueantes y mejoras. |
| `.kiro/specs/deploy-y-mejoras/tasks.md` | Pendiente | Bloqueantes B1–B6 (migraciones en el host, redeploy de `sync`, OTA, build y E2E, 403 de EAS) y no bloqueantes. |
| [[migrations-catalog]] | Canónico | Qué migraciones faltan en el host (todo desde `00010` sin verificar). |
| [[local-dev-environment#El proyecto hospedado se pausa]] | Operativo | El proyecto free se pausa; diagnóstico y `28P01` vs `57P01`. |

Procedimiento: skill `turnos-deploy-eas`.
