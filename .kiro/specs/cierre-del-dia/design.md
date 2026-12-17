# Diseño técnico — Cierre del día

> Detalle técnico de `requirements.md`. El avance ejecutable vive en `tasks.md`.
> Escrito el 2026-12-16 sobre el estado del repo en ese momento: migraciones hasta `00029`,
> schema local v6. Antes de tocar el sync, leer la skill `turnos-supabase-migrations` y
> `.kiro/knowledge/gotchas.md`.

## Decisiones

| # | Decisión | Por qué |
|---|---|---|
| D1 | Que exista el registro del cierre significa que el día está cerrado: no hay estado "borrador". | La edición después de cerrar es libre (R4); un borrador agregaría un estado sin uso. |
| D2 | Se guarda la comisión calculada **y** la final. | Permite ver cuánto se ajustó (R9.4) sin depender de que las reglas no cambien. |
| D3 | El cierre congela lo cobrado (por moneda y método) y las tasas del día. | Las estadísticas históricas no deben cambiar al anular un cobro viejo ni al cambiar las tasas. |
| D4 | Lo cobrado del día se agrupa por la **fecha del turno**, no por la fecha del cobro. | Es el mismo criterio que la pantalla de Comisiones; un cobro registrado al día siguiente sigue perteneciendo al turno. |
| D5 | ~~Comisión final y salario son un monto en **una** moneda elegible (`MoneyField`).~~ Reemplazada por D8 (fase 4). | La comisión calculada puede venir en varias monedas (F9); se suponía que el pago real se hacía en una. |
| D6 | Unicidad por `(business_id, closing_date)` entre filas no borradas, en el servidor. | Dos teléfonos pueden cerrar el mismo día sin conexión; server-wins (R3.6). |
| D7 | La línea no guarda lo cobrado para el trabajador: el pull le quita esa columna. | El trabajador hoy no ve cobros (`canViewPayments`); "Mis días" solo muestra lo que gana. |

## Modelo de datos (migración `00030`)

### `workers` (columnas nuevas)

| Columna | Tipo | Nota |
|---|---|---|
| `daily_salary` | `INTEGER NULL` | Unidad mínima. `NULL` = sin salario de referencia. `CHECK (daily_salary >= 0)`. |
| `salary_currency` | `TEXT NULL` | Código ISO; `NULL` = moneda base. |

### `day_closings`

| Columna | Tipo | Nota |
|---|---|---|
| `id` | `UUID PK` | UUID v7 generado en el cliente. |
| `business_id` | `UUID NOT NULL` | FK a `business_config`. |
| `closing_date` | `TEXT NOT NULL` | `YYYY-MM-DD`, día en la zona del negocio (igual que `appointments.date`). |
| `base_currency` | `TEXT NOT NULL` | Base vigente al cerrar. |
| `exchange_rates` | `TEXT NOT NULL` (JSON) | Copia de `business_config.exchange_rates` al cerrar (`{"base":…,"rates":{…}}`). |
| `collected` | `TEXT NOT NULL` (JSON) | `CurrencyAmounts` del día. |
| `collected_by_method` | `TEXT NOT NULL` (JSON) | `{ "cash": { "CUP": 200 }, "transfer": {…} }`. |
| `closed_by` | `UUID NOT NULL` | `user_profiles.id` del dueño. |
| `closed_at` | `BIGINT NOT NULL` | Epoch en ms, como `updated_at`. |
| `is_deleted`, `updated_at`, `sync_version` | | Patrón estándar. |

Índice único parcial: `(business_id, closing_date) WHERE is_deleted = FALSE`.

### `day_closing_lines`

| Columna | Tipo | Nota |
|---|---|---|
| `id` | `UUID PK` | |
| `business_id` | `UUID NOT NULL` | Para RLS y el pull. |
| `closing_id` | `UUID NOT NULL` | FK a `day_closings`. |
| `worker_id` | `UUID NOT NULL` | FK a `workers`. |
| `worked` | `BOOLEAN NOT NULL DEFAULT TRUE` | "Trabajó hoy". |
| `appointments_done` | `INTEGER NOT NULL` | Turnos finalizados del día. |
| `collected` | `TEXT NOT NULL` (JSON) | Cobrado en sus turnos. **No llega al trabajador** (D7). |
| `commission_calculated` | `TEXT NOT NULL` (JSON) | `CurrencyAmounts` del cálculo al cerrar. |
| `commission_final` | `INTEGER NOT NULL` | `CHECK (>= 0)`. |
| `commission_currency` | `TEXT NOT NULL` | |
| `salary` | `INTEGER NOT NULL` | `CHECK (>= 0)`. |
| `salary_currency` | `TEXT NOT NULL` | |
| `note` | `TEXT NULL` | Opcional. |
| `is_deleted`, `updated_at`, `sync_version` | | |

