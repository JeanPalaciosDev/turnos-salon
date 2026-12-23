---
area: Sync y backend
tipo: Canónico
resumen: "Catálogo de las migraciones 00001–00036: qué hace cada una y dónde está aplicada."
actualizado: 2026-12-21
---

# Catálogo de migraciones

Una línea por migración de `backend/supabase/migrations/`. Las migraciones son la fuente de
verdad del schema: no se editan las aplicadas, se agrega la siguiente numerada. Antes de
escribir una, lee la skill `turnos-supabase-migrations` y [[sync-schema-pitfalls]].

**Estado de aplicación (as of 2026-12-23):** la base local y el host de
Supabase tienen hasta `00036` (`supabase migration list`, 2026-12-23). Que una migración exista en el repo no significa que esté
desplegada.

| N.º | Qué hace | Toca sync | Notas |
|---|---|---|---|
| 00001 | Schema inicial: business_config, user_profiles, services, workers, clients, appointments, payments. UUID v7 de cliente, `is_deleted` | — | Estados originales `scheduled/completed/cancelled/no_show` (reemplazados en 00010) |
| 00002 | Políticas RLS owner/worker | — | |
| 00003 | Base de sync y seguridad: `sync_version` monotónico, RPC `complete_own_appointment`, se quita el UPDATE directo del worker | Sí | |
| 00004 | Protocolo WatermelonDB (`sync_pull`/`sync_push`/`sync_apply_record`) y exclusión GiST `appointments_no_overlapping_active_slots` | Sí | La exclusión ignora solo `cancelled` y `is_deleted`: `done` y `no_show` siguen ocupando el horario |
| 00005 | Correcciones de casos borde de las RPC de sync | Sí | |
| 00006 | Alias de salida en `validate_slot` | — | |
| 00007 | Privacidad del worker: solo ve su perfil y su registro | Sí | `sync_pull` es SECURITY DEFINER: RLS y filtros de la RPC cambian juntos |
| 00008 | Grants de lectura de perfiles para `authenticated` | — | |
| 00009 | Provisión de workers por email (Edge Function `invite-worker`) | — | **Obsoleta**: reemplazada por 00012. La Edge Function se retiró del repo y `00025` revocó la RPC `link_worker_profile` |
| 00010 | Modelo del rediseño: 6 estados, tabla puente `appointment_services`, `worker_id` opcional, `reapplication_days`, `workers.phone`, `clients.last_visit` | — | |
| 00011 | Sync de `appointment_services`; `sync_pull` acepta schema v2; default de status `created` | Sí | Requiere redeploy de la función `sync` |
| 00012 | Códigos de vinculación de 6 dígitos (`worker_invite_codes`, generar/canjear por RPC) | — | Ver [[worker-link-management]] |
| 00013 | Flag `business_config.commissions_enabled` + RPC `set_commissions_enabled` | Pull | La columna viaja sola en el pull (`to_jsonb`) |
| 00014 | `sync_pull` acepta schema v3 | Sí | Gate de versión: ver [[sync-schema-pitfalls]] §1 |
| 00015 | Corrige el trigger `validate_business_relationships()` (rompía todo insert de pagos) | — | Ver [[sync-schema-pitfalls]] §2 |
| 00016 | Excepciones de comisión por servicio (`worker_service_commissions`); `sync_pull` acepta v4 | Sí | `SCHEMA_VERSION` local = 4 |
| 00017 | RPC `update_business_settings` (nombre, moneda base, zona horaria) | — | |
| 00018 | El sync respeta `is_deleted` en services, workers y clients | Sí | Antes un borrado lógico se revertía al sincronizar otro cambio |
| 00019 | Lo mismo para appointments, appointment_services, payments y worker_service_commissions | Sí | |
| 00020 | El worker recibe el nombre de los clientes de sus turnos, sin teléfono ni notas | Sí | Ver [[worker-role-scope]] |
| 00021 | `complete_own_appointment` usa `created → done` (antes `scheduled → completed`, ya inexistentes) | — | |
| 00022 | RPC `get_worker_link_status` y `unlink_worker` | — | Ver [[worker-link-management]] |
| 00023 | `complete_own_appointment` acepta `created`, `pending` e `in_progress` | — | Sin cliente desde el 2026-12-15 (la app usa `set_own_appointment_status`); retirarla es decisión de la Etapa 6 |
| 00024 | RPC `set_own_appointment_status`: el worker cambia el estado de sus turnos (nunca a `cancelled`) | — | Ver [[appointment-statuses]]. Quedó ejecutable por `anon` hasta `00025` |
| 00025 | Endurece permisos: `set_own_appointment_status` solo para `authenticated`; revoca `link_worker_profile` | — | Toda RPC nueva lleva `REVOKE ALL ... FROM PUBLIC, anon` + `GRANT EXECUTE ... TO authenticated` |
| 00026 | `sync_pull`: el incremental del worker borra turnos, líneas y clientes que salen de su alcance (F1/F2) | — | Recreada con extract-and-inject; pull del dueño sin cambios |
| 00027 | GiST de solapamiento, `assert_appointment_slot_available` y `validate_appointment_slot`: Finalizado y Ausente liberan el horario (F6) | — | Debe coincidir con `occupiesSlot` de `@turnos/core` |
| 00028 | `business_config.exchange_rates` (texto JSON) + RPC owner-only `set_exchange_rates`; `sync_pull` acepta v5 y no envía las tasas al worker (F9) | — | `SCHEMA_VERSION` 5. Tasas enteras en millonésimas (`RATE_SCALE`) y con la base a la que se refieren |
| 00029 | `workers.service_ids` (texto con array JSON; vacío = hace todos): servicios que hace cada trabajador. `sync_apply_record` la escribe y `sync_pull` acepta v6 | — | `SCHEMA_VERSION` 6. Cubierta por `npm run test:sql` |
| 00030 | Cierre del día: `workers.daily_salary`/`salary_currency`; tablas `day_closings` (un cierre vivo por negocio y fecha, lo cobrado y las tasas congeladas) y `day_closing_lines` (comisión calculada y final, salario, nota). Solo el dueño escribe; el trabajador recibe solo sus líneas sin `collected`. Doble cierre → `SYNC_CONFLICT`. `sync_pull` acepta v7 y **no envía las tablas nuevas a clientes < v7** | — | `SCHEMA_VERSION` 7. Spec `cierre-del-dia`. Cubierta por `npm run test:sql` |
| 00031 | `day_closing_lines.closing_date`: copia de la fecha del cierre que pone el trigger `validate_day_closing_relationships()` (el cliente no la elige), para "Mis días" del trabajador, que nunca recibe `day_closings`. Un cierre ya no cambia de fecha. `sync_pull` acepta v8 | — | `SCHEMA_VERSION` 8; en local, `create_table` v7 omite la columna (`omitColumns`). Cubierta por `npm run test:sql` |
| 00032 | Comisión y salario del cierre en varias monedas: `day_closing_lines.commission_paid` y `salary_paid` (CurrencyAmounts en JSON, `CHECK` con `is_currency_amounts()`: claves ISO y enteros > 0) reemplazan y **borran** `commission_final`/`commission_currency`/`salary`/`salary_currency`, con backfill. `sync_apply_record` convierte el monto + moneda de un cliente < v9 con `day_closing_legacy_amount()`. `sync_pull` acepta v9 y **no envía las tablas del cierre a clientes < v9** | — | `SCHEMA_VERSION` 9; en local, `add_columns` + relleno SQL (solo SQLite) y `create_table` v7 con `legacyColumns`. Spec `cierre-del-dia`, fase 4. Cubierta por `npm run test:sql` |
| 00033 | Duración y precio opcionales en servicios: `CHECK` relajados a `>= 0` (`services_duration_nonnegative`, `services_price_nonnegative`; 0 = sin duración fija / precio a definir) y `appointments_time_order` a `start_time <= end_time`. Un turno con fin = inicio (algún servicio sin duración fija) no ocupa rango: `assert_appointment_slot_available` y `validate_appointment_slot` no lo validan y lo ignoran como conflicto; la GiST no cambia (un `int4range` vacío no se solapa) | — | Sin datos ni `SCHEMA_VERSION` (sigue 9). Probada con `ROLLBACK` en local. Su lógica de solapamiento la reemplaza `00034` |
| 00034 | Se permiten turnos solapados del mismo trabajador (atiende clientas intercaladas): se borra la GiST `appointments_no_overlapping_active_slots`; `assert_appointment_slot_available` solo valida formato y orden de fecha/hora (conserva la firma, la llaman `sync_apply_record` y las RPC del trabajador); `validate_appointment_slot` conserva los controles de acceso y nunca devuelve conflictos | — | Sin datos ni `SCHEMA_VERSION` (sigue 9). La app deja de validar en local (`packages/core`, `appointmentRepository`). Cubierta por `npm run test:sql` |
| 00035 | Varios trabajadores por turno y cobros por servicio: `appointment_services.worker_id`, `payments.appointment_service_id` y `payments.payment_group_id`. RLS, `sync_pull` y RPC del trabajador pasan a "participa en el turno" (`worker_in_appointment`): recibe solo sus servicios y la marca `is_shared`, y no puede poner ni sacar Finalizado/Ausente en un turno compartido | Sí | `SCHEMA_VERSION` 10. Subirla antes que la OTA. Un cliente anterior que no manda las columnas nuevas no las borra; al pasar a v10 el pull reenvía las filas que las usan. Cubierta por `npm run test:sql` |
| 00036 | Permisos de ejecución: las funciones internas del sync dejan de ser ejecutables por `anon` y `authenticated`, las RPC se quitan a `anon` y las funciones nuevas ya no reciben ese permiso por defecto. Se comprueba sola y falla si algo sigue abierto | No | El host concedía `EXECUTE` aparte de `PUBLIC`; en local no pasa |

## Al agregar una migración

1. Número siguiente al último de esta tabla.
2. Si toca una tabla sincronizada, sigue el checklist de la skill `turnos-supabase-migrations`.
   Si crea una RPC, agrega `REVOKE ALL ... FROM PUBLIC, anon` y `GRANT EXECUTE ... TO authenticated`.
3. Si sube `SCHEMA_VERSION`, amplía el gate de `sync_pull` en la misma migración.
4. Agrega su fila aquí.
