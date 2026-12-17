---
name: "turnos-supabase-migrations"
description: "Escribir y aplicar migraciones de Postgres en turnos-salon sin romper el sync. Úsala al agregar una tabla o columna sincronizada, al tocar sync_pull/sync_push/sync_apply_record, al subir SCHEMA_VERSION de WatermelonDB, o al modificar un trigger o una RPC compartida. Captura el gate de versión que mata el sync, la trampa de los triggers multi-tabla, la técnica extract-and-inject y cómo probar con ROLLBACK."
---

# Skill: migraciones de Supabase y versionado del sync en turnos-salon

Fuentes: `backend/supabase/migrations/00001`-`00016`, `.kiro/knowledge/sync-schema-pitfalls.md`,
`.kiro/knowledge/local-dev-environment.md` y las tres roturas reales de servidor encontradas
en la sesion 2026-11 (`00014`, `00015`, `00016`).

## Por que existe esta skill

`npx tsc --noEmit` y los 90 tests de Vitest pasan en verde con el sync COMPLETAMENTE MUERTO.
El dominio es puro y la UI es tipada, pero nada de eso ejecuta PL/pgSQL. Las tres roturas de
2026-11 compilaban y testeaban perfecto:

| Migracion | Rotura | Sintoma |
|---|---|---|
| `00014` | `sync_pull` tenia `IF p_schema_version NOT IN (1, 2)` | subir `SCHEMA_VERSION` a 3 rechazaba TODO pull; nada subia ni bajaba |
| `00015` | `validate_business_relationships()` leia `NEW.worker_id` en tablas que no tienen esa columna | `record "new" has no field "worker_id"`: todo cobro imposible |
| `00016` | tabla nueva sin ampliar el gate a v4 | igual que `00014` |

Regla madre: **una migracion no esta verificada hasta que ejecutaste el sync real contra ella.**

## Checklist para agregar una TABLA sincronizada

Omitir cualquiera de los 9 pasos deja el sync a medias (y los pasos 5-9 fallan en silencio).
Patron de referencia completo: `00011_sync_appointment_services.sql` y
`00016_worker_service_commissions.sql`.

1. **Tabla** con `id UUID PK`, `business_id` (FK, para el aislamiento), `updated_at`,
   `sync_version`, y `is_deleted` si admite baja logica.
2. **Trigger de `sync_version`** (el cursor monotonico global que asigna Postgres).
3. **Politicas RLS** owner/worker, coherentes con `00007_worker_privacy.sql`.
4. **Recrear** `sync_apply_record`, `sync_push` y `sync_pull` incluyendo la tabla nueva.
   Se recrean enteras, no se parchean: ver "extract-and-inject".
5. **Ampliar el gate** `p_schema_version` de `sync_pull` con la version nueva.
6. **`TABLE_NAMES`** en `backend/supabase/functions/sync/index.ts`.
7. **`TABLE_NAMES`** en `apps/mobile/src/database/sync.ts`.
8. **Schema local**: tabla en `packages/models/src/schema.ts` + bump de `SCHEMA_VERSION`.
9. **Paso espejo** en `packages/models/src/migrations.ts` (el traductor a los helpers reales
   de WatermelonDB vive en `apps/mobile/src/database/database.ts`).

Despues: modelo local en `packages/models` (getters/setters con el patron `_getRaw/_setRaw`)
y repositorio offline-first en `apps/mobile/src/**` que revalida permisos de `@turnos/core`.

Para una COLUMNA nueva sincronizada alcanzan los pasos 4-9 (sin RLS ni trigger nuevos), pero
el bump de `SCHEMA_VERSION` y el gate siguen siendo obligatorios.

**Tabla nueva y clientes viejos (00030):** `parseChanges` de la app rechaza cualquier colección
que no esté en su `TABLE_NAMES`, y `sync_pull` arma la respuesta con todas las tablas. Si el
servidor manda la tabla nueva a un teléfono con la versión anterior, su sync falla en cada
pull. Al final de `sync_pull`, quitarla para versiones viejas:
`IF p_schema_version < N THEN v_changes := v_changes - 'tabla_nueva'; END IF;`, y cubrirlo con
un test SQL que pida el pull con la versión anterior.

**Columna nueva en una tabla creada por un paso anterior (00031, v8):** el paso `create_table`
local toma las columnas del schema ACTUAL. Si una versión posterior agrega una columna a esa
tabla con `add_columns`, un teléfono que salta varias versiones la crearía dos veces y la
migración local falla. Declarar la columna en `omitColumns` del `create_table` viejo
(`packages/models/src/migrations.ts`).

**Columnas que cambian de forma o se borran (00032, v9):** WatermelonDB no borra columnas.
Se agregan las nuevas con `add_columns` y un paso `sql` (`unsafeExecuteSql`, solo SQLite; Loki
en web lo ignora) las rellena desde las viejas: el servidor no vuelve a mandar filas que el
cursor del teléfono ya pasó, así que sin ese relleno quedarían vacías. Las viejas salen del
schema pero siguen en la tabla SQLite. El `create_table` anterior las recrea con
`legacyColumns`: si no, un teléfono que salta varias versiones no las tiene y el relleno
falla. En el servidor, `sync_apply_record` acepta todavía las columnas viejas de un cliente
anterior y las convierte (`COALESCE(nueva, conversión(vieja))`), y `sync_pull` deja de mandar
la tabla a las versiones que esperan la forma vieja. Probar el SQL del relleno en un SQLite
real (`node:sqlite` de Node 22) antes de llevarlo al teléfono.

