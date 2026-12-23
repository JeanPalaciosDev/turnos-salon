# Plan de implementación — Cierre del día

> `[x]` = hecho y verificado; `[-]` = en progreso; `[ ]` = pendiente.
> Requisitos en `requirements.md` (R1–R10, NF1–NF5); detalle técnico en `design.md` (D1–D7).
> Reglas de cierre de cada tarea:
>
> - Tocar `packages/core` o `packages/models` → `npm run build` + `npm run test`.
> - Tocar la app → `npx tsc --noEmit` en `apps/mobile`.
> - Tocar migraciones → `npm run doctor` + `npm run test:sql` (Supabase local arriba).
> - Antes de dar una fase por terminada → `npm run verify` en verde.
> - Lo que dependa del teléfono no se marca `[x]` sin probarlo en el development build.

## Fase 1 — Cierre del día (dueño)

### Backend

- [x] 1.1 Migración `00030_day_closings.sql`: columnas `daily_salary` y `salary_currency` en
  `workers`; tablas `day_closings` y `day_closing_lines` con `CHECK`, índices únicos parciales,
  FKs y triggers de `sync_version` (design.md, "Modelo de datos").
- [x] 1.2 RLS de ambas tablas y trigger propio `validate_day_closing_relationships()`. Rechazo de
  doble cierre por `(business_id, closing_date)` con `SYNC_CONFLICT` (D6).
- [x] 1.3 Recrear `sync_apply_record`, `sync_push` y `sync_pull` con las tablas nuevas
  (extract-and-inject). Pull del trabajador: sin `day_closings`, solo sus líneas y sin `collected`
  (D7). Gate de `p_schema_version` ampliado a 7; las tablas nuevas no van a clientes < v7.
- [x] 1.4 `TABLE_NAMES` en `backend/supabase/functions/sync/index.ts` (el runtime local la toma sola).
- [x] 1.5 Catálogo: una línea para `00030` en `.kiro/knowledge/migrations-catalog.md` y el rango
  actualizado en `working-rules.md` y `structure.md`.

### Modelos y dominio

- [x] 1.6 Schema local v7 en `packages/models`: tablas, columnas de `workers`, paso de migración y
  modelos `DayClosingModel` y `DayClosingLineModel`; `TABLE_NAMES` en
  `apps/mobile/src/database/sync.ts`.
- [x] 1.7 `packages/core/src/dayClosing.ts`: `FINAL_STATUSES`, `pendingAppointmentsForDay`,
  `buildDayClosingDraft`, `summarizeDayClosing`, `validateDayClosingLine`,
  `dayClosingShareText`; `canManageDayClosings` en `permissions.ts`.

### App

- [x] 1.8 Ficha del trabajador: "Salario por día" con `MoneyField` en alta y edición (R1),
  `WorkerSalaryField`. En código; la verificación en el teléfono va en la lista de abajo.
- [x] 1.9 `src/dayClosings/dayClosingRepository.ts`: borrador, cerrar, editar y "Actualizar con
  los datos actuales" (R2–R4), en una sola `database.write` por operación. Manejar el
  `SYNC_CONFLICT` de doble cierre descartando el cierre local (design.md, D6). Hecho: la función
  `sync` responde `DAY_ALREADY_CLOSED` con la fecha y `sync.ts` borra el cierre local no
  sincronizado de ese día y reintenta (hasta 3 veces). Lecturas compartidas con Comisiones en
  `src/commissions/commissionInputs.ts`.
- [x] 1.10 Pantalla `app/(app)/day-closing.tsx` y `DayClosingWorkerRow`: selector de fecha,
  resumen, filas, aviso de turnos pendientes con enlace, cerrar y guardar (R2–R4). Diseño con la
  skill `turnos-theme-ui`; cifras con `typeScale.figure`.
- [x] 1.11 Accesos: `NAV_ROUTES` (solo dueño) y fila en el inicio del dueño.
- [x] 1.12 Confirmación al finalizar un turno sin cobro desde el popover de la agenda, solo con
  `canViewPayments` (R5).
- [x] 1.13 Compartir por WhatsApp sin destinatario (R6): `sendWhatsAppMessage(undefined, texto)`
  ya abre el menú de compartir del sistema, así que no hizo falta una variante nueva.

### Tests de la fase 1

