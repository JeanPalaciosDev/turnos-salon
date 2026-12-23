# Plan de implementación — MVP Gestor de Turnos

> Fuente de verdad del avance. `[x]` = implementado en código y verificado según se indica.
> `[-]` = en progreso. `[ ]` = pendiente. Las tareas E2E no se marcan `[x]` sin validación en dispositivo.

## Fundaciones (Fase 1)

- [x] 1. Scaffolding del monorepo (Turborepo, core, models, Expo, Supabase), assets nativos y perfiles EAS
  - _Pendiente asociado: resolver `403` de upload EAS y validar binario nativo (ver tarea 16)._
  - _R10_

- [x] 2. Backend Supabase: schema, RLS, bootstrap y RPCs hasta `00008`
  - Migraciones aplicadas en instancia local; privacidad owner/worker probada en transacción con `ROLLBACK`.
  - _Pendiente asociado: deploy y E2E contra destino real (tarea 13)._
  - _R2, R4_

- [x] 3. WatermelonDB + sync: schema, adapter, cliente pull/push, Edge Function `sync`, RPCs y validación de slots
  - _Pendiente asociado: integración E2E crear offline → push → pull → rechazo de solapamiento (tarea 13)._
  - _R3, R8_

- [x] 4. Auth móvil: email/password, SecureStore, onboarding owner, scope de caché y shell por rol
  - _Pendiente asociado: validar en app instalada, confirmación de email en producción (tarea 13)._
  - _R1, R2, R4_

- [x] 5. ABM de servicios: listado reactivo, alta, edición, desactivación/reactivación, validación y sync
  - _Pendiente asociado: validación E2E owner vs worker, alta offline, pull en otro dispositivo (tarea 13)._
  - _**Rediseño UI 2026-09 (tarea 18):** la UI original (`ServiceForm.tsx` + rutas `services/*`) fue REEMPLAZADA por las pantallas nuevas de `app/(app)/services/**` (mockup navegable, sin datos). El repositorio `src/services/serviceRepository.ts` y su lógica offline-first quedan INTACTOS pero SIN conectar a la UI nueva; reconexión pendiente en la tarea 18._
  - _R5_

- [x] 6. Sistema de diseño: tema central (`src/theme`) y fuentes locales
  - Paleta cálida, escala tipográfica y espaciado según `steering/design.md`; todas las pantallas actuales consumen tokens (sin hex sueltos, `tsc` en verde).
  - Fuentes Fraunces/Public Sans (OFL) en `assets/fonts/`, cargadas con `expo-font` en el layout raíz.
  - _Pendiente asociado: pre-bundlear fuentes vía config plugin y confirmar aplicación visual en development build (tarea 16)._
  - _**Rediseño UI 2026-09 (tarea 18):** el tema plano de `src/theme` (objetos `colors`/`spacing`/`typography`) fue reescrito como **sistema conmutable en caliente** (`ThemeProvider` + `useTheme()` + `createStyles`), con **14 paletas** (7 colores × 2 modos) generadas desde el CSS del diseño. La capa plana quedó como compat DEPRECADA solo para pantallas viejas; ya no la usa ninguna pantalla nueva. Ver README §5._
  - _R10_

## Calidad de dominio (ejecutable ahora, sin dispositivo)

- [x] 7. Tests unitarios de `packages/core`
  - [x] 7.1 Tests de validadores (`validateService`, `validateClient`, `validateWorker`)
  - [x] 7.2 Tests de solapamiento (`hasTimeOverlap`, `validateNoOverlap`) — `overlap.test.ts`
  - [x] 7.3 Tests de permisos owner/worker (`canView/CompleteAppointment` con aislamiento por `worker_id`; 10 funciones owner-only) — `permissions.test.ts`. Nota: son 12 funciones de permisos, no 13.
  - [x] 7.4 `npm run test` en `packages/core` con la suite en verde (verificado por el pipeline: tester + revisión de seguridad PASS)
  - _R10_

## Módulos funcionales

- [-] 8. Vinculación de workers por código de 6 dígitos (reemplaza flujo por email)
  - **Rediseño 2026-09-28:** se descartó el flujo por email con service-role (Edge Function
    `invite-worker` + `00009_worker_provisioning.sql`) y se implementó un flujo presencial
    por código numérico de 6 dígitos con TTL de 1 minuto.
  - **Migración `00012_worker_invite_codes.sql`:** tabla `worker_invite_codes` (hash SHA-256,
    attempts, is_used, expires_at) + pgcrypto + RPCs `generate_worker_invite_code` (owner,
    SECURITY DEFINER, search_path con extensions) y `redeem_worker_invite_code` (worker,
    SECURITY DEFINER, anti-brute-force 5 intentos, anti-enumeración, single-use).
  - **Módulo móvil:** `src/workers/generateInviteCode.ts` (owner, valida `canManageWorkers`)
    - `src/auth/redeemInviteCode.ts` (worker, valida formato 6 dígitos).
  - **Pantallas nuevas:** `(auth)/choose-role.tsx` (elección de rol post-registro: dueño vs
    profesional), `(auth)/link-worker.tsx` (input 6 dígitos + vincular), `(app)/workers/[id]/invite.tsx`
    (modal: código grande + countdown 60s + regenerar). Botón "Vincular cuenta" en `workers/[id]/edit.tsx`.
  - **Cambios en routing:** splash (`index.tsx`) redirige `needs-bootstrap` a `choose-role`
    (no directo a bootstrap). Routing por rol: `profile.role === 'worker'` va a `/(app)/worker`.
  - **Fix LokiJS:** `database.unsafeResetDatabase()` envuelto en `database.write()` para
    compatibilidad con el adapter web (LokiJS valida Writer estrictamente).
  - **Fix worker.tsx:** removido `observeClients` (owner-only) de la pantalla worker; el worker
    muestra "Cliente" como fallback.
  - **Verificado E2E en web (Playwright + Supabase local + Edge Functions):** registro owner ->
    bootstrap -> crear worker -> sync a PG -> generar codigo 818792 -> registro worker ->
    choose-role -> "Soy profesional" -> ingresar codigo -> vincular -> worker home "No tenes
    turnos para hoy". Perfil worker creado en `user_profiles` con `role=worker` + `worker_id`.
  - **Seguridad:** sin service-role en bundle, SECURITY DEFINER, hash SHA-256 server-side,
    anti-brute-force (5 intentos), anti-enumeración, TTL 1 min, single-use, RLS sin políticas
    directas. Edge Function `invite-worker` queda obsoleta (no deployar).
  - `tsc`, `npm run build` (4 tasks) y `npm run test` (43 tests) en verde.
  - _Pendiente: validación E2E en development build nativo (SQLite/JSI). No `[x]` sin eso._
  - _R6_

