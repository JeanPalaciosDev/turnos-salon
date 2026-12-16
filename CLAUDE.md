# turnos-salon — instrucciones para Claude Code

Monorepo Expo/React Native + Supabase para gestionar turnos de salones. La fuente de verdad del
proyecto (steering, specs, knowledge, skills y workflows) vive en `.kiro/`. Este archivo es el
punto de entrada para Claude Code; no duplica esas fuentes, las referencia.

## Reglas base (siempre activas)

@.kiro/steering/working-rules.md
@.kiro/steering/structure.md
@.kiro/steering/product.md

Diseño visual y UX (cargar solo al tocar UI): `.kiro/steering/design.md`.

## Dónde está cada cosa

- **Avance del trabajo:** `.kiro/specs/mvp-turnos/tasks.md` (fuente de verdad; actualizar estados
  `[ ]`/`[-]`/`[x]`). Requisitos y diseño en `requirements.md` y `design.md` del mismo spec.
- **Despliegue:** `.kiro/specs/deploy-y-mejoras/`.
- **Cierre del día** (feature nueva, 2026-12-16): `.kiro/specs/cierre-del-dia/`.
- **Conocimiento técnico:** punto de entrada único `.kiro/00_Index.md` → MOC del área
  (`.kiro/MOCs/`) → nota. Antes de tocar un área, sus gotchas en `.kiro/knowledge/gotchas.md`.
  No leas todas las notas: elige por el resumen del MOC. Cómo escribir: `.kiro/PROTOCOL.md`.
- **Revisión integral en curso:** `.kiro/specs/revision-integral/tasks.md` (plan por etapas).
- **Skills del proyecto:** `.claude/skills/` (enlaces de directorio a `.kiro/skills/`, catálogo
  en `.kiro/skills/README.md`). Se activan por su `description`: dominio/sync, migraciones, tema
  UI, revisión web, entorno Windows, deploy EAS y tests.
- **Pipelines de trabajo:** `.kiro/workflows/impl-test-design-pipeline.md`.

## Adaptación de terminología (Kiro → Claude Code)

Los archivos de `.kiro/` se escribieron para Kiro/KiroCrew. Al leerlos, aplica este mapeo:

| En `.kiro/` aparece | En Claude Code significa |
|---|---|
| `generalist-turnos` (agente único) | La sesión de Claude Code |
| `kirocrew-lite` (subagente) | Subagente vía la herramienta Agent |
| "Settings → Skills → Discover/Install" | Las skills ya están en `.claude/skills/` |
| `.kiro/steering/*.md` como "contexto" | Importado arriba en este CLAUDE.md |

Las reglas de fondo no cambian aunque cambie la herramienta.

## Reglas que pesan más (recordatorio)

- Nunca la service-role key en la app ni en el bundle. Nunca commitear `.env` ni secretos.
- Migraciones numeradas: no editar las ya aplicadas; agregar la siguiente.
- Montos en enteros (unidad mínima), soft deletes con `is_deleted`, offline-first.
- PowerShell: separar comandos con `;`, no `&&`. No arrancar `expo start` ni watchers bloqueantes.
- No marcar E2E como validado sin development build en dispositivo.
- Antes de cerrar una tarea, `npm run verify` en verde (build, tests, typecheck y lint).
- No hacer `git commit`/`push`/`reset`/`rebase`/`merge`: los cambios quedan en el working directory.
- Textos visibles y respuestas en español neutro (tuteo, sin voseo).
