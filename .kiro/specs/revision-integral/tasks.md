# Revisión integral de turnos-salon — plan por etapas

> Creado el 2026-12-15. `[x]` hecho y verificado; `[-]` en progreso; `[ ]` pendiente.
> Fuentes: `specs/mvp-turnos/tasks.md`, `specs/deploy-y-mejoras/tasks.md`,
> `docs/checklist-dispositivo.md`, `docs/plan-correcciones-diseno.md`, migraciones y código.
> Las etapas van en orden: cada una tiene criterio de salida antes de pasar a la siguiente.
> Las reglas de `steering/working-rules.md` aplican a todas (sin commits del agente, E2E solo en
> development build, migraciones numeradas nuevas, español neutro).

## Línea base (2026-12-15)

- `npm run build` (4 paquetes, auditoría de contraste incluida: 252 comprobaciones, 14
  pendientes declarados a nivel paleta), `npm run test` (90 tests de `@turnos/core`) y
  `npx tsc --noEmit` en `apps/mobile`: **en verde**.
- Migraciones `00001`–`00024`; la base local tiene todas. **El host no está verificado desde
  `00010`.** `SCHEMA_VERSION` local = 4.
- Solo `packages/core` tiene tests. No hay pruebas automáticas de repositorios, pantallas ni de
  las funciones SQL del sync.
- Working tree: solo `docs/checklist-dispositivo.md` y `docs/plan-correcciones-diseno.md`
  agregados sin commit, más los cambios de conocimiento de la Etapa 0.

---

## Etapa 0 — Conocimiento y fuentes de verdad

Objetivo: que cualquier sesión encuentre lo que necesita sin leer todo y que nada contradiga al
código.

- [x] 0.1 Índice único `.kiro/00_Index.md`, `PROTOCOL.md` y 6 MOCs por área en `.kiro/MOCs/`.
- [x] 0.2 Frontmatter `area/tipo/resumen` en todas las notas de `.kiro/knowledge/`.
- [x] 0.3 Notas canónicas nuevas: `migrations-catalog`, `appointment-statuses`,
  `worker-role-scope`; índice de gotchas por tema (`knowledge/gotchas.md`).
- [x] 0.4 Corregidos datos viejos: "`.kiro/` no se versiona" (falso), rango de migraciones
  `00001–00012` en el steering, catálogo de skills sin `turnos-supabase-migrations`, "sin commit"
  en la nota de vinculación. `CLAUDE.md` apunta al índice.
- [x] 0.5 Tareas 21–25 agregadas a `specs/mvp-turnos/tasks.md` (trabajo de diciembre que no
  estaba registrado).
- [x] 0.6 Nota de Obsidian `Projects/turnos/turnos-salon.md`: describe la versión anterior en
  Flutter + Firebase (`D:\Work\turnos_salon`). Reescribirla para el repo Expo + Supabase, o
  separar ambas en dos notas, y apuntar a `.kiro/00_Index.md`. Hecho el 2026-12-16: nota nueva
  `Projects/turnos/turnos-salon-expo.md` (apunta a `.kiro/00_Index.md`); la anterior quedó como
  `status: superseded` con un aviso, igual que `Boards/Work-Turnos.md`.
- [x] 0.7 Memoria de Claude Code: eliminada la nota de RBAC (era del proyecto Flutter/Firebase);
  actualizada la de estado (ya no dice "sin commit").
- [x] 0.8 (2026-12-16) Datos viejos corregidos: `specs/mvp-turnos/design.md` §"Estado real por área",
  `specs/deploy-y-mejoras/requirements.md` (43 tests, "knowledge no versionado"),
  checklist §13 (`adb reverse tcp:8081 tcp:8113` frente a 8114 del resto de la doc). La tabla
  "Estado real por área" y el árbol de carpetas se reescribieron con el estado al 2026-12-16.
- [x] 0.9 `description` de las 7 skills: "Usala" → "Úsala" y el resto de las tildes que faltaban.

**Salida:** ninguna nota del índice contradice el código; Obsidian y memoria alineados.

---

## Etapa 1 — Triage de posibles fallas (reproducir antes de arreglar)

Objetivo: confirmar o descartar cada hipótesis con evidencia (consulta SQL en transacción con
`ROLLBACK`, ejecución de la función real o lectura de código). No se corrigió nada.

**Estado: hecha en lo posible sin teléfono (2026-12-15).** Las pruebas SQL se corrieron contra
Supabase local (negocio `01a23d2c…`, trabajador SyncA) dentro de `BEGIN … ROLLBACK`: la base
quedó igual.

