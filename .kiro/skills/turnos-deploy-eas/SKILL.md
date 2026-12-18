---
name: "turnos-deploy-eas"
description: "Preparar el despliegue de turnos-salon: builds EAS, decisión y setup de OTA (expo-updates), aplicación de migraciones en el host Supabase y redeploy de la edge function sync. Úsala al tocar app.json/eas.json, decidir actualizaciones OTA, generar un binario o alinear el schema remoto. Captura los gotchas de channel/environment/expo-updates y el bloqueo 403 de upload."
---

# Skill: despliegue, EAS y OTA de turnos-salon

Fuente: `.kiro/specs/deploy-y-mejoras/{requirements,design,tasks}.md` (verificado contra
`main` el 2026-11-04) y lecciones de EAS. El unico cliente es la app movil; no hay front
separado. La "compatibilidad de versiones" relevante es app con `SCHEMA_VERSION` viejo contra
schema remoto nuevo.

## Cuando usarla

- Tocas `apps/mobile/app.json` o `apps/mobile/eas.json`.
- Decides o implementas OTA (expo-updates).
- Generas un binario EAS o preparas el host Supabase para el release.

## Estado verificado del build (main, 2026-11-04)

- `app.json`: NO tiene `expo-updates`, `runtimeVersion` ni `channel`. `newArchEnabled: true`.
  `android.permissions: ["android.permission.INTERNET"]`. `eas.projectId` presente,
  `owner: jeancydev`.
- `eas.json`: `appVersionSource: "remote"`; perfiles `development`, `preview`
  (`distribution: internal`, `environment: preview`, `android.buildType: apk`),
  `production` (`autoIncrement: true`).
- `package.json`: NO lista `expo-updates`. Expo ~52, RN 0.76.9, WatermelonDB 0.28.0.

## OTA — decision antes del primer release (critica)

Pasar de "sin OTA" a "con OTA" DESPUES del primer release obliga a alinear `runtimeVersion`
retroactivamente. Decidir si/no antes del primer build.

**Si se habilita OTA (Opcion A):**

1. `npx expo install expo-updates` PRIMERO (antes de tocar `channel`).
2. `app.json`: `"runtimeVersion": { "policy": "appVersion" }` + `"updates": { "url": "<EAS Update URL>" }`.
   `eas.json` ya tiene `appVersionSource: "remote"`, compatible.
3. `eas.json`: `"channel"` por perfil (preview -> preview, production -> production).
4. Publicar: `eas update --channel production --message "..."`.
5. Confirmar que `expo.modules.updates.ENABLED` quede `true` (una decision previa lo tenia en
   false).

Regla de oro: OTA solo entrega JS compatible con el `runtimeVersion` del binario. Un cambio
NATIVO (dependencia nativa nueva, cambio de `newArch`) exige binario nuevo igual.

**Si NO se habilita OTA:** documentar que cada fix de JS exige binario nuevo + redistribucion
manual del APK.

## Gotchas de eas.json confirmados

- Agregar `channel` a un perfil cuando el proyecto NO usa expo-updates dispara un prompt
  interactivo que ofrece instalar expo-updates y configurar EAS Update (agrega dependencia y
  config no deseadas). Para distribuir un APK no hace falta `channel`. Instalar expo-updates
  PRIMERO si se quiere OTA; si no, no agregar `channel`.
- Para que un build inyecte las `EXPO_PUBLIC_*` de un entorno EAS, el perfil DEBE declarar
  `"environment": "<nombre>"` explicito; sin eso el build no las recibe aunque esten cargadas
  con `eas env:set`, y la app abre con error de configuracion.
- `eas update` NO lee el `environment` del perfil: sin `--environment preview` (o `production`)
  el bundle toma `apps/mobile/.env.local` y apunta a `127.0.0.1`, y la app instalada deja de
  conectar. Publicar siempre con `eas update --channel <c> --environment <c> --message "..."`.
- Arquitecturas: `preview` y `production` compilan solo `armeabi-v7a,arm64-v8a` vía
  `env.ORG_GRADLE_PROJECT_reactNativeArchitectures` en `eas.json` (pisa el valor que el prebuild
  escribe en `gradle.properties`; el plugin de RN lo aplica como `abiFilters`). Decisión de Jean
  (2026-12-18): no usar solo `arm64-v8a`, porque los teléfonos económicos con Android de 32 bits
  no lo instalan. El APK universal pesaba 83,6 MB.
- Estado 2026-12-18: OTA activo (`expo-updates ~0.27.5`, runtime `appVersion` = 0.1.0, canal por
  perfil). El 403 de upload ya no aparece.

## Backend host (bloqueantes del despliegue)

- Confirmar que `00010`/`00011`/`00012` esten aplicadas en el host: `supabase migration list`;
  aplicar faltantes con `supabase db push`. (No verificable sin acceso al host.)
- Redeployar la edge function `sync` posterior a `00011`: `supabase functions deploy sync`
  (ya incluye `appointment_services` en `TABLE_NAMES`). Una `sync` vieja deja la tabla puente
  sin sincronizar.
- Transaccion de prueba con `ROLLBACK` para confirmar turno multi-servicio + exclusion GiST.

## Binario y E2E (RD3)

- `eas build -p android --profile preview`. Validar en dispositivo real (SQLite/JSI; Expo Go y
  la build web LokiJS no sirven): registro owner -> bootstrap -> ABM -> turno multi-servicio ->
  push -> pull -> agenda; worker vincula por codigo de 6 digitos -> marca completado.
- Validar migracion local v1->v2 sobre un dispositivo que YA tenia datos v1 (no solo instalacion
  limpia).
- Confirmar que `newArchEnabled: true` arranca y que Fraunces/Public Sans cargan en el binario.
- Bloqueo historico: `403` de upload en EAS (aislar red/cuenta antes de reintentar).
  `projectId 5884b574-...`, owner `jeancydev`.

## Versionado de schema seguro

Migraciones numeradas inmutables (remoto). Toda migracion remota que agregue/cambie columnas
sincronizadas necesita su paso espejo en `packages/models/src/migrations.ts` + bump de
`SCHEMA_VERSION`, y redeploy de `sync`. Validar siempre el upgrade in-place local, no solo la
instalacion limpia.

## Cierre

Todo queda en working directory, sin commits (recomendar mensaje, no ejecutarlo). No arrancar
procesos bloqueantes. Las tareas E2E no se marcan hechas sin development build en dispositivo.