Los JSON van como `TEXT` con `CHECK (jsonb_typeof(...) = 'object')`, igual que
`business_config.exchange_rates`: WatermelonDB los maneja como strings. `closing_id` y
`worker_id` de una línea no cambian después del alta (el `UPDATE` del sync exige que coincidan).

Índice único parcial: `(closing_id, worker_id) WHERE is_deleted = FALSE`.

### Permisos (RLS y RPC)

- Como el resto de las tablas, `authenticated` no tiene `GRANT` directo: todo pasa por las RPC del
  sync (`SECURITY DEFINER`). La RLS es la segunda barrera.
- `day_closings`: lectura y escritura solo del dueño del negocio. El trabajador no la recibe nunca.
- `day_closing_lines`: el dueño lee y escribe todas; el trabajador lee solo las suyas
  (`worker_id = su worker_id`) y nunca escribe.
- Trigger propio `validate_day_closing_relationships()` (no se tocó el compartido): `closed_by` es
  dueño del negocio; `closing_id` y `worker_id` de la línea son del mismo negocio.

### Sync

Pasos de la skill `turnos-supabase-migrations` para dos tablas nuevas y dos columnas:

1. Trigger de `sync_version` para ambas tablas.
2. Recrear `sync_apply_record`, `sync_push` y `sync_pull` (extract-and-inject desde la definición
   vigente) con las tablas nuevas.
3. Ampliar el gate de `p_schema_version` a 7.
4. `TABLE_NAMES` en `backend/supabase/functions/sync/index.ts` y en
   `apps/mobile/src/database/sync.ts`.
5. Schema local v7 en `packages/models` (tablas, columnas de `workers`, paso de migración) y
   modelos `DayClosingModel` y `DayClosingLineModel`.

**Pull del trabajador** (lo delicado, R7.3):

- `day_closings`: siempre vacío para el trabajador.
- `day_closing_lines`: solo las suyas, **sin** la columna `collected` (`to_jsonb(l) - 'collected'`,
  igual que hoy se quitan `phone` y `notes` de `clients`).
- Editar una línea sube su propio `sync_version`, así el trabajador recibe el cambio.
- Una línea borrada le llega en `deleted`. Como una línea no cambia de trabajador, no se repite el
  gotcha "Reasignar un turno no envía `deleted` al trabajador anterior".
- **Clientes anteriores a v7 no reciben las tablas nuevas:** su `parseChanges` rechaza colecciones
  desconocidas y el sync fallaría en cada pull.

**Push:** el genérico solo para el dueño, como hoy. El trabajador no escribe estas tablas.

**Conflicto de doble cierre (D6):** si el push trae un cierre con un `(business_id, closing_date)`
que ya existe con otro `id`, `assert_day_closing_available` lo rechaza con `SYNC_CONFLICT` antes de
escribir (el índice único parcial es la red de seguridad). **Pendiente para la app (tarea 1.9):**
ese error hace fallar todo el push, así que el repositorio debe detectarlo y descartar el cierre
local y sus líneas para que el siguiente pull traiga el ganador; si no, el push quedaría trabado.

## Dominio (`@turnos/core`, archivo nuevo `dayClosing.ts`)

Funciones puras, sin acceso a la base:

- `pendingAppointmentsForDay(appointments)` → los que no están en estado de fin. Usa una
  constante `FINAL_STATUSES = ['done', 'no_show', 'cancelled']` exportada junto a
  `SLOT_FREEING_STATUSES` (hoy coinciden; se exportan separadas porque significan cosas
  distintas).
- `buildDayClosingDraft(input)` → propuesta de cierre a partir de turnos, cobros, trabajadores,
  reglas de comisión y tasas: las líneas con `commission_calculated` (reutiliza
  `calculateWorkerCommission`), `commission_final` prellenada y `salary` prellenado.
  - Comisión final prellenada: si la calculada está en una sola moneda, ese monto y moneda; si
    está en varias, la conversión a la base con las tasas del día (`convertToBase`); si falta una
    tasa, 0 en la base y la UI avisa.
  - Salario prellenado: `daily_salary` y `salary_currency` del trabajador; si no tiene, 0 en la
    base.
  - Trabajadores: activos + inactivos con turnos ese día, ordenados por nombre.
  - Cobrado y comisión salen solo de los turnos Finalizados de esa fecha; el cobrado del día
    incluye los turnos sin asignar. Con las comisiones desactivadas, calculada y final quedan en 0.
  - Devuelve también `pending_appointment_ids` (bloquean el cierre), `collected_by_method` y, por
    línea, `commission_needs_review` (varias monedas sin tasa).