- [x] 1.14 **Tests SQL** en `backend/supabase/tests/sync_regression.sql` (bloque "cierre del día",
  2026-12-16: 20 casos, 42 en total), en transacción con `ROLLBACK`:
  - el dueño crea un cierre y sus líneas por push y vuelven en su pull;
  - un segundo cierre del mismo negocio y fecha con otro `id` se rechaza;
  - el pull del trabajador no trae `day_closings` ni líneas de otros trabajadores;
  - la línea propia llega al trabajador sin la clave `collected`;
  - el trabajador no puede escribir ninguna de las dos tablas (push genérico) ni leerlas o
    modificarlas fuera del sync (sin `GRANT` directo);
  - un cliente v6 no recibe las tablas nuevas;
  - una línea no puede pasar a otro trabajador;
  - el salario de referencia viaja con el trabajador;
  - editar una línea sube su `sync_version` y el trabajador la recibe en `updated`;
  - una línea borrada llega al trabajador en `deleted`;
  - `sync_pull` acepta `p_schema_version = 7` y rechaza una versión desconocida;
  - `CHECK` de montos negativos.
- [x] 1.15 **Tests de dominio** (Vitest, `packages/core/src/dayClosing.test.ts`, 18 casos):
  - `pendingAppointmentsForDay`: solo `created`/`pending`/`in_progress` quedan pendientes;
  - `buildDayClosingDraft`:
    - incluye a todos los trabajadores activos, con o sin turnos, y a los inactivos con turnos ese
      día;
    - "Trabajó hoy" activado solo con algún turno no cancelado ese día (cambio del 2026-12-23);
    - comisión final prellenada en una moneda, en varias (convertida a la base) y con tasa
      faltante (0 y aviso);
    - salario prellenado con el de referencia y 0 en la base si no tiene;
    - turnos cancelados y ausentes no suman cobrado ni comisión;
    - un turno de otro día no entra;
  - `summarizeDayClosing`:
    - Neto = Cobrado − Comisiones − Salarios en un caso de una moneda;
    - con varias monedas usa las tasas **congeladas**, no las actuales;
    - las líneas con `worked = false` no suman;
  - `validateDayClosingLine`: rechaza negativos, decimales y moneda vacía;
  - `dayClosingShareText`: incluye fecha, resumen y solo trabajadores que trabajaron;
  - `canManageDayClosings`: dueño sí, trabajador no.
- [x] 1.16 **Tests de repositorio** (Vitest + LokiJS en memoria,
  `apps/mobile/src/dayClosings/dayClosingRepository.test.ts`, 8 casos):
  - `closeDay` escribe el cierre y todas sus líneas juntos;
  - `closeDay` falla para un trabajador (permiso revalidado antes de escribir);
  - `closeDay` se niega si quedan turnos pendientes ese día;
  - `updateDayClosing` cambia comisión, salario, nota y "Trabajó hoy" sin tocar tasas ni cobrado;
  - `refreshDayClosingFromCurrent` actualiza cobrado y comisión calculada, conserva lo editado.

### Lista de chequeo en el teléfono (fase 1)

Copiada a `docs/checklist-dispositivo.md` (§12c) el 2026-12-16; marcar allí. Dueño en el S25:

- [x] La ficha del trabajador guarda "Salario por día" con su moneda.
- [x] "Cierre del día" aparece en el inicio y en el menú del dueño; no aparece al trabajador.
- [x] Aparecen todos los trabajadores activos, incluso los que no tuvieron turnos.
- [x] Con un turno Creado, Pendiente o En curso, "Cerrar día" está bloqueado y el aviso lleva a
  ese turno.
- [x] Finalizar un turno sin cobro pide confirmación; "Cancelar" lo deja como estaba.
- [x] Resueltos los turnos, cerrar el día guarda; al volver a la pantalla muestra lo guardado.
- [x] Comisión final y salario editables, con moneda elegible; la nota es opcional.
- [x] Apagar "Trabajó hoy" deja salario y comisión en 0.
- [x] El resumen cuadra: Neto = Cobrado − Comisiones − Salarios.
- [x] Editar un día cerrado y "Guardar cambios" conserva las tasas del día aunque cambien las de
  Ajustes.
- [x] Anular un cobro de un día cerrado y usar "Actualizar con los datos actuales" ajusta el
  cobrado sin perder lo editado.
- [x] Cerrar sin conexión, reconectar y verificar el cierre en Supabase local.
- [x] Compartir por WhatsApp abre el selector de contacto con el resumen.
- [x] Con las comisiones desactivadas, la pantalla muestra solo salarios.

## Fase 2 — "Mis días" del trabajador

