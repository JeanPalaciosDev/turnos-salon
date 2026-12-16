# Diseño técnico — Despliegue y mejoras de stack

> Detalle técnico de los dos planes. El avance ejecutable vive en `tasks.md` de este mismo spec.
> Fuente de verdad: código de la rama `main`, verificado 2026-11-04. Lo no verificable sin acceso
> a entornos queda marcado.

## Eje "actualizaciones" — dos subejes independientes

### (1) Actualización de la app: OTA vs binario

Estado verificado: NO hay OTA. `app.json` no tiene `expo-updates`, `runtimeVersion` ni `channel`;
`package.json` no lista `expo-updates`. Consecuencia: todo cambio de JS/TS exige binario nuevo y
reinstalación en cada dispositivo.

**Opción A — habilitar OTA (recomendada si habrá iteración post-lanzamiento):**

1. `npx expo install expo-updates`.
2. En `app.json`: `"runtimeVersion": { "policy": "appVersion" }` (lo liga a `expo.version`) y
   `"updates": { "url": "<EAS Update URL>" }`. `eas.json` ya tiene `appVersionSource: "remote"`,
   compatible.
3. En `eas.json`: `"channel"` por perfil (p. ej. `preview` → `preview`, `production` →
   `production`).
4. Publicar JS compatible: `eas update --channel production --message "..."`.

Gotcha: agregar `channel` dispara un prompt interactivo que ofrece instalar `expo-updates` y
configurar EAS Update. Instalar `expo-updates` PRIMERO y configurar después evita el prompt
sorpresa; confirmar que `expo.modules.updates.ENABLED` quede `true` (una decisión previa lo tenía
deshabilitado). Regla de oro: OTA solo entrega JS compatible con el `runtimeVersion` del binario;
un cambio nativo (dependencia nativa nueva, cambio de `newArch`) exige binario nuevo igual.

**Opción B — no habilitar OTA en esta etapa:** documentar que cada fix es binario nuevo.
Defendible para un MVP con pocos dispositivos controlados; costo: redistribución manual del APK.

### (2) Versionado y aplicación segura de migraciones de esquema

**Remoto (Postgres):** migraciones numeradas inmutables (`00001`…`00012`); nunca editar una
aplicada, siempre agregar la siguiente. Aplicar con `supabase db push` y redeployar `sync` si la
migración cambia tablas sincronizadas (como `00011`).

**Local (WatermelonDB):** `SCHEMA_VERSION = 2` + lista declarativa en `packages/models/src/
migrations.ts`. Regla segura: toda migración remota que agregue/cambie columnas sincronizadas
necesita su paso espejo en la lista local y bump de `SCHEMA_VERSION`, y validarse como upgrade
in-place. El acoplamiento app-vieja↔schema-nuevo es lo que vuelve crítico a OTA: sin OTA no se
puede forzar a una app con `SCHEMA_VERSION` viejo a actualizarse si una migración futura rompe el
pull.

## Plan 1 — Corrección de pendientes para el despliegue

### Bloqueantes

**B1 — Aplicar/confirmar migraciones en el host.**
Comparar local vs remoto y aplicar faltantes (`00010`/`00011`/`00012`). Archivos: las migraciones
ya existen en `backend/supabase/migrations/`, no se tocan. No verificable sin acceso: confirmar con
`supabase migration list`; aplicar con `supabase db push`. Verificación: `migration list` las
muestra aplicadas + transacción de prueba con `ROLLBACK`.

**B2 — Redeploy de la Edge Function `sync` posterior a `00011`.**
`backend/supabase/functions/sync/index.ts` ya incluye `appointment_services` en `TABLE_NAMES`;
falta deployar. Una `sync` vieja contra schema `00011` deja la tabla puente sin sincronizar.
No verificable sin acceso: `supabase functions list` / fecha de deploy; aplicar con
`supabase functions deploy sync`. Depende de B1.

**B3 — Decidir estrategia de actualizaciones (OTA).**
Ver eje "actualizaciones" arriba. El bloqueante es la DECISIÓN antes del primer release; la
implementación (Opción A) es P2-A del Plan 2.

**B4 — Development/preview build nativo + E2E del camino no probado.**
`eas build -p android --profile preview`. Validar en dispositivo: registro owner → bootstrap →
crear servicio/worker/cliente → crear turno multi-servicio → push → pull → agenda; worker vincula
por código → marca completado (`complete_own_appointment`). Sin tocar código; `eas.json` ya tiene
el perfil `preview`. Depende de B1+B2 y de B6. WatermelonDB SQLite/JSI; Expo Go no sirve.

**B5 — Validar migración local v1→v2 sobre datos existentes.**
Upgrade in-place de una base `v1` con datos a `v2`. Archivos de referencia (solo lectura):
`packages/models/src/migrations.ts`, `apps/mobile/src/database/database.ts`. Junto con B4
(mismo binario). Es el camino real de actualización de un usuario; solo se validó instalación
limpia en web.