- `summarizeDayClosing(closing, lines)` → `{ collected, commissions, salaries, net, net_in_base }`
  en `CurrencyAmounts`, y el Neto en la base con las tasas **congeladas** del cierre.
- `workerIncomeStats(lines)` → promedio por día trabajado, comisión promedio, mejor día de la semana
  (fase 2). Por moneda real: el trabajador no tiene las tasas. El mejor día se compara en la
  moneda que aparece en más días. Las líneas traen `closing_date` (00031) porque el trabajador
  no recibe el cierre.
- `closingStats(closings, baseCurrency)` (en `stats.ts`, fase 3) → cobrado, comisiones, salarios y neto
  en la base; neto promedio, mejor y peor día, costo de personal y, por trabajador, ingreso, lo que
  genera y ajustes. Cada cierre se convierte con SUS tasas; si no se puede, no suma
  (`skipped_days`). `averageNetChange` compara con el período anterior.
- `appointmentStats(...)` (fase 3) → clientes que más aportan, que no vuelven, servicios, horas
  pico y Ausentes/Cancelados por día; con las tasas actuales. Lo cobrado de un turno se reparte
  entre sus servicios por precio (`apportionAmount`).
- `dayClosingShareText({ dateLabel, base_currency, summary, lines, format })` → texto para
  WhatsApp. La app pasa la fecha legible y su `formatMoney`: el dominio no conoce el formato.
- Validación: `validateDayClosingLine` (montos enteros ≥ 0, moneda no vacía).
- Permiso: `canManageDayClosings(profile)` (solo dueño) en `permissions.ts`.

## App (`apps/mobile`)

- `src/dayClosings/dayClosingRepository.ts`:
  - `observeDayClosing(profile, date)` y sus líneas;
  - `loadDayClosingDraft(profile, date)` (lee turnos, cobros, trabajadores y reglas y llama a
    `buildDayClosingDraft`);
  - `closeDay(profile, date, lines)` y `updateDayClosing(profile, id, lines)`: revalidan
    `canManageDayClosings`, escriben en una sola `database.write` el cierre y sus líneas;
  - `refreshDayClosingFromCurrent(profile, id)` (R4.3): reemplaza `collected`,
    `collected_by_method` y `commission_calculated`, conserva lo editado y las tasas.
- Lecturas compartidas con Comisiones (tasas, cobros y servicios por turno, reglas por trabajador)
  en `src/commissions/commissionInputs.ts`; el resumen usa el componente `SummaryCard`.
- Pantalla `app/(app)/day-closing.tsx`: selector de fecha, recuadro de resumen (mismo estilo que
  Comisiones, cifras con `typeScale.figure`), lista de trabajadores, aviso de turnos pendientes con
  enlace a cada uno, botón "Cerrar día" / "Guardar cambios", "Compartir por WhatsApp".
- Fila de trabajador: componente `DayClosingWorkerRow` con `MoneyField` para comisión final y
  salario, interruptor y nota. Se edita en línea o en una hoja inferior; decidir al maquetar con la
  skill `turnos-theme-ui`.
- Ficha del trabajador: `MoneyField` "Salario por día" en el formulario compartido de alta y
  edición.
- Navegación: entrada en `NAV_ROUTES` (`roles: ['owner']`) y en los accesos del inicio.
- R5: en el handler del popover de estado de la agenda, antes de `setAppointmentStatus(…, 'done')`,
  si el turno no tiene cobros activos, `ConfirmModal` con "Aceptar"/"Cancelar". Solo si
  `canViewPayments(profile)`.
- R6: compartir con el `Share` de React Native o `whatsapp://send?text=` sin teléfono. Hoy
  `sendWhatsAppMessage` exige teléfono: agregar una variante sin destinatario en `contactLinks.ts`.
- Fase 2: pantalla `app/(app)/my-days.tsx` para el trabajador, en `NAV_ROUTES` con
  `roles: ['worker']`.
- Fase 3: pantalla `app/(app)/stats.tsx` para el dueño.

## Fase 4 — Pagos en varias monedas (R11, R12)

### Decisiones

