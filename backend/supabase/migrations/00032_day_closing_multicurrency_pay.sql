-- 00032: comisión y salario del cierre en varias monedas (spec cierre-del-dia, fase 4, D8–D12).
--
-- Hasta 00031 cada línea guardaba la comisión final y el salario como un monto en UNA moneda
-- (commission_final + commission_currency, salary + salary_currency). El dueño puede pagarle al
-- trabajador en varias (100 CUP + 2 USD), así que ambos pasan a ser CurrencyAmounts en JSON
-- TEXT, igual que commission_calculated: commission_paid y salary_paid. Las cuatro columnas
-- viejas se borran (nada de esto está desplegado). Un monto en 0 no se guarda: {} vale 0.
--
-- Sync: sync_pull acepta el schema local v9 y no manda las tablas del cierre a clientes < 9
-- (esperan las columnas viejas). sync_apply_record escribe las columnas nuevas y, si un cliente
-- anterior todavía manda monto + moneda, los convierte.

-- ---------------------------------------------------------------- 1. funciones de apoyo
-- CurrencyAmounts válido: objeto JSON con claves ISO de 3 letras y montos enteros > 0.
CREATE OR REPLACE FUNCTION public.is_currency_amounts(p_value TEXT)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_json JSONB;
  v_entry RECORD;
BEGIN
  IF p_value IS NULL THEN
    RETURN FALSE;
  END IF;
  v_json := p_value::jsonb;
  IF jsonb_typeof(v_json) <> 'object' THEN
    RETURN FALSE;
  END IF;
  FOR v_entry IN SELECT key, value FROM jsonb_each(v_json) LOOP
    IF v_entry.key !~ '^[A-Z]{3}$' OR jsonb_typeof(v_entry.value) <> 'number' THEN
      RETURN FALSE;
    END IF;
    IF (v_entry.value::text)::numeric <> trunc((v_entry.value::text)::numeric)
      OR (v_entry.value::text)::numeric <= 0
      OR (v_entry.value::text)::numeric > 9007199254740991 THEN
      RETURN FALSE;
    END IF;
  END LOOP;
  RETURN TRUE;
EXCEPTION WHEN others THEN
  RETURN FALSE;
END;
$function$;

-- Monto + moneda de un cliente < v9 (o de una fila vieja) como CurrencyAmounts. NULL si no
-- vino ninguno de los dos, para que el COALESCE del sync caiga en el JSON nuevo.
CREATE OR REPLACE FUNCTION public.day_closing_legacy_amount(p_currency TEXT, p_amount INTEGER)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_currency IS NULL AND p_amount IS NULL THEN NULL
    WHEN COALESCE(p_amount, 0) <= 0 OR NULLIF(btrim(p_currency), '') IS NULL THEN '{}'
    ELSE jsonb_build_object(upper(btrim(p_currency)), p_amount)::text
  END;
$function$;

-- ---------------------------------------------------------------- 2. columnas
ALTER TABLE public.day_closing_lines
  ADD COLUMN IF NOT EXISTS commission_paid TEXT,
  ADD COLUMN IF NOT EXISTS salary_paid TEXT;

UPDATE public.day_closing_lines
SET commission_paid = public.day_closing_legacy_amount(commission_currency, commission_final),
    salary_paid = public.day_closing_legacy_amount(salary_currency, salary)
WHERE commission_paid IS NULL OR salary_paid IS NULL;

ALTER TABLE public.day_closing_lines
  ALTER COLUMN commission_paid SET NOT NULL,
  ALTER COLUMN salary_paid SET NOT NULL;

ALTER TABLE public.day_closing_lines DROP CONSTRAINT IF EXISTS day_closing_lines_commission_paid_amounts;
ALTER TABLE public.day_closing_lines ADD CONSTRAINT day_closing_lines_commission_paid_amounts
  CHECK (public.is_currency_amounts(commission_paid));
ALTER TABLE public.day_closing_lines DROP CONSTRAINT IF EXISTS day_closing_lines_salary_paid_amounts;
ALTER TABLE public.day_closing_lines ADD CONSTRAINT day_closing_lines_salary_paid_amounts
  CHECK (public.is_currency_amounts(salary_paid));