## Gate de version: el fallo mas caro

`sync_pull` valida la version de schema que manda el cliente. Si subes `SCHEMA_VERSION` en
`packages/models/src/schema.ts` sin ampliar esa lista en una migracion nueva, el servidor
rechaza todos los pull y el sync queda muerto sin un solo error de tipos.

Comprobacion directa:

```sql
SELECT pg_get_functiondef(p.oid) FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'sync_pull';
```

Busca `p_schema_version NOT IN (...)` y confirma que tu version este incluida. Hoy acepta
1 a 9 (00032). `npm run doctor` desde la raiz compara ambos lados y falla si divergen.

## Trampa de los triggers y RPCs compartidas

`validate_business_relationships()` corre sobre VARIAS tablas y se bifurca con
`TG_TABLE_NAME`. Dos cosas que muerden:

- **PL/pgSQL no cortocircuita como JS.** `IF TG_TABLE_NAME = 'user_profiles' AND
  NEW.worker_id IS NOT NULL` se compila igual para `payments`, que no tiene `worker_id`, y
  revienta en runtime con `record "new" has no field "worker_id"`. Separa en `IF` ANIDADOS,
  uno por tabla, y recien dentro toca las columnas de esa tabla.
- **Las suposiciones envejecen.** El mismo trigger exigia `service_id` y `worker_id` que
  `00010` volvio opcionales. Al cambiar una columna a NULL-able, busca todo trigger, CHECK y
  RPC que la asuma presente (`grep` por el nombre de columna en `backend/supabase/`).

Antes de tocar una funcion compartida, lista sus tablas: `grep -n "TG_TABLE_NAME"` en las
migraciones.

## Tecnica extract-and-inject (recrear una funcion grande)

`sync_pull` y `sync_apply_record` son enormes. Reescribirlas a mano en cada migracion es la
via rapida al drift. Procedimiento usado en `00014`/`00016`:

1. **Extraer** la definicion VIGENTE del servidor con `pg_get_functiondef` (no copiar de una
   migracion vieja: puede no ser la que esta aplicada).
2. **Inyectar** el cambio con un helper que FALLE si el anclaje no aparece exactamente una vez:

```js
function replaceOnce(src, anchor, replacement) {
  const parts = src.split(anchor);
  if (parts.length !== 2) throw new Error(`anclaje no unico: ${anchor}`);
  return parts.join(replacement);
}
```

Un `replace` normal que no matchea devuelve el texto intacto y escribe una migracion que no
hace nada. El `throw` convierte eso en un error visible.

3. **Releer** el `.sql` resultante antes de aplicarlo.

## Gotchas de Windows al escribir SQL

- NO escribir PL/pgSQL con `node -e` + template literal: los `$$` y los backticks chocan con
  el escaping de PowerShell y el comando CUELGA. Escribe el `.sql` con la herramienta de
  escritura de archivos.
- Usa el delimitador `$function$`, no `$$`.
- Si usas base64 como ultimo recurso, RELEE el archivo: mete typos silenciosos
  (`EXECUTEOON`, `RECOQD`, `TIMESTAMPTz`).
- NO delegar SQL ni migraciones a subagentes: reescriben archivos completos e introducen drift.

## Aplicar y probar en local

```powershell
cd backend/supabase ; npx supabase migration up --local
```

`npx supabase start` NO aplica migraciones sobre un volumen existente: si el contenedor ya
existia, tu migracion nueva no entro aunque el stack levante bien.

Prueba no destructiva de reglas de negocio (RLS, triggers, exclusion GiST) en una transaccion:

```sql
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{"sub":"<uuid-del-usuario>","role":"authenticated"}';
-- INSERT/UPDATE que quieres validar
ROLLBACK;
```

Pruebas de regresion del sync: `npm run test:sql` (raiz) corre
`backend/supabase/tests/sync_regression.sql` en una transaccion con ROLLBACK. Al cambiar
`sync_pull`, `sync_push`, `sync_apply_record` o las RPC del trabajador, agrega ahi su caso.

Verificacion final obligatoria, en este orden:

1. `npm run doctor` (raiz) — gate de version, migraciones aplicadas, edge runtime arriba.
2. `npm run build` + `npm run test` si tocaste `packages/core` o `packages/models`.
3. `npx tsc --noEmit` en `apps/mobile`.
4. **Ejecutar el sync de verdad** desde la app (web local sirve para esto) y confirmar que la
   fila viaja. Si cambiaste tablas sincronizadas, redeploya la funcion:
   `npx supabase functions deploy sync`. En local, `docker start supabase_edge_runtime_turnos-salon`
   si quedo en Exited (el `start` no la relevanta y el sync devuelve 500).

## Reglas inamovibles

- Migraciones numeradas INMUTABLES: no editar una aplicada, agregar la siguiente
  (hoy la ultima es `00032`).
- Que una migracion exista en el repo NO significa que este desplegada. No afirmar deploy sin
  verificarlo contra el destino real (`npx supabase migration list`).
- Sin service-role en el bundle: la autorizacion la aplican RLS y las RPCs `SECURITY DEFINER`
  (con `search_path` explicito).
- Montos enteros en unidad minima; soft delete con `is_deleted`; cancelar un turno es
  `status='cancelled'` (libera el slot en la exclusion GiST), no `is_deleted`.
- E2E no se marca hecho sin development build en dispositivo: la build web (LokiJS) no es
  representativa de SQLite/JSI.
- Todo queda en working directory, sin commits.
