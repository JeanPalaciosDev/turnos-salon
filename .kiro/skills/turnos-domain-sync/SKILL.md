---
name: "turnos-domain-sync"
description: "Aplicar las reglas de dominio, sincronización offline-first y seguridad de turnos-salon al escribir lógica en packages/core, repositorios de apps/mobile/src o migraciones/edge functions de backend/supabase. Úsala al crear o editar turnos, servicios, trabajadores, clientes, pagos o comisiones, al tocar el sync, o al revisar permisos owner/worker, RLS, RPCs y manejo de secretos."
---

# Skill: dominio, sync y seguridad de turnos-salon

Fuentes: `.kiro/steering/product.md`, `.kiro/steering/working-rules.md`,
`.kiro/specs/mvp-turnos/*`, `.kiro/knowledge/ui-redesign-2026-09.md`.

## Cuando usarla

- Escribis validadores, permisos o calculos en `packages/core`.
- Tocas un `*Repository.ts` de `apps/mobile/src/**` o el flujo de sync.
- Creas/editas una migracion en `backend/supabase/migrations/` o una edge function.
- Revisas RLS, RPCs, permisos owner/worker o el manejo de `.env`/secretos.

## Reglas de dominio y datos (invariantes del proyecto)

- **Montos ENTEROS en unidad minima.** Nunca flotantes. `4500` = $45,00. El `$` es solo
  presentacion; formatear al render.
- **Cada monto conserva su moneda real.** El negocio acepta su moneda base y hasta 3 mas, cada
  una con su tasa (`acceptedCurrencies` en `@turnos/core`). Precio de servicio y cobro eligen
  entre ellas (`MoneyField`); nunca reemplazar la moneda guardada por la base al editar.
- **Soft deletes con `is_deleted`.** Desactivar un servicio/trabajador es `is_active=false`
  (preserva historial), NO borrado logico. Cancelar un turno es `status='cancelled'`,
  NO `is_deleted`. Sin control de solapamiento desde 00034: un trabajador puede tener
  turnos cruzados (atiende clientas intercaladas).
- **Offline-first.** La app nunca bloquea por falta de red. Las altas offline usan UUID v7
  generado en cliente (`apps/mobile/src/auth/uuid.ts`) y viajan en el bucket `created`.
- **Server-wins.** PostgreSQL asigna `sync_version` (cursor monotonico global del pull);
  `updated_at` es solo auditoria. `sendCreatedAsUpdated` esta activo solo para aplicar como
  creacion las filas remotas que el servidor devuelve en `updated`.
- **Aislamiento por `business_id`.** Toda query y todo assert de pertenencia filtra por el
  `business_id` del perfil.

## Modelo del rediseno (migracion 00010+)

- 6 estados de cita: `created pending in_progress done no_show cancelled` (`@turnos/core`
  `AppointmentStatus`). El worker completa via RPC `complete_own_appointment` (online).
- Servicios multiples por turno: tabla puente `appointment_services` (snapshot de
  duracion/precio). `apps/mobile/src/appointments/appointmentServiceRepository.ts`.
- Trabajador por servicio y cobro por servicio (00035): `appointment_services.worker_id` (vacio =
  el principal) y `payments.appointment_service_id` (vacio = turno entero, repartido por precio).
  Repartos y participantes: `packages/core/src/appointmentLines.ts`.
- `worker_id` obligatorio al crear o editar un turno en la app (2026-12-23). La columna sigue opcional:
  hay turnos anteriores sin trabajador y versiones instaladas que aún pueden enviarlos.
- Campos nuevos: `services.reapplication_days`, `workers.phone`, `clients.last_visit`.

## Permisos (revalidar SIEMPRE antes de escribir)

Toda mutacion owner-only revalida el permiso de `@turnos/core` ANTES de tocar la base:
`canManageServices`, `canManageWorkers`, `canManageClients`, `canCreateAppointment`,
`canEditAppointment`, `canCancelAppointment`, etc. El worker solo ve su propia agenda
(`worker_id` coincide) y solo puede `canCompleteAppointment` sobre turnos propios.

## Seguridad (lente obligatoria)

- La **service-role key NUNCA** va en la app ni en el bundle: solo la anon/publishable key.
  RLS y RPCs `SECURITY DEFINER` aplican la autorizacion. NO introducir service-role para
  provisionar workers (eso se hace con los invite codes de 6 digitos, migracion `00012`:
  `generate_worker_invite_code` / `redeem_worker_invite_code`, hash SHA-256 server-side,
  anti-brute-force, TTL, single-use).
- Privacidad entre cuentas: al cerrar sesion o cambiar de ambito (cuenta/negocio/rol/worker)
  se reinicia la base local (`prepareLocalDatabaseForUser`/`clearLocalDatabaseForSignOut`).
  Sincronizar ANTES de confirmar el cierre de sesion (el reset borra cambios no sincronizados;
  la UI lo advierte).
