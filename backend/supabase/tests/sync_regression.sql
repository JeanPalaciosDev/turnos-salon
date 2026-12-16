-- Pruebas de regresión del sync y de las RPC del trabajador (tarea 7.1 de la revisión integral).
--
-- Cubren lo que ni tsc ni Vitest ejecutan: PL/pgSQL de 00018–00029. Corren en UNA transacción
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
  -- Gate de versión (00014/00016/00028/00029): v6 entra, v7 no.
  PERFORM pg_temp.act_as(owner_id);
  pull := public.sync_pull(NULL, 6, NULL);
  cursor_owner := (pull ->> 'timestamp')::bigint;
  PERFORM pg_temp.expect(cursor_owner > 0, 'sync_pull acepta el schema local v6');
  BEGIN
    PERFORM public.sync_pull(NULL, 7, NULL);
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

  -- 00027 (F6): Finalizado y Ausente liberan el horario; Creado lo ocupa.
  BEGIN
    INSERT INTO public.appointments (id, business_id, date, start_time, end_time, status, worker_id, client_id)
    VALUES (gen_random_uuid(), '00000000-0000-4000-8000-0000000000b1', '2030-01-10', '10:30', '11:30', 'created', ana, clara);
    failed := false;
  EXCEPTION WHEN exclusion_violation THEN
    failed := true;
  END;
  PERFORM pg_temp.expect(failed, 'dos turnos activos del mismo trabajador no se solapan');

  UPDATE public.appointments SET status = 'done' WHERE id = e1;
  INSERT INTO public.appointments (id, business_id, date, start_time, end_time, status, worker_id, client_id)
  VALUES ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000b1', '2030-01-10', '10:30', '11:30', 'created', ana, clara);
  PERFORM pg_temp.expect(true, 'un turno Finalizado libera el horario');
  DELETE FROM public.appointments WHERE id = '00000000-0000-4000-8000-0000000000e3';
  UPDATE public.appointments SET status = 'created' WHERE id = e1;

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

ROLLBACK;

\echo 'sync_regression: todas las pruebas pasaron (cambios revertidos).'
