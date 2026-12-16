# Requisitos — Despliegue del MVP y mejoras de stack factibles

> Spec derivado del análisis de estado de la rama `main` (2026-11-04). La fuente de verdad del
> avance de features sigue siendo `.kiro/specs/mvp-turnos/tasks.md`; este spec cubre dos ejes:
> (1) corregir los pendientes para desplegar la app, con énfasis en actualizaciones; y (2)
> incorporar los cambios de tecnología de bajo riesgo y alto beneficio aplicables ahora.
>
> Todo lo afirmado aquí fue verificado contra el código de la rama, NO contra el knowledge no
> versionado. Lo que no se pudo verificar sin acceso a entornos (host Supabase, EAS) queda
> marcado explícitamente.

## Introducción

El MVP está funcionalmente conectado en `main` (rediseño de UI commiteado, pantallas cableadas a
repositorios reales, `npm run test` 43 en verde, `npx tsc --noEmit` en `apps/mobile` en verde;
al 2026-12-16 son 101 tests y `npm run verify` incluye el lint).
Lo que falta para desplegar no es feature nueva sino: aplicar/confirmar el estado del backend
hospedado, validar en dispositivo real, decidir la estrategia de actualizaciones y resolver el
bloqueo histórico de upload en EAS. En paralelo, hay mejoras de stack de bajo costo que conviene
incorporar antes del primer release porque son más baratas ahora que después.

## Hechos verificados contra la rama (2026-11-04)

- Rama `main`; working tree con 4 archivos sin commitear: `README.md` (nuevo),
  `Turnos Salon - Sistema de Diseño.html` (nuevo), `apps/mobile/app.json` (M),
  `apps/mobile/eas.json` (M). Los dos modificados son setup de build APK, no features.
- `apps/mobile/app.json`: NO tiene `expo-updates`, `runtimeVersion` ni `channel`. `newArchEnabled:
  true`. `android.permissions: ["android.permission.INTERNET"]`. `eas.projectId` presente,
  `owner: jeancydev`.
- `apps/mobile/eas.json`: `appVersionSource: "remote"`; perfiles `development`, `preview`
  (`distribution: internal`, `environment: preview`, `android.buildType: apk`), `production`
  (`autoIncrement: true`).
- `apps/mobile/package.json`: NO lista `expo-updates` en dependencias. Expo ~52, RN 0.76.9,
  WatermelonDB 0.28.0.
- `apps/mobile/app/(app)/agenda.tsx`: importa de `components/agenda` solo `DaySelectorRow`,
  `WeekEmptyState`, `WeekList`, `WeekNav`. NO importa ni usa `NowLine`. Usa `new Date()` crudo
  (6 ocurrencias) sin `business_config.timezone`.
- `apps/mobile/app/(app)/owner.tsx` (3×) y `worker.tsx` (1×) también usan `new Date()` crudo.
- Migraciones en repo: `00001`…`00012`. Las del rediseño: `00010` (modelo 6 estados + tabla
  puente `appointment_services`), `00011` (sync de la tabla puente), `00012` (invite codes de
  6 dígitos). `backend/supabase/functions/sync/index.ts` ya incluye `appointment_services` en
  `TABLE_NAMES`.
- `packages/models/src/schema.ts`: `SCHEMA_VERSION = 2`. `migrations.ts`: paso declarativo
  v1→v2 (crea `appointment_services` + columnas `reapplication_days`/`phone`/`last_visit`).
  Gate de sync `migrationsEnabledAtVersion: 1` en `apps/mobile/src/database/sync.ts`.
- `apps/mobile/src/workers/inviteWorker.ts` sigue en el bundle pese a estar obsoleto (reemplazado
  por invite codes `00012`). `backend/supabase/functions/invite-worker/` y la migración `00009`
  también quedaron obsoletos.
- NO existe un front separado ni un header de versión de cliente: el único cliente es la app
  móvil, que sincroniza contra la Edge Function `sync`. La "compatibilidad de versiones" relevante
  es app con `SCHEMA_VERSION` viejo contra schema remoto nuevo.
- NO existe ningún script `scoped-test` en el repo. La verificación acotada se interpreta como:
  core/models → `npm run build` + `npm run test`; app → `npx tsc --noEmit` en `apps/mobile`.

## No verificable sin acceso (confirmar antes de ejecutar)

- Qué migraciones están realmente aplicadas en el host (`supabase migration list`).
- Qué versión de la Edge Function `sync` está deployada (`supabase functions list`).
- Estado del `403` histórico de upload en EAS y existencia de un binario validado en dispositivo.
- Si `expo.modules.updates.ENABLED` quedó en `false` por una decisión previa (relevante para OTA).

