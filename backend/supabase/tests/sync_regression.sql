-- Pruebas de regresión del sync y de las RPC del trabajador (tarea 7.1 de la revisión integral).
--
-- Cubren lo que ni tsc ni Vitest ejecutan: PL/pgSQL de 00018–00035. Corren en UNA transacción
-- que termina en ROLLBACK: no dejan datos. Cada caso hace RAISE EXCEPTION si falla, así que
-- psql con ON_ERROR_STOP sale con código distinto de 0.
--
-- Uso (Supabase local arriba): npm run test:sql   (desde la raíz)

\set ON_ERROR_STOP on
\set QUIET on

BEGIN;

-- ---------------------------------------------------------------- helpers
CREATE FUNCTION pg_temp.expect(ok boolean, what text) RETURNS void
LANGUAGE plpgsql AS $function$
BEGIN
  IF ok IS NOT TRUE THEN
    RAISE EXCEPTION 'FALLA: %', what;
  END IF;
  RAISE NOTICE 'ok  %', what;
END;
$function$;

-- Actúa como el usuario dado (auth.uid() lee el sub de los claims).
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void
LANGUAGE sql AS $function$
  SELECT set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$function$;

-- ids del pull: changes.<tabla>.<bucket>[*].id (o los ids sueltos de "deleted").
CREATE FUNCTION pg_temp.ids(pull jsonb, tbl text, bucket text) RETURNS text[]
LANGUAGE sql AS $function$
  SELECT COALESCE(array_agg(CASE WHEN jsonb_typeof(e) = 'string' THEN e #>> '{}' ELSE e ->> 'id' END), '{}')
  FROM jsonb_array_elements(pull -> 'changes' -> tbl -> bucket) AS e;
$function$;

CREATE FUNCTION pg_temp.row_of(pull jsonb, tbl text, id uuid) RETURNS jsonb
LANGUAGE sql AS $function$
  SELECT e FROM jsonb_array_elements(
    (pull -> 'changes' -> tbl -> 'created') || (pull -> 'changes' -> tbl -> 'updated')
  ) AS e WHERE e ->> 'id' = id::text LIMIT 1;
$function$;

-- ---------------------------------------------------------------- datos
-- Negocio con dueño, dos trabajadores (W1 con cuenta), un servicio y tres clientes.
INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@test.local'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'worker@test.local');

INSERT INTO public.business_config (id, name, base_currency, timezone, exchange_rates) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Salón de prueba', 'ARS', 'America/Argentina/Buenos_Aires',
   '{"base":"ARS","rates":{"USD":1000000000}}');

INSERT INTO public.workers (id, business_id, name, commission_type, commission_value) VALUES
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b1', 'Ana', 'percentage', 40),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000b1', 'Beto', 'percentage', 30);

INSERT INTO public.user_profiles (id, business_id, role, worker_id, email) VALUES
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000b1', 'owner', NULL, 'owner@test.local'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000b1', 'worker',
   '00000000-0000-4000-8000-0000000000a1', 'worker@test.local');

INSERT INTO public.services (id, business_id, name, duration_minutes, default_price_amount, default_price_currency) VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'Corte', 60, 500000, 'ARS');

INSERT INTO public.clients (id, business_id, name, phone, notes) VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', 'Clara', '11 1111 1111', 'nota privada'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', 'Dora', '11 2222 2222', NULL),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000b1', 'Eva', NULL, NULL);

-- E1: turno de Ana con Clara. E2: turno de Beto con Dora.
INSERT INTO public.appointments (id, business_id, date, start_time, end_time, status, service_id, worker_id, client_id) VALUES
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000b1', '2030-01-10', '10:00', '11:00', 'created',
   '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000b1', '2030-01-10', '10:00', '11:00', 'created',
   '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000d2');

-- ---------------------------------------------------------------- casos
DO $function$
DECLARE
  owner_id CONSTANT uuid := '00000000-0000-4000-8000-000000000001';
  worker_uid CONSTANT uuid := '00000000-0000-4000-8000-000000000002';
  ana CONSTANT uuid := '00000000-0000-4000-8000-0000000000a1';
  beto CONSTANT uuid := '00000000-0000-4000-8000-0000000000a2';
  corte CONSTANT uuid := '00000000-0000-4000-8000-0000000000c1';
  clara CONSTANT uuid := '00000000-0000-4000-8000-0000000000d1';
  dora CONSTANT uuid := '00000000-0000-4000-8000-0000000000d2';
  eva CONSTANT uuid := '00000000-0000-4000-8000-0000000000d3';
  e1 CONSTANT uuid := '00000000-0000-4000-8000-0000000000e1';
  e2 CONSTANT uuid := '00000000-0000-4000-8000-0000000000e2';
  pull jsonb;
  worker_pull jsonb;
  cursor_owner bigint;
  cursor_worker bigint;
  failed boolean;
  r jsonb;
