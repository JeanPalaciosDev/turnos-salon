---
area: Proceso y plataforma
tipo: MOC
resumen: "Cómo se trabaja en el repo: reglas, specs, pipelines, skills y memoria fuera del repo."
---

# Proceso y plataforma

Vuelve al [[00_Index]].

| Nota | Tipo | Resumen |
|---|---|---|
| `CLAUDE.md` (raíz) | Canónico | Entrada de Claude Code: importa el steering y mapea la terminología Kiro → Claude Code. |
| `.kiro/steering/working-rules.md` | Canónico | Secretos, dominio, migraciones, verificación, dependencias, Windows, español neutro. |
| `.kiro/steering/structure.md` | Canónico | Layout del monorepo, stack efectivo (sin Zustand/React Query/Tamagui) y comandos. |
| `.kiro/specs/mvp-turnos/` | Canónico | Requisitos, diseño y `tasks.md` (fuente de verdad del avance). |
| `.kiro/specs/revision-integral/tasks.md` | Pendiente | Plan por etapas de la revisión total del proyecto (2026-12-15). |
| `.kiro/skills/README.md` | Índice | Catálogo de las 7 skills del proyecto y cuándo usar cada una. |
| `.kiro/workflows/impl-test-design-pipeline.md` | Operativo | Pipeline canónico por tipo de tarea. |
| [[PROTOCOL]] | Canónico | Cómo leer y escribir conocimiento en `.kiro/`. |
| [[code-hygiene]] | Canónico | Lint del proyecto (`npm run verify`), errores de las inspecciones del IDE, piezas compartidas contra duplicados, falsos positivos y lista para cerrar una tarea. |

## Conocimiento fuera del repo

- **Memoria de Claude Code** (`~/.claude/projects/D--Work-turnos-salon/memory/`): estado de la
  última sesión y dispositivos de prueba. Es caché personal; lo canónico va aquí.
- **Vault de Obsidian** (`Projects/turnos/turnos-salon.md` y `Dev Logs/* — turnos — *`): la nota
  de proyecto describe la versión anterior en **Flutter + Firebase** (`D:\Work\turnos_salon`), no
  este repo Expo + Supabase. No usarla como referencia técnica hasta actualizarla.