-- Las constraints de las columnas viejas se van con ellas.
ALTER TABLE public.day_closing_lines
  DROP COLUMN IF EXISTS commission_final,
  DROP COLUMN IF EXISTS commission_currency,
  DROP COLUMN IF EXISTS salary,
  DROP COLUMN IF EXISTS salary_currency;

-- ---------------------------------------------------------------- 3. sync_apply_record
-- Extraída con pg_get_functiondef de la versión vigente (00031) y cambiada solo en las dos
-- ramas de day_closing_lines.
CREATE OR REPLACE FUNCTION public.sync_apply_record(p_table text, p_record jsonb, p_business_id uuid, p_last_pulled_at bigint, p_allow_insert boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_id UUID;
  v_affected BIGINT;
BEGIN
  IF jsonb_typeof(p_record) <> 'object' OR p_record ->> 'id' IS NULL THEN
    RAISE EXCEPTION 'SYNC_INPUT: records must be objects with an id' USING ERRCODE = '22023';
  END IF;

  v_id := (p_record ->> 'id')::UUID;

  IF p_table = 'appointments' THEN
    PERFORM public.assert_appointment_slot_available(
      p_business_id,
      (p_record ->> 'worker_id')::UUID,
      p_record ->> 'date',
      p_record ->> 'start_time',
      p_record ->> 'end_time',
      COALESCE(p_record ->> 'status', 'created'),
      v_id
    );
  END IF;

  -- Un cierre vivo por fecha (D6, 00030).
  IF p_table = 'day_closings' THEN
    PERFORM public.assert_day_closing_available(
      p_business_id,
      v_id,
      p_record ->> 'closing_date',
      (p_record ->> 'is_deleted')::BOOLEAN
    );
  END IF;

  IF p_allow_insert THEN
    CASE p_table
      WHEN 'services' THEN
        INSERT INTO public.services (
          id, business_id, name, duration_minutes, default_price_amount,
          default_price_currency, is_active, reapplication_days, is_deleted
        )
        SELECT source.id, p_business_id, source.name, source.duration_minutes,
          source.default_price_amount, COALESCE(source.default_price_currency, 'ARS'),
          COALESCE(source.is_active, TRUE), source.reapplication_days,
          COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, duration_minutes INTEGER, default_price_amount INTEGER,
          default_price_currency TEXT, is_active BOOLEAN, reapplication_days INTEGER,
          is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name, duration_minutes = EXCLUDED.duration_minutes,
          default_price_amount = EXCLUDED.default_price_amount,
          default_price_currency = EXCLUDED.default_price_currency,
          is_active = EXCLUDED.is_active, reapplication_days = EXCLUDED.reapplication_days,
          is_deleted = EXCLUDED.is_deleted
        WHERE services.business_id = p_business_id AND services.sync_version <= p_last_pulled_at;

      WHEN 'workers' THEN
        INSERT INTO public.workers (
          id, business_id, name, commission_type, commission_value,
          commission_currency, phone, service_ids, daily_salary, salary_currency,
          is_active, is_deleted
        )
        SELECT source.id, p_business_id, source.name, source.commission_type,
          source.commission_value, source.commission_currency, source.phone,
          NULLIF(source.service_ids, ''), source.daily_salary,
          NULLIF(source.salary_currency, ''),
          COALESCE(source.is_active, TRUE), COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, commission_type TEXT, commission_value INTEGER,
          commission_currency TEXT, phone TEXT, service_ids TEXT, daily_salary INTEGER,
          salary_currency TEXT, is_active BOOLEAN, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name, commission_type = EXCLUDED.commission_type,
          commission_value = EXCLUDED.commission_value,
          commission_currency = EXCLUDED.commission_currency, phone = EXCLUDED.phone,
          service_ids = EXCLUDED.service_ids, daily_salary = EXCLUDED.daily_salary,
          salary_currency = EXCLUDED.salary_currency,
          is_active = EXCLUDED.is_active, is_deleted = EXCLUDED.is_deleted
        WHERE workers.business_id = p_business_id AND workers.sync_version <= p_last_pulled_at;

      WHEN 'clients' THEN
        INSERT INTO public.clients (id, business_id, name, phone, notes, last_visit, is_deleted)
        SELECT source.id, p_business_id, source.name, source.phone, source.notes, source.last_visit,
          COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, phone TEXT, notes TEXT, last_visit TEXT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name, phone = EXCLUDED.phone, notes = EXCLUDED.notes,
          last_visit = EXCLUDED.last_visit, is_deleted = EXCLUDED.is_deleted
        WHERE clients.business_id = p_business_id AND clients.sync_version <= p_last_pulled_at;

      WHEN 'appointments' THEN
        INSERT INTO public.appointments (
          id, business_id, date, start_time, end_time, status, service_id,
          worker_id, client_id, notes, is_deleted
        )
        SELECT source.id, p_business_id, source.date, source.start_time, source.end_time,
          COALESCE(source.status, 'created'), source.service_id, source.worker_id,
          source.client_id, source.notes, COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, date TEXT, start_time TEXT, end_time TEXT, status TEXT,
          service_id UUID, worker_id UUID, client_id UUID, notes TEXT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          date = EXCLUDED.date, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
          status = EXCLUDED.status, service_id = EXCLUDED.service_id,
          worker_id = EXCLUDED.worker_id, client_id = EXCLUDED.client_id,
          notes = EXCLUDED.notes, is_deleted = EXCLUDED.is_deleted
        WHERE appointments.business_id = p_business_id AND appointments.sync_version <= p_last_pulled_at;

      WHEN 'appointment_services' THEN
        INSERT INTO public.appointment_services (
          id, business_id, appointment_id, service_id, duration_minutes,
          price_amount, price_currency, is_deleted
        )
        SELECT source.id, p_business_id, source.appointment_id, source.service_id,
          source.duration_minutes, source.price_amount, source.price_currency,
          COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, service_id UUID, duration_minutes INTEGER,
          price_amount INTEGER, price_currency TEXT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          appointment_id = EXCLUDED.appointment_id, service_id = EXCLUDED.service_id,
          duration_minutes = EXCLUDED.duration_minutes, price_amount = EXCLUDED.price_amount,
          price_currency = EXCLUDED.price_currency, is_deleted = EXCLUDED.is_deleted
        WHERE appointment_services.business_id = p_business_id
          AND appointment_services.sync_version <= p_last_pulled_at;

      WHEN 'payments' THEN
        INSERT INTO public.payments (
          id, business_id, appointment_id, amount, currency, method,
          exchange_rate, exchange_base_currency, paid_at, is_deleted
        )
        SELECT source.id, p_business_id, source.appointment_id, source.amount,
          source.currency, source.method, source.exchange_rate,
          source.exchange_base_currency, source.paid_at, COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, amount INTEGER, currency TEXT, method TEXT,
          exchange_rate NUMERIC, exchange_base_currency TEXT, paid_at BIGINT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          appointment_id = EXCLUDED.appointment_id, amount = EXCLUDED.amount,
          currency = EXCLUDED.currency, method = EXCLUDED.method,
          exchange_rate = EXCLUDED.exchange_rate,
          exchange_base_currency = EXCLUDED.exchange_base_currency,
          paid_at = EXCLUDED.paid_at, is_deleted = EXCLUDED.is_deleted
        WHERE payments.business_id = p_business_id AND payments.sync_version <= p_last_pulled_at;

      WHEN 'worker_service_commissions' THEN
        INSERT INTO public.worker_service_commissions (
          id, business_id, worker_id, service_id, commission_type,
          commission_value, commission_currency, is_deleted
        )
        SELECT source.id, p_business_id, source.worker_id, source.service_id,
          source.commission_type, source.commission_value, source.commission_currency,
          COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, worker_id UUID, service_id UUID, commission_type TEXT,
          commission_value INTEGER, commission_currency TEXT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          worker_id = EXCLUDED.worker_id, service_id = EXCLUDED.service_id,
          commission_type = EXCLUDED.commission_type,
          commission_value = EXCLUDED.commission_value,
          commission_currency = EXCLUDED.commission_currency, is_deleted = EXCLUDED.is_deleted
        WHERE worker_service_commissions.business_id = p_business_id AND worker_service_commissions.sync_version <= p_last_pulled_at;

      WHEN 'day_closings' THEN
        INSERT INTO public.day_closings (
          id, business_id, closing_date, base_currency, exchange_rates, collected,
          collected_by_method, closed_by, closed_at, is_deleted
        )
        SELECT source.id, p_business_id, source.closing_date, source.base_currency,
          source.exchange_rates, source.collected, source.collected_by_method,
          source.closed_by, source.closed_at, COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, closing_date TEXT, base_currency TEXT, exchange_rates TEXT,
          collected TEXT, collected_by_method TEXT, closed_by UUID, closed_at BIGINT,
          is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          closing_date = EXCLUDED.closing_date, base_currency = EXCLUDED.base_currency,
          exchange_rates = EXCLUDED.exchange_rates, collected = EXCLUDED.collected,
          collected_by_method = EXCLUDED.collected_by_method,
          closed_by = EXCLUDED.closed_by, closed_at = EXCLUDED.closed_at,
          is_deleted = EXCLUDED.is_deleted
        WHERE day_closings.business_id = p_business_id AND day_closings.sync_version <= p_last_pulled_at;

      WHEN 'day_closing_lines' THEN
        -- closing_id y worker_id no cambian después del alta: el pull del trabajador depende
        -- de que una línea siga siendo suya.
        -- commission_paid y salary_paid (00032) son CurrencyAmounts. Un cliente anterior a v9
        -- todavía manda monto + moneda: se convierten con day_closing_legacy_amount.
        INSERT INTO public.day_closing_lines (
          id, business_id, closing_id, worker_id, worked, appointments_done, collected,
          commission_calculated, commission_paid, salary_paid, note, is_deleted
        )
        SELECT source.id, p_business_id, source.closing_id, source.worker_id,
          COALESCE(source.worked, TRUE), COALESCE(source.appointments_done, 0),
          source.collected, source.commission_calculated,
          COALESCE(source.commission_paid, public.day_closing_legacy_amount(source.commission_currency, source.commission_final)),
          COALESCE(source.salary_paid, public.day_closing_legacy_amount(source.salary_currency, source.salary)),
          NULLIF(source.note, ''), COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, closing_id UUID, worker_id UUID, worked BOOLEAN, appointments_done INTEGER,
          collected TEXT, commission_calculated TEXT, commission_paid TEXT, salary_paid TEXT,
          commission_final INTEGER, commission_currency TEXT, salary INTEGER,
          salary_currency TEXT, note TEXT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          worked = EXCLUDED.worked, appointments_done = EXCLUDED.appointments_done,
          collected = EXCLUDED.collected,
          commission_calculated = EXCLUDED.commission_calculated,
          commission_paid = EXCLUDED.commission_paid, salary_paid = EXCLUDED.salary_paid,
          note = EXCLUDED.note,
          is_deleted = EXCLUDED.is_deleted
        WHERE day_closing_lines.business_id = p_business_id
          AND day_closing_lines.closing_id = EXCLUDED.closing_id
          AND day_closing_lines.worker_id = EXCLUDED.worker_id
          AND day_closing_lines.sync_version <= p_last_pulled_at;

      ELSE
        RAISE EXCEPTION 'SYNC_INPUT: unsupported writable table %', p_table USING ERRCODE = '22023';
    END CASE;
  ELSE
    CASE p_table
      WHEN 'services' THEN
        UPDATE public.services AS target SET
          name = source.name, duration_minutes = source.duration_minutes,
          default_price_amount = source.default_price_amount,
          default_price_currency = COALESCE(source.default_price_currency, target.default_price_currency),
          is_active = COALESCE(source.is_active, target.is_active),
          reapplication_days = source.reapplication_days,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, duration_minutes INTEGER, default_price_amount INTEGER,
          default_price_currency TEXT, is_active BOOLEAN, reapplication_days INTEGER,
          is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'workers' THEN
        UPDATE public.workers AS target SET
          name = source.name, commission_type = source.commission_type,
          commission_value = source.commission_value,
          commission_currency = source.commission_currency, phone = source.phone,
          service_ids = NULLIF(source.service_ids, ''),
          daily_salary = source.daily_salary,
          salary_currency = NULLIF(source.salary_currency, ''),
          is_active = COALESCE(source.is_active, target.is_active),
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, commission_type TEXT, commission_value INTEGER,
          commission_currency TEXT, phone TEXT, service_ids TEXT, daily_salary INTEGER,
          salary_currency TEXT, is_active BOOLEAN, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'clients' THEN
        UPDATE public.clients AS target SET
          name = source.name, phone = source.phone, notes = source.notes,
          last_visit = source.last_visit,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, phone TEXT, notes TEXT, last_visit TEXT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'appointments' THEN
        UPDATE public.appointments AS target SET
          date = source.date, start_time = source.start_time, end_time = source.end_time,
          status = COALESCE(source.status, target.status), service_id = source.service_id,
          worker_id = source.worker_id, client_id = source.client_id,
          notes = source.notes,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, date TEXT, start_time TEXT, end_time TEXT, status TEXT,
          service_id UUID, worker_id UUID, client_id UUID, notes TEXT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'appointment_services' THEN
        UPDATE public.appointment_services AS target SET
          appointment_id = source.appointment_id, service_id = source.service_id,
          duration_minutes = source.duration_minutes, price_amount = source.price_amount,
          price_currency = source.price_currency,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, service_id UUID, duration_minutes INTEGER,
          price_amount INTEGER, price_currency TEXT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'payments' THEN
        UPDATE public.payments AS target SET
          appointment_id = source.appointment_id, amount = source.amount,
          currency = source.currency, method = source.method,
          exchange_rate = source.exchange_rate,
          exchange_base_currency = source.exchange_base_currency,
          paid_at = source.paid_at,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, amount INTEGER, currency TEXT, method TEXT,
          exchange_rate NUMERIC, exchange_base_currency TEXT, paid_at BIGINT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'worker_service_commissions' THEN
        UPDATE public.worker_service_commissions AS target SET
          worker_id = source.worker_id, service_id = source.service_id,
          commission_type = source.commission_type,
          commission_value = source.commission_value,
          commission_currency = source.commission_currency,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, worker_id UUID, service_id UUID, commission_type TEXT,
          commission_value INTEGER, commission_currency TEXT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'day_closings' THEN
        UPDATE public.day_closings AS target SET
          closing_date = source.closing_date, base_currency = source.base_currency,
          exchange_rates = source.exchange_rates, collected = source.collected,
          collected_by_method = source.collected_by_method,
          closed_by = source.closed_by, closed_at = source.closed_at,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, closing_date TEXT, base_currency TEXT, exchange_rates TEXT,
          collected TEXT, collected_by_method TEXT, closed_by UUID, closed_at BIGINT,
          is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'day_closing_lines' THEN
        UPDATE public.day_closing_lines AS target SET
          worked = COALESCE(source.worked, target.worked),
          appointments_done = COALESCE(source.appointments_done, target.appointments_done),
          collected = source.collected, commission_calculated = source.commission_calculated,
          commission_paid = COALESCE(source.commission_paid, public.day_closing_legacy_amount(source.commission_currency, source.commission_final)),
          salary_paid = COALESCE(source.salary_paid, public.day_closing_legacy_amount(source.salary_currency, source.salary)),
          note = NULLIF(source.note, ''),
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, closing_id UUID, worker_id UUID, worked BOOLEAN, appointments_done INTEGER,
          collected TEXT, commission_calculated TEXT, commission_paid TEXT, salary_paid TEXT,
          commission_final INTEGER, commission_currency TEXT, salary INTEGER,
          salary_currency TEXT, note TEXT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.closing_id = source.closing_id AND target.worker_id = source.worker_id
          AND target.sync_version <= p_last_pulled_at;

      ELSE
        RAISE EXCEPTION 'SYNC_INPUT: unsupported writable table %', p_table USING ERRCODE = '22023';
    END CASE;
  END IF;

  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected = 0 THEN
    PERFORM public.sync_raise_write_failure(p_table, v_id, p_business_id, p_last_pulled_at);
  END IF;
END;
$function$;

-- ---------------------------------------------------------------- 4. sync_pull
-- Extraída de la versión vigente (00031): acepta v9 y no manda las tablas del cierre a < 9.
CREATE OR REPLACE FUNCTION public.sync_pull(p_last_pulled_at bigint DEFAULT NULL::bigint, p_schema_version integer DEFAULT 1, p_migration jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_business_id UUID;
  v_role TEXT;
  v_worker_id UUID;
  v_last_pulled_at BIGINT := COALESCE(p_last_pulled_at, 0);
  v_timestamp BIGINT;
  v_changes JSONB;
  v_as JSONB;  -- appointment_services
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authentication is required' USING ERRCODE = '28000';
  END IF;

  -- Versiones de schema local admitidas: 1 (inicial), 2 (00010), 3 (00013), 4 (00016),
  -- 5 (00028, business_config.exchange_rates), 6 (00029, workers.service_ids) y
  -- 7 (00030, cierre del día) y 8 (00031, fecha del cierre en cada línea).
  IF p_schema_version NOT IN (1, 2, 3, 4, 5, 6, 7, 8, 9) THEN
    RAISE EXCEPTION 'SYNC_INPUT: unsupported local schema version' USING ERRCODE = '22023';
  END IF;

  IF v_last_pulled_at < 0 THEN
    RAISE EXCEPTION 'SYNC_INPUT: lastPulledAt must be non-negative' USING ERRCODE = '22023';
  END IF;

  SELECT business_id, role, worker_id INTO v_business_id, v_role, v_worker_id
  FROM public.user_profiles WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authenticated user has no profile' USING ERRCODE = '28000';
  END IF;

  PERFORM pg_advisory_xact_lock(845766531);
  SELECT CASE WHEN is_called THEN last_value ELSE 0 END INTO v_timestamp
  FROM public.sync_version_sequence;

  IF p_last_pulled_at IS NULL THEN
    v_as := jsonb_build_object(
      'created', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sync_version) FROM public.appointment_services AS x WHERE x.business_id = v_business_id AND x.is_deleted = FALSE AND (v_role = 'owner' OR EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = x.appointment_id AND a.worker_id = v_worker_id))), '[]'::JSONB),
      'updated', '[]'::JSONB,
      'deleted', '[]'::JSONB
    );
    v_changes := jsonb_build_object(
      'business_config', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(b) ELSE to_jsonb(b) - 'exchange_rates' END ORDER BY b.sync_version) FROM public.business_config AS b WHERE b.id = v_business_id), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'user_profiles', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(profile) ORDER BY profile.sync_version) FROM public.user_profiles AS profile WHERE profile.business_id = v_business_id AND (v_role = 'owner' OR profile.id = auth.uid())), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'services', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.sync_version) FROM public.services AS s WHERE s.business_id = v_business_id AND s.is_deleted = FALSE), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'workers', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.sync_version) FROM public.workers AS w WHERE w.business_id = v_business_id AND w.is_deleted = FALSE AND (v_role = 'owner' OR w.id = v_worker_id)), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'clients', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(c) ELSE (to_jsonb(c) - 'phone' - 'notes') END ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND c.is_deleted = FALSE AND (v_role = 'owner' OR EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.worker_id = v_worker_id AND a.is_deleted = FALSE))), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'appointments', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(ap) ORDER BY ap.sync_version) FROM public.appointments AS ap WHERE ap.business_id = v_business_id AND ap.is_deleted = FALSE AND (v_role = 'owner' OR ap.worker_id = v_worker_id)), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'appointment_services', v_as,
      'payments', jsonb_build_object('created', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.sync_version) FROM public.payments AS p WHERE p.business_id = v_business_id AND p.is_deleted = FALSE), '[]'::JSONB) ELSE '[]'::JSONB END, 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'worker_service_commissions', jsonb_build_object('created', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(wsc) ORDER BY wsc.sync_version) FROM public.worker_service_commissions AS wsc WHERE wsc.business_id = v_business_id AND wsc.is_deleted = FALSE), '[]'::JSONB) ELSE '[]'::JSONB END, 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      -- Cierre del día (00030): el resumen solo al dueño; el trabajador recibe solo sus líneas,
      -- sin lo cobrado (D7).
      'day_closings', jsonb_build_object('created', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(dc) ORDER BY dc.sync_version) FROM public.day_closings AS dc WHERE dc.business_id = v_business_id AND dc.is_deleted = FALSE), '[]'::JSONB) ELSE '[]'::JSONB END, 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'day_closing_lines', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(l) ELSE to_jsonb(l) - 'collected' END ORDER BY l.sync_version) FROM public.day_closing_lines AS l WHERE l.business_id = v_business_id AND l.is_deleted = FALSE AND (v_role = 'owner' OR l.worker_id = v_worker_id)), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB)
    );
  ELSE
    v_as := jsonb_build_object(
      'created', '[]'::JSONB,
      'updated', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sync_version) FROM public.appointment_services AS x WHERE x.business_id = v_business_id AND x.is_deleted = FALSE AND (
        (v_role = 'owner' AND x.sync_version > v_last_pulled_at AND x.sync_version <= v_timestamp)
        OR (v_role <> 'owner' AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = x.appointment_id AND a.worker_id = v_worker_id AND a.is_deleted = FALSE AND (x.sync_version > v_last_pulled_at AND x.sync_version <= v_timestamp OR a.sync_version > v_last_pulled_at AND a.sync_version <= v_timestamp)))
      )), '[]'::JSONB),
      'deleted', COALESCE((SELECT jsonb_agg(x.id ORDER BY x.sync_version) FROM public.appointment_services AS x WHERE x.business_id = v_business_id AND (
        (x.is_deleted = TRUE AND x.sync_version > v_last_pulled_at AND x.sync_version <= v_timestamp AND (v_role = 'owner' OR EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = x.appointment_id AND a.worker_id = v_worker_id)))
        OR (v_role <> 'owner' AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = x.appointment_id AND a.sync_version > v_last_pulled_at AND a.sync_version <= v_timestamp AND (a.is_deleted = TRUE OR a.worker_id IS DISTINCT FROM v_worker_id)))
      )), '[]'::JSONB)
    );
    v_changes := jsonb_build_object(
      'business_config', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(b) ELSE to_jsonb(b) - 'exchange_rates' END ORDER BY b.sync_version) FROM public.business_config AS b WHERE b.id = v_business_id AND b.sync_version > v_last_pulled_at AND b.sync_version <= v_timestamp), '[]'::JSONB), 'deleted', '[]'::JSONB),
      'user_profiles', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(to_jsonb(profile) ORDER BY profile.sync_version) FROM public.user_profiles AS profile WHERE profile.business_id = v_business_id AND profile.sync_version > v_last_pulled_at AND profile.sync_version <= v_timestamp AND (v_role = 'owner' OR profile.id = auth.uid())), '[]'::JSONB), 'deleted', '[]'::JSONB),
      'services', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.sync_version) FROM public.services AS s WHERE s.business_id = v_business_id AND s.is_deleted = FALSE AND s.sync_version > v_last_pulled_at AND s.sync_version <= v_timestamp), '[]'::JSONB), 'deleted', COALESCE((SELECT jsonb_agg(s.id ORDER BY s.sync_version) FROM public.services AS s WHERE s.business_id = v_business_id AND s.is_deleted = TRUE AND s.sync_version > v_last_pulled_at AND s.sync_version <= v_timestamp), '[]'::JSONB)),
      'workers', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.sync_version) FROM public.workers AS w WHERE w.business_id = v_business_id AND w.is_deleted = FALSE AND w.sync_version > v_last_pulled_at AND w.sync_version <= v_timestamp AND (v_role = 'owner' OR w.id = v_worker_id)), '[]'::JSONB), 'deleted', COALESCE((SELECT jsonb_agg(w.id ORDER BY w.sync_version) FROM public.workers AS w WHERE w.business_id = v_business_id AND w.is_deleted = TRUE AND w.sync_version > v_last_pulled_at AND w.sync_version <= v_timestamp AND (v_role = 'owner' OR w.id = v_worker_id)), '[]'::JSONB)),
      -- Owner: incremental. Worker: lista completa de sus clientes (sin phone/notes) en cada pull.
      'clients', CASE WHEN v_role = 'owner'
        THEN jsonb_build_object(
          'created', '[]'::JSONB,
          'updated', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND c.is_deleted = FALSE AND c.sync_version > v_last_pulled_at AND c.sync_version <= v_timestamp), '[]'::JSONB),
          'deleted', COALESCE((SELECT jsonb_agg(c.id ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND c.is_deleted = TRUE AND c.sync_version > v_last_pulled_at AND c.sync_version <= v_timestamp), '[]'::JSONB))
        ELSE jsonb_build_object(
          'created', '[]'::JSONB,
          'updated', COALESCE((SELECT jsonb_agg((to_jsonb(c) - 'phone' - 'notes') ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND c.is_deleted = FALSE AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.worker_id = v_worker_id AND a.is_deleted = FALSE)), '[]'::JSONB),
          'deleted', COALESCE((SELECT jsonb_agg(c.id ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND (
            (c.is_deleted = TRUE AND c.sync_version > v_last_pulled_at AND c.sync_version <= v_timestamp)
            OR (EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.sync_version > v_last_pulled_at AND a.sync_version <= v_timestamp AND (a.is_deleted = TRUE OR a.worker_id IS DISTINCT FROM v_worker_id))
                AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.worker_id = v_worker_id AND a.is_deleted = FALSE))
          )), '[]'::JSONB))
        END,
      'appointments', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(to_jsonb(ap) ORDER BY ap.sync_version) FROM public.appointments AS ap WHERE ap.business_id = v_business_id AND ap.is_deleted = FALSE AND ap.sync_version > v_last_pulled_at AND ap.sync_version <= v_timestamp AND (v_role = 'owner' OR ap.worker_id = v_worker_id)), '[]'::JSONB), 'deleted', COALESCE((SELECT jsonb_agg(ap.id ORDER BY ap.sync_version) FROM public.appointments AS ap WHERE ap.business_id = v_business_id AND (
        (v_role = 'owner' AND ap.is_deleted = TRUE AND ap.sync_version > v_last_pulled_at AND ap.sync_version <= v_timestamp)
        OR (v_role <> 'owner' AND ap.sync_version > v_last_pulled_at AND ap.sync_version <= v_timestamp AND (ap.is_deleted = TRUE OR ap.worker_id IS DISTINCT FROM v_worker_id))
      )), '[]'::JSONB)),
      'appointment_services', v_as,
      'payments', jsonb_build_object('created', '[]'::JSONB, 'updated', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.sync_version) FROM public.payments AS p WHERE p.business_id = v_business_id AND p.is_deleted = FALSE AND p.sync_version > v_last_pulled_at AND p.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END, 'deleted', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(p.id ORDER BY p.sync_version) FROM public.payments AS p WHERE p.business_id = v_business_id AND p.is_deleted = TRUE AND p.sync_version > v_last_pulled_at AND p.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END),
      'worker_service_commissions', jsonb_build_object('created', '[]'::JSONB, 'updated', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(wsc) ORDER BY wsc.sync_version) FROM public.worker_service_commissions AS wsc WHERE wsc.business_id = v_business_id AND wsc.is_deleted = FALSE AND wsc.sync_version > v_last_pulled_at AND wsc.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END, 'deleted', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(wsc.id ORDER BY wsc.sync_version) FROM public.worker_service_commissions AS wsc WHERE wsc.business_id = v_business_id AND wsc.is_deleted = TRUE AND wsc.sync_version > v_last_pulled_at AND wsc.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END),
      'day_closings', jsonb_build_object('created', '[]'::JSONB, 'updated', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(dc) ORDER BY dc.sync_version) FROM public.day_closings AS dc WHERE dc.business_id = v_business_id AND dc.is_deleted = FALSE AND dc.sync_version > v_last_pulled_at AND dc.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END, 'deleted', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(dc.id ORDER BY dc.sync_version) FROM public.day_closings AS dc WHERE dc.business_id = v_business_id AND dc.is_deleted = TRUE AND dc.sync_version > v_last_pulled_at AND dc.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END),
      'day_closing_lines', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(l) ELSE to_jsonb(l) - 'collected' END ORDER BY l.sync_version) FROM public.day_closing_lines AS l WHERE l.business_id = v_business_id AND l.is_deleted = FALSE AND l.sync_version > v_last_pulled_at AND l.sync_version <= v_timestamp AND (v_role = 'owner' OR l.worker_id = v_worker_id)), '[]'::JSONB), 'deleted', COALESCE((SELECT jsonb_agg(l.id ORDER BY l.sync_version) FROM public.day_closing_lines AS l WHERE l.business_id = v_business_id AND l.is_deleted = TRUE AND l.sync_version > v_last_pulled_at AND l.sync_version <= v_timestamp AND (v_role = 'owner' OR l.worker_id = v_worker_id)), '[]'::JSONB))
    );
  END IF;

  -- Un cliente anterior a v7 rechaza colecciones que no conoce (parseChanges de la app), y uno
  -- anterior a v9 espera la comisión y el salario en monto + moneda (00032): las tablas del
  -- cierre del día solo van a clientes con el schema v9 o posterior.
  IF p_schema_version < 9 THEN
    v_changes := v_changes - 'day_closings' - 'day_closing_lines';
  END IF;

  RETURN jsonb_build_object('changes', v_changes, 'timestamp', v_timestamp);
END;
$function$;
