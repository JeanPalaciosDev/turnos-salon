# Plan de implementación — Despliegue y mejoras de stack

> Checklist priorizada. `[x]` = hecho y verificado; `[-]` = en progreso; `[ ]` = pendiente.
> Las tareas E2E no se marcan `[x]` sin development build en dispositivo.
> Verificación acotada por paquete: core/models → `npm run build` + `npm run test`;
> app → `npx tsc --noEmit` en `apps/mobile`. (No existe un script `scoped-test` en el repo.)
> Detalle técnico en `design.md`; contexto y hechos verificados en `requirements.md`.

## Plan 1 — Pendientes para el despliegue

### Bloqueantes (sin esto no se sube con confianza)

- [x] B1. Aplicar/confirmar migraciones en el host Supabase (`00010`/`00011`/`00012`)
  - Hecho el 2026-12-18: el host tenía hasta `00016`; `supabase db push` aplicó `00017`–`00032` sin errores y `migration list` coincide en las 32.
  - No verificable sin acceso: `supabase migration list`; aplicar faltantes con `supabase db push`.
  - Verificación: `migration list` las muestra aplicadas + transacción de prueba con `ROLLBACK`.
  - _RD1_

- [x] B2. Redeploy de la Edge Function `sync` posterior a `00011`
  - Hecho el 2026-12-18: `sync` y `validate-slot` redesplegadas (ACTIVE); `sync` sin token responde 401.
  - `supabase functions deploy sync`. Depende de B1.
  - No verificable sin acceso: versión deployada (`supabase functions list`).
  - _RD1_

- [x] B3. Decidir estrategia de actualizaciones (OTA sí/no) antes del release
  - Decisión de Jean (2026-12-18): **sí**, con EAS Update. Implementación en P2-A.
  - _RD2_

- [ ] B4. Development/preview build nativo + E2E del camino no probado
  - `eas build -p android --profile preview`. Depende de B1+B2+B6.
  - Flujo: registro owner → bootstrap → ABM → turno multi-servicio → push → pull → agenda;
    worker vincula por código → marca completado.
  - No marcar `[x]` sin dispositivo (SQLite/JSI; Expo Go no sirve).
  - 2026-12-18: primer APK `preview` generado (0.1.0, canal `preview`, apunta al host). Falta
    instalarlo y hacer el E2E cuando el host tenga las migraciones y la función `sync` al día.
  - _RD3_

- [ ] B5. Validar migración local v1→v2 sobre datos existentes
  - Upgrade in-place (no solo instalación limpia). Junto con B4.
  - _RD3_

- [x] B6. Resolver el `403` histórico de upload en EAS
  - 2026-12-18: con eas-cli 27.11 y la sesión `jeancydev`, `eas build -p android --profile preview`
    subió el proyecto sin error (build `8652373e-c864-4224-8328-d67e0f98602f`, keystore remoto).
  - _RD4_

### No bloqueantes (recomendados, post-lanzamiento posible)

- [ ] N1. Commitear los 4 archivos del working tree (setup build APK + docs de diseño)
  - Mensaje sugerido: `chore(mobile): configurar build preview APK (permiso INTERNET, buildType
    apk, env preview) y agregar docs de referencia del rediseño`.

- [x] N2. Cablear `NowLine` en la agenda (elemento de firma del diseño)
  - Archivos: `apps/mobile/app/(app)/agenda.tsx`, `src/components/agenda/WeekList.tsx`,
    `src/components/agenda/NowLine.tsx`.
  - Resuelto: la agenda es `FlatList` de tarjetas, no grilla horaria; `NowLine` se intercala entre
    tarjetas (prop `nowIndex` en `WeekList`), antes de la primera cita que aún no empezó, solo el
    día de hoy. `topOffset` quedó opcional para un futuro layout de grilla. Se corrigió un import
    faltante de `createStyles` en `NowLine.tsx`.
  - Verificación: `npx tsc --noEmit` en verde. Falta revisión visual en dispositivo/web.

- [x] N3. Resolver fechas con `business_config.timezone` en agenda/owner/worker (hecho en código)
  - Archivos: `apps/mobile/app/(app)/agenda.tsx`, `owner.tsx`, `worker.tsx` y
    `appointments/pick-date.tsx`, cableados al helper de P2-B (`src/lib/clock.ts`) + el lector
    reactivo `src/lib/businessConfig.ts` (`useBusinessTimezone`). Sin zona (antes del primer
    pull de `business_config`) cae a la del dispositivo, el comportamiento previo.
  - Verificación: `npx tsc --noEmit` en verde. Falta revisión en dispositivo (no cierra E2E).

