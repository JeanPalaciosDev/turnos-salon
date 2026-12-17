-- Datos del guion de prueba docs/guion-prueba-cierre-del-dia.md (pasos 1 y 2) en el salón "Test"
-- de Supabase LOCAL. Solo para desarrollo: nunca correrlo contra el host remoto.
--
-- Uso, desde la raíz del repo (Git Bash o PowerShell):
--   Get-Content backend/supabase/snippets/seed-guion-cierre-del-dia.sql -Raw |
--     docker exec -i supabase_db_turnos-salon psql -U postgres -d postgres -v ON_ERROR_STOP=1
--
-- Se puede volver a correr para reiniciar el escenario: usa IDs fijos y hace upsert, así que
-- deja turnos, estados y cobros como al principio (reactiva los anulados) y anula los cierres de
-- los días de prueba. Todo pasa por set_sync_metadata, así que los teléfonos lo reciben al
-- sincronizar. Requiere que existan los trabajadores "A" y "SyncA" y los clientes "Test 1",
-- "Test 2" y "Test 3" (nombres exactos).

BEGIN;

DO $$
DECLARE
  v_business uuid;
  v_a uuid;
  v_synca uuid;
  v_t1 uuid;
  v_t2 uuid;
  v_t3 uuid;
  v_service uuid;
  v_duration integer;
  v_price integer;
  v_price_currency text;
  r record;
  v_end text;
