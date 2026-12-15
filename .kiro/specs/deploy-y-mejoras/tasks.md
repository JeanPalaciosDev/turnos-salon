# Plan de implementación — Despliegue y mejoras de stack

> Checklist priorizada. `[x]` = hecho y verificado; `[-]` = en progreso; `[ ]` = pendiente.
> Las tareas E2E no se marcan `[x]` sin development build en dispositivo.
> Verificación acotada por paquete: core/models → `npm run build` + `npm run test`;
> app → `npx tsc --noEmit` en `apps/mobile`. (No existe un script `scoped-test` en el repo.)
> Detalle técnico en `design.md`; contexto y hechos verificados en `requirements.md`.

## Plan 1 — Pendientes para el despliegue

### Bloqueantes (sin esto no se sube con confianza)

- [ ] B1. Aplicar/confirmar migraciones en el host Supabase (`00010`/`00011`/`00012`)
  - No verificable sin acceso: `supabase migration list`; aplicar faltantes con `supabase db push`.
  - Verificación: `migration list` las muestra aplicadas + transacción de prueba con `ROLLBACK`.
  - _RD1_

- [ ] B2. Redeploy de la Edge Function `sync` posterior a `00011`
  - `supabase functions deploy sync`. Depende de B1.
  - No verificable sin acceso: versión deployada (`supabase functions list`).
  - _RD1_

- [ ] B3. Decidir estrategia de actualizaciones (OTA sí/no) antes del release
  - Decisión humana. Si "sí" → implementar en P2-A. Si "no" → documentar binario-por-fix.
  - _RD2_

- [ ] B4. Development/preview build nativo + E2E del camino no probado
  - `eas build -p android --profile preview`. Depende de B1+B2+B6.
  - Flujo: registro owner → bootstrap → ABM → turno multi-servicio → push → pull → agenda;
    worker vincula por código → marca completado.
  - No marcar `[x]` sin dispositivo (SQLite/JSI; Expo Go no sirve).
  - _RD3_

- [ ] B5. Validar migración local v1→v2 sobre datos existentes
  - Upgrade in-place (no solo instalación limpia). Junto con B4.
  - _RD3_

- [ ] B6. Resolver el `403` histórico de upload en EAS
  - No verificable sin acceso: cuenta EAS (`projectId 5884b574-…`, owner `jeancydev`).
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

## Plan 2 — Cambios de tecnología factibles ahora

- [ ] P2-A. Habilitar OTA (expo-updates + runtimeVersion) — coincide con B3/Opción A
  - `npx expo install expo-updates`; `runtimeVersion` policy `appVersion` + `updates.url` en
    `app.json`; `channel` por perfil en `eas.json`; confirmar `updates.ENABLED: true`.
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
