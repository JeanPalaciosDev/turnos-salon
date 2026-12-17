-- Noviembre 2026 completo en el salón "Test" de Supabase LOCAL, para revisar Estadísticas y
-- "Mis días" con volumen: turnos de lunes a sábado (domingo cerrado), cobros en CUP y USD y el
-- cierre de cada día. Solo para desarrollo: nunca correrlo contra el host remoto.
--
-- Uso, desde la raíz del repo (PowerShell):
--   Get-Content backend/supabase/snippets/seed-noviembre-estadisticas.sql -Raw |
--     docker exec -i supabase_db_turnos-salon psql -U postgres -d postgres -v ON_ERROR_STOP=1
-- Para quitarlo todo: seed-noviembre-estadisticas-deshacer.sql (mismo uso).
--
-- Qué agrega (todo con IDs que empiezan con 01a2b100-, así el deshacer los encuentra):
-- - Trabajadores "Laura" (15 % + salario 1.500 CUP) y "Marcos" (300 CUP fijos por servicio).
--   A y SyncA deben existir; conservan su configuración de comisión y salario.
-- - 20 clientes con frecuencias distintas: habituales, ocasionales y tres que no vuelven desde
--   principios de mes (para "Clientes que no vuelven").
-- - Unos 350 turnos: más los viernes y sábados y de 17:00 a 19:00. Cada trabajador libra un día
--   por semana. Estados: ~86 % finalizados, ~8 % cancelados y ~6 % ausentes.
-- - Cobros de los finalizados: la mayoría en CUP, algunos en USD a la tasa vigente y algunos
--   divididos en CUP + USD; en efectivo, transferencia o tarjeta. No usa EUR: sin tasa en
--   Ajustes, esos días no se podrían convertir a la base.
-- - El cierre de cada día de lunes a sábado, calculado como lo hace la app: lo cobrado de los
--   turnos finalizados del día (también los que ya existían), comisión según la ficha de cada
--   trabajador y su salario si trabajó.
--
-- Determinista: las cantidades salen de un hash de la fecha, el trabajador y la hora, así que
-- volver a correrlo deja exactamente lo mismo. Anula los cierres de noviembre que no sean de
-- este script (no puede haber dos cierres del mismo día). Todo pasa por set_sync_metadata: los
-- teléfonos lo reciben al sincronizar.

BEGIN;