- [x] 2.0 Migración `00031` (2026-12-16): `day_closing_lines.closing_date`, copiada del cierre por el
  servidor, porque el trabajador no recibe `day_closings` y no sabía la fecha de sus líneas. Un
  cierre ya no cambia de fecha. Schema local v8 (`omitColumns` en el `create_table` de v7).
  Tests SQL: 3 casos más (45 en total).
- [x] 2.1 Dominio: `workerIncomeStats` (promedio por día trabajado, comisión promedio, mejor día
  de la semana), `weekdayOf` y el permiso `canViewOwnDayClosings`.
- [x] 2.2 Pantalla `app/(app)/my-days.tsx`: lista por mes, totales y promedios (R7, R8); entrada en
  `NAV_ROUTES` con `roles: ['worker']`.
- [x] 2.3 Tests de dominio de `workerIncomeStats`: ignora días con `worked = false`, promedio con
  monedas distintas **por moneda, sin convertir** (el trabajador no recibe las tasas, R7.3; se
  cambió respecto del plan original), mejor día con empate. Repositorio:
  `myDaysRepository.test.ts` (solo su línea, filtro por mes, el dueño no entra).
- [x] 2.4 Lista de chequeo en el teléfono (trabajador en el S25), copiada a
  `docs/checklist-dispositivo.md` §12c:
  - [ ] "Mis días" muestra solo días cerrados y solo su línea.
  - [ ] No aparece lo cobrado del negocio, el neto ni otros trabajadores.
  - [ ] Si el dueño edita su línea, el cambio llega tras sincronizar.
  - [ ] Promedios y totales del mes cuadran con las líneas mostradas.

## Fase 3 — Estadísticas del dueño

- [x] 3.1 Dominio: `closingStats` (`packages/core/src/stats.ts`, 2026-12-16) (neto promedio, comparación con el período anterior, mejor y peor
  día, costo de personal, ingreso y ajustes por trabajador) (R9). La comparación es
  `averageNetChange`. Un cierre que no se puede convertir (falta una tasa o otra moneda base) no
  suma y se informa como "días que no entran".
- [x] 3.2 Dominio: `appointmentStats`, estadísticas de turnos y cobros (clientes que más aportan, clientes que no
  vuelven, servicios, horas pico, tasas de Ausente y Cancelado) (R10). Usa las tasas actuales.
  "No vuelven" excluye a quien ya tiene un turno agendado; el umbral se elige en pantalla (30,
  45, 60 o 90 días; sin guardar).
- [x] 3.3 Pantalla `app/(app)/stats.tsx` con selector de período (por mes, con flechas; se
  compara con el mes anterior). Repositorio `src/stats/statsRepository.ts`. Acceso desde el menú
  y el inicio del dueño.
- [x] 3.4 Tests de dominio de `closingStats` y de las estadísticas de turnos: períodos vacíos,
  días sin cerrar excluidos, tasas congeladas por cierre, umbral de "no vuelven"
  (`stats.test.ts`, 10). Repositorio: `statsRepository.test.ts` (4).
- [x] 3.5 Lista de chequeo en el teléfono: cifras contrastadas a mano con dos o tres cierres de
  prueba. Copiada a `docs/checklist-dispositivo.md` §12c.

## Ajustes durante la prueba en el teléfono (2026-12-17)

Hechos en código con `npm run verify` en verde; se validan con `docs/guion-prueba-cierre-del-dia.md`.

- [x] A.1 Calendario de la agenda: salta al día elegido (antes abría el alta de un turno).
- [x] A.2 Pantallas de edición con menú ⋯ en el encabezado y un solo botón abajo.
- [x] A.3 Estado del turno editable desde el recuadro del detalle (`useAppointmentStatusChange`).
- [x] A.4 "Trabajó hoy" conserva los montos al apagarlo y encenderlo (`suggested` en la línea).
- [x] A.5 Pie de acciones único (`FormFooter`): una sola fila, secundario a la izquierda.
- [x] A.6 Día cerrado en modo detalle (`DayClosingWorkerSummary`) y "Editar cierre".
- [x] A.7 Resumen con chips "Total en {base}" / "Solo {moneda}" (`CurrencySummaryCard`, R12.1).
- [x] A.8 Botón calendario de "Mis días" y Estadísticas: abre un selector de mes (`MonthPicker`,
  `MonthNav`); antes solo volvía al mes actual.
- [x] A.9 Estadísticas con los chips de A.7, una fila para toda la pantalla (`useCurrencyChoice`,
  compartido con `CurrencySummaryCard`). "Solo USD" calcula cierres, promedios, trabajadores,
  clientes y servicios solo con lo movido en USD, sin convertir (`onlyCurrency` en `closingStats`
  y `appointmentStats`, `statsCurrencies`); sin movimientos en esa moneda, un aviso en lugar de
  promedios en 0. Tests: 3 de dominio y 1 de repositorio. Revisado en el S25 el 2026-12-17.