- [x] 9. ABM de trabajadores: alta/edición/baja lógica, validación de comisión, sync
  - Modelo local `WorkerModel` completado (getters/setters) + repositorio offline-first `workerRepository.ts` (alta con UUIDv7 en bucket `created`, edición, `setWorkerActive` como baja lógica que preserva historial de comisiones, `deleteWorker` con `is_deleted` para casos excepcionales), validación con `validateWorker` de `@turnos/core` + regla de `commission_currency` (null para percentage, ISO 3 letras para fixed_per_service, satisface el CHECK `workers_commission_currency_consistent`), aislamiento `business_id` y owner-only (`canManageWorkers`). UI `WorkerForm.tsx` (segmented percentage/fixed_per_service, moneda condicional) + rutas `workers/index|new|[id]` con tema de `src/theme`. `npm run build`, `npm run test` (43) y `tsc --noEmit` en verde.
  - _Pendiente asociado: validación E2E (alta offline → push → pull en otro dispositivo) en tarea 13._
  - _**Rediseño UI 2026-09 (tarea 18):** la UI original (`WorkerForm.tsx` + rutas `workers/*`) fue REEMPLAZADA por `app/(app)/workers/**` (mockup navegable; el diseño muestra Teléfono y NO comisión — ver README §11). `workerRepository.ts` + `inviteWorker.ts` quedan INTACTOS sin conectar; reconexión pendiente en la tarea 18._
  - _**Comisión configurable (2026-11-19):** el formulario de trabajador sigue mostrando solo
    Nombre + Teléfono como manda el diseño, pero ya NO deja la comisión inaccesible: se agregó el
    botón "Configurar comisión" que abre `app/(app)/workers/[id]/commission.tsx`. Ahí vive la
    regla por defecto y las excepciones por servicio (ver tarea 15). Esto resuelve que antes todo
    trabajador quedaba con `percentage 0` sin forma de cambiarlo desde la app._
  - _R6_

- [x] 10. ABM de clientes: búsqueda local, validación y sync
  - Modelo/repositorio offline-first (`clientRepository.ts`) + UI (`ClientForm.tsx`, rutas `clients/*`), búsqueda local por nombre (`filterClientsByName`), validación con `validateClient`, aislamiento `business_id` y owner-only. `tsc` y `npm run build` en verde.
  - _Pendiente asociado: validación E2E (alta offline, pull en otro dispositivo) en tarea 13._
  - _**Rediseño UI 2026-09 (tarea 18):** la UI original (`ClientForm.tsx` + rutas `clients/*`) fue REEMPLAZADA por `app/(app)/clients/**` (mockup navegable; el diseño muestra "Última visita", campo que la base actual no tiene — ver README §11). `clientRepository.ts` queda INTACTO sin conectar; reconexión pendiente en la tarea 18._
  - _R7_