| # | Decisión | Por qué |
|---|---|---|
| D8 | Comisión final y salario de la línea pasan a ser `CurrencyAmounts` (JSON `TEXT`, como `commission_calculated`) en **la misma fila**, no una tabla aparte. | Se guardan siempre juntos con la línea; una tabla nueva sumaría sync, RLS, borrado lógico y conflictos sin ganar nada. El dominio ya suma `CurrencyAmounts`. |
| D9 | Columnas nuevas `commission_paid` y `salary_paid`; las cuatro viejas (`commission_final`, `commission_currency`, `salary`, `salary_currency`) se borran en el servidor. | WatermelonDB no cambia el tipo de una columna: hace falta un nombre nuevo. Nada de esto está desplegado (00018–00031 solo en local). |
| D10 | La comisión sugerida es la calculada tal cual, por moneda, sin convertir. Se va `commission_needs_review`. | Refleja lo que entró en cada moneda y ya no depende de las tasas. |
| D11 | El salario de referencia de la ficha sigue en una moneda. | Es un valor fijo por día; si un día se paga distinto, se ajusta en el cierre. |
| D12 | Clientes con schema < 9 dejan de recibir `day_closings` y `day_closing_lines` (mismo patrón que < 7). | Una v8 leería las columnas viejas, que ya no existen. Todos los equipos se actualizan por JS (Metro u OTA): no hace falta un development build nuevo. |

### Datos (migración `00032`, schema local v9)

`day_closing_lines`:

| Columna | Tipo | Nota |
|---|---|---|
| `commission_paid` | `TEXT NOT NULL` (JSON) | `CurrencyAmounts`; `CHECK` objeto. `{}` = 0. |
| `salary_paid` | `TEXT NOT NULL` (JSON) | Igual. |

- Backfill en el servidor: `jsonb_build_object(commission_currency, commission_final)` (vacío si
  el monto es 0) y lo mismo con el salario; después `DROP COLUMN` de las cuatro viejas.
- Validación de montos (enteros ≥ 0, claves ISO de 3 letras) en una función SQL usada por un
  `CHECK` o por el trigger `validate_day_closing_relationships()`; decidir al escribirla.
- Recrear la rama `day_closing_lines` de `sync_apply_record` (insert y update) con las columnas
  nuevas (extract-and-inject) y el gate de `sync_pull`: aceptar 9 y no enviar las tablas del
  cierre a < 9 (D12). El pull del trabajador sigue quitando `collected`.
- **Local v9:** `add_columns` de las dos columnas (opcionales en WatermelonDB) y un paso
  `unsafeExecuteSql` que las llena desde las viejas con concatenación de texto
  (`'{"' || commission_currency || '":' || commission_final || '}'`), sin depender de JSON1.
  Las columnas viejas quedan físicamente en SQLite, fuera del schema. Las líneas con montos 0 se
  llenan con `{}`.

### Dominio

- `DayClosingLineDraft`: `commission_paid` y `salary_paid` (`CurrencyAmounts`) en lugar de los
  cuatro campos; sin `commission_needs_review` (D10).
- `buildDayClosingDraft`: `commission_paid = commission_calculated`; `salary_paid =
  { [salary_currency]: daily_salary }` o `{}`.
- `summarizeDayClosing`, `workerIncomeStats`, `closingStats`: suman los objetos directamente.
- `validateDayClosingLine`: cada clave ISO, cada monto entero ≥ 0; quita los ceros.
- `dayClosingShareText`: un monto por moneda con `format`, unidos con " + ".

### App

- Componente nuevo `MoneyAmountsField` (`src/components/`): filas de `MoneyField`, una por
  moneda, con "+ Agregar moneda" (solo monedas aceptadas sin usar) y quitar en las filas extra.
  Estado del formulario como lista `{ amount: string; currency: string }[]`.
- `DayClosingWorkerRow`: comisión y salario con `MoneyAmountsField`; la pista "Según las
  reglas" muestra la calculada por moneda.
- `DayClosingWorkerSummary`: montos por moneda y "A pagar" en la base con desglose.
- Repositorio, modelos (`commissionPaid`, `salaryPaid` parseados), `my-days.tsx`,
  `statsRepository.ts` y el snippet del guion.

## Riesgos

- **Fase 4, datos locales:** si el paso `unsafeExecuteSql` de v9 falla en un equipo, sus líneas
  quedan sin montos hasta que el dueño las edite. Probarlo con datos v8 reales antes de cerrar.

- **Privacidad del pull (NF3):** un error en el filtro expone lo del negocio al trabajador. Lo
  cubren tests SQL específicos (tarea 1.14).
- **Gate de versión:** subir el schema a v7 sin ampliar el gate en `sync_pull` mata el sync. Lo
  cubre `npm run doctor`.
- **Doble cierre offline (D6):** sin unicidad en el servidor aparecerían dos cierres del mismo día.
- **Tamaño del cierre:** con muchos trabajadores, escribir cierre + líneas debe ir en una sola
  transacción local (`database.write`) para no dejar un cierre a medias.