- [x] A.10 Estadísticas por secciones (opción C elegida por Jean): cada estadística en su tarjeta con
  título e ícono (`StatSection`, `StatSectionHeader` en `SummaryCard`), cifras clave en mosaico 2×2
  (`StatTiles`) y rankings con posición y barra proporcional (`RankRow`). Revisado en el S25 el
  2026-12-17.
- [x] A.11 "Mis días" con el mismo estilo: resumen "Tu mes" con ícono, promedios en mosaico (una
  moneda por renglón) y los días cerrados en su tarjeta. Revisado en el S25 (trabajador) el
  2026-12-17.
- [x] A.12 Títulos, nombres, fechas y cifras en una línea, achicando la letra hasta el 75 % (`fitText`,
  regla en `.kiro/steering/design.md` §3). "Martes 15 de diciembre" ya no se parte en "Mis días".

## Fase 4 — Pagos en varias monedas

Requisitos R11 y R12; diseño D8–D12. Empezar después de terminar la prueba en el teléfono de las
fases 1 a 3, para no mover las cifras del guion a mitad de la prueba.

**Estado (2026-12-17):** 5.1–5.8 hechas en código y `npm run verify` en verde (52 casos SQL,
148 de dominio, 31 de la app). El relleno local de v9 se probó en SQLite (`node:sqlite`), no en
el teléfono. Guion (§0, §3.3, §6.3–6.5) y checklist (§12c, fase 4) actualizados; en el S25 (2026-12-17) se
comprobó la migración a v9, las filas por moneda, el detalle y los chips; falta WhatsApp, "Mis días"
en el Xiaomi, Estadísticas y el monto ilegible. El backfill del servidor no se puede repetir en `test:sql` (las columnas
viejas ya no existen); se cubre la misma conversión con el push de un cliente < v9.

### Backend

- [x] 5.1 Migración `00032`: `commission_paid` y `salary_paid` con backfill y `CHECK`; borrar las
  cuatro columnas viejas; validación de montos; rama `day_closing_lines` de `sync_apply_record`
  y gate de `sync_pull` (acepta 9, sin tablas del cierre para < 9). Catálogo de migraciones y
  rango en `working-rules.md` y `structure.md`.
- [x] 5.2 Tests SQL: el backfill convierte una línea de una moneda; push y pull con varias
  monedas; el trabajador recibe sus montos sin `collected`; v8 no recibe las tablas; `CHECK`
  rechaza montos negativos, decimales y claves que no son ISO.

### Modelos y dominio

- [x] 5.3 Schema local v9: `add_columns` + `unsafeExecuteSql` de backfill; `SCHEMA_VERSION` 9;
  `DayClosingLineModel` con `commissionPaid` y `salaryPaid`.
- [x] 5.4 `@turnos/core`: tipos, `buildDayClosingDraft` (D10, D11), `summarizeDayClosing`,
  `validateDayClosingLine`, `dayClosingShareText`, `workerIncomeStats` y `closingStats`.
- [x] 5.5 Tests de dominio: sugerida en varias monedas sin tasa; resumen y Neto por moneda;
  validación; texto compartido; promedios del trabajador y estadísticas con líneas multimoneda.

### App

- [x] 5.6 `MoneyAmountsField` y su uso en `DayClosingWorkerRow` (R11.1–R11.6), con la skill
  `turnos-theme-ui`.
- [x] 5.7 Repositorio del cierre, `DayClosingWorkerSummary`, `my-days.tsx` y
  `statsRepository.ts` con los montos por moneda (R12.2–R12.5).
- [x] 5.8 Tests de repositorio: cerrar y editar con varias monedas; "Actualizar con los datos
  actuales" conserva los montos editados.
- [x] 5.9 Guion de prueba y `docs/checklist-dispositivo.md`: pagar 100 CUP + 2 USD, quitar una
  moneda, compartir, ver el pago en "Mis días" y verificar que los cierres v8 se convirtieron.

## Cierre del spec

- [ ] 4.1 Actualizar `.kiro/knowledge/` (nota del dominio de cierres, gotchas del pull del
  trabajador), `MOC_Dominio.md`, la skill `turnos-domain-sync` y `design.md` de `mvp-turnos`
  ("Decisiones vigentes").
- [ ] 4.2 `npm run verify` en verde y lista de chequeo completa en el teléfono.