| ID | Hallazgo | Resultado | Severidad | Evidencia |
|---|---|---|---|---|
| F1 | Al reasignar un turno a otro trabajador (o dejarlo "Sin asignar"), el trabajador anterior conserva una copia fantasma | **Confirmado (SQL)** | Alta | El worker recibía el turno en el pull; tras `UPDATE appointments SET worker_id = otro`, su `sync_pull(t0)` devuelve `appointments: {updated: [], deleted: []}`. Causa: el pull incremental filtra por el `worker_id` actual y el turno deja de existir para él sin un `deleted`. Afecta igual a `appointment_services` |
| F2 | El trabajador conserva clientes y turnos que ya no le corresponden | **Confirmado (SQL)** | Alta (datos) / Media (privacidad) | Se desasignaron los 6 turnos de SyncA con "Test 1…": pull incremental con `clients`, `appointments` y `appointment_services` vacíos; un pull inicial ya no trae al cliente (0). El teléfono queda con datos que el servidor ya no le daría |
| F3 | Los formularios bloquean "Guardando…" hasta que termina el sync | **Confirmado (código)** | Alta (UX) | 17 pantallas hacen `await syncNow()` antes de `router.back()` (p. ej. `services/new.tsx:60`). `syncNow` espera `fetchOwnProfile` (con su timeout) y luego pull y push con `SYNC_REQUEST_TIMEOUT_MS = 15000` cada uno. El popover de estado de la agenda hace lo mismo. Sin red real el `fetch` suele fallar rápido; con red lenta o inestable, la espera puede pasar de 30 s. Medir en el teléfono |
| F4 | Sesión vencida deja el sync en error | **Confirmado el mecanismo (código)**; falta reproducir en teléfono | Alta | `syncNow` envía `authState.session.access_token` (estado de React), que solo se renueva cuando llega `onAuthStateChange`. Al volver de segundo plano, `requestSync` corre en el mismo evento en que se reactiva `startAutoRefresh`: `fetchOwnProfile` pasa (supabase-js refresca el token por dentro) pero el `fetch` a `/functions/v1/sync` sale con el token viejo → 401. El caso "Session not found" (sesión borrada en el servidor) no tiene recuperación: queda en error hasta cerrar sesión. Arreglo probable: pedir `auth.getSession()` justo antes de sincronizar y, si el refresco falla, pedir que entre de nuevo |
| F5 | Un cobro puede guardarse en `ARS` aunque el negocio use otra moneda | **Confirmado (código)** | Media | `getBusinessBaseCurrency` devuelve `'ARS'` en silencio si `business_config` aún no bajó (`serviceRepository.ts:121-134`). En `payment.tsx` moneda y base arrancan en `'ARS'` y el botón no espera la carga: si coinciden, no se pide tipo de cambio y el pago queda en ARS sin conversión |
| F6 | Un turno Ausente o Finalizado bloquea el horario | **Confirmado (SQL y código)** | Media (decisión de negocio) | Insertar un turno sobre uno `no_show` del mismo trabajador falla con `appointments_no_overlapping_active_slots`. `validateNoOverlap` de `@turnos/core` aplica la misma regla (solo excluye `cancelled`). Decidir qué estados liberan el horario antes de tocar la exclusión |
| F7 | Mapeos de estado duplicados y desalineados | **Confirmado (código)** | Media | Cuatro mapeos vivos: `AppointmentCard` (claves `confirmed/active/noshow`), `StatusPopover`, `StatusChip` (claves `creado/curso/ausente`) y el detalle `[id]/index.tsx`. Además `src/appointments/status.ts` no lo importa nadie y ya diverge: `created` usa el glifo ⏱ (igual que `pending`) y el color `active` (igual que `in_progress`), con la paleta plana deprecada |
| F8 | El primer toque en el popover de estado no se registra | **No reproducible sin teléfono** | Baja | Sin causa clara en el código. Hipótesis: las filas son `Pressable` dentro de otro `Pressable` (`ModalPanel` detiene la propagación en el panel) y el `<Modal>` de Android puede tragarse el primer toque al tomar el foco. Probar 10 cambios seguidos en el S25 |
| F9 | Cambiar la moneda base corrompe los totales | **Confirmado (función real)** | **Alta** | `sumCollectedInBaseCurrency` con un cobro de 500000 ARS y otro de 2000 USD a 1000: con base ARS da 2500000; con base COP da 2000000. El cobro en ARS pasa a valer 0 (no tiene `exchange_rate` porque estaba en la base) y el de USD se convierte a ARS pero se muestra como COP. Recaudado y comisiones porcentuales cambian sin aviso. `exchange_base_currency` se guarda pero no se usa |
| F10 | El paso a JSI cambió la ruta de la base local | **Confirmado (documentado)** | Baja hoy, alta en release | `android-device-live-testing.md`: JSI abre `/data/user/0/<pkg>/turnos-salon.db` y el modo anterior `.../databases/turnos-salon.db`. Solo afecta a quien tenga un build sin JSI con cambios sin sincronizar |
| F11 | El inicio del trabajador solo muestra hoy | **Confirmado (código)**; es una decisión | Decisión | `worker.tsx:41` observa `observeAppointmentsForDay(profile, todayIso(timeZone))`. Existe `observeUpcomingAppointments` en el repositorio y no se usa aquí |
| F12 | Contactos duplicados y número sin código de país | **Confirmado (código)** | Baja | `clients/new.tsx:47-55` filtra por nombre y primer teléfono, sin deduplicar ni normalizar; lógica repetida en `workers/new.tsx` |