BEGIN
  -- Gate de versión (00014/00016/00028/00029/00030): v6 entra, una desconocida no.
  PERFORM pg_temp.act_as(owner_id);
  pull := public.sync_pull(NULL, 6, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM pg_temp.expect(cursor_owner > 0, 'sync_pull acepta el schema local v6');
  BEGIN
    PERFORM public.sync_pull(NULL, 99, NULL);
    failed := false;
  EXCEPTION WHEN invalid_parameter_value THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'sync_pull rechaza una versión de schema desconocida');

  -- 00028 (F9): las tasas de cambio van al dueño y no al trabajador.
  r := pull -> 'changes' -> 'business_config' -> 'created' -> 0;
  PERFORM pg_temp.expect(r ? 'exchange_rates', 'el dueño recibe exchange_rates');

  PERFORM pg_temp.act_as(worker_uid);
  worker_pull := public.sync_pull(NULL, 6, NULL);
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  r := worker_pull -> 'changes' -> 'business_config' -> 'created' -> 0;
  PERFORM pg_temp.expect(r IS NOT NULL AND NOT (r ? 'exchange_rates'), 'el trabajador no recibe exchange_rates');

  -- 00007/00020: el trabajador ve solo sus turnos, y de sus clientes solo el nombre.
  PERFORM pg_temp.expect(pg_temp.ids(worker_pull, 'appointments', 'created') = ARRAY[e1::text],
    'el trabajador recibe solo su turno');
  r := pg_temp.row_of(worker_pull, 'clients', clara);
  PERFORM pg_temp.expect(r IS NOT NULL AND r ->> 'name' = 'Clara', 'el trabajador recibe el nombre del cliente de su turno');
  PERFORM pg_temp.expect(r ->> 'phone' IS NULL AND r ->> 'notes' IS NULL, 'sin teléfono ni notas del cliente');
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'clients', dora) IS NULL, 'no recibe clientes de otros trabajadores');
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'workers', beto) IS NULL, 'no recibe a los otros trabajadores');

  -- Push genérico solo del dueño.
  BEGIN
    PERFORM public.sync_push('{}'::jsonb, cursor_worker);
    failed := false;
  EXCEPTION WHEN insufficient_privilege THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no puede hacer push genérico');

  -- 00018/00019: un borrado lógico no se revierte al sincronizar otro cambio del registro.
  PERFORM pg_temp.act_as(owner_id);
  PERFORM public.sync_push(jsonb_build_object('clients', jsonb_build_object('deleted', jsonb_build_array(eva))), cursor_owner);
  pull := public.sync_pull(cursor_owner, 6, NULL);
  PERFORM pg_temp.expect(eva::text = ANY (pg_temp.ids(pull, 'clients', 'deleted')), 'el borrado de un cliente llega en deleted');
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM public.sync_push(jsonb_build_object('clients', jsonb_build_object('updated', jsonb_build_array(
    jsonb_build_object('id', eva, 'name', 'Eva cambiada')))), cursor_owner);
  PERFORM pg_temp.expect((SELECT is_deleted FROM public.clients WHERE id = eva),
    'un update sin is_deleted no revive al cliente borrado');

  -- 00029: los servicios que hace un trabajador viajan por el push y vuelven en el pull.
  pull := public.sync_pull(cursor_owner, 6, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM public.sync_push(jsonb_build_object('workers', jsonb_build_object('updated', jsonb_build_array(
    jsonb_build_object('id', beto, 'name', 'Beto', 'commission_type', 'percentage', 'commission_value', 30,
      'service_ids', jsonb_build_array(corte)::text)))), cursor_owner);
  pull := public.sync_pull(cursor_owner, 6, NULL);
  r := pg_temp.row_of(pull, 'workers', beto);
  PERFORM pg_temp.expect(r ->> 'service_ids' = jsonb_build_array(corte)::text, 'service_ids sube y baja por el sync');
  cursor_owner := (pull ->> 'timestamp')::bigint;
  BEGIN
    UPDATE public.workers SET service_ids = '{"no":"es un array"}' WHERE id = beto;
    failed := false;
  EXCEPTION WHEN check_violation THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'service_ids rechaza un JSON que no es array');

  -- 00034: un trabajador puede tener turnos activos solapados (atiende clientas intercaladas).
  INSERT INTO public.appointments (id, business_id, date, start_time, end_time, status, worker_id, client_id)
  VALUES ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000b1', '2030-01-10', '10:30', '11:30', 'created', ana, clara);
  PERFORM public.assert_appointment_slot_available(
    '00000000-0000-4000-8000-0000000000b1', ana, '2030-01-10', '10:15', '10:45', 'created');
  PERFORM pg_temp.expect(true, 'dos turnos activos del mismo trabajador pueden solaparse');
  DELETE FROM public.appointments WHERE id = '00000000-0000-4000-8000-0000000000e3';

  -- 00024/00025: el trabajador cambia el estado de sus turnos, nunca a cancelado, y anon no puede.
  PERFORM pg_temp.expect(NOT has_function_privilege('anon', 'public.set_own_appointment_status(uuid,text)', 'EXECUTE'),
    'anon no puede ejecutar set_own_appointment_status');
  PERFORM pg_temp.act_as(worker_uid);
  PERFORM public.set_own_appointment_status(e1, 'in_progress');
  PERFORM pg_temp.expect((SELECT status FROM public.appointments WHERE id = e1) = 'in_progress',
    'el trabajador pasa su turno a En curso');
  BEGIN
    PERFORM public.set_own_appointment_status(e1, 'cancelled');
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no puede cancelar');
  BEGIN
    PERFORM public.set_own_appointment_status(e2, 'done');
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no cambia turnos ajenos');

  -- 00026 (F1/F2): si el turno pasa a otro trabajador, el pull incremental se lo quita a Ana
  -- junto con el cliente que ya no le corresponde.
  worker_pull := public.sync_pull(cursor_worker, 6, NULL);
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  UPDATE public.appointments SET worker_id = beto, start_time = '12:00', end_time = '13:00' WHERE id = e1;
  worker_pull := public.sync_pull(cursor_worker, 6, NULL);
  PERFORM pg_temp.expect(e1::text = ANY (pg_temp.ids(worker_pull, 'appointments', 'deleted')),
    'el turno reasignado llega en deleted al trabajador anterior');
  PERFORM pg_temp.expect(clara::text = ANY (pg_temp.ids(worker_pull, 'clients', 'deleted')),
    'el cliente que sale de su alcance también llega en deleted');