BEGIN
  SELECT b.id INTO v_business
  FROM public.business_config b
  JOIN public.user_profiles p ON p.business_id = b.id AND p.role = 'owner'
  JOIN auth.users u ON u.id = p.id
  WHERE b.name = 'Test' AND u.email = 'jean@test.com';
  IF v_business IS NULL THEN
    RAISE EXCEPTION 'No existe el salón "Test" de jean@test.com';
  END IF;

  SELECT id INTO v_a FROM public.workers WHERE business_id = v_business AND name = 'A' AND NOT is_deleted;
  SELECT id INTO v_synca FROM public.workers WHERE business_id = v_business AND name = 'SyncA' AND NOT is_deleted;
  SELECT id INTO v_t1 FROM public.clients WHERE business_id = v_business AND name = 'Test 1' AND NOT is_deleted;
  SELECT id INTO v_t2 FROM public.clients WHERE business_id = v_business AND name = 'Test 2' AND NOT is_deleted;
  SELECT id INTO v_t3 FROM public.clients WHERE business_id = v_business AND name = 'Test 3' AND NOT is_deleted;
  IF v_a IS NULL OR v_synca IS NULL OR v_t1 IS NULL OR v_t2 IS NULL OR v_t3 IS NULL THEN
    RAISE EXCEPTION 'Faltan trabajadores (A, SyncA) o clientes (Test 1, Test 2, Test 3)';
  END IF;

  -- Servicio de los turnos: el primero activo por nombre (solo para que aparezca en estadísticas).
  SELECT id, duration_minutes, default_price_amount, default_price_currency
    INTO v_service, v_duration, v_price, v_price_currency
  FROM public.services
  WHERE business_id = v_business AND is_active AND NOT is_deleted
  ORDER BY name
  LIMIT 1;

  -- Paso 0.4 y paso 1: tasa 1 USD = 400 CUP (escala 1e6), comisiones activas, fichas.
  UPDATE public.business_config
  SET commissions_enabled = true,
      exchange_rates = jsonb_set(
        jsonb_set(COALESCE(NULLIF(exchange_rates, ''), '{}')::jsonb, '{base}', '"CUP"'),
        '{rates,USD}', '400000000')::text
  WHERE id = v_business;

  UPDATE public.workers
  SET commission_type = 'percentage', commission_value = 10, commission_currency = NULL,
      daily_salary = 200000, salary_currency = 'CUP'
  WHERE id = v_synca;

  UPDATE public.workers
  SET commission_type = 'percentage', commission_value = 10, commission_currency = NULL,
      daily_salary = NULL, salary_currency = NULL
  WHERE id = v_a;

  -- Paso 2: turnos. Montos en centavos (100000 = 1.000 CUP; 1000 = 10 USD).
  FOR r IN
    SELECT * FROM (VALUES
      ('01a29a00-0000-7000-8000-000000000001'::uuid, '2026-11-30', '10:00', v_a,     v_t2, 'done'),
      ('01a29a00-0000-7000-8000-000000000002'::uuid, '2026-12-14', '10:00', v_synca, v_t1, 'done'),
      ('01a29a00-0000-7000-8000-000000000003'::uuid, '2026-12-14', '11:00', v_a,     v_t2, 'done'),
      ('01a29a00-0000-7000-8000-000000000004'::uuid, '2026-12-14', '12:00', v_synca, v_t1, 'no_show'),
      ('01a29a00-0000-7000-8000-000000000005'::uuid, '2026-12-15', '10:00', v_synca, v_t1, 'done'),
      ('01a29a00-0000-7000-8000-000000000006'::uuid, '2026-12-15', '16:00', v_a,     v_t2, 'done'),
      ('01a29a00-0000-7000-8000-000000000007'::uuid, '2026-12-15', '17:00', v_a,     v_t1, 'cancelled'),
      ('01a29a00-0000-7000-8000-000000000008'::uuid, '2026-12-15', '18:00', v_synca, v_t1, 'in_progress'),
      ('01a29a00-0000-7000-8000-000000000009'::uuid, '2026-10-20', '10:00', v_a,     v_t3, 'done')
    ) AS t(id, date, start_time, worker_id, client_id, status)
  LOOP
    v_end := to_char(r.start_time::time + make_interval(mins => COALESCE(v_duration, 30)), 'HH24:MI');

    INSERT INTO public.appointments
      (id, business_id, date, start_time, end_time, status, service_id, worker_id, client_id, notes, is_deleted)
    VALUES
      (r.id, v_business, r.date, r.start_time, v_end, r.status, v_service, r.worker_id, r.client_id, NULL, false)
    ON CONFLICT (id) DO UPDATE SET
      date = EXCLUDED.date, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
      status = EXCLUDED.status, service_id = EXCLUDED.service_id, worker_id = EXCLUDED.worker_id,
      client_id = EXCLUDED.client_id, notes = NULL, is_deleted = false;

    IF v_service IS NOT NULL THEN
      -- Mismo sufijo que el turno, con el grupo 9000 para no chocar con su ID.
      INSERT INTO public.appointment_services
        (id, business_id, appointment_id, service_id, duration_minutes, price_amount, price_currency, is_deleted)
      VALUES
        (overlay(r.id::text placing '9000' from 20 for 4)::uuid, v_business, r.id, v_service,
         v_duration, v_price, v_price_currency, false)
      ON CONFLICT (id) DO UPDATE SET
        service_id = EXCLUDED.service_id, duration_minutes = EXCLUDED.duration_minutes,
        price_amount = EXCLUDED.price_amount, price_currency = EXCLUDED.price_currency,
        is_deleted = false;
    END IF;
  END LOOP;

  -- Cobros, en efectivo, a la hora del turno (zona del negocio).
  FOR r IN
    SELECT p.*, a.date, a.start_time, b.timezone
    FROM (VALUES
      ('01a29a00-0000-7000-8001-000000000001'::uuid, '01a29a00-0000-7000-8000-000000000001'::uuid, 1000000, 'CUP'),
      ('01a29a00-0000-7000-8001-000000000002'::uuid, '01a29a00-0000-7000-8000-000000000002'::uuid,  100000, 'CUP'),
      ('01a29a00-0000-7000-8001-000000000003'::uuid, '01a29a00-0000-7000-8000-000000000003'::uuid,  300000, 'CUP'),
      ('01a29a00-0000-7000-8001-000000000004'::uuid, '01a29a00-0000-7000-8000-000000000005'::uuid,  200000, 'CUP'),
      ('01a29a00-0000-7000-8001-000000000005'::uuid, '01a29a00-0000-7000-8000-000000000006'::uuid,  500000, 'CUP'),
      ('01a29a00-0000-7000-8001-000000000006'::uuid, '01a29a00-0000-7000-8000-000000000006'::uuid,    1000, 'USD'),
      ('01a29a00-0000-7000-8001-000000000007'::uuid, '01a29a00-0000-7000-8000-000000000009'::uuid,  100000, 'CUP')
    ) AS p(id, appointment_id, amount, currency)
    JOIN public.appointments a ON a.id = p.appointment_id
    JOIN public.business_config b ON b.id = a.business_id
  LOOP
    INSERT INTO public.payments
      (id, business_id, appointment_id, amount, currency, method, exchange_rate, exchange_base_currency, paid_at, is_deleted)
    VALUES
      (r.id, v_business, r.appointment_id, r.amount, r.currency, 'cash', NULL, NULL,
       (EXTRACT(EPOCH FROM ((r.date || ' ' || r.start_time)::timestamp AT TIME ZONE r.timezone)) * 1000)::bigint,
       false)
    ON CONFLICT (id) DO UPDATE SET
      appointment_id = EXCLUDED.appointment_id, amount = EXCLUDED.amount, currency = EXCLUDED.currency,
      method = EXCLUDED.method, exchange_rate = NULL, exchange_base_currency = NULL,
      paid_at = EXCLUDED.paid_at, is_deleted = false;
  END LOOP;

  -- Reinicio: anula los cierres de los días de prueba (sin trigger de sync: se sube a mano).
  UPDATE public.day_closing_lines
  SET is_deleted = true,
      sync_version = nextval('public.sync_version_sequence'),
      updated_at = (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint
  WHERE business_id = v_business AND NOT is_deleted
    AND closing_date IN ('2026-11-30', '2026-12-14', '2026-12-15');

  UPDATE public.day_closings
  SET is_deleted = true,
      sync_version = nextval('public.sync_version_sequence'),
      updated_at = (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint
  WHERE business_id = v_business AND NOT is_deleted
    AND closing_date IN ('2026-11-30', '2026-12-14', '2026-12-15');
END;
$$;

COMMIT;