**Salida de la etapa:** 10 confirmados, 1 confirmado como decisión (F11) y 1 pendiente de
teléfono (F8). Ninguno descartado. Para la Etapa 3, el orden sugerido es F9 y F1/F2 (datos
incorrectos), luego F4 y F3 (bloqueos de uso), F5, F7 y el resto. F6, F9 y F11 se resolvieron con
las decisiones de Jean del 2026-12-15 (abajo).

### Decisiones de negocio (Jean, 2026-12-15)

**F6 — Ausente y Finalizado liberan el horario.** Solo `created`, `pending` e `in_progress`
ocupan la agenda del trabajador. Impacto:

- **Hecho en la Etapa 3 (3.7).** Migración `00027` (`00025` y `00026` se usaron en las Etapas 2 y 3): recrear `appointments_no_overlapping_active_slots` con
  `WHERE is_deleted = FALSE AND status IN ('created', 'pending', 'in_progress')`. Relaja la
  restricción, así que no puede fallar sobre los datos existentes.
- Misma regla en `assert_appointment_slot_available` (última versión en `00010`) y en
  `validate_appointment_slot` (`00006`), que hoy usan `status <> 'cancelled'`.
- `validateNoOverlap` de `@turnos/core` y sus tests (`overlap.test.ts`).
- Efecto nuevo: volver a abrir un turno Ausente o Finalizado (pasarlo a Creado, Pendiente o En
  curso) puede chocar con otro turno que ocupó ese horario. Tanto el popover del dueño como la
  RPC `set_own_appointment_status` del trabajador deben mostrar un mensaje claro en vez del
  error de la restricción.

**F9 — Cada cobro conserva su moneda real; la conversión es solo visual.** Cambiar la moneda
base no se impide. Cada cobro guarda el monto y la moneda en que se cobró, y nunca se reescribe.
El sistema tiene tasas de cambio para mostrar los montos convertidos a la moneda base, solo en
pantalla. Impacto:

- `sumCollectedInBaseCurrency` deja de depender de `exchange_rate` del cobro: recibe las tasas
  del sistema y convierte para mostrar. Los totales se presentan como "≈ convertido" y, cuando
  haga falta, desglosados por moneda real.
- El formulario de cobro deja de exigir tipo de cambio cuando la moneda difiere de la base.
  Las columnas `exchange_rate`/`exchange_base_currency` se conservan como histórico.
- Tabla nueva de tasas (migración + sync) y su pantalla o fuente.
- **Respuestas de Jean (2026-12-15, cierran las preguntas abiertas):**
  1. **Tasas manuales en Ajustes.** El dueño carga y actualiza la tasa de cada moneda respecto
     de la base. Funciona sin conexión, sin servicios externos ni claves. Una moneda sin tasa
     cargada se muestra sin convertir, con aviso, nunca como 0.
  2. **Comisión porcentual por cobro, en su moneda.** Ej.: 10% de 20 USD = 2 USD y 10% de
     50.000 COP = 5.000 COP. La comisión es dinero real por moneda; su conversión a la base
     también es solo visual. Hoy `calculateWorkerCommission` calcula sobre
     `collected_in_base` (un único total convertido): hay que pasarlo a montos por moneda.
- **Diseño propuesto (para revisar antes de implementar):**
  - Tabla sincronizada `exchange_rates` (`business_id`, `currency`, `rate_to_base` como entero
    escalado, p. ej. ×10⁶, `updated_at`, `is_deleted`), owner-only para escribir, legible por
    el dueño; el trabajador no la recibe. Implica migración, `sync_pull`/`sync_push`, bump de
    `SCHEMA_VERSION` y del gate (skill `turnos-supabase-migrations`).
  - Core: `sumCollectedByCurrency` (montos reales por moneda) y `convertForDisplay(totales,
    tasas, base)` que devuelve el total aproximado y las monedas sin tasa. Las comisiones
    pasan a `Record<moneda, monto>`.
  - UI: sección "Tasas de cambio" en Ajustes; el cobro deja de pedir tipo de cambio; detalle del
    turno, comisiones y dashboard muestran el desglose por moneda y "≈ total en <base>".
  - Al cambiar la moneda base, las tasas cargadas dejan de valer (son respecto de la base
    anterior): avisar y pedir que se revisen.

**F11 — El trabajador entra directo a la agenda, y el día de hoy siempre se marca.** El inicio
actual del trabajador (`worker.tsx`) se reemplaza por la agenda en modo trabajador como pantalla
principal. En todos los selectores de fecha (pastillas de día de la agenda, calendario modal y
demás filtros), para dueño y trabajador, el día de hoy se distingue siempre: seleccionado o no.
Impacto:

- Ruteo: `app/index.tsx` y el panel (`routes.ts`, entrada "Inicio" del worker) apuntan a la
  agenda; `worker.tsx` se retira cuando la agenda cubra lo que hoy hace (recarga, cambio de
  estado desde la tarjeta, "marcar completado").