END;
$function$;

-- ---------------------------------------------------------------- cierre del día (00030)
-- Spec .kiro/specs/cierre-del-dia, tarea 1.14. El dueño cierra el 2030-01-10 con una línea
-- para Ana (W1, con cuenta) y otra para Beto.
DO $function$
DECLARE
  owner_id CONSTANT uuid := '00000000-0000-4000-8000-000000000001';
  worker_uid CONSTANT uuid := '00000000-0000-4000-8000-000000000002';
  ana CONSTANT uuid := '00000000-0000-4000-8000-0000000000a1';
  beto CONSTANT uuid := '00000000-0000-4000-8000-0000000000a2';
  closing CONSTANT uuid := '00000000-0000-4000-8000-0000000000f1';
  rival CONSTANT uuid := '00000000-0000-4000-8000-0000000000f2';
  ana_line CONSTANT uuid := '00000000-0000-4000-8000-0000000000f3';
  beto_line CONSTANT uuid := '00000000-0000-4000-8000-0000000000f4';
  closing_row jsonb := jsonb_build_object(
    'id', '00000000-0000-4000-8000-0000000000f1', 'closing_date', '2030-01-10',
    'base_currency', 'ARS', 'exchange_rates', '{"base":"ARS","rates":{"USD":1000000000}}',
    'collected', '{"ARS":500000,"USD":10}', 'collected_by_method', '{"cash":{"ARS":500000},"transfer":{"USD":10}}',
    'closed_by', '00000000-0000-4000-8000-000000000001', 'closed_at', 1893283200000);
  ana_row jsonb := jsonb_build_object(
    'id', '00000000-0000-4000-8000-0000000000f3', 'closing_id', '00000000-0000-4000-8000-0000000000f1',
    'worker_id', '00000000-0000-4000-8000-0000000000a1', 'worked', true, 'appointments_done', 1,
    'collected', '{"ARS":500000}', 'commission_calculated', '{"ARS":200000}',
    'commission_paid', '{"ARS":200000}', 'salary_paid', '{"ARS":100000}', 'note', '');
  beto_row jsonb := jsonb_build_object(
    'id', '00000000-0000-4000-8000-0000000000f4', 'closing_id', '00000000-0000-4000-8000-0000000000f1',
    'worker_id', '00000000-0000-4000-8000-0000000000a2', 'worked', true, 'appointments_done', 0,
    'collected', '{}', 'commission_calculated', '{}',
    'commission_paid', '{}', 'salary_paid', '{"ARS":100000}', 'note', 'Recepción');
  pull jsonb;
  worker_pull jsonb;
  cursor_owner bigint;
  cursor_worker bigint;
  failed boolean;
  message text;
  visible integer;