- Nunca imprimir valores de secretos: referirlos por nombre de clave. No tocar `.env` salvo
  pedido explicito.

## Migraciones

- Las migraciones numeradas (`00001`…`00012`) son la fuente de verdad del schema. NO editar
  una aplicada; agregar la siguiente numerada.
- Toda migracion remota que agregue/cambie columnas SINCRONIZADAS necesita su paso espejo en
  la lista declarativa local `packages/models/src/migrations.ts` + bump de `SCHEMA_VERSION`
  (`packages/models/src/schema.ts`), y redeploy de la edge function `sync` si cambia tablas
  sincronizadas (`backend/supabase/functions/sync/index.ts`, `TABLE_NAMES`).
- El traductor de la lista declarativa a los helpers reales de WatermelonDB (createTable/
  addColumns) vive en `apps/mobile/src/database/database.ts`.
- Codigo muerto conocido (obsoleto, no deployar): migracion `00009` + `functions/invite-worker/`
  - `apps/mobile/src/workers/inviteWorker.ts` (reemplazados por invite codes `00012`).

## Verificacion

- Tras tocar `packages/core` o `packages/models`: `npm run build` + `npm run test` desde la
  raiz (Vitest; hoy 43 tests). Reproduci bugs con un test que falle antes del fix.
- Tras tocar la app: `npx tsc --noEmit` en `apps/mobile`.
- E2E (SQLite/JSI) NO se marca hecho sin development build en dispositivo; Expo Go y la build
  web (LokiJS, ~95% equivalente) no son representativos.

## Trampas del sync descubiertas al ejecutarlo (2026-11-19)

Detalle completo en `.kiro/knowledge/sync-schema-pitfalls.md`. Tres bugs del servidor que
`tsc`, el build y los tests de dominio NO detectan: solo aparecen haciendo push/pull real.

- **`sync_pull` tiene un gate de versión de schema** (`IF p_schema_version NOT IN (...)`).
  Subir `SCHEMA_VERSION` ROMPE TODA la sincronización hasta que una migración amplíe esa
  lista. El síntoma engaña: la app sigue guardando en local y los logs del edge runtime
  muestran las llamadas, pero nada llega al servidor. Hoy acepta 1–4 (`00016`).
- **`sync_apply_record` lleva listas de columnas EXPLÍCITAS por tabla.** Agregar una
  columna sincronizada a una tabla existente obliga a editar su rama `WHEN '<tabla>'`
  (insert y update), no basta el schema local. Antes de diseñar, comprobar si la columna
  ya está: la comisión por defecto del trabajador ya sincronizaba y no hizo falta migración.
- **`sync_pull` usa `to_jsonb(fila)`**, así que en la dirección PULL una columna nueva
  viaja sola (por eso `commissions_enabled` de `00013` bajó sin tocar nada más).
- **Agregar una TABLA sincronizada toca 9 lugares**: tabla + trigger + RLS, allowlists de
  `sync_raise_write_failure` y `sync_apply_soft_delete`, las tres listas de `sync_push`,
  dos bloques de `sync_pull`, `TABLE_NAMES` en la edge function y en
  `apps/mobile/src/database/sync.ts`, schema local + `SCHEMA_VERSION` + paso de migración,
  y el gate de versión.
- **Triggers compartidos entre tablas**: el acceso a una columna va ANIDADO dentro de la
  rama de su tabla, nunca en la misma expresión que `TG_TABLE_NAME`. PL/pgSQL no hace
  cortocircuito ahí y debe resolver la columna igual. Esto tenía TODA inserción en
  `payments` fallando con `record "new" has no field "worker_id"`, o sea los cobros
  inutilizables del lado del servidor (corregido en `00015`).
- Ese mismo trigger exigía `service_id`/`worker_id` siempre, contradiciendo a `00010` que
  los volvió opcionales. Al relajar una columna en una migración, revisar los triggers.

### Editar funciones SQL grandes sin introducir drift

No transcribir a mano: **extraer la definición viva con `pg_get_functiondef`, inyectar el
cambio con aserciones que fallen si el anclaje no coincide, y escribir la migración nueva**.
Después releer el archivo generado (listas, ramas, gate de versión, delimitadores
`$function$` balanceados) y verificar **ejecutando el sync real**, no solo aplicando la
migración.

Para probar restricciones sin dejar datos: `DO $do$` con `BEGIN/EXCEPTION WHEN others` por
caso, envuelto en `BEGIN; ... ROLLBACK;` (ver `backend/supabase/snippets/`). Ojo: si el
insert de prueba se alimenta de un `SELECT ... LIMIT 1` sobre una tabla vacía da
`INSERT 0 0` y PARECE un pase, cuando el trigger nunca corrió.