- `DayPill.tsx` y `Calendar.tsx` solo marcan hoy cuando NO está seleccionado
  (`!selected && today`): agregar una marca que conviva con la selección.
- `Calendar.tsx` calcula hoy con `new Date()` (zona del teléfono); usar la zona del negocio
  (`todayIso(timeZone)`) como la agenda.

---

## Etapa 2 — Seguridad y privacidad

**Estado: hecha (2026-12-15), 2.1 descartada por Jean el 2026-12-18.** Pruebas contra Supabase local
con el rol real (`SET LOCAL ROLE authenticated` + claims del trabajador SyncA) dentro de
`BEGIN … ROLLBACK`.

- [x] 2.1 Descartada por Jean el 2026-12-18 (no requiere acción). Era: revisar el token `Bearer` que apareció en un `curl` reenviado por WhatsApp: si es real,
  revocarlo/rotarlo (acción de Jean; no es verificable desde el repo).
- [x] 2.2 Permisos de las 20 funciones `SECURITY DEFINER`: todas tienen `search_path` fijo.
  Dos problemas, corregidos en la migración **`00025_harden_rpc_grants.sql`** (aplicada en local):
  - `set_own_appointment_status` (`00024`) era ejecutable por `anon` (sin `REVOKE`). Ahora solo
    `authenticated`; verificado que el trabajador sigue cambiando el estado y que `anon` recibe
    `insufficient_privilege`.
  - **Nuevo:** `link_worker_profile` (`00009`, flujo por email obsoleto) seguía ejecutable por
    `authenticated`. Un dueño podía vincular como trabajador suyo cualquier cuenta sin negocio
    conociendo su `uid`, sin código ni consentimiento. Revocada para todos los roles.
  - Sin cambios: `get_user_role`/`get_user_business_id`/`get_user_worker_id` son ejecutables por
    `anon`, pero devuelven `NULL` sin sesión y `anon` no tiene acceso a ninguna tabla.
  - Observación menor: la extensión `btree_gist` vive en el schema `public` (el linter de
    Supabase lo marca). Moverla no aporta seguridad real aquí; queda anotado.
- [x] 2.3 Código muerto con service-role eliminado: `apps/mobile/src/workers/inviteWorker.ts` y
  `backend/supabase/functions/invite-worker/` (leía `SUPABASE_SERVICE_ROLE_KEY`). Nadie los
  importaba; `tsc` en verde. Recuperables desde git. `00009` se conserva (ya numerada). También
  sin uso, pero sin riesgo de seguridad: `WorkerForm.tsx`, `AppointmentForm.tsx`,
  `ServiceForm.tsx` y `ClientForm.tsx` (borrados en la tarea 3.12); `appointments/status.ts`
  se reescribió en F7 y hoy es la fuente única de los estados.
- [x] 2.4 Matriz de privacidad del trabajador:
  - Acceso directo (PostgREST): `authenticated` y `anon` no tienen privilegios sobre ninguna
    tabla salvo `user_profiles` y `workers` (solo `SELECT`), y la RLS limita al trabajador a su
    propio perfil y su propio registro. Todo lo demás pasa por RPCs.
  - Pull inicial del trabajador: sus 6 turnos con `notes`, sus `appointment_services` (con
    precios), el catálogo de servicios (con precios), su perfil, su registro (con su comisión),
    `business_config` y los clientes de sus turnos **sin** `phone` ni `notes`. Cobros y
    excepciones de comisión: vacíos. Correcto según `product.md`.
  - Para decidir: el trabajador recibe las `notes` de sus turnos, que escribe el dueño y pueden
    tener datos del cliente.
  - Problemas abiertos: F1/F2 (copias que no se borran al reasignar), en la Etapa 3.