## Requisitos

### RD1 — Backend hospedado consistente con el schema del rediseño

**Historia:** Como equipo, queremos que el host Supabase tenga aplicadas las migraciones del
rediseño y la Edge Function `sync` acorde, para que la app no sincronice contra un schema viejo.

Criterios de aceptación:

1. Las migraciones `00010`, `00011`, `00012` DEBEN estar aplicadas en el host (confirmar con
   `supabase migration list`; aplicar faltantes con `supabase db push`).
2. La Edge Function `sync` DEBE estar redeployada con `appointment_services` en `TABLE_NAMES`
   posterior a `00011` (`supabase functions deploy sync`).
3. Una transacción de prueba con `ROLLBACK` DEBE confirmar la creación de un turno multi-servicio
   y la exclusión GiST.

### RD2 — Estrategia de actualizaciones decidida antes del release

**Historia:** Como equipo, queremos decidir conscientemente si habilitar OTA antes de publicar,
porque pasar de "sin OTA" a "con OTA" después del primer release obliga a alinear `runtimeVersion`
retroactivamente.

Criterios de aceptación:

1. La decisión OTA sí/no DEBE tomarse antes del primer build de release.
2. SI se habilita OTA ENTONCES el sistema DEBE agregar `expo-updates`, `runtimeVersion`
   (policy `appVersion`), `updates.url` y `channel` por perfil, y `expo.modules.updates.ENABLED`
   DEBE quedar en `true`.
3. SI no se habilita OTA ENTONCES DEBE documentarse que cada fix de JS exige binario nuevo y
   redistribución manual.
4. El versionado de esquema (remoto Postgres y local WatermelonDB) DEBE aplicarse de forma segura:
   migraciones numeradas inmutables, redeploy de `sync` cuando cambian tablas sincronizadas, y
   validación de upgrade in-place local v1→v2.

### RD3 — Validación E2E en dispositivo real

**Historia:** Como equipo, no declaramos desplegable la app sin validarla en un development/preview
build nativo, porque WatermelonDB usa SQLite/JSI y Expo Go / web-LokiJS no son representativos.

Criterios de aceptación:

1. DEBE generarse un binario (`eas build -p android --profile preview`) y validarse el flujo:
   registro owner → bootstrap → crear servicio/worker/cliente → crear turno multi-servicio →
   push → pull → agenda; worker se vincula por código de 6 dígitos y marca turno completado.
2. DEBE validarse la migración de esquema local v1→v2 sobre un dispositivo que ya tenía datos v1
   (no solo instalación limpia).
3. DEBE confirmarse que `newArchEnabled: true` arranca y que las fuentes Fraunces/Public Sans
   cargan en el binario.

### RD4 — Bloqueo de distribución resuelto

**Historia:** Como equipo, necesitamos un binario distribuible, por lo que el `403` histórico de
upload en EAS DEBE resolverse (aislar red/cuenta) antes de considerar el despliegue posible.

### RM1 — Mejoras de stack de bajo riesgo incorporables ahora

**Historia:** Como equipo, queremos incorporar las recomendaciones de tecnología de bajo costo y
alto beneficio aplicables sin reescrituras grandes, antes del primer release.

Criterios de aceptación:

1. Habilitar OTA (coincide con RD2) SI se decide que sí.
2. Introducir un helper único de fecha/zona que resuelva "hoy" y el día de inicio con el
   `business_config.timezone` del negocio, migrando los `new Date()` crudos de `agenda.tsx`,
   `owner.tsx` y `worker.tsx`. La elección de librería de fechas DEBE acordarse (no introducir
   libs nuevas sin acuerdo).
3. Fijar la convención de que `tasks.md`/`design.md` versionados son la fuente de verdad del
   avance y el knowledge es caché derivado; cada afirmación de estado se verifica contra el código.
4. Documentar que la build web (LokiJS) es solo herramienta de desarrollo y nunca cierra una
   validación E2E.
5. Limpiar el código muerto del flujo de invitación por email (`inviteWorker.ts`,
   `functions/invite-worker/`), sin borrar la migración `00009` ya numerada (solo documentarla
   como obsoleta).

## Fuera de alcance (futuro, requiere reescritura o decisión de alcance)

- i18n: la app no tiene i18n (textos hardcodeados); agregarlo solo tiene sentido si se planea
  multi-idioma. Para español neutro monolingüe sería sobre-ingeniería.
- Decidir entre soportar web de verdad o solo nativo (mantener dos adapters tiene costo).
- Quotas canónicas server-side: principio a aplicar cuando se implementen cobros/comisiones/cupos
  (tareas 14/15, pendientes); no es un defecto actual porque esa funcionalidad aún no existe.