- [x] N4. Limpiar código muerto de provisión por email (2026-12-15: borrados `inviteWorker.ts` y
  `functions/invite-worker/`; `00025` revoca `link_worker_profile`; `tsc` en verde)
  - Archivos: `apps/mobile/src/workers/inviteWorker.ts`, `backend/supabase/functions/invite-worker/`.
    NO borrar `00009` (ya numerada; solo documentar obsolescencia).
  - Verificación: `grep` confirma 0 imports de `inviteWorker` + `npx tsc --noEmit`.

- [ ] N5. Validar `newArchEnabled: true` y carga de fuentes en el binario (dentro de B4)

- [x] N7. Reducir el peso del APK (2026-12-18): de 83,6 MB universal a solo `armeabi-v7a` +
  `arm64-v8a` (sin `x86`/`x86_64`, que son de emuladores) con
  `ORG_GRADLE_PROJECT_reactNativeArchitectures` en `eas.json`. Build
  `982336da-d1b5-41ff-b4ee-c9603e4d500a`: 48,2 MB (antes 83,6 MB, −42 %). Incluye la recuperación
  de contraseña. Instalado en el S25 el 2026-12-18.

- [x] N8. Permisos mínimos de Android (2026-12-18), para menos avisos de Play Protect y más
  privacidad: `android.blockedPermissions` en `app.json` quita `WRITE_CONTACTS` (la app solo lee
  la agenda; `expo-contacts` 14 pide escritura solo si el permiso está en el manifest) y
  `READ/WRITE_EXTERNAL_STORAGE` y `SYSTEM_ALERT_WINDOW`, que trae la plantilla de Expo sin uso.
  Manifest final: `INTERNET`, `READ_CONTACTS`, `VIBRATE`. Build
  `71c04105-84ac-434b-a27c-59df4f0c7471`, instalado en el S25 el mismo día: `dumpsys package` ya
  no lista escritura de contactos, almacenamiento ni superposición. Las demás (`ACCESS_NETWORK_STATE`,
  `USE_BIOMETRIC`/`USE_FINGERPRINT`) son normales, sin aviso al usuario, y las agregan librerías.
  Jean confirmó el mismo día que importar contactos sigue funcionando (pide solo lectura).

- [-] N6. Recuperación de contraseña con código por correo (2026-12-18, en código)
  - Login → "¿Olvidaste tu contraseña?" → `app/(auth)/forgot-password.tsx` (correo → código +
    contraseña nueva). Lógica en `src/auth/passwordRecovery.ts` (`resetPasswordForEmail`,
    `verifyOtp` tipo `recovery`, `updateUser`); campo de código compartido `CodeInput`.
  - Local: plantilla `backend/supabase/templates/recovery.html` y captura de correos en
    `http://127.0.0.1:54324`. Probado el flujo completo con supabase-js contra Supabase local.
  - Decisión de Jean (2026-12-18): sin SMTP por ahora (menos de 10 usuarios). Soporte genera el
    código con `npm run recovery-code -- correo@ejemplo.com` (`--local` para Supabase local; usa
    el endpoint admin `generate_link`, no envía correo, la clave service-role se pide a la CLI en
    cada ejecución y no se guarda) y lo manda por WhatsApp; el usuario lo canjea con "Ya tengo un
    código". Probado contra local (canje y login) y contra el host (cuenta inexistente).
  - Cuando haya SMTP: pegar la plantilla en Authentication → Emails → "Reset password" (debe
    mostrar `{{ .Token }}`); la app ya soporta los dos caminos. Falta probar las pantallas en el
    teléfono.

## Plan 2 — Cambios de tecnología factibles ahora