-- Número del 0 al 99 a partir de una clave: el "azar" reproducible del script.
CREATE FUNCTION pg_temp.seed_roll(p_key text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $f$ SELECT abs(hashtext(p_key)) % 100 $f$;

-- ID fijo: grupo (qué tabla) y número dentro del grupo.
CREATE FUNCTION pg_temp.seed_id(p_group integer, p_n bigint) RETURNS uuid
LANGUAGE sql IMMUTABLE AS $f$
  SELECT format('01a2b100-0000-7000-8%s-%s', lpad(to_hex(p_group), 3, '0'),
                lpad(to_hex(p_n), 12, '0'))::uuid
$f$;

-- Milisegundos de una fecha y hora locales del negocio.
CREATE FUNCTION pg_temp.seed_ms(p_date date, p_time text, p_tz text) RETURNS bigint
LANGUAGE sql IMMUTABLE AS $f$
  SELECT (EXTRACT(EPOCH FROM ((p_date::text || ' ' || p_time)::timestamp AT TIME ZONE p_tz)) * 1000)::bigint
$f$;

DO $seed$
DECLARE
  c_from CONSTANT date := '2026-11-01';
  c_to CONSTANT date := '2026-11-30';
  -- Grupos de ID.
  g_appointment CONSTANT integer := 1;
  g_service_line CONSTANT integer := 2;
  g_payment CONSTANT integer := 3;
  g_payment_split CONSTANT integer := 4;
  g_closing CONSTANT integer := 5;
  g_closing_line CONSTANT integer := 6;
  g_worker CONSTANT integer := 7;
  g_client CONSTANT integer := 8;

  v_business uuid;
  v_owner uuid;
  v_tz text;
  v_base text;
  v_rates text;
  v_usd_rate numeric;
  v_commissions boolean;
  v_corte uuid;
  v_tinte uuid;
  v_prueba uuid;
  v_fallback_service uuid;
  v_d date;
  v_iso text;
  v_dom integer;
  v_weekday integer;
  v_day_factor numeric;
  w record;
  v_hour integer;
  v_key text;
  v_n bigint;
  v_start text;
  v_end text;
  v_service uuid;
  v_duration integer;
  v_price integer;
  v_status text;
  v_client uuid;
  v_pay_roll integer;
  v_method text;
  v_paid_at bigint;
  v_closing uuid;
  v_collected jsonb;
  v_by_method jsonb;
  v_worked boolean;
  v_done integer;
  v_line_collected jsonb;
  v_commission jsonb;
  v_salary jsonb;
  v_note text;
  v_appointments integer := 0;
  v_closings integer := 0;
BEGIN
  SELECT b.id, p.id, b.timezone, b.base_currency, b.exchange_rates, b.commissions_enabled
    INTO v_business, v_owner, v_tz, v_base, v_rates, v_commissions
  FROM public.business_config b
  JOIN public.user_profiles p ON p.business_id = b.id AND p.role = 'owner'
  JOIN auth.users u ON u.id = p.id
  WHERE b.name = 'Test' AND u.email = 'jean@test.com';
  IF v_business IS NULL THEN
    RAISE EXCEPTION 'No existe el salón "Test" de jean@test.com';
  END IF;
  v_rates := COALESCE(NULLIF(v_rates, ''), json_build_object('base', v_base, 'rates', '{}'::json)::text);
  -- Tasa con escala 1e6: 400000000 = 1 USD vale 400 CUP. Sin tasa, todo se cobra en la base.
  v_usd_rate := (v_rates::jsonb #>> '{rates,USD}')::numeric / 1000000;

  -- Servicios por nombre; si falta alguno, el primero activo.
  SELECT id INTO v_fallback_service FROM public.services
  WHERE business_id = v_business AND is_active AND NOT is_deleted ORDER BY name LIMIT 1;
  IF v_fallback_service IS NULL THEN
    RAISE EXCEPTION 'El salón no tiene servicios activos';
  END IF;
  SELECT id INTO v_corte FROM public.services
  WHERE business_id = v_business AND name = 'Corte' AND is_active AND NOT is_deleted LIMIT 1;
  SELECT id INTO v_tinte FROM public.services
  WHERE business_id = v_business AND name = 'Tinte' AND is_active AND NOT is_deleted LIMIT 1;
  SELECT id INTO v_prueba FROM public.services
  WHERE business_id = v_business AND name = 'Prueba' AND is_active AND NOT is_deleted LIMIT 1;

  -- Trabajadores nuevos.
  INSERT INTO public.workers
    (id, business_id, name, commission_type, commission_value, commission_currency, is_active,
     is_deleted, daily_salary, salary_currency)
  VALUES
    (pg_temp.seed_id(g_worker, 1), v_business, 'Laura', 'percentage', 15, NULL, true, false, 150000, v_base),
    (pg_temp.seed_id(g_worker, 2), v_business, 'Marcos', 'fixed_per_service', 30000, v_base, true, false, NULL, NULL)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name, commission_type = EXCLUDED.commission_type,
    commission_value = EXCLUDED.commission_value, commission_currency = EXCLUDED.commission_currency,
    is_active = true, is_deleted = false, daily_salary = EXCLUDED.daily_salary,
    salary_currency = EXCLUDED.salary_currency;

  -- Quién trabaja: índice para los IDs, día libre (ISO: 1 = lunes) y ritmo frente a los demás.
  CREATE TEMP TABLE seed_workers ON COMMIT DROP AS
  SELECT t.idx, wk.id, t.day_off, t.pace
  FROM (VALUES
    (1, 'A', 1, 1.0),
    (2, 'SyncA', 3, 0.9),
    (3, 'Laura', 4, 1.1),
    (4, 'Marcos', 2, 0.8)
  ) AS t(idx, name, day_off, pace)
  JOIN public.workers wk ON wk.business_id = v_business AND wk.name = t.name AND NOT wk.is_deleted;
  IF (SELECT count(*) FROM seed_workers) <> 4 THEN
    RAISE EXCEPTION 'Faltan los trabajadores A o SyncA (o hay nombres repetidos)';
  END IF;

  -- Clientes: el peso es cuántas veces más probable es que vengan; "hasta" es el último día del
  -- mes en que todavía vienen (los de 3 a 5 son los que no vuelven).
  CREATE TEMP TABLE seed_clients ON COMMIT DROP AS
  SELECT pg_temp.seed_id(g_client, t.n) AS id, t.name, t.weight, t.until_day
  FROM (VALUES
    (1, 'Rosa Medina', 8, 30), (2, 'Carmen Ruiz', 7, 30), (3, 'Lucía Torres', 6, 30),
    (4, 'Andrea Gómez', 5, 30), (5, 'Valeria Soto', 5, 30), (6, 'Daniela Paredes', 4, 30),
    (7, 'Sofía Herrera', 4, 30), (8, 'Mariana Ríos', 3, 30), (9, 'Gabriela Núñez', 3, 30),
    (10, 'Paula Castro', 3, 30), (11, 'Camila Vega', 2, 30), (12, 'Isabel Romero', 2, 30),
    (13, 'Elena Flores', 2, 30), (14, 'Natalia Rojas', 2, 30), (15, 'Teresa Molina', 1, 30),
    (16, 'Julia Ortega', 1, 30), (17, 'Claudia Navarro', 1, 30),
    (18, 'Patricia León', 10, 3), (19, 'Verónica Silva', 10, 4), (20, 'Mónica Aguirre', 10, 5)
  ) AS t(n, name, weight, until_day);

  INSERT INTO public.clients (id, business_id, name, phone, notes, is_deleted)
  SELECT id, v_business, name, NULL, NULL, false FROM seed_clients
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_deleted = false;

  -- Reinicio: anula lo que haya dejado una corrida anterior; lo que se vuelva a generar se
  -- reactiva con el upsert. Y los cierres de noviembre ajenos al script, para no duplicar días.
  UPDATE public.day_closing_lines SET is_deleted = true
  WHERE business_id = v_business AND NOT is_deleted
    AND closing_date BETWEEN c_from::text AND c_to::text;
  UPDATE public.day_closings SET is_deleted = true
  WHERE business_id = v_business AND NOT is_deleted
    AND closing_date BETWEEN c_from::text AND c_to::text;
  UPDATE public.payments SET is_deleted = true
  WHERE business_id = v_business AND NOT is_deleted AND id::text LIKE '01a2b100-%';
  UPDATE public.appointment_services SET is_deleted = true
  WHERE business_id = v_business AND NOT is_deleted AND id::text LIKE '01a2b100-%';
  UPDATE public.appointments SET is_deleted = true
  WHERE business_id = v_business AND NOT is_deleted AND id::text LIKE '01a2b100-%';

  -- Turnos y cobros.
  FOR v_d IN SELECT generate_series(c_from, c_to, interval '1 day')::date LOOP
    v_iso := v_d::text;
    v_dom := EXTRACT(DAY FROM v_d)::integer;
    v_weekday := EXTRACT(ISODOW FROM v_d)::integer;
    CONTINUE WHEN v_weekday = 7; -- domingo cerrado
    v_day_factor := CASE v_weekday WHEN 1 THEN 0.6 WHEN 2 THEN 0.7 WHEN 3 THEN 0.8
                                   WHEN 4 THEN 0.9 WHEN 5 THEN 1.15 ELSE 1.3 END;

    FOR w IN SELECT * FROM seed_workers ORDER BY idx LOOP
      CONTINUE WHEN w.day_off = v_weekday;

      FOR v_hour IN 9..18 LOOP
        v_key := v_iso || '/' || w.idx || '/' || v_hour;
        -- Probabilidad por hora: pico de 17:00 a 19:00 y otro menor a media mañana.
        CONTINUE WHEN pg_temp.seed_roll(v_key || '/hay') >=
          (CASE v_hour WHEN 9 THEN 30 WHEN 10 THEN 50 WHEN 11 THEN 50 WHEN 12 THEN 30
                       WHEN 13 THEN 20 WHEN 14 THEN 30 WHEN 15 THEN 40 WHEN 16 THEN 50
                       ELSE 70 END) * v_day_factor * w.pace;

        v_n := (v_dom * 100 + w.idx) * 100 + v_hour;
        v_start := lpad(v_hour::text, 2, '0') ||
          CASE WHEN pg_temp.seed_roll(v_key || '/min') < 60 THEN ':00' ELSE ':30' END;

        -- Servicio y precio de lista en la base (CUP): Corte 1.500, Tinte 4.000, Prueba 6.000.
        CASE
          WHEN pg_temp.seed_roll(v_key || '/srv') < 50 THEN
            v_service := COALESCE(v_corte, v_fallback_service); v_price := 150000;
          WHEN pg_temp.seed_roll(v_key || '/srv') < 80 THEN
            v_service := COALESCE(v_tinte, v_fallback_service); v_price := 400000;
          ELSE
            v_service := COALESCE(v_prueba, v_fallback_service); v_price := 600000;
        END CASE;
        SELECT COALESCE(duration_minutes, 30) INTO v_duration FROM public.services WHERE id = v_service;
        v_end := to_char(v_start::time + make_interval(mins => v_duration), 'HH24:MI');

        v_status := CASE
          WHEN pg_temp.seed_roll(v_key || '/est') < 6 THEN 'no_show'
          WHEN pg_temp.seed_roll(v_key || '/est') < 14 THEN 'cancelled'
          ELSE 'done' END;

        -- Cliente según su peso, entre los que todavía vienen ese día.
        SELECT c.id INTO v_client
        FROM seed_clients c, generate_series(1, c.weight) AS g
        WHERE c.until_day >= v_dom
        ORDER BY c.id, g
        OFFSET abs(hashtext(v_key || '/cli')) % (
          SELECT sum(weight) FROM seed_clients WHERE until_day >= v_dom)
        LIMIT 1;

        INSERT INTO public.appointments
          (id, business_id, date, start_time, end_time, status, service_id, worker_id, client_id, notes, is_deleted)
        VALUES
          (pg_temp.seed_id(g_appointment, v_n), v_business, v_iso, v_start, v_end, v_status,
           v_service, w.id, v_client, NULL, false)
        ON CONFLICT (id) DO UPDATE SET
          date = EXCLUDED.date, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
          status = EXCLUDED.status, service_id = EXCLUDED.service_id, worker_id = EXCLUDED.worker_id,
          client_id = EXCLUDED.client_id, notes = NULL, is_deleted = false;

        INSERT INTO public.appointment_services
          (id, business_id, appointment_id, service_id, duration_minutes, price_amount, price_currency, is_deleted)
        VALUES
          (pg_temp.seed_id(g_service_line, v_n), v_business, pg_temp.seed_id(g_appointment, v_n),
           v_service, v_duration, v_price, v_base, false)
        ON CONFLICT (id) DO UPDATE SET
          appointment_id = EXCLUDED.appointment_id, service_id = EXCLUDED.service_id,
          duration_minutes = EXCLUDED.duration_minutes, price_amount = EXCLUDED.price_amount,
          price_currency = EXCLUDED.price_currency, is_deleted = false;

        v_appointments := v_appointments + 1;
        CONTINUE WHEN v_status <> 'done';

        v_pay_roll := pg_temp.seed_roll(v_key || '/pago');
        CONTINUE WHEN v_pay_roll >= 97; -- unos pocos quedan sin cobrar
        v_method := CASE
          WHEN pg_temp.seed_roll(v_key || '/met') < 65 THEN 'cash'
          WHEN pg_temp.seed_roll(v_key || '/met') < 90 THEN 'transfer'
          ELSE 'card' END;
        v_paid_at := pg_temp.seed_ms(v_d, v_end, v_tz);

        IF v_usd_rate IS NULL OR v_pay_roll < 70 THEN
          -- Todo en la base.
          INSERT INTO public.payments
            (id, business_id, appointment_id, amount, currency, method, exchange_rate,
             exchange_base_currency, paid_at, is_deleted)
          VALUES
            (pg_temp.seed_id(g_payment, v_n), v_business, pg_temp.seed_id(g_appointment, v_n),
             v_price, v_base, v_method, NULL, NULL, v_paid_at, false)
          ON CONFLICT (id) DO UPDATE SET
            appointment_id = EXCLUDED.appointment_id, amount = EXCLUDED.amount,
            currency = EXCLUDED.currency, method = EXCLUDED.method, exchange_rate = NULL,
            exchange_base_currency = NULL, paid_at = EXCLUDED.paid_at, is_deleted = false;
        ELSIF v_pay_roll < 87 THEN
          -- Todo en USD, redondeado a dólares enteros.
          INSERT INTO public.payments
            (id, business_id, appointment_id, amount, currency, method, exchange_rate,
             exchange_base_currency, paid_at, is_deleted)
          VALUES
            (pg_temp.seed_id(g_payment, v_n), v_business, pg_temp.seed_id(g_appointment, v_n),
             GREATEST(100, round(v_price / v_usd_rate / 100) * 100)::integer, 'USD', v_method,
             NULL, NULL, v_paid_at, false)
          ON CONFLICT (id) DO UPDATE SET
            appointment_id = EXCLUDED.appointment_id, amount = EXCLUDED.amount,
            currency = EXCLUDED.currency, method = EXCLUDED.method, exchange_rate = NULL,
            exchange_base_currency = NULL, paid_at = EXCLUDED.paid_at, is_deleted = false;
        ELSE
          -- Mitad en la base y mitad en USD.
          INSERT INTO public.payments
            (id, business_id, appointment_id, amount, currency, method, exchange_rate,
             exchange_base_currency, paid_at, is_deleted)
          VALUES
            (pg_temp.seed_id(g_payment, v_n), v_business, pg_temp.seed_id(g_appointment, v_n),
             v_price / 2, v_base, 'cash', NULL, NULL, v_paid_at, false),
            (pg_temp.seed_id(g_payment_split, v_n), v_business, pg_temp.seed_id(g_appointment, v_n),
             GREATEST(100, round(v_price / 2 / v_usd_rate / 100) * 100)::integer, 'USD', v_method,
             NULL, NULL, v_paid_at, false)
          ON CONFLICT (id) DO UPDATE SET
            appointment_id = EXCLUDED.appointment_id, amount = EXCLUDED.amount,
            currency = EXCLUDED.currency, method = EXCLUDED.method, exchange_rate = NULL,
            exchange_base_currency = NULL, paid_at = EXCLUDED.paid_at, is_deleted = false;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  -- Cierres: uno por día de lunes a sábado, con todos los turnos finalizados del día.
  CREATE TEMP TABLE seed_day_payments
    (appointment_id uuid, worker_id uuid, currency text, method text, amount bigint) ON COMMIT DROP;
  FOR v_d IN SELECT generate_series(c_from, c_to, interval '1 day')::date LOOP
    v_iso := v_d::text;
    v_dom := EXTRACT(DAY FROM v_d)::integer;
    v_weekday := EXTRACT(ISODOW FROM v_d)::integer;
    CONTINUE WHEN v_weekday = 7;

    -- Pagos vigentes de los turnos finalizados del día.
    TRUNCATE seed_day_payments;
    INSERT INTO seed_day_payments
    SELECT a.id, a.worker_id, upper(trim(p.currency)), p.method, p.amount
    FROM public.appointments a
    JOIN public.payments p ON p.appointment_id = a.id AND NOT p.is_deleted
    WHERE a.business_id = v_business AND a.date = v_iso AND a.status = 'done' AND NOT a.is_deleted;

    SELECT COALESCE(jsonb_object_agg(currency, total), '{}'::jsonb) INTO v_collected
    FROM (SELECT currency, sum(amount) AS total FROM seed_day_payments GROUP BY currency) s;

    SELECT COALESCE(jsonb_object_agg(method, amounts), '{}'::jsonb) INTO v_by_method
    FROM (
      SELECT method, jsonb_object_agg(currency, total) AS amounts
      FROM (SELECT method, currency, sum(amount) AS total FROM seed_day_payments GROUP BY method, currency) s
      GROUP BY method
    ) m;

    v_closing := pg_temp.seed_id(g_closing, v_dom);
    INSERT INTO public.day_closings
      (id, business_id, closing_date, base_currency, exchange_rates, collected, collected_by_method,
       closed_by, closed_at, is_deleted)
    VALUES
      (v_closing, v_business, v_iso, v_base, v_rates, v_collected::text, v_by_method::text,
       v_owner, pg_temp.seed_ms(v_d, '20:30', v_tz), false)
    ON CONFLICT (id) DO UPDATE SET
      base_currency = EXCLUDED.base_currency, exchange_rates = EXCLUDED.exchange_rates,
      collected = EXCLUDED.collected, collected_by_method = EXCLUDED.collected_by_method,
      closed_by = EXCLUDED.closed_by, closed_at = EXCLUDED.closed_at, is_deleted = false;
    v_closings := v_closings + 1;

    -- Una línea por trabajador activo o con turnos ese día (como buildDayClosingDraft).
    FOR w IN
      SELECT wk.*, COALESCE(sw.idx, 0) AS idx, sw.day_off
      FROM public.workers wk
      LEFT JOIN seed_workers sw ON sw.id = wk.id
      WHERE wk.business_id = v_business AND NOT wk.is_deleted
        AND (wk.is_active OR EXISTS (
          SELECT 1 FROM public.appointments a
          WHERE a.worker_id = wk.id AND a.date = v_iso AND NOT a.is_deleted))
    LOOP
      SELECT count(*) INTO v_done FROM public.appointments a
      WHERE a.worker_id = w.id AND a.date = v_iso AND a.status = 'done' AND NOT a.is_deleted;
      v_worked := v_done > 0 OR w.day_off IS DISTINCT FROM v_weekday;

      SELECT COALESCE(jsonb_object_agg(currency, total), '{}'::jsonb) INTO v_line_collected
      FROM (SELECT currency, sum(amount) AS total FROM seed_day_payments
            WHERE worker_id = w.id GROUP BY currency) s;

      -- Comisión de la ficha (sin excepciones por servicio: este salón no tiene).
      IF NOT v_commissions THEN
        v_commission := '{}'::jsonb;
      ELSIF w.commission_type = 'percentage' THEN
        SELECT COALESCE(jsonb_object_agg(currency, total), '{}'::jsonb) INTO v_commission
        FROM (
          SELECT currency, sum(per_appointment) AS total
          FROM (SELECT appointment_id, currency, round(sum(amount) * w.commission_value / 100.0) AS per_appointment
                FROM seed_day_payments WHERE worker_id = w.id GROUP BY appointment_id, currency) x
          GROUP BY currency HAVING sum(per_appointment) > 0
        ) s;
      ELSE
        SELECT CASE WHEN count(*) = 0 THEN '{}'::jsonb
                    ELSE jsonb_build_object(COALESCE(w.commission_currency, v_base), count(*) * w.commission_value) END
          INTO v_commission
        FROM public.appointment_services s
        JOIN public.appointments a ON a.id = s.appointment_id
        WHERE a.worker_id = w.id AND a.date = v_iso AND a.status = 'done' AND NOT a.is_deleted
          AND NOT s.is_deleted;
      END IF;

      v_salary := CASE WHEN v_worked AND w.daily_salary > 0
                       THEN jsonb_build_object(COALESCE(w.salary_currency, v_base), w.daily_salary)
                       ELSE '{}'::jsonb END;
      v_note := NULL;
      -- De vez en cuando se fue temprano: medio salario y una nota.
      IF v_worked AND v_salary <> '{}'::jsonb AND pg_temp.seed_roll(v_iso || '/' || w.id || '/nota') < 8 THEN
        v_salary := jsonb_build_object(COALESCE(w.salary_currency, v_base), w.daily_salary / 2);
        v_note := 'Se fue temprano';
      END IF;

      INSERT INTO public.day_closing_lines
        (id, business_id, closing_id, worker_id, worked, appointments_done, collected,
         commission_calculated, commission_paid, salary_paid, note, closing_date, is_deleted)
      VALUES
        (pg_temp.seed_id(g_closing_line, v_dom * 1000 + COALESCE(NULLIF(w.idx, 0), 100 + (abs(hashtext(w.id::text)) % 800))),
         v_business, v_closing, w.id, v_worked, v_done, v_line_collected::text,
         CASE WHEN v_worked THEN v_commission ELSE '{}'::jsonb END::text,
         CASE WHEN v_worked THEN v_commission ELSE '{}'::jsonb END::text,
         v_salary::text, v_note, v_iso, false)
      ON CONFLICT (id) DO UPDATE SET
        closing_id = EXCLUDED.closing_id, worker_id = EXCLUDED.worker_id, worked = EXCLUDED.worked,
        appointments_done = EXCLUDED.appointments_done, collected = EXCLUDED.collected,
        commission_calculated = EXCLUDED.commission_calculated,
        commission_paid = EXCLUDED.commission_paid, salary_paid = EXCLUDED.salary_paid,
        note = EXCLUDED.note, is_deleted = false;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Noviembre listo: % turnos y % cierres', v_appointments, v_closings;
END;
$seed$;

COMMIT;
