# Conocimiento de turnos-salon: índice

Punto de entrada único a todo el conocimiento del proyecto. Lee solo lo que necesitas:
primero el área, luego la nota. Protocolo de lectura y escritura: [[PROTOCOL]].

## Cómo encontrar algo

1. **¿De qué área es la tarea?** Elige la fila de la tabla y abre su MOC. Cada MOC tiene una
   tabla con tipo y resumen de cada nota: no abras notas para saber de qué tratan.
2. **Abre solo la nota que coincida** con el resumen.
3. **¿Vas a tocar un área?** Lee antes sus gotchas: [[gotchas]] los agrupa por tema y apunta a
   la sección exacta de cada nota.
4. **¿Necesitas un procedimiento?** Revisa el catálogo de skills (`.kiro/skills/README.md`) y
   abre solo la skill que coincida. En Claude Code están enlazadas en `.claude/skills/`.
5. **¿Qué falta hacer?** El avance vive en `.kiro/specs/mvp-turnos/tasks.md` y lo probado en
   dispositivo en `docs/checklist-dispositivo.md`.

## Áreas

| Área | MOC | Qué contiene |
|---|---|---|
| Sync y backend | [[MOC_Sync_y_backend]] | Protocolo pull/push, catálogo de migraciones, RLS/RPCs, Edge Functions, trampas del sync |
| Dominio y negocio | [[MOC_Dominio]] | Estados de turno, alcance del trabajador, vinculación, cobros, comisiones, permisos |
| UI y diseño | [[MOC_UI_y_diseno]] | Sistema de tema, rediseño 2026-09, auditoría de contraste, correcciones de diseño |
| Entorno y pruebas | [[MOC_Entorno_y_pruebas]] | Supabase local, teléfono Android por USB, revisión web, Vitest, checklist de dispositivo |
| Despliegue | [[MOC_Despliegue]] | EAS, OTA, migraciones en el host, bloqueantes de release |
| Proceso y plataforma | [[MOC_Proceso]] | Reglas de trabajo, specs, pipelines, skills, memoria externa (Obsidian, Claude) |

## Fuentes de verdad (no duplicar)

| Qué | Dónde |
|---|---|
| Reglas siempre activas | `.kiro/steering/working-rules.md`, `structure.md`, `product.md` (importadas en `CLAUDE.md`) |
| Avance del MVP | `.kiro/specs/mvp-turnos/tasks.md` |
| Revisión integral en curso | `.kiro/specs/revision-integral/tasks.md` |
| Lo probado en teléfono | `docs/checklist-dispositivo.md` |
| Schema real | `backend/supabase/migrations/` (catálogo en [[migrations-catalog]]) |

## Reglas

- El conocimiento describe intención e historia. Antes de afirmar que algo existe, funciona o
  está desplegado, verifícalo en el código, en las migraciones y en el destino real.
- Un gotcha vive una sola vez, en su nota. [[gotchas]] solo lo indexa.
- Nunca guardes secretos ni credenciales: refiérelos por nombre de clave.