BEGIN
  -- Gate: v7 entra (el cliente con cierre del día).
  PERFORM pg_temp.act_as(owner_id);
  pull := public.sync_pull(NULL, 7, NULL);
  PERFORM pg_temp.expect((pull ->> 'timestamp')::bigint > 0, 'sync_pull acepta el schema local v7');
  pull := public.sync_pull(NULL, 8, NULL);
  PERFORM pg_temp.expect((pull ->> 'timestamp')::bigint > 0, 'sync_pull acepta el schema local v8 (00031)');
  pull := public.sync_pull(NULL, 9, NULL);
  PERFORM pg_temp.expect((pull ->> 'timestamp')::bigint > 0, 'sync_pull acepta el schema local v9 (00032)');
  pull := public.sync_pull(NULL, 6, NULL);
  PERFORM pg_temp.expect(NOT (pull -> 'changes' ? 'day_closings') AND NOT (pull -> 'changes' ? 'day_closing_lines'),
    'un cliente v6 no recibe las tablas del cierre (las rechazaría)');
  pull := public.sync_pull(NULL, 8, NULL);
  PERFORM pg_temp.expect(NOT (pull -> 'changes' ? 'day_closings') AND NOT (pull -> 'changes' ? 'day_closing_lines'),
    'un cliente v8 no recibe las tablas del cierre (espera monto + moneda, 00032)');

  -- El dueño cierra el día por push y el cierre vuelve en su pull, con lo cobrado.
  PERFORM public.sync_push(jsonb_build_object(
    'day_closings', jsonb_build_object('created', jsonb_build_array(closing_row)),
    'day_closing_lines', jsonb_build_object('created', jsonb_build_array(ana_row, beto_row))
  ), 0);
  pull := public.sync_pull(NULL, 9, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM pg_temp.expect(closing::text = ANY (pg_temp.ids(pull, 'day_closings', 'created')),
    'el cierre del dueño viaja por push y vuelve en su pull');
  PERFORM pg_temp.expect(cardinality(pg_temp.ids(pull, 'day_closing_lines', 'created')) = 2,
    'el dueño recibe las líneas de todos los trabajadores');
  PERFORM pg_temp.expect(pg_temp.row_of(pull, 'day_closing_lines', ana_line) ? 'collected',
    'el dueño recibe lo cobrado de cada línea');
  PERFORM pg_temp.expect(NOT (pg_temp.row_of(pull, 'day_closing_lines', ana_line) ? 'commission_final'),
    'la línea ya no tiene las columnas de monto + moneda (00032)');

  -- 00032: comisión y salario en varias monedas viajan y vuelven tal cual.
  PERFORM public.sync_push(jsonb_build_object(
    'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
      beto_row || jsonb_build_object('salary_paid', '{"ARS":50000,"USD":2}')))
  ), cursor_owner);
  PERFORM pg_temp.expect((SELECT salary_paid::jsonb = '{"ARS":50000,"USD":2}'::jsonb FROM public.day_closing_lines WHERE id = beto_line),
    'el salario en dos monedas se guarda por push');
  pull := public.sync_pull(cursor_owner, 9, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;

  -- 00032: un cliente anterior a v9 manda monto + moneda y se convierte.
  PERFORM public.sync_push(jsonb_build_object(
    'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
      (beto_row - 'commission_paid' - 'salary_paid') || jsonb_build_object(
        'commission_final', 0, 'commission_currency', 'ARS', 'salary', 70000, 'salary_currency', 'ARS')))
  ), cursor_owner);
  PERFORM pg_temp.expect((SELECT salary_paid::jsonb = '{"ARS":70000}'::jsonb AND commission_paid = '{}' FROM public.day_closing_lines WHERE id = beto_line),
    'el monto + moneda de un cliente viejo se convierte en CurrencyAmounts');
  pull := public.sync_pull(cursor_owner, 9, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM public.sync_push(jsonb_build_object(
    'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(beto_row))
  ), cursor_owner);
  pull := public.sync_pull(cursor_owner, 9, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;


  -- D6: otro cierre del mismo día con otro id se rechaza con SYNC_CONFLICT.
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closings', jsonb_build_object('created', jsonb_build_array(
        closing_row || jsonb_build_object('id', rival)))
    ), cursor_owner);
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
    message := SQLERRM;
  END;
  PERFORM pg_temp.expect(failed AND message LIKE 'SYNC_CONFLICT%',
    'un segundo cierre del mismo día se rechaza con SYNC_CONFLICT');

  -- 00031: el cierre no cambia de fecha (las líneas guardan una copia para el trabajador).
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closings', jsonb_build_object('updated', jsonb_build_array(
        closing_row || jsonb_build_object('closing_date', '2030-01-11')))
    ), cursor_owner);
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'un cierre no puede cambiar de fecha');

  -- CHECK (00032): montos enteros positivos y claves ISO.
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
        beto_row || jsonb_build_object('salary_paid', '{"ARS":-1}')))
    ), cursor_owner);
    failed := false;
  EXCEPTION WHEN check_violation THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'una línea con salario negativo se rechaza');
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
        beto_row || jsonb_build_object('commission_paid', '{"ARS":10.5}')))
    ), cursor_owner);
    failed := false;
  EXCEPTION WHEN check_violation THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'una comisión con decimales se rechaza');
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
        beto_row || jsonb_build_object('commission_paid', '{"pesos":100}')))
    ), cursor_owner);
    failed := false;
  EXCEPTION WHEN check_violation THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'una moneda que no es un código ISO se rechaza');

  -- La línea no cambia de trabajador: el pull del trabajador depende de eso.
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
        ana_row || jsonb_build_object('worker_id', beto)))
    ), cursor_owner);
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'una línea no puede pasar a otro trabajador');

  -- R1: el salario de referencia viaja con el trabajador.
  PERFORM public.sync_push(jsonb_build_object(
    'workers', jsonb_build_object('updated', jsonb_build_array(jsonb_build_object(
      'id', ana, 'name', 'Ana', 'commission_type', 'percentage', 'commission_value', 40,
      'daily_salary', 100000, 'salary_currency', 'ARS', 'is_active', true)))
  ), cursor_owner);
  PERFORM pg_temp.expect((SELECT daily_salary = 100000 AND salary_currency = 'ARS' FROM public.workers WHERE id = ana),
    'el salario de referencia del trabajador se guarda por push');

  -- D7/NF3: el trabajador no recibe el cierre ni líneas ajenas, y la suya llega sin lo cobrado.
  PERFORM pg_temp.act_as(worker_uid);
  worker_pull := public.sync_pull(NULL, 9, NULL);
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  PERFORM pg_temp.expect(cardinality(pg_temp.ids(worker_pull, 'day_closings', 'created')) = 0,
    'el trabajador no recibe el resumen del cierre');
  PERFORM pg_temp.expect(pg_temp.ids(worker_pull, 'day_closing_lines', 'created') = ARRAY[ana_line::text],
    'el trabajador recibe solo su línea');
  PERFORM pg_temp.expect(NOT (pg_temp.row_of(worker_pull, 'day_closing_lines', ana_line) ? 'collected'),
    'la línea del trabajador llega sin lo cobrado');
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'day_closing_lines', ana_line) ->> 'closing_date' = '2030-01-10',
    'la línea del trabajador trae la fecha del cierre (00031)');
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'workers', ana) ->> 'daily_salary' = '100000',
    'el trabajador ve su propio salario de referencia');

  -- El trabajador no escribe cierres: ni por push genérico ni por la tabla con RLS.
  BEGIN
    PERFORM public.sync_push(jsonb_build_object(
      'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
        ana_row || jsonb_build_object('commission_paid', '{"ARS":999999}')))
    ), cursor_worker);
    failed := false;
  EXCEPTION WHEN insufficient_privilege THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no puede hacer push de cierres');

  -- Como el resto de las tablas, authenticated no tiene GRANT directo: todo pasa por las RPC
  -- del sync. La RLS queda como segunda barrera.
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    SELECT count(*) INTO visible FROM public.day_closing_lines;
    failed := false;
  EXCEPTION WHEN insufficient_privilege THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no lee las líneas fuera del sync');
  BEGIN
    SELECT count(*) INTO visible FROM public.day_closings;
    failed := false;
  EXCEPTION WHEN insufficient_privilege THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no lee los cierres fuera del sync');
  BEGIN
    UPDATE public.day_closing_lines SET commission_paid = '{"ARS":999999}' WHERE id = ana_line;
    failed := false;
  EXCEPTION WHEN insufficient_privilege THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'el trabajador no modifica su línea fuera del sync');
  EXECUTE 'RESET ROLE';

  -- Editar la línea de Ana le llega en updated; la de Beto no le llega.
  PERFORM pg_temp.act_as(owner_id);
  PERFORM public.sync_push(jsonb_build_object(
    'day_closing_lines', jsonb_build_object('updated', jsonb_build_array(
      ana_row || jsonb_build_object('commission_paid', '{"ARS":150000,"USD":2}', 'note', 'Ajuste acordado'),
      beto_row || jsonb_build_object('salary_paid', '{"ARS":120000}')))
  ), cursor_owner);
  PERFORM pg_temp.act_as(worker_uid);
  worker_pull := public.sync_pull(cursor_worker, 9, NULL);
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  PERFORM pg_temp.expect(pg_temp.ids(worker_pull, 'day_closing_lines', 'updated') = ARRAY[ana_line::text],
    'editar su línea le llega al trabajador en updated, y la ajena no');
  PERFORM pg_temp.expect((pg_temp.row_of(worker_pull, 'day_closing_lines', ana_line) ->> 'commission_paid')::jsonb = '{"ARS":150000,"USD":2}'::jsonb,
    'el trabajador recibe la comisión corregida en dos monedas');

  -- Borrar su línea le llega en deleted.
  PERFORM pg_temp.act_as(owner_id);
  pull := public.sync_pull(cursor_owner, 9, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM public.sync_push(jsonb_build_object(
    'day_closing_lines', jsonb_build_object('deleted', jsonb_build_array(ana_line::text))
  ), cursor_owner);
  PERFORM pg_temp.act_as(worker_uid);
  worker_pull := public.sync_pull(cursor_worker, 9, NULL);
  PERFORM pg_temp.expect(ana_line::text = ANY (pg_temp.ids(worker_pull, 'day_closing_lines', 'deleted')),
    'una línea borrada le llega al trabajador en deleted');
END;
$function$;

-- ---------------------------------------------------------------- varios trabajadores (00035)
-- Turno de Dora con Beto como principal: Corte lo hace Beto y Color lo hace Ana (W1, con cuenta).
DO $function$
DECLARE
  owner_id CONSTANT uuid := '00000000-0000-4000-8000-000000000001';
  worker_uid CONSTANT uuid := '00000000-0000-4000-8000-000000000002';
  business CONSTANT uuid := '00000000-0000-4000-8000-0000000000b1';
  ana CONSTANT uuid := '00000000-0000-4000-8000-0000000000a1';
  beto CONSTANT uuid := '00000000-0000-4000-8000-0000000000a2';
  corte CONSTANT uuid := '00000000-0000-4000-8000-0000000000c1';
  color CONSTANT uuid := '00000000-0000-4000-8000-0000000000c2';
  dora CONSTANT uuid := '00000000-0000-4000-8000-0000000000d2';
  appt CONSTANT uuid := '00000000-0000-4000-8000-0000000000e5';
  other_appt CONSTANT uuid := '00000000-0000-4000-8000-0000000000e2';
  beto_line CONSTANT uuid := '00000000-0000-4000-8000-000000000091';
  ana_line CONSTANT uuid := '00000000-0000-4000-8000-000000000092';
  pay CONSTANT uuid := '00000000-0000-4000-8000-000000000093';
  pay_group CONSTANT uuid := '00000000-0000-4000-8000-000000000094';
  line_row jsonb;
  pay_row jsonb;
  pull jsonb;
  worker_pull jsonb;
  cursor_owner bigint;
  cursor_worker bigint;
  failed boolean;
  message text;
  r jsonb;
BEGIN
  INSERT INTO public.services (id, business_id, name, duration_minutes, default_price_amount, default_price_currency)
  VALUES (color, business, 'Color', 60, 900000, 'ARS');
  line_row := jsonb_build_object('id', ana_line, 'appointment_id', appt, 'service_id', color,
    'worker_id', ana, 'duration_minutes', 60, 'price_amount', 900000, 'price_currency', 'ARS');
  pay_row := jsonb_build_object('id', pay, 'appointment_id', appt, 'appointment_service_id', ana_line,
    'payment_group_id', pay_group, 'amount', 900000, 'currency', 'ARS', 'method', 'cash', 'paid_at', 1893283200000);

  PERFORM pg_temp.act_as(worker_uid);
  worker_pull := public.sync_pull(NULL, 10, NULL);
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  PERFORM pg_temp.expect(cursor_worker > 0, 'sync_pull acepta el schema local v10 (00035)');
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'clients', dora) IS NULL, 'Ana todavía no tiene a Dora');

  -- El dueño crea el turno compartido y un cobro del servicio de Ana.
  PERFORM pg_temp.act_as(owner_id);
  pull := public.sync_pull(NULL, 10, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM public.sync_push(jsonb_build_object(
    'appointments', jsonb_build_object('created', jsonb_build_array(jsonb_build_object(
      'id', appt, 'date', '2030-01-12', 'start_time', '10:00', 'end_time', '12:00', 'status', 'created',
      'service_id', corte, 'worker_id', beto, 'client_id', dora))),
    'appointment_services', jsonb_build_object('created', jsonb_build_array(
      jsonb_build_object('id', beto_line, 'appointment_id', appt, 'service_id', corte, 'worker_id', NULL,
        'duration_minutes', 60, 'price_amount', 500000, 'price_currency', 'ARS'),
      line_row)),
    'payments', jsonb_build_object('created', jsonb_build_array(pay_row))
  ), cursor_owner);
  pull := public.sync_pull(cursor_owner, 10, NULL);
  PERFORM pg_temp.expect(pg_temp.row_of(pull, 'appointment_services', ana_line) ->> 'worker_id' = ana::text,
    'el trabajador de cada servicio sube y baja por el sync');
  r := pg_temp.row_of(pull, 'payments', pay);
  PERFORM pg_temp.expect(r ->> 'appointment_service_id' = ana_line::text AND r ->> 'payment_group_id' = pay_group::text,
    'el cobro conserva el servicio que paga y su grupo');

  -- Un teléfono que pasa de v9 a v10 recibe otra vez las filas con columnas nuevas.
  cursor_owner := (pull ->> 'timestamp')::bigint;
  pull := public.sync_pull(cursor_owner, 10, '{"from": 9, "tables": [], "columns": []}');
  PERFORM pg_temp.expect(pg_temp.row_of(pull, 'appointment_services', ana_line) IS NOT NULL
    AND pg_temp.row_of(pull, 'appointment_services', beto_line) IS NULL
    AND pg_temp.row_of(pull, 'payments', pay) IS NOT NULL,
    'al actualizar la app bajan otra vez solo las filas con trabajador o servicio propio');
  pull := public.sync_pull(cursor_owner, 10, NULL);
  PERFORM pg_temp.expect(pg_temp.row_of(pull, 'payments', pay) IS NULL, 'sin actualización no se reenvían');

  -- Un cliente anterior a v10 no manda las columnas nuevas: no se borran.
  PERFORM public.sync_push(jsonb_build_object(
    'appointment_services', jsonb_build_object('updated', jsonb_build_array(line_row - 'worker_id')),
    'payments', jsonb_build_object('updated', jsonb_build_array(
      pay_row - 'appointment_service_id' - 'payment_group_id'))
  ), cursor_owner);
  PERFORM pg_temp.expect((SELECT worker_id = ana FROM public.appointment_services WHERE id = ana_line)
    AND (SELECT appointment_service_id = ana_line AND payment_group_id = pay_group FROM public.payments WHERE id = pay),
    'un cliente viejo no borra el trabajador del servicio ni el servicio del cobro');

  -- El servicio que se paga tiene que ser de ese turno.
  BEGIN
    INSERT INTO public.payments (id, business_id, appointment_id, appointment_service_id, amount, currency, method, paid_at)
    VALUES (gen_random_uuid(), business, other_appt, ana_line, 100, 'ARS', 'cash', 1);
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'un cobro no puede apuntar al servicio de otro turno');

  -- Ana no es la principal: recibe el turno con solo su servicio, sin datos de Beto ni cobros.
  PERFORM pg_temp.act_as(worker_uid);
  worker_pull := public.sync_pull(cursor_worker, 10, NULL);
  r := pg_temp.row_of(worker_pull, 'appointments', appt);
  PERFORM pg_temp.expect(r ->> 'worker_id' = ana::text AND r ->> 'service_id' = color::text AND (r ->> 'is_shared')::boolean,
    'quien no es principal recibe el turno a su nombre, con su servicio y marcado como compartido');
  PERFORM pg_temp.expect(pg_temp.ids(worker_pull, 'appointment_services', 'updated') = ARRAY[ana_line::text],
    'recibe solo su servicio');
  PERFORM pg_temp.expect(worker_pull::text NOT LIKE '%' || beto::text || '%', 'no recibe quién más participa');
  PERFORM pg_temp.expect(cardinality(pg_temp.ids(worker_pull, 'payments', 'updated')) = 0, 'no recibe los cobros');
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'clients', dora) ->> 'name' = 'Dora', 'recibe el nombre de la clienta');
  worker_pull := public.sync_pull(NULL, 10, NULL);
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'appointment_services', ana_line) IS NOT NULL
    AND pg_temp.row_of(worker_pull, 'appointment_services', beto_line) IS NULL
    AND pg_temp.row_of(worker_pull, 'appointments', appt) ->> 'worker_id' = ana::text,
    'el pull inicial tiene el mismo alcance');
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;

  -- Turno compartido: Ana lo pone En curso, pero no lo finaliza ni lo reabre.
  PERFORM public.set_own_appointment_status(appt, 'in_progress');
  PERFORM pg_temp.expect((SELECT status = 'in_progress' AND worker_id = beto FROM public.appointments WHERE id = appt),
    'quien participa puede poner En curso el turno compartido');
  BEGIN
    PERFORM public.set_own_appointment_status(appt, 'done');
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
    message := SQLERRM;
  END;
  PERFORM pg_temp.expect(failed AND message LIKE '%compartido%', 'un trabajador no finaliza un turno compartido');
  BEGIN
    PERFORM public.complete_own_appointment(appt);
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'tampoco con la RPC anterior');
  UPDATE public.appointments SET status = 'done' WHERE id = appt;
  BEGIN
    PERFORM public.set_own_appointment_status(appt, 'pending');
    failed := false;
  EXCEPTION WHEN OTHERS THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'ni reabre uno que el dueño finalizó');

  -- Si solo cambia el servicio (no el turno), igual sale del alcance de Ana, con la clienta.
  worker_pull := public.sync_pull(cursor_worker, 10, NULL);
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  UPDATE public.appointment_services SET worker_id = NULL WHERE id = ana_line;
  worker_pull := public.sync_pull(cursor_worker, 10, NULL);
  PERFORM pg_temp.expect(appt::text = ANY (pg_temp.ids(worker_pull, 'appointments', 'deleted'))
    AND ana_line::text = ANY (pg_temp.ids(worker_pull, 'appointment_services', 'deleted'))
    AND dora::text = ANY (pg_temp.ids(worker_pull, 'clients', 'deleted')),
    'al pasar su servicio a otra persona, el turno sale de su teléfono');

  -- Y si vuelve a participar, llega completo.
  cursor_worker := (worker_pull ->> 'timestamp')::bigint;
  UPDATE public.appointment_services SET worker_id = ana WHERE id = ana_line;
  worker_pull := public.sync_pull(cursor_worker, 10, NULL);
  PERFORM pg_temp.expect(pg_temp.row_of(worker_pull, 'appointments', appt) IS NOT NULL
    AND pg_temp.row_of(worker_pull, 'appointment_services', ana_line) IS NOT NULL,
    'al sumar a alguien a un servicio, el turno le llega');
END;
$function$;

ROLLBACK;

\echo 'sync_regression: todas las pruebas pasaron (cambios revertidos).'