- [x] 11. Agenda diaria: crear/ver/editar/cancelar turnos + validación remota de slot
  - Modelo local `AppointmentModel` con getters/setters (patrón `_getRaw/_setRaw`). Repositorio offline-first `src/appointments/appointmentRepository.ts`: `observeAppointmentsForDay` (aislado por `business_id`, worker filtra `worker_id`), `createAppointment`/`updateAppointment` con UUID v7 en bucket `created`, `end_time` derivado de la duración del servicio (respeta checks HH:mm y start<end), `status='scheduled'` inicial, `syncVersion=0`; cancelación como `status='cancelled'` (NO `is_deleted`, libera el slot en la exclusión GiST). Validación local de solapamiento con `validateNoOverlap` de `@turnos/core` antes de escribir; el servidor revalida transaccionalmente al push. Preflight ONLINE opcional contra `functions/v1/validate-slot` (`preflightSlot`, usa el token del usuario, sin service role; devuelve null sin red). Permisos revalidados con `canCreateAppointment`/`canEditAppointment`/`canCancelAppointment`.
  - UI según `steering/design.md`: `app/(app)/appointments/index.tsx` grilla por profesional (columnas=workers, filas horarias), navegación de fecha + botón "Nueva cita", tarjeta de cita con **borde lateral de color de estado** (3px) + fondo tenue + ícono + hora `tabular-nums`, altura proporcional a la duración, y la **línea de "ahora"** (`brandPrimary` 2px) — los dos elementos de firma. En pantallas angostas degrada a selector de profesional + columna única. `AppointmentForm.tsx` (cliente/servicio/worker/fecha/hora, conflictos como error) + `new.tsx` y `[id].tsx` (editar/cancelar) con `Redirect` por permiso y `syncNow()` tras mutar. Rutas registradas en `app/(app)/_layout.tsx` y accesos en `home.tsx` (owner: agenda del día; worker: mi agenda).
  - Verificado: `npm run build` (4 paquetes OK) y `npm run test` (`@turnos/core` 43 tests en verde) desde la raíz; `npx tsc --noEmit` en `apps/mobile` en verde.
  - _Pendiente asociado: validación E2E (crear offline → push → pull → rechazo de solapamiento por GiST, preflight contra validate-slot en dispositivo) en tarea 13. No `[x]` de E2E aquí._
  - _**Rediseño UI 2026-09 (tarea 18):** la UI original (grilla multi-columna por profesional + `AppointmentForm.tsx` + rutas `appointments/*`) fue REEMPLAZADA por la **vista semanal** (`app/(app)/agenda.tsx`) y las pantallas de turno/modales de `app/(app)/appointments/**` (mockup navegable). Ver `design.md §4` (nota de cambio de layout) y README §7. `appointmentRepository.ts`, `status.ts` y la validación de slots quedan INTACTOS sin conectar; reconexión pendiente en la tarea 18. Nota de dominio (README §11): el diseño usa 6 estados, servicios múltiples y trabajador opcional; esa decisión ya se tomó e implementó en la tarea 18 vía la migración `00010` (6 estados, tabla puente `appointment_services`, `worker_id` opcional)._
  - _R8_
  - Backend: la RPC `complete_own_appointment(UUID)` YA existía en `00003_sync_security_foundations.sql` (SECURITY DEFINER, valida rol worker + `business_id` + `worker_id` + `status='scheduled'` + `is_deleted=false`, GRANT solo a `authenticated`); esa misma migración elimina la política RLS de UPDATE del worker, dejando la RPC como única vía de transición worker→completado. **No se creó migración nueva.**
  - Móvil (`apps/mobile`): wrapper cliente `completeOwnAppointment(profile, appointmentId)` en `src/appointments/appointmentRepository.ts` que revalida ownership + `canCompleteAppointment` de `@turnos/core` ANTES de tocar red, exige `status==='scheduled'` local, invoca `getSupabaseClient().rpc('complete_own_appointment', ...)` con el token del worker (sin service role) y hace update local optimista a `completed` (server-wins confirma al pull). Sin red lanza `AppointmentOfflineError` (la completación es online por diseño; el worker no tiene push genérico). UI: en la grilla `app/(app)/appointments/index.tsx` las tarjetas `scheduled` del worker son pulsables → `Alert.alert` de confirmación → `completeOwnAppointment` + `syncNow()`; tarjeta con hint "✓ Tocá para completar", tema y patrón de ficha reutilizados; el owner mantiene tap→`[id]` intacto. Copy del hero worker en `home.tsx` actualizado. Detalle `[id].tsx` sigue owner-only.
  - Verificado: `npx tsc --noEmit` en `apps/mobile` en verde; `npm run build` (4 paquetes OK) y `npm run test` (`@turnos/core` 43 tests) en verde desde la raíz.
  - _Pendiente asociado (E2E, tarea 13): worker completa turno propio online → RPC aplica `completed` → pull refleja el cambio; rechazo al completar turno ajeno o ya no-`scheduled`; comportamiento sin red. No validado en dispositivo._
  - _**Rediseño UI 2026-09 (tarea 18):** la UI del worker fue REEMPLAZADA por `app/(app)/worker.tsx` (mockup navegable). El botón "Marcar completado" hoy NO hace nada (decisión #14 del README); su cableado a `completeOwnAppointment` queda pendiente en la tarea 18. La RPC y el wrapper `completeOwnAppointment` quedan INTACTOS sin conectar._
  - _R8_

## Validación end-to-end (requiere dispositivo / destino real)

- [ ] 13. Validación E2E de auth, sync y servicios contra Supabase
  - Happy path: sign-up owner → bootstrap → restaurar sesión → pull/push → sign-out con reset → login.
  - ABM servicios: alta offline → push → pull en otro dispositivo → edición → desactivación → reinicio.
  - Worker no puede abrir ni mutar rutas de servicios; servidor rechaza su push genérico.
  - _R1, R3, R4, R5_

## Fases 2–4

- [-] 14. Cobros multi-método (registro de caja por turno)
  - **Modelo de negocio (decisión 2026-11-04):** los pagos son un REGISTRO de lo recaudado en un
    turno, NO una factura con saldo. Reglas acordadas:
    - Un turno puede cerrarse SIN pagos (cortesías, pago por fuera, aún no cargado). El estado del
      turno es independiente del dinero: no hay gate de pago para transicionar un turno.
    - Los pagos NO deben cuadrar contra ningún total objetivo. No existe "saldo", "falta pagar" ni
      "sobrepago". Cada pago es un hecho de caja autónomo (monto, método, moneda, fecha).
    - La suma de pagos de un turno es solo informativa ("recaudado") e insumo de la tarea 15; nunca
      una restricción.
  - **Validación intrínseca (sin reglas cruzadas):** `amount` entero > 0 (unidad mínima), `method`
    en `cash|card|transfer|other`, `currency` ISO 3 letras; si la moneda del pago ≠ moneda base del
    negocio, exigir `exchange_rate` (> 0) + `exchange_base_currency`.
  - **Vista semanal:** la vista semanal de la agenda YA está cubierta por la tarea 18
    (`agenda.tsx` + `WeekList`). Una vista semanal de caja/ingresos pertenece al dashboard (tarea 15).
  - **Implementado en código (2026-11-04, tsc/build/test verdes, sin commit):**
    - Dominio `@turnos/core`: `packages/core/src/payments.ts` con `validatePayment` (intrínseco,
      sin reglas cruzadas) y `sumCollectedInBaseCurrency` (suma informativa, convierte con el tipo
      de cambio congelado, ignora `is_deleted`). Exportado en `index.ts`. Tests Vitest
      `payments.test.ts` (16 casos). Suite total: 59 tests en verde.
    - `PaymentModel` (antes vacío) completado con getters/setters de todas las columnas de `payments`.
    - Repositorio offline-first `apps/mobile/src/appointments/paymentRepository.ts`:
      `observePaymentsForAppointment`/`getPaymentsForAppointment` (owner, `canViewPayments`),
      `recordPayment` (valida con core, UUID v7, bucket `created`, el tipo de cambio solo se
      persiste si la moneda difiere de la base), `voidPayment` (soft delete `is_deleted`). Aislado
      por `business_id`; revalida `canRecordPayment`/`canViewPayments` antes de tocar la base.
    - UI: ruta modal `app/(app)/appointments/[id]/payment.tsx` (monto, método en chips, moneda,
      tipo de cambio condicional) + sección "Cobros" reactiva en `app/(app)/appointments/[id]/index.tsx`
      (lista de pagos, total "Recaudado" informativo, registrar, anular), visible solo para owner.
      Helper de presentación `apps/mobile/src/lib/money.ts` (`formatMoney`). Ruta registrada en
      `app/(app)/_layout.tsx` con `presentation: 'modal'`.
  - _Pendiente asociado: E2E (push/pull de pagos) en development build nativo. No `[x]` sin eso._
  - **Decisión 2026-12-15 (reemplaza la exigencia de tipo de cambio por cobro):** cada cobro
    guarda su monto y moneda reales y nunca se reescribe; cambiar la moneda base no se impide.
    La conversión a la moneda base es solo visual, con tasas de cambio que el dueño carga a mano
    en Ajustes. La comisión porcentual se calcula por cobro, en su moneda. Detalle y diseño en
    `specs/revision-integral/tasks.md` (F9, tarea 3.8). Implementado en código y en la base
    local (migración 00028, schema local v5); falta validarlo en dispositivo.
  - _R9_

- [-] 15. Comisiones y dashboard
  - **Feature opcional por negocio (decisión 2026-11-09):** las comisiones son opcionales. Un
    flag `business_config.commissions_enabled` (BOOLEAN, default FALSE) decide si el salón usa
    el sistema. Apagado por defecto: los negocios existentes no ven comisiones ni dashboard
    hasta que el owner lo active. Migración remota `00013_business_commissions_flag.sql`
    (ADD COLUMN). Espejo local WatermelonDB: columna en `business_config` + `SCHEMA_VERSION`
    v2→v3 + paso de migración v3. Guarda de dominio `areCommissionsEnabled(config)` en
    `commissions.ts` y lector reactivo `useCommissionsEnabled(profile)` en
    `apps/mobile/src/lib/businessConfig.ts` para que la UI condicione mostrar/ocultar comisiones
    y dashboard. La comisión por trabajador sigue existiendo en su ficha; el flag solo gobierna
    si la feature se usa a nivel negocio.
  - **Modelo de cálculo (dominio puro, `@turnos/core`):** la comisión se calcula sobre los
    turnos finalizados (`done`) de un trabajador en el período. Dos modelos:
    - `percentage`: comisión del turno = `recaudado_del_turno * value / 100`, redondeado a
      entero de la unidad mínima. El porcentaje se aplica sobre lo efectivamente cobrado
      (`sumCollectedInBaseCurrency` de `payments.ts`), no sobre un precio de lista.
    - `fixed_per_service`: comisión del turno = `value * cantidad_de_servicios` (filas activas
      de la tabla puente `appointment_services`), independiente de lo recaudado.
    - Montos enteros en unidad mínima. Precondición de `fixed_per_service`: la moneda fija del
      trabajador debe coincidir con la base del negocio; `isFixedCommissionCurrencyConsistent`
      señala el caso cross-currency en vez de sumar monedas distintas como iguales.
  - **Implementado en código (dominio, tsc/build/test verdes, sin commit):**
    - `packages/core/src/commissions.ts`: `calculateWorkerCommission` (por trabajador, con
      líneas por turno), `isFixedCommissionCurrencyConsistent` (consistencia de moneda de la
      comisión fija) y `buildDashboardSummary` (agrega recaudado, comisiones y neto del período
      para el dashboard del owner). Tipos `CommissionableAppointment`, `CommissionLine`,
      `WorkerCommission`, `DashboardSummary`. Exportado en `index.ts`.
    - Tests Vitest `packages/core/src/commissions.test.ts` (13 casos). Suite total: 72 en verde.
    - Permisos ya existentes en `permissions.ts`: `canViewCommissions`, `canViewDashboard`
      (owner-only).
  - **Repositorio y UI (en código, tsc/build/test verdes, sin commit):**
    - `apps/mobile/src/commissions/commissionRepository.ts`: `getCommissionsForPeriod(profile,
      startIso, endIso)` arma los `CommissionableAppointment` (turnos `done` del rango con worker
      asignado + recaudado por turno vía `sumCollectedInBaseCurrency` sobre sus cobros + conteo de
      la tabla puente), agrupa por trabajador, aplica `calculateWorkerCommission` y
      `buildDashboardSummary`, y resuelve nombres de trabajadores. Owner-only (`canViewCommissions`
      - `canViewDashboard`). Lectura puntual (cruza 3 tablas + rango). `getCommissionsEnabled` y
      `setCommissionsEnabled` para el flag.
    - RPC del flag (misma migración `00013`): `set_commissions_enabled(boolean)` owner-only,
      SECURITY DEFINER. `business_config` NO es mutable por el push genérico (`sync_push` solo
      aplica services/workers/clients/appointments/appointment_services/payments), así que el flag
      se cambia server-side por RPC + update local optimista; el pull confirma.
    - UI: `app/(app)/commissions.tsx` (dashboard del owner: recaudado/comisiones/neto/turnos del
      mes + lista por trabajador; redirige si el flag está apagado o si no es owner) y
      `app/(app)/settings.tsx` (interruptor "Usar comisiones", owner-only, vía `setCommissionsEnabled`
      - `syncNow`). Acceso a Comisiones en `owner.tsx` condicionado por `useCommissionsEnabled`;
      Ajustes siempre. Rutas en `_layout.tsx` y en el nav manifest `src/navigation/routes.ts`.
      Helpers de período en `src/lib/clock.ts` (`startOfMonthIso`/`endOfMonthIso`/`monthLabel`).
  - **Comisión configurable por trabajador y por servicio (2026-11-19):**
    - La regla por defecto de cada trabajador vive en las columnas de `workers`, que ya
      sincronizaban por el push genérico: no hizo falta migración, solo exponerla en la UI.
    - Las EXCEPCIONES por servicio son nuevas: migración `00016` crea
      `worker_service_commissions` (worker × service, único por par activo, CHECK de rango de
      porcentaje y de consistencia de moneda) siguiendo el patrón de `appointment_services`:
      `sync_version` por secuencia + trigger + RLS owner-only + alta en las RPCs de sync, así que
      es offline-first. `SCHEMA_VERSION` local 3→4 y `sync_pull` acepta v4.
    - Dominio: `CommissionRule`, `WorkerCommissionConfig` (regla por defecto + `overrides` por
      `service_id`), `resolveCommissionRule` (la más específica gana) y `apportionAmount`. Cuando
      un turno tiene varios servicios, lo recaudado se reparte en proporción al precio snapshot de
      la tabla puente y cada parte se multiplica por su propio porcentaje, así un mismo turno
      combina reglas distintas. Los porcentajes se acumulan como numerador entero y se redondean
      UNA vez por turno, de modo que sin excepciones el resultado es idéntico al anterior.
    - UI: `app/(app)/workers/[id]/commission.tsx` lista TODOS los servicios activos con su
      comisión efectiva (marcando si es "por defecto" o "excepción") y permite editar en línea sin
      cambiar de pantalla; "Usar la comisión por defecto" borra la excepción (soft delete).
      Repositorio `src/commissions/workerCommissionRepository.ts`.
    - Verificado en web contra Supabase local: excepción al 60% → push a Postgres
      (`sync_version=41`) → el panel pasó de $7.200,00 (40%) a $10.800,00 ARS, exactamente el 60%
      de lo recaudado. La validación de dominio (porcentaje > 100) se mostró en la UI.
  - **Pendiente:**
    - E2E en development build: activar el flag → crear turnos `done` con cobros → ver dashboard
      y comisiones por trabajador → desactivar el flag y confirmar que se oculta. No `[x]` sin eso.
    - Validar la migración local v3→v4 como upgrade in-place (no solo instalación limpia).
    - Aplicar las migraciones `00013`–`00016` en el host y redeployar la Edge Function `sync`
      (cambió `TABLE_NAMES`).
  - _R9_

- [ ] 16. UX offline, resolución de conflictos, performance y release en stores
  - Incluye resolver el `403` de EAS, generar binario `development` y validar en Android/iOS.
  - _R10_

- [x] 17. (Implementada como tarea 8) Asociación owner-worker por código numérico con TTL
  - **Diseño únicamente; no implementar hasta priorizar.** Alternativa/complemento al flujo de
    invitación por email (tarea 8: `00009_worker_provisioning.sql` + `functions/invite-worker/`).
    El owner genera un código numérico de 8 dígitos (aleatoriedad criptográfica server-side,
    `gen_random_bytes`), asociado a un `worker_id` y opcionalmente a un email/`user_id` esperado,
    con TTL configurable (default 15 min) y un solo código activo por worker. El invitado se
    registra por su cuenta (sign-up estándar, anon key) y redime el código desde su propia sesión
    vía RPC `SECURITY DEFINER` (sin service-role, a diferencia de `invite-worker`). Tabla nueva
    `worker_invite_codes` (solo hash del código, nunca el claro en reposo; sin RLS directa a
    clientes, solo vía RPC). Riesgos a mitigar: fuerza bruta (máx. intentos + TTL corto +
    rate-limit), expiración estricta server-side, single-use, anti-enumeración (error genérico
    idéntico para código inexistente/expirado/usado/no coincidente). Migración futura numerada
    después de la última aplicada al momento de implementar (no reutilizar `00009`). Requiere
    UI de generación (owner, con cuenta regresiva) y de redención (invitado, input numérico) y
    verificación E2E en dispositivo antes de marcarse `[x]`.
  - _R6_

## Rediseño de UI (2026-09)

- [x] 18a. Rediseño completo de UI de `apps/mobile` — maquetado navegable (Fases 0–7)
  - Reemplazo directo de todas las pantallas de `app/` por las **27 rutas** del diseño
    (`Turnos Salon - Sistema de Diseño.html`), plan en el `README.md` de la raíz.
  - **Fase 0–1:** tokens extraídos del CSS a `src/theme/palettes.generated.ts` (14 paletas) +
    `tokens.ts`; `ThemeProvider`/`useTheme()`/`createStyles` conmutable en caliente (regla §5.2:
    ningún color en `StyleSheet.create` de módulo). Test de paridad de claves de paletas.
  - **Fase 2:** chrome — `AppScreen`, `AppHeader` (🖌 + ●●●), `ThemePanel`, `SideNav` y el
    manifiesto único `src/navigation/routes.ts`.
  - **Fase 3:** ~51 componentes en `src/components/{atoms,forms,lists,agenda,modals,detail}/`.
  - **Fase 4:** las 27 rutas navegables; los 9 modales con `presentation: 'modal'`; splash sin
    AuthProvider; pantallas viejas y grupo `(onboarding)` borrados.
  - **Fase 6:** galería de componentes en `app/(dev)/gallery.tsx` con controles de tema vivos.
  - **Fase 7:** esta documentación (`design.md §4` y las notas de tareas 5/6/9/10/11/12).
  - Verificado: `npx tsc --noEmit` en `apps/mobile` en verde en cada fase. Todo en working
    directory, sin commits. **Es maquetado navegable: sin backend, sin validación, sin permisos.**
  - _Pendiente: Fase 5 real (paridad visual las 27 rutas × claro/oscuro × 7 colores contra el
    HTML) requiere development build en dispositivo/navegador; no marcado como validado._
  - _R10_

- [-] 18. Reconectar datos a las pantallas del rediseño, pantalla por pantalla
  - **Decisión (2026-09):** respetar el diseño por encima del schema. Migración `00010` al modelo
    del diseño (6 estados, servicios múltiples vía tabla puente `appointment_services`,
    `worker_id` opcional, `services.reapplication_days`, `workers.phone`, `clients.last_visit`).
    La exclusión GiST de `00004` NO se tocó: `EXCLUDE (worker_id WITH =)` ignora filas con
    `worker_id NULL`, así que los turnos "Sin asignar" no compiten por la agenda de nadie.
  - **En código (Fase 3, conectado — tsc/build/43 tests verdes, sin commit):**
    - (a) Auth real: splash enruta por `useAuth().status`; login/registro/bootstrap del negocio;
      "Cerrar sesión" del side nav dispara `signOut` (reset de caché local).
    - (b) Servicios, (c) Trabajadores, (d) Clientes: listas reactivas (`observe*` + hook
      `src/lib/useObservable`), alta/edición con validación de `@turnos/core`, baja lógica
      (desactivar servicios/trabajadores, soft-delete clientes), `syncNow()` tras mutar. Campos
      nuevos cableados. Email de cliente se guarda en `notes` (la base no tiene columna email).
    - (e) Agenda semanal (`observeAppointmentsForDay` con fechas reales, nombres resueltos por
      mapas id→nombre) y turnos (detalle, nuevo/editar con multi-servicio vía
      `appointmentServiceRepository` + tabla puente, worker opcional, 6 estados, chip-group;
      los 5 modales buscadores leen datos reales y llenan un store de borrador
      `src/appointments/appointmentDraft.ts` porque Expo Router no devuelve datos con `back()`).
    - (f) "Marcar completado" del worker cableado a `completeOwnAppointment` (RPC online).
  - **Sync (migración `00011` + Edge Function + cliente):** `appointment_services` sincronizable
    (sync_version + trigger + RLS owner/worker); `sync_apply_record`/`sync_push`/`sync_pull`
    recreadas con la tabla puente; `sync_pull` acepta schema v2; corregido el default de status
    `scheduled`→`created`. `TABLE_NAMES` ampliado en `functions/sync/index.ts` y en
    `src/database/sync.ts`.
  - **Paridad visual contra diseño HTML (2026-09-24, Expo web + Playwright + Supabase local):**
    Revisión sistemática de las 21 pantallas del HTML de referencia vs la implementación
    web (Playwright con Chrome del sistema). Correcciones aplicadas (8 archivos,
    tsc/build/43 tests verdes):
    - (g) Login: link "¿Olvidaste tu contraseña?" (placeholder), separador "o".
    - (h) Registro: título "Crea tu cuenta" con flecha atrás (FormHeaderRow),
      campo "Nombre completo", campo "Confirmar contraseña" con validación.
    - (i) Owner home: accesos como lista vertical con chevron (no grilla 2x2),
      fecha dinámica, stats dinámicos (turnos hoy del observable, próximo
      turno calculado, nombre del email).
    - (j) Servicios lista: avatar con inicial en cada ListItem.
    - (k) Servicios nuevo/editar: reorden de campos (nombre -> duración ->
      reaplicación -> precio), ToggleRow "Servicio activo" en edición.
    - (l) Agenda: label "Jueves 24 · hoy" debajo de los day pills.
    Validado con datos reales: login contra Supabase local, bootstrap, 3 servicios
    - 3 workers + 3 clientes creados por UI, tour en Chrome visible. Reloj analógico
    (Clock.tsx) ya existía y coincide con el diseño.
    _Pendiente de paridad: validación con dev build nativo. Resuelto el 2026-12-16 (sin probar en
    el teléfono): servicios que hace cada trabajador (`workers.service_ids`, migración 00029) y
    nombre real del dueño (metadatos de Supabase Auth, Ajustes → "Tu cuenta")._

  - **Pendiente para E2E (requiere Supabase + dispositivo, tarea 13):** aplicar `00010`+`00011`
    (`supabase db push`), redeployar la función `sync` (`supabase functions deploy sync`),
    regenerar/ajustar RLS de `appointment_services` si hiciera falta, y validar el flujo completo
    (crear turno multi-servicio → push → pull → agenda) en development build. No `[x]` sin eso.
  - _R5, R6, R7, R8_

- [x] 19. App web-capable end-to-end (mismo código web + móvil)
  - Fronteras de plataforma que Metro resuelve por extensión, sin tocar el bundle nativo:
    `src/database/dbAdapter.{native,web}.ts` (SQLiteAdapter/JSI ↔ LokiJSAdapter/IndexedDB) y
    `src/lib/secureStore.{native,web}.ts` (expo-secure-store ↔ localStorage), con contratos
    `dbAdapter.ts`/`secureStore.ts` (declare const para tsc; Metro sustituye en runtime).
  - `database.ts` y `supabase.ts` consumen las abstracciones; `app.json` declara el bundler web
    (`web.bundler=metro`). Deps agregadas: `react-dom`, `react-native-web`, `@expo/metro-runtime`,
    `lokijs`. Verificado: web arranca (LokiJS), y no hay imports cruzados (nativo no arrastra web).
  - Sirve para probar el sistema en el navegador con datos reales + sync contra Supabase. El
    smoke test final en SQLite real sigue siendo development build (LokiJS es ~95% equivalente).
  - _R10_

## Ajustes del negocio y selectores completos (2026-11-27)

- [-] 20. Selectores de moneda/zona horaria completos y edición de ajustes del negocio
  - Listas completas generadas con `apps/mobile/scripts/generate-locale-data.mjs` (418 zonas IANA, 155 monedas, nombres en español) y `SelectModal` con búsqueda. Aplicado en `bootstrap`, en el cobro (`appointments/[id]/payment`) y en Ajustes.
  - Ajustes (`app/(app)/settings.tsx`, solo owner): nombre, moneda base y zona horaria. `business_config` no se muta por el push genérico: migración `00017_update_business_settings.sql` (RPC `update_business_settings`, SECURITY DEFINER, owner-only, valida moneda y zona contra `pg_timezone_names`) + repositorio `src/business/businessSettingsRepository.ts` con update local optimista. Permiso `canManageBusinessSettings` y `validateBusinessSettings` en `@turnos/core`.
  - Verificado: `npm run build` + `npm run test` en core (90 en verde), `tsc --noEmit` en mobile, y la RPC contra Supabase local en una transacción con rollback (owner OK; moneda, zona y nombre inválidos rechazados).
  - Validado por Jean en el teléfono (development build con JSI): Ajustes guarda nombre, moneda y zona. Ajustes también aloja el tema (persistente por dispositivo) y las paletas teñidas por familia (`tint-palettes.mjs`).
  - _Pendiente: aplicar `00017` en el host; probar el rechazo de un worker (la base local no tiene workers); cambiar la moneda base no convierte servicios ni cobros ya registrados._

## Trabajo de diciembre registrado a posteriori (2026-12-15)

> Reconstruido desde `docs/checklist-dispositivo.md`, `docs/plan-correcciones-diseno.md`, las
> migraciones y el log de git. Detalle por punto en el checklist. Todo lo de esta sección está
> solo en la base LOCAL: ninguna de `00018`–`00024` está verificada en el host.

- [-] 21. El sync respeta los borrados lógicos
  - `00018` (services, workers, clients) y `00019` (appointments, appointment_services, payments,
    worker_service_commissions): `sync_apply_record` dejó de forzar `is_deleted = FALSE`, que
    revivía un registro borrado al sincronizar otro cambio.
  - _Pendiente: checklist §11 "un registro eliminado no reaparece" en dispositivo; aplicar en el host._

- [-] 22. Vista del trabajador completa
  - `00020`: el worker recibe el nombre de los clientes de sus turnos (sin teléfono ni notas).
  - `00021`/`00023`: `complete_own_appointment` con los estados actuales (`created`/`pending`/
    `in_progress` → `done`); `COMPLETABLE_STATUSES` alineado.
  - `00024`: RPC `set_own_appointment_status` (todos los estados menos cancelar), popover en la
    agenda y en la tarjeta del inicio del worker. Commits `3671e58`, `f3f7bcd`.
  - Agenda del worker solo consulta, panel lateral reducido, recarga manual (`a20a7b5`).
  - Ver `.kiro/knowledge/worker-role-scope.md` y `appointment-statuses.md`.
  - _Pendiente: checklist §10 (aislamiento de datos y completar en dispositivo); decidir si el
    inicio del worker muestra solo hoy; aplicar en el host._

- [-] 23. Gestión de vinculación de trabajadores
  - `00022`: `get_worker_link_status` y `unlink_worker`; icono de estado en el listado y
    Desvincular con confirmación (`acdd86f`, `3e5c301`). Probado en S25 + Xiaomi el 2026-12-09.
  - Ver `.kiro/knowledge/worker-link-management.md`.
  - _Pendiente: aplicar `00022` en el host._

- [-] 24. Actualización de listados desde el servidor
  - Pull al arrancar, al volver a primer plano, al enfocar un listado y con el icono de recarga;
    límite de 10 s entre pulls automáticos (`4a3bfdd`). Verificado en S25 el 2026-12-09.
  - Ver `.kiro/knowledge/sync-refresh-alternativas.md`.

- [-] 25. Correcciones de diseño de la revisión en dispositivo (2026-12-08)
  - Fases 1–5 de `docs/plan-correcciones-diseno.md` hechas (iconos Ionicons, márgenes, áreas de
    toque, avatares, contadores, estados de carga/vacío/error con `SyncNotice`).
  - _Pendiente: los 10 hallazgos de la "Revisión final crítica" del mismo documento._

## Correcciones de uso real (2026-12-22)

- [x] 26. Creación rápida desde el turno, teléfonos y formato de hora
  - Navegación: los selectores de cliente, trabajador y servicios (`PickerScreen`) ya no usan el
    `<Modal>` nativo dentro de su ruta. Era la causa de que "Crear nuevo…" se tapara al importar
    un contacto y de que la pantalla dejara de responder al volver.
  - Clientes: la búsqueda del listado incluye el teléfono; el número se ve en el listado y en las
    tarjetas de la agenda (solo dueño), y se actualiza al editar.
  - Hora: 12 horas (AM/PM, por defecto) o 24 horas, a elección en Ajustes → Apariencia. Decisión de
    Jean (2026-12-22): configurable. Se guarda por dispositivo (`src/lib/hourFormat.ts`), también
    para el trabajador; el reloj del selector sigue el mismo formato. La base sigue en 24 horas.
  - Validado por Jean en el S25 (development build, 2026-12-22). A raíz de esa prueba, las altas
    abiertas desde un selector entran con fundido: la animación lateral daba un salto.
  - Animación nueva confirmada por Jean (2026-12-22).

- [x] 27. Componentes visuales comunes
  - Piezas nuevas: `AppText`, `Card`, `SquareButton`, `Chevron`, `ListRow` y `ListNote`; `Divider`
    ahora se usa en los menús y en el inicio de sesión. Cuándo usar cada una:
    `.kiro/knowledge/code-hygiene.md`, "Piezas compartidas".
  - Sin cambios de aspecto en las pantallas principales: capturas del S25 idénticas antes y después
    (2026-12-22). Detalle, edición y cobro del turno, comisión del trabajador y día cerrado solo se
    revisaron después del cambio. Inicio de sesión, invitación y vista del trabajador: revisados por
    Jean, correctos.
  - Título "Por servicio" de la comisión del trabajador alineado (`SectionHeading flush`).
  - Borrados por no usarse fuera de la galería: `ColorSwatch`, `CurrencySelect`, `QuickGrid`,
    `QuickList` y `ServiceCountPill`. La galería usa `ThemePanel` y muestra las piezas nuevas.

- [x] 28. Selectores del turno: confirmar solo con algo elegido
  - `PickerScreen`: sin selección, el botón queda desactivado y dice qué falta. Cambia el aspecto de
    todos los botones principales desactivados (`Button`).
  - Los tres selectores abren con lo ya elegido. Antes, confirmar en Trabajadores sin tocar nada
    borraba al trabajador asignado.
  - Trabajador obligatorio al crear y editar un turno; se quitó la opción "Sin asignar" (decisión de
    Jean, 2026-12-23). Se valida en la app; la columna sigue opcional para no romper el sync de
    turnos anteriores ni de versiones ya instaladas. Esos turnos se siguen viendo como "Sin asignar".
  - Lo creado desde un selector vuelve elegido, primero y con la etiqueta "Nuevo"
    (`src/appointments/pickerCreation.ts`); en Servicios se suma a los ya elegidos.
  - Validado por Jean en el S25 (development build, 2026-12-23).

- [x] 29. Turnos con varios trabajadores y cobros por servicio
  - Cada servicio del turno tiene su trabajador; el mismo servicio se puede repartir
    entre varios. La primera elección de trabajador vale para todos los servicios.
  - "Cobrar turno" funciona como una cuenta: se escribe un monto por servicio, se ve el total y una
    sola acción registra un cobro por servicio. Los ya hechos están debajo de su servicio y se anulan
    por separado; un servicio ya cobrado pide "Otro cobro" para no repetirlo por error.
  - El precio del catálogo es solo una aproximación: no se usa ni se muestra en el turno ni en los
    cobros (decisión de Jean, 2026-12-23). Solo reparte los cobros anteriores que no indican servicio.
  - Cierre del día, comisiones y estadísticas usan lo cobrado de cada servicio. Un turno compartido
    cuenta una vez en el negocio y una en cada participante. Los cobros anteriores se siguen
    repartiendo por precio.
  - Reglas aprobadas por Jean (2026-12-23): solo el dueño finaliza un turno compartido; cada
    trabajador ve el turno con sus propios servicios, sin los ajenos ni los cobros; un servicio se
    puede repetir con otro trabajador.
  - El precio no se muestra ni se edita al crear o editar el turno: al agendar no se puede estimar
    (decisión de Jean, 2026-12-23). Se guarda el del catálogo.
  - No se puede quitar un servicio con cobros. Cambiar su trabajador mueve lo cobrado.
  - Migración `00035` y schema local v10. Aplicada en la base local y en el host. El S25 pasó a v10 sin perder datos
    (2026-12-23): turnos, servicios y cobros coinciden con el servidor local.
  - Revisado en Expo web contra Supabase local: alta, reparto, cobros, anulación, cierre,
    comisiones, estadísticas y vista del trabajador.
  - Validado por Jean en el S25 (development build, 2026-12-23).
  - Desplegado el 2026-12-23: `00035` en el host y OTA en `preview` (detalle en
    `.kiro/specs/deploy-y-mejoras/tasks.md`).
