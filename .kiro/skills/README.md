# Skills — turnos-salon

Skills del proyecto, una por carpeta con su `SKILL.md` (frontmatter `name` + `description`,
luego secciones markdown). Destilan el knowledge versionado (`.kiro/knowledge/`, `.kiro/specs/`,
`.kiro/steering/`) en guías accionables que el agente carga según la tarea. Índice general del
conocimiento: `.kiro/00_Index.md`.

## Catálogo

Lee la skill solo cuando la tarea coincida. Ruta: `.kiro/skills/<nombre>/SKILL.md`.

| Skill | Cuándo usarla |
|---|---|
| `turnos-domain-sync` | Lógica de dominio en `packages/core`, repositorios, migraciones/edge functions; reglas offline-first, permisos owner/worker, RLS/RPCs, secretos. |
| `turnos-supabase-migrations` | Migración nueva, tabla o columna sincronizada, cambios en `sync_pull`/`sync_push`/`sync_apply_record`, bump de `SCHEMA_VERSION`, triggers o RPC compartidas; prueba con `ROLLBACK`. |
| `turnos-theme-ui` | UI de `apps/mobile`: sistema de tema conmutable (trampa de `StyleSheet.create`), 14 paletas, estados de cita, tipografía, patrones de interacción. |
| `turnos-web-review` | Revisión visual en Expo web contra Supabase local: túnel exp.direct, gotchas de RN Web/Playwright/edge functions. |
| `turnos-windows-env` | Operar en Windows/PowerShell sin corromper archivos: encoding, base64 para PL/pgSQL, verificación por paquete, cuándo delegar a subagentes. |
| `turnos-deploy-eas` | Despliegue: builds EAS, decisión/setup OTA (expo-updates), migraciones en el host Supabase, redeploy de `sync`, gotchas de channel/environment/403. |
| `turnos-vitest-testing` | Tests unitarios con Vitest en `packages/core`: convención de archivos, fixtures owner/worker, gotcha de fechas fijas. |

## Cómo se cargan

- **Claude Code:** `.claude/skills/<nombre>` son enlaces de directorio a `.kiro/skills/<nombre>`
  (se crean con `scripts/link-claude-skills.ps1` y están en `.gitignore`). Claude Code las
  descubre por su `description`.
- **Kiro / KiroCrew:** Settings → Skills → Discover/Install apuntando a la carpeta del `SKILL.md`.

## Convención

- Un `SKILL.md` por carpeta `kebab-case`.
- El `description` del frontmatter decide cuándo se activa: redactarlo orientado a la tarea.
- Nunca incluir secretos ni valores sensibles: referirlos por nombre de clave.
- Las skills son caché derivado del knowledge versionado; si una regla cambia, actualizar la
  fuente (`.kiro/steering`, el spec o la nota) y reflejarlo aquí.
- Una skill nueva se agrega a este catálogo.
