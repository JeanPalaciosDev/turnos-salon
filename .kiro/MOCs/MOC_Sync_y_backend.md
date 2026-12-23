---
area: Sync y backend
tipo: MOC
resumen: "Sincronización offline-first, migraciones, RLS/RPCs y Edge Functions."
---

# Sync y backend

Vuelve al [[00_Index]]. Notas en `.kiro/knowledge/` salvo que la ruta diga otra cosa.

| Nota | Tipo | Resumen |
|---|---|---|
| [[migrations-catalog]] | Canónico | Las migraciones (00001–00029), una línea cada una, y dónde está aplicada cada tramo. |
| [[sync-schema-pitfalls]] | Canónico | Gate de versión de `sync_pull`, trigger compartido, columnas explícitas de `sync_apply_record`, técnica extraer/inyectar SQL, modelo de comisiones. |
| [[sync-refresh-alternativas]] | Decisión | Cuándo baja la app cambios del servidor hoy (arranque, primer plano, foco, recarga, límite de 10 s) y alternativas futuras (Realtime, polling). |
| [[worker-link-management]] | Decisión | Vinculación por RPC fuera del sync (`00022`), desvinculación solo online. |
| `.kiro/specs/mvp-turnos/design.md` §Sincronización | Canónico | Arquitectura del sync: cursor `sync_version`, server-wins, Edge Function delgada. |
| `.kiro/steering/working-rules.md` §Migraciones y backend | Canónico | No editar migraciones aplicadas; existir en el repo no es estar desplegado. |

Procedimientos: skills `turnos-supabase-migrations` (tabla o columna sincronizada, bump de
`SCHEMA_VERSION`, triggers) y `turnos-domain-sync` (reglas offline-first, permisos, RLS).

Código clave: `backend/supabase/functions/sync/index.ts` (`TABLE_NAMES`),
`apps/mobile/src/database/sync.ts`, `packages/models/src/schema.ts` (`SCHEMA_VERSION`, hoy 10).