**B6 — Resolver el `403` histórico de upload en EAS.**
Aislar red/cuenta y reintentar. No verificable sin acceso: cuenta EAS
(`projectId: 5884b574-6d90-444a-9458-f791fae7bdb8`, owner `jeancydev`).

### No bloqueantes

**N1 — Commitear los 4 archivos del working tree.**
`README.md`, `Turnos Salon - Sistema de Diseño.html`, `app.json`, `eas.json`. Conviene antes del
build para partir de un estado reproducible. Mensaje sugerido: `chore(mobile): configurar build
preview APK (permiso INTERNET, buildType apk, env preview) y agregar docs de referencia del
rediseño`.

**N2 — Cablear `NowLine` en la agenda.**
`NowLine` existe (`src/components/agenda/NowLine.tsx`, recibe `topOffset` en px) pero `agenda.tsx`
no lo usa; la agenda es una `FlatList` de tarjetas (`WeekList`), no una grilla horaria. Cablearlo
bien exige decidir si se calcula un offset dentro de la lista o si el layout actual no lo admite.
No es un simple import. Archivos: `apps/mobile/app/(app)/agenda.tsx`, posible
`src/components/agenda/WeekList.tsx`. Cosmético/identidad de diseño.

**N3 — Resolver fechas con `business_config.timezone`.**
`agenda.tsx` (6×), `owner.tsx` (3×), `worker.tsx` (1×) usan `new Date()`/`getDay()`/`getDate()`
crudos. Introducir un helper único (`apps/mobile/src/lib/datetime.ts`) que resuelva "hoy" y el día
de inicio con la zona del negocio. No bloqueante para despliegue regional (dispositivo y salón en
la misma zona); latente si divergen. Se beneficia de P2-B.

**N4 — Limpiar código muerto de provisión por email.**
`apps/mobile/src/workers/inviteWorker.ts`, `backend/supabase/functions/invite-worker/`. La
migración `00009` NO se borra (ya numerada; solo documentar obsolescencia, no deployar).
Verificar con `grep` que nada importa `inviteWorker`.

**N5 — Validar `newArchEnabled` y fuentes en el binario.**
`app.json` tiene `newArchEnabled: true`, nunca validado en binario. Confirmar arranque y carga de
Fraunces/Public Sans en B4 (mismo binario).

## Plan 2 — Cambios de tecnología factibles ahora

**P2-A — Habilitar OTA (expo-updates + runtimeVersion).**
Coincide con B3/Opción A. Problema: publicar fixes de JS sin reinstalar. Costo bajo (una
dependencia + config); beneficio alto si habrá iteración. Riesgo bajo respetando el orden del
gotcha del prompt.

**P2-B — Helper de fecha/zona con librería liviana.**
Un `src/lib/datetime.ts` que combine fecha + hora + `business_config.timezone`, y migrar los
`new Date()` crudos de `agenda.tsx`/`owner.tsx`/`worker.tsx`. Problema: "hoy"/día de inicio
divergente por zona; el timezone naive fue fuente recurrente de bugs en el proyecto hermano.
Costo bajo-medio (dependencia + refactor acotado a 3 pantallas + helper); testeable en lógica
pura (Vitest). La elección de librería (Luxon o `date-fns` + `date-fns-tz`) DEBE acordarse — regla
del proyecto: no meter libs nuevas sin acuerdo.

**P2-C — Knowledge como caché derivado, no registro de estado.**
Convención: `tasks.md`/`design.md` versionados son la fuente de verdad del avance; el knowledge es
índices/gotchas. Cada afirmación de estado se verifica contra el código. Problema: el knowledge
decía "rediseño sin commit" cuando ya estaba commiteado (verificado). Costo casi nulo; no toca
código de la app.

**P2-D — Fijar "web-LokiJS es solo herramienta de desarrollo".**
Documentar en `design.md` que la build web nunca cierra una validación E2E (el gap ~95% obliga a
dev build nativo). Costo nulo; beneficio medio.

**P2-E — Limpieza de deuda muerta.**
Coincide con N4. Costo bajo; beneficio medio.

### Futuro (no en esta etapa)

i18n (retrofit grande; la app es monolingüe español neutro); decidir soportar web de verdad o solo
nativo (decisión de alcance); quotas canónicas server-side (recién al implementar cobros/comisiones
/cupos, tareas 14/15).

## Verificación

- core/models → `npm run build` + `npm run test` (Vitest, hoy 43 en verde).
- app → `npx tsc --noEmit` en `apps/mobile` (hoy en verde).
- NO existe un script `scoped-test` en el repo; la "verificación acotada" se interpreta como la
  del paquete tocado. Confirmar con el usuario si `scoped-test` refiere a otra herramienta.
- E2E en dispositivo (B4/B5): no se marca `[x]` sin development build (regla del proyecto).