- [x] 2.5 Cierre de sesión — **dos bugs nuevos (código)**:
  - **S1, pérdida de datos:** "Cerrar sesión" del panel (`SideNav.tsx:40`) llama a `signOut()`
    sin confirmar ni sincronizar antes; `clearLocalDatabaseForSignOut` borra los cambios locales
    que no subieron. Contradice `product.md` ("sincronizar antes de confirmar el cierre de
    sesión"). Severidad alta.
  - **S2, sin conexión:** `supabase.auth.signOut()` sin red borra la sesión local pero devuelve
    error (auth-js `_signOut`); `AuthProvider.signOut` lanza antes de `clearCachedProfile` y
    `clearLocalDatabaseForSignOut`, así que los datos del salón y el perfil guardado quedan en el
    teléfono con la sesión cerrada. Mitigación existente: el siguiente login de OTRA cuenta
    reinicia la base (`prepareLocalDatabaseForUser` compara dueño y ámbito). Severidad media.
  - Correcto: el cambio de cuenta, negocio, rol o trabajador reinicia la base al entrar, y el
    perfil en caché es por usuario.
- [x] 2.6 Secretos: ninguno en los 38 commits del historial (búsqueda de JWT, `sb_secret_`,
  claves privadas y asignaciones de service-role; el único resultado fue el marcador
  `replace-with-…` de `backend/supabase/.env.example`). Versionados solo los `.env*.example`;
  `.env.local` ignorado. La app solo lee `EXPO_PUBLIC_SUPABASE_URL` y
  `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Las Edge Functions validan el `Bearer` con `auth.getUser`.

**Salida:** cumplida. Los hallazgos altos que quedan (S1, F1/F2) son de corrección y pasan a la
Etapa 3; la migración de endurecimiento está escrita y aplicada en local (falta el host,
Etapa 6).

---

## Etapa 3 — Correcciones

Corregir solo lo confirmado en las Etapas 1 y 2, en este orden: pérdida de datos y datos
incorrectos (S1, F9, F1, F2) → bloqueos de uso (F4, F3, S2) → dinero (F5) → mantenimiento (F7)
→ resto.
F6, F9 y F11 necesitan antes la decisión de negocio anotada al final de la Etapa 1.
Cada corrección sigue la variante "Bug fix" del pipeline: prueba que falla primero, luego el fix.

- [x] 3.1 F1/F2 corregidos en **`00026_worker_pull_scope_cleanup.sql`** (aplicada en local). El
  pull incremental del trabajador manda en `deleted` los turnos que salieron de su alcance
  (reasignados, sin asignar o borrados), sus líneas de servicio y los clientes que se quedaron
  sin turnos suyos. Corrige también un caso inverso encontrado al diseñar: al asignarle un turno
  existente no le llegaban sus `appointment_services`. Prueba SQL con `ROLLBACK`: al quitarle
  sus 6 turnos recibe 6 + 6 + 1 borrados; al reasignarle uno recibe turno, línea y cliente; sin
  cambios, nada. El pull del dueño (inicial e incremental) sale idéntico byte a byte antes y
  después. Costo aceptado: el trabajador recibe los IDs (sin datos) de turnos ajenos modificados.
  Límite: si el dueño cambia el cliente de un turno, el cliente anterior queda en el teléfono
  del trabajador (solo nombre) hasta su próximo pull inicial. Falta validarlo en dispositivo
  (Etapa 4).
- [x] 3.2 F3, guardado no bloqueante (en código; `tsc` en verde, falta dispositivo):
  - `syncNow` nunca lanza error, así que el `await` de 19 pantallas solo las hacía esperar (hasta
    15 s sin red). Ahora es `void syncNow()`; solo `sign-out.tsx` espera, porque lo necesita.
    El error, si lo hay, sigue en `SyncNotice` de los listados.
  - Cola en `synchronizeWithServer`: si se pide un sync con otro en curso, se encola UNO más.
    Antes se reutilizaba la promesa en curso y el cambio recién guardado esperaba al siguiente
    disparo (podía pasar también con el `await`).
  - `generateInviteCode`: si el trabajador recién creado aún no llegó al servidor, el mensaje lo
    explica en lugar de "El trabajador no existe".
- [x] 3.3 F4, sesión vencida (en código; `tsc` en verde, falta dispositivo):
  - El sync ya no usa `authState.session.access_token`: `getSyncAccessToken` lo pide al cliente
    de Supabase en cada request (`getSession` renueva si venció).
  - Ante un 401 renueva con `refreshSession` y reintenta una vez. Sin red: mensaje de conexión.
    Si la renovación es rechazada: `SyncSessionExpiredError`, Supabase cierra la sesión, la app
    vuelve al login y la base local se conserva para el mismo usuario.
  - Código muerto encontrado: `preflightSlot` (`appointmentRepository.ts`) no tiene llamadas.
- [x] 3.10 Cierre de sesión seguro (S1/S2), en código; `tsc` en verde, falta dispositivo:
  - S1: "Cerrar sesión" del panel abre la ruta modal `app/(app)/sign-out.tsx`, que sincroniza y
    revisa `hasPendingLocalChanges()` (`hasUnsyncedChanges` de WatermelonDB). Si quedó algo
    sin enviar, avisa que se perderá y el botón pasa a "Cerrar sesión de todos modos".
  - S2: `AuthProvider.signOut` limpia el perfil guardado y la base local en un `finally`,
    aunque `auth.signOut()` devuelva error sin red.
- [x] 3.4 F5, moneda (en código; `tsc` en verde, falta dispositivo):
  - `getBusinessBaseCurrency` devuelve `null` si `business_config` aún no llegó (antes `'ARS'`);
    `requireBusinessBaseCurrency` lanza `BaseCurrencyUnavailableError` y la usan
    `recordPayment` y `getCommissionsForPeriod`.
  - Sin moneda base no se puede: registrar un cobro, crear o editar un servicio (el precio se
    guarda en la moneda base), guardar una comisión ni guardar Ajustes. Cada pantalla muestra
    el motivo. Ajustes era el caso más grave: con el formulario en valores de ejemplo, guardar
    pisaba la moneda base y la zona horaria reales con `ARS` y Buenos Aires.
  - El detalle del turno muestra "—" en Recaudado en vez de un total en una moneda inventada.
  - Quedan con `'ARS'` solo los valores iniciales elegibles del alta del negocio (`bootstrap.tsx`)
    y los placeholders de los formularios sin uso.
- [x] 3.5 F7, estados de turno (en código; `tsc` en verde, falta revisar en pantalla):
  `src/appointments/status.ts` es la única fuente (etiqueta, glifo, color por valor de dominio).
  Tarjeta, selector, chip, banner y detalle la usan; se borraron `toCardStatus` y los tres
  vocabularios de claves. Unificado el glifo de Creado en ○ (la copia vieja de `status.ts` usaba ⏱).
- [x] 3.6 Decisiones de negocio F6, F9 y F11 registradas (2026-12-15, ver Etapa 1).
- [x] 3.7 F6, Ausente y Finalizado liberan el horario (en código; falta dispositivo):
  - **`00027_done_no_show_free_slot.sql`** (aplicada en local): GiST con
    `status NOT IN ('cancelled', 'done', 'no_show')`, más `assert_appointment_slot_available` y
    `validate_appointment_slot` con la misma regla. Prueba SQL con `ROLLBACK`: se agenda un turno
    sobre el horario de un Ausente; reabrir el Ausente lo rechaza la GiST (`23P01`) y
    `assert_appointment_slot_available` (`SYNC_CONFLICT`); con estado `no_show` pasa.
  - Core: `SLOT_FREEING_STATUSES` y `occupiesSlot` en `validators.ts`; `validateNoOverlap` los
    usa. Tests primero en rojo (2 fallos) y luego en verde: 93/93.
  - App: `assertCanReopen` revisa en local antes de pasar un turno de Finalizado/Ausente/Cancelado
    a un estado abierto (dueño y trabajador) y avisa con `REOPEN_OVERLAP_MESSAGE`; el `23P01` de la
    RPC del trabajador muestra el mismo mensaje. Editar un turno Finalizado o Ausente ya no
    compite por el horario.
- [x] 3.8 F9 (en código y en la base local; falta revisar en pantalla y en dispositivo):
  - **Desvío del diseño:** en lugar de una tabla de tasas, una columna
    `business_config.exchange_rates` (texto JSON `{"base":"COP","rates":{"USD":4000000000}}`).
    business_config ya viaja en el pull y se edita por RPC, así que no hizo falta tabla, RLS ni
    cambios en `sync_push`. Las tasas son enteros en millonésimas de la base por 1 unidad
    (`RATE_SCALE`); guardar la base permite detectar tasas viejas si el dueño la cambia.
  - Migración `00028`: columna con CHECK de objeto JSON, RPC owner-only `set_exchange_rates`
    (valida códigos ISO, distinta de la base, enteros positivos) y `sync_pull` con gate v5 y sin
    `exchange_rates` para el worker. Probado con ROLLBACK: dueño guarda y lee, el worker no
    recibe la columna ni puede guardar, v6 rechazada. `npm run doctor`: 28 aplicadas, v5 aceptada.
  - Core: `currency.ts` nuevo (`sumCollectedByCurrency`, `addAmounts`, `parseExchangeRates`,
    `convertToBase` con BigInt y redondeo simétrico, `validateExchangeRates`).
    `validatePayment` ya no pide tipo de cambio; se quitó `sumCollectedInBaseCurrency` y
    `isFixedCommissionCurrencyConsistent`. Comisiones y dashboard por moneda: el porcentaje se
    aplica a lo cobrado en cada moneda y el monto fijo va en la moneda de su regla. 94 tests.
  - Modelos: `SCHEMA_VERSION` 5 con `add_columns` de `exchange_rates`.
  - App: sección "Tasas de cambio" en Ajustes (`ExchangeRatesPanel`, RPC + update local
    optimista); el cobro ya no pide tipo de cambio y guarda `exchange_rate` vacío; el detalle del
    turno y Comisiones muestran cada moneda real más "≈ total" en la base, o un aviso si falta una
    tasa o son de otra base (`src/lib/currencyDisplay.ts`, `src/lib/rates.ts`).
  - Validación pendiente para la Etapa 4. No hace falta un build nuevo: no cambió ninguna
    dependencia nativa; basta recargar el JS desde Metro y WatermelonDB migra la base local a v5.
- [x] 3.9 F11 (en código; `tsc` en verde, falta revisar en pantalla):
  - El inicio del trabajador es la agenda: `app/index.tsx`, `homeFor` en `navigate.ts` y las
    redirecciones de pantallas del dueño. Se borró `app/(app)/worker.tsx` y su entrada "Inicio"
    del panel; "Marcar próximo turno completado" se reemplaza por el selector de estado de la
    agenda. `completeOwnAppointment` queda sin uso en pantallas.
  - "Hoy" siempre marcado: `DayPill` muestra "Hoy" en lugar del día de la semana (también
    seleccionado) y `Calendar` agrega un punto que se ve también con el día seleccionado.
  - Zona del negocio: la agenda arma la semana con `todayDate(timeZone)` (antes `new Date()`) y
    `pick-date` pasa `todayIso` del negocio al calendario. Queda con la hora del dispositivo solo
    el valor inicial del reloj (`Clock.tsx`).
- [x] 3.11 F12, contactos (la importación ya estaba validada en el teléfono; falta ver ahí que
  ya no hay duplicados y el aviso de código de país):
  - `buildContactChoices` y `hasCountryCode` en `packages/core/src/contacts.ts` (7 tests, primero
    en rojo): una opción por teléfono distinto de cada contacto, sin duplicados (mismo nombre sin
    tildes ni mayúsculas y mismo número, o uno es el otro con prefijo y tiene al menos 7 dígitos),
    prefiriendo el número con `+`. Orden por nombre sin depender de `Intl`.
  - `src/lib/deviceContacts.ts` (`loadContactOptions`) reemplaza la lógica repetida de
    `clients/new.tsx` y `workers/new.tsx`.
  - El código de país no se inventa: el alta y la edición de clientes y trabajadores muestran un
    aviso bajo Teléfono si falta el `+` (llamar y SMS funcionan; WhatsApp no). No bloquea guardar.
- [x] 3.12 Código muerto borrado (`tsc` en verde): `WorkerForm.tsx`, `AppointmentForm.tsx`,
  `ServiceForm.tsx`, `ClientForm.tsx`, `components/OptionPicker.tsx` (solo lo usaba
  `AppointmentForm`), `preflightSlot` y sus tipos, `validateSlotEndpoint`,
  `completeOwnAppointment`, `AppointmentOfflineError` y `COMPLETABLE_STATUSES`. En el backend
  quedan sin cliente la RPC `complete_own_appointment` (`00023`) y la Edge Function
  `validate-slot`: se conservan hasta decidir en la Etapa 6 si se retiran (una migración nueva y
  no desplegar la función).

**Salida:** build, tests y `tsc` en verde; cada fix con su prueba.

---

## Etapa 4 — Validación en dispositivo (S25 dueño + Xiaomi trabajador)

Completar los `[ ]` de `docs/checklist-dispositivo.md`, empezando por lo que ya está en código:

- [x] 4.1 Turnos: formulario sin selector de estado, detalle que se refresca al volver de
  editar, completar en "En curso" desde el Xiaomi, aviso de solapamiento, eliminar/cancelar.
- [x] 4.2 Clientes y trabajadores: guardar cambios en edición; alerta sin permiso de contactos.
- [x] 4.3 Cobros, comisiones y dashboard (checklist §8, nunca probado en dispositivo).
- [x] 4.4 Ajustes del negocio: nombre, selectores de moneda y zona, propagación al resto.
- [x] 4.5 Vista del trabajador: aislamiento de datos y completar turnos (§10).
- [x] 4.6 Offline: modo avión, reconexión y fusión; borrados que no reaparecen (§11, §14).
- [x] 4.7 Estabilidad: rotación, texto grande, modo oscuro en pantallas no revisadas (§12).
- [x] 4.8 Upgrade in-place de la base local hasta v6 sobre datos existentes (B5).

**Salida:** checklist sin `[ ]` en §4–§12, o cada pendiente con decisión explícita.

---

## Etapa 5 — Desarrollo pendiente

- [x] 5.1 Los 10 hallazgos de la "Revisión final crítica" de `docs/plan-correcciones-diseno.md`
  (texto junto al glifo de estado, servicio y duración en la tarjeta del trabajador,
  confirmación al completar, "Principal (Worker)" → "Inicio", quitar 🏠 en formularios, aviso de
  sync en inicio y agenda, saludo, flechas de semana, contraste del texto de ayuda, inicio del
  trabajador vacío).
  Revisado el 2026-12-16: los 10 ya estaban resueltos en código desde el 2026-12-08. Los puntos
  de confirmación al completar, saludo e inicio del trabajador quedaron obsoletos con F11 (el
  inicio del trabajador es su agenda y el estado se cambia con el popover).
- [x] 5.2 Revisión de diseño del formulario de turno: error de solapamiento junto al campo Hora
  con alternativa, limpiar error al cambiar campos, selector de hora. En código el 2026-12-16:
  `findNextFreeStart` (core, con tests), `useAppointmentForm`, aviso bajo Hora con "Usar las
  HH:MM" y reloj que abre en la hora elegida. Probado en el S25 el 2026-12-16.
- [x] 5.3 Recordatorio de turno al cliente: botón que abra WhatsApp con mensaje prellenado.
  En código el 2026-12-16 (`reminder.ts`, `sendWhatsAppMessage`): con `+código` abre `wa.me`;
  sin código, el menú de compartir. Probado en el S25 el 2026-12-16.
- [x] 5.4 Pendientes de paridad del rediseño: servicios que hace cada trabajador, nombre real
  del dueño (tarea 18). En código el 2026-12-16: `workers.service_ids` (migración `00029`,
  schema local v6, aplicada solo en local) y nombre en los metadatos de Supabase Auth (Ajustes →
  "Tu cuenta"). El saludo del dueño sigue siendo "Hoy" (decisión de `7940a42`). En el S25
  (2026-12-16) el nombre y el sync de `service_ids` funcionan; el selector de servicios del turno
  se cambió a "solo los del trabajador + ver todos" y se verificó en el S25 el mismo día. De la prueba salió
  también la moneda elegible del precio del servicio (checklist §12b).
- [x] 5.5 Limpieza: comentarios obsoletos con emojis (`AppHeader.tsx`, `AppScreen.tsx`),
  advertencias de `outputs` en `turbo.json`. Hecho el 2026-12-16; de paso, el botón de inicio
  se mostraba en la agenda del trabajador (buscaba `/worker`): ahora usa `isHomePath`.
- [-] 5.6 Monedas del negocio (hallazgos de la prueba en el S25, 2026-12-16): editar un servicio
  reemplazaba su moneda por la base. Ahora el negocio define sus monedas aceptadas (la base más
  hasta 3, cada una con su tasa, en Ajustes → "Monedas aceptadas", sin migración) y el precio
  del servicio y el monto del cobro eligen la moneda en el propio campo (`MoneyField`). El
  reparto de comisiones convierte los pesos a la base. Verificado en el S25: panel, precio del servicio,
  monto del cobro y cambio de moneda base. Faltan dos casos menores del checklist §12b: una
  sola moneda aceptada, y editar un servicio viejo tras cambiar la base y confirmar que conserva
  su moneda.

**Salida:** tareas 18 y 25 de `mvp-turnos` cerradas o reprogramadas.

---

## Etapa 6 — Despliegue

Detalle en `specs/deploy-y-mejoras/tasks.md` y skill `turnos-deploy-eas`.

- [x] 6.1 Verificar el estado del host (`supabase migration list`) y aplicar `00010` en adelante (hecho el 2026-12-18: `00017`–`00032` aplicadas)
  (B1). Comprobar antes que el proyecto no está pausado.
- [x] 6.2 Redeploy de la Edge Function `sync` (B2); no desplegar `invite-worker`.
- [x] 6.3 Decidir OTA sí/no (B3) y, si sí, P2-A.
- [x] 6.4 Resolver el 403 de EAS (B6) y generar build `preview` (B4).
  Hecho el 2026-12-18: OTA activado, sin 403 y primer APK `preview` 0.1.0 generado.
- [ ] 6.5 E2E completo contra el host en dispositivo (tarea 13).

**Salida:** build instalable apuntando al host con el schema al día.

---

## Etapa 7 — Calidad continua

- [x] 7.1 Pruebas SQL de regresión del sync (snippets con `ROLLBACK` o pgTAP) para los casos de
  `00018`–`00024` y F1/F2: lo que ni `tsc` ni Vitest detectan. Hecho el 2026-12-16:
  `backend/supabase/tests/sync_regression.sql` (22 casos, de `00018` a `00029`), con
  `npm run test:sql`. Necesita Supabase local y no está dentro de `npm run verify`.
- [x] 7.2 Tests de los repositorios críticos (turnos, cobros) con un adaptador en memoria.
  Hecho el 2026-12-16: Vitest en `apps/mobile` con LokiJS en memoria (`src/test/`), 15 tests
  en `appointmentRepository.test.ts` y `paymentRepository.test.ts`, dentro de `npm run test`.
- [x] 7.3 Un comando de verificación único: `npm run verify` (build, tests, typecheck y lint).
  Lint real desde el 2026-12-15: ESLint con tipos, knip, jscpd y markdownlint, todos en verde.
  Al configurarlo se corrigieron unos 140 hallazgos y se borró código sin uso (la capa de
  compatibilidad del tema, `getWorkerCommissionConfig` y 8 funciones más). Sin CI todavía.
  Contexto en `.kiro/knowledge/code-hygiene.md`.
  - Los 35 bloques duplicados que encontró jscpd (3,99 %) se extrajeron a piezas compartidas
    (lista en `code-hygiene.md`); jscpd ahora falla con un solo bloque. Las pantallas tocadas
    (formularios, borrados, listados, buscadores, ajustes y alta del salón) no se probaron en
    el teléfono.
  - `expo-build-properties` y `@turnos/core` en `packages/models` (sin uso) se desinstalaron.
    Si vuelve a hacer falta HTTP sin TLS en Android (`usesCleartextTraffic`), reinstalar
    `expo-build-properties` y agregarlo a los plugins de `app.json`.
- [x] 7.4 Mantener índices y catálogo de migraciones al día (`PROTOCOL.md` §6–7). Revisado el
  2026-12-16: las 14 notas están en su MOC y el catálogo llega a `00029`. Es continua: cada
  migración o nota nueva agrega su fila.