- [x] P2-A. Habilitar OTA (expo-updates + runtimeVersion) — coincide con B3/Opción A
  - `npx expo install expo-updates`; `runtimeVersion` policy `appVersion` + `updates.url` en
    `app.json`; `channel` por perfil en `eas.json`; confirmar `updates.ENABLED: true`.
  - Hecho en código el 2026-12-18: `expo-updates ~0.27.5`, versión `0.1.0` (= runtime), canales
    `development`/`preview`/`production`, y `environment: production` en el perfil de producción
    (el entorno `production` de EAS todavía no tiene variables).
  - Primer OTA publicado el 2026-12-18 en `preview` (grupo `fb6b5178-9b42-4ad9-9ee7-03aed8960f22`,
    runtime 0.1.0, "Ya tengo un código"); el bundle apunta al host. Confirmado en el S25 el mismo
    día: un arranque lo descarga en segundo plano (`DownloadComplete`) y recién el siguiente
    arranque en frío lo aplica; quitar la app de recientes no siempre alcanza (usar "Forzar
    detención").
  - **Los clientes están en el canal `preview`** (verificado 2026-12-21): todos los builds de EAS
    son del perfil `preview` (APK interno), no existe el canal `production` y el entorno
    `production` sigue sin variables. Un OTA para clientes va a `preview` con
    `--environment preview`; publicar en `production` no llega a nadie.
  - OTA del 2026-12-21 en `preview`: grupo `4dec4715-1258-4bf2-87b3-6cbf48231585`, runtime 0.1.0,
    "Buscador en selectores y sincronización sin saltos" (sobre `da30e96` con el árbol sucio).
    Bundle revisado: apunta al host, no a `127.0.0.1`. Vuelta atrás: `eas update:republish --group
    dc115517-322e-4682-b3b9-3f5dabb0e534` (el OTA anterior del 18-12). Los APK `0.0.1` de noviembre
    no tienen OTA y necesitan el APK nuevo.
  - Segunda OTA del 2026-12-21 en `preview`: grupo `9b780acd-4432-4b15-bb65-612d32a266da`,
    "Duración y precio opcionales; turnos solapados permitidos" (commit `d7ecbcd`, árbol limpio).
    Antes se subieron `00033` y `00034` al host con `supabase db push --linked` y se verificaron
    allí los CHECK nuevos, la GiST borrada y las funciones de horario. Bundle revisado. Vuelta
    atrás del JS: `eas update:republish --group 4dec4715-1258-4bf2-87b3-6cbf48231585`.
  - OTA del 2026-12-22 en `preview`: grupo `3df3591b-6378-465c-9b8f-534fab47cb44`, runtime 0.1.0,
    "Formato de hora, teléfonos de clientes y altas desde el turno corregidas". Publicada antes
    del commit que la contiene, `a742132` (tareas 26 y 27 de `mvp-turnos`). Sin migraciones nuevas; el
    host coincide en las 34. Bundle revisado antes de subirlo (`--skip-bundler`). Vuelta atrás:
    `eas update:republish --group 9b780acd-4432-4b15-bb65-612d32a266da`. Confirmada por Jean en un
    teléfono el 2026-12-22 (aparece "Formato de hora" en Ajustes).
  - OTA del 2026-12-23 en `preview`: grupo `533e2d78-69f2-4e99-8b11-2d39682012be`, runtime 0.1.0,
    "Varios trabajadores por turno, cobros por servicio y cierre sin salarios automáticos" (commit
    `80e8e35`). Antes se subió `00035` al host con `supabase db push --linked`: las 35 coinciden, sus
    funciones, columnas, policies, índices y triggers son iguales a los locales y la cantidad de
    turnos, servicios y cobros no cambió. Bundle revisado. Vuelta atrás del JS:
    `eas update:republish --group 3df3591b-6378-465c-9b8f-534fab47cb44` (sin probar con teléfonos que
    ya pasaron al schema local v10). Pendiente: confirmarla en un teléfono de cliente.
  - `00036` (permisos de ejecución) subida al host el 2026-12-23, sin OTA. Verificado allí: los
    permisos de las 31 funciones son iguales a los locales y, con la clave pública y sin sesión,
    `sync_apply_soft_delete` y `sync_push` responden "permission denied".
  - Verificación: build de preview que reciba un `eas update` de prueba.
  - _RM1_

- [x] P2-B. Helper de fecha/zona con Luxon (hecho en código)
  - Librería acordada: **Luxon** (`luxon` + `@types/luxon` en `apps/mobile/package.json`), por
    su resolución fiable de zonas IANA frente a `Intl` en Hermes/SDK 52 (ya documentado en
    `timezones.ts`/`currencies.ts`).
  - Helper puro en `apps/mobile/src/lib/clock.ts` (recibe `timeZone`, no accede a la base ni a
    React): `todayIso`, `nowHm`, `weekdayIndex`, `dateToIso`, `startOfWeek`, `addDays`. Lector
    reactivo del timezone del negocio en `src/lib/businessConfig.ts`. Consumido por N3.
  - Verificación: `npx tsc --noEmit` en verde.
  - _RM1_

- [ ] P2-C. Fijar knowledge como caché derivado (convención en `design.md`/working-rules)
  - _RM1_

- [ ] P2-D. Documentar "web-LokiJS es solo herramienta de desarrollo" en `design.md`
  - _RM1_

- [ ] P2-E. Limpieza de deuda muerta — coincide con N4
  - _RM1_

## Futuro (no en esta etapa)

- [ ] F1. i18n (solo si se planea multi-idioma; hoy sobre-ingeniería)
- [ ] F2. Decidir soportar web de verdad o solo nativo (decisión de alcance)
- [ ] F3. Quotas canónicas server-side (al implementar cobros/comisiones/cupos — tareas 14/15)
