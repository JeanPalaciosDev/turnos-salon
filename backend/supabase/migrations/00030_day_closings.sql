-- 00030: cierre del día (spec .kiro/specs/cierre-del-dia, fase 1, tareas 1.1–1.3).
--
-- Agrega:
--   1. workers.daily_salary / salary_currency: salario de referencia por día (R1).
--   2. day_closings: un cierre por negocio y fecha; que exista significa "día cerrado" (D1).
--      Congela lo cobrado y las tasas de cambio del día (D3).
--   3. day_closing_lines: una línea por trabajador, con comisión calculada y final (D2),
--      salario y nota.
--
-- Permisos: el dueño lee y escribe todo. El trabajador solo LEE sus propias líneas, sin la
-- columna `collected` (D7), y nunca recibe day_closings. Lo garantizan la RLS y sync_pull.
--
-- Doble cierre offline (D6): un cierre con otro id para la misma fecha se rechaza con
-- SYNC_CONFLICT antes de escribir (assert_day_closing_available); el índice único parcial es
-- la red de seguridad.
--
-- Las funciones de sync se recrean con extract-and-inject desde la definición vigente
-- (00029). Gate del schema local ampliado a v7. No se edita ninguna migración aplicada.
-- Montos enteros en unidad mínima. Los JSON se guardan como TEXT (igual que
-- business_config.exchange_rates y workers.service_ids) porque WatermelonDB los maneja como
-- strings.

-- ============================================================
-- 1. Salario de referencia en workers
-- ============================================================
ALTER TABLE public.workers
  ADD COLUMN IF NOT EXISTS daily_salary INTEGER
    CONSTRAINT workers_daily_salary_non_negative CHECK (daily_salary IS NULL OR daily_salary >= 0),
  ADD COLUMN IF NOT EXISTS salary_currency TEXT
    CONSTRAINT workers_salary_currency_iso CHECK (salary_currency IS NULL OR salary_currency ~ '^[A-Z]{3}$');

-- ============================================================
-- 2. Tablas
-- ============================================================
CREATE TABLE IF NOT EXISTS public.day_closings (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES public.business_config(id),
  closing_date TEXT NOT NULL CONSTRAINT day_closings_date_format CHECK (closing_date ~ '^\d{4}-\d{2}-\d{2}$'),
  base_currency TEXT NOT NULL CONSTRAINT day_closings_base_currency_iso CHECK (base_currency ~ '^[A-Z]{3}$'),
  -- Copia de business_config.exchange_rates al cerrar: {"base":"CUP","rates":{"USD":970000000}}.
  exchange_rates TEXT NOT NULL CONSTRAINT day_closings_rates_object CHECK (jsonb_typeof(exchange_rates::jsonb) = 'object'),
  -- CurrencyAmounts del día: {"CUP":200,"USD":10}.
  collected TEXT NOT NULL CONSTRAINT day_closings_collected_object CHECK (jsonb_typeof(collected::jsonb) = 'object'),
  -- Por método de pago: {"cash":{"CUP":200},"transfer":{"USD":10}}.
  collected_by_method TEXT NOT NULL CONSTRAINT day_closings_by_method_object CHECK (jsonb_typeof(collected_by_method::jsonb) = 'object'),
  closed_by UUID NOT NULL REFERENCES public.user_profiles(id),
  closed_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  sync_version BIGINT NOT NULL DEFAULT nextval('public.sync_version_sequence'),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

-- Un solo cierre vivo por negocio y fecha (D6).
CREATE UNIQUE INDEX IF NOT EXISTS idx_day_closings_business_date
  ON public.day_closings(business_id, closing_date) WHERE is_deleted = FALSE;

CREATE TABLE IF NOT EXISTS public.day_closing_lines (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES public.business_config(id),
  closing_id UUID NOT NULL REFERENCES public.day_closings(id),
  worker_id UUID NOT NULL REFERENCES public.workers(id),
  worked BOOLEAN NOT NULL DEFAULT TRUE,
  appointments_done INTEGER NOT NULL DEFAULT 0 CONSTRAINT day_closing_lines_appointments_non_negative CHECK (appointments_done >= 0),
  -- Cobrado en los turnos del trabajador. sync_pull se lo quita al trabajador (D7).
  collected TEXT NOT NULL CONSTRAINT day_closing_lines_collected_object CHECK (jsonb_typeof(collected::jsonb) = 'object'),
  commission_calculated TEXT NOT NULL CONSTRAINT day_closing_lines_calculated_object CHECK (jsonb_typeof(commission_calculated::jsonb) = 'object'),
  commission_final INTEGER NOT NULL CONSTRAINT day_closing_lines_commission_non_negative CHECK (commission_final >= 0),
  commission_currency TEXT NOT NULL CONSTRAINT day_closing_lines_commission_currency_iso CHECK (commission_currency ~ '^[A-Z]{3}$'),
  salary INTEGER NOT NULL CONSTRAINT day_closing_lines_salary_non_negative CHECK (salary >= 0),
  salary_currency TEXT NOT NULL CONSTRAINT day_closing_lines_salary_currency_iso CHECK (salary_currency ~ '^[A-Z]{3}$'),
  note TEXT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  sync_version BIGINT NOT NULL DEFAULT nextval('public.sync_version_sequence'),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

-- Una línea viva por trabajador y cierre.
CREATE UNIQUE INDEX IF NOT EXISTS idx_day_closing_lines_closing_worker
  ON public.day_closing_lines(closing_id, worker_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_day_closing_lines_worker
  ON public.day_closing_lines(worker_id) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS set_day_closings_sync_metadata ON public.day_closings;
CREATE TRIGGER set_day_closings_sync_metadata
  BEFORE INSERT OR UPDATE ON public.day_closings
  FOR EACH ROW EXECUTE FUNCTION public.set_sync_metadata();

DROP TRIGGER IF EXISTS set_day_closing_lines_sync_metadata ON public.day_closing_lines;
CREATE TRIGGER set_day_closing_lines_sync_metadata
  BEFORE INSERT OR UPDATE ON public.day_closing_lines
  FOR EACH ROW EXECUTE FUNCTION public.set_sync_metadata();

-- ============================================================
-- 3. RLS
-- ============================================================
ALTER TABLE public.day_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_closing_lines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner can manage day_closings" ON public.day_closings;
CREATE POLICY "Owner can manage day_closings"
  ON public.day_closings
  FOR ALL
  TO authenticated
  USING (business_id = public.get_user_business_id() AND public.get_user_role() = 'owner')
  WITH CHECK (business_id = public.get_user_business_id() AND public.get_user_role() = 'owner');

DROP POLICY IF EXISTS "Owner can manage day_closing_lines" ON public.day_closing_lines;
CREATE POLICY "Owner can manage day_closing_lines"
  ON public.day_closing_lines
  FOR ALL
  TO authenticated
  USING (business_id = public.get_user_business_id() AND public.get_user_role() = 'owner')
  WITH CHECK (business_id = public.get_user_business_id() AND public.get_user_role() = 'owner');

-- Como el resto de las tablas, authenticated no tiene GRANT directo sobre estas: todo pasa por
-- las RPC del sync (SECURITY DEFINER), que filtran por rol. La RLS es la segunda barrera si
-- algún día se concede acceso directo: el trabajador solo leería sus líneas y nunca escribiría.
DROP POLICY IF EXISTS "Worker can view own day_closing_lines" ON public.day_closing_lines;
CREATE POLICY "Worker can view own day_closing_lines"
  ON public.day_closing_lines
  FOR SELECT
  TO authenticated
  USING (
    business_id = public.get_user_business_id()
    AND public.get_user_role() = 'worker'
    AND worker_id = public.get_user_worker_id()
  );

-- ============================================================
-- 4. Relaciones dentro del negocio
-- ============================================================
CREATE OR REPLACE FUNCTION public.validate_day_closing_relationships()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Una rama por tabla, con IF anidados: PL/pgSQL no cortocircuita y NEW.<columna> de otra
  -- tabla revienta en runtime (lección de 00015).
  IF TG_TABLE_NAME = 'day_closings' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = NEW.closed_by AND business_id = NEW.business_id AND role = 'owner'
    ) THEN
      RAISE EXCEPTION 'closed_by must be an owner of the closing business';
    END IF;

  ELSIF TG_TABLE_NAME = 'day_closing_lines' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.day_closings
      WHERE id = NEW.closing_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'closing_id must belong to the line business';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.workers
      WHERE id = NEW.worker_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'worker_id must belong to the line business';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS validate_day_closing_business_relationships ON public.day_closings;
CREATE TRIGGER validate_day_closing_business_relationships
  BEFORE INSERT OR UPDATE ON public.day_closings
  FOR EACH ROW EXECUTE FUNCTION public.validate_day_closing_relationships();

DROP TRIGGER IF EXISTS validate_day_closing_line_business_relationships ON public.day_closing_lines;
CREATE TRIGGER validate_day_closing_line_business_relationships
  BEFORE INSERT OR UPDATE ON public.day_closing_lines
  FOR EACH ROW EXECUTE FUNCTION public.validate_day_closing_relationships();

-- ============================================================
-- 5. Un cierre vivo por fecha (D6)
-- ============================================================
CREATE OR REPLACE FUNCTION public.assert_day_closing_available(p_business_id uuid, p_id uuid, p_closing_date text, p_is_deleted boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF COALESCE(p_is_deleted, FALSE) THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.day_closings AS other
    WHERE other.business_id = p_business_id
      AND other.closing_date = p_closing_date
      AND other.is_deleted = FALSE
      AND other.id <> p_id
  ) THEN
    RAISE EXCEPTION 'SYNC_CONFLICT: day % is already closed on the server', p_closing_date
      USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.assert_day_closing_available(uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 6. Sync: listas de tablas (sync_raise_write_failure, sync_apply_soft_delete, sync_push)
-- ============================================================
CREATE OR REPLACE FUNCTION public.sync_raise_write_failure(p_table text, p_id uuid, p_business_id uuid, p_last_pulled_at bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_record_business_id UUID;
  v_record_sync_version BIGINT;
BEGIN
  IF NOT (p_table = ANY (ARRAY['business_config', 'services', 'workers', 'clients', 'appointments', 'appointment_services', 'payments', 'worker_service_commissions', 'day_closings', 'day_closing_lines']::TEXT[])) THEN
    RAISE EXCEPTION 'SYNC_INPUT: unsupported table %', p_table USING ERRCODE = '22023';
  END IF;

  EXECUTE format('SELECT business_id, sync_version FROM public.%I WHERE id = $1', p_table)
  INTO v_record_business_id, v_record_sync_version
  USING p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SYNC_NOT_FOUND: % record does not exist', p_table USING ERRCODE = 'P0001';
  END IF;

  IF p_table <> 'business_config' AND v_record_business_id IS DISTINCT FROM p_business_id THEN
    RAISE EXCEPTION 'SYNC_FORBIDDEN: record is outside the authenticated business' USING ERRCODE = '42501';
  END IF;

  IF v_record_sync_version > p_last_pulled_at THEN
    RAISE EXCEPTION 'SYNC_CONFLICT: record changed on the server' USING ERRCODE = 'P0001';
  END IF;

  RAISE EXCEPTION 'SYNC_WRITE_FAILED: record could not be applied' USING ERRCODE = 'P0001';
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_apply_soft_delete(p_table text, p_id uuid, p_business_id uuid, p_last_pulled_at bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_affected BIGINT;
  v_record_business_id UUID;
  v_record_sync_version BIGINT;
BEGIN
  IF NOT (p_table = ANY (ARRAY['services', 'workers', 'clients', 'appointments', 'appointment_services', 'payments', 'worker_service_commissions', 'day_closings', 'day_closing_lines']::TEXT[])) THEN
    RAISE EXCEPTION 'SYNC_INPUT: unsupported deletable table %', p_table USING ERRCODE = '22023';
  END IF;

  EXECUTE format(
    'UPDATE public.%I SET is_deleted = TRUE WHERE id = $1 AND business_id = $2 AND sync_version <= $3',
    p_table
  )
  USING p_id, p_business_id, p_last_pulled_at;

  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected > 0 THEN
    RETURN;
  END IF;

  EXECUTE format('SELECT business_id, sync_version FROM public.%I WHERE id = $1', p_table)
  INTO v_record_business_id, v_record_sync_version
  USING p_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_record_business_id IS DISTINCT FROM p_business_id THEN
    RAISE EXCEPTION 'SYNC_FORBIDDEN: record is outside the authenticated business' USING ERRCODE = '42501';
  END IF;

  IF v_record_sync_version > p_last_pulled_at THEN
    RAISE EXCEPTION 'SYNC_CONFLICT: record changed on the server' USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_push(p_changes jsonb, p_last_pulled_at bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_business_id UUID;
  v_role TEXT;
  v_last_pulled_at BIGINT := COALESCE(p_last_pulled_at, 0);
  v_table TEXT;
  v_bucket TEXT;
  v_entries JSONB;
  v_record JSONB;
  v_mutable_tables CONSTANT TEXT[] := ARRAY['services', 'workers', 'clients', 'appointments', 'appointment_services', 'payments', 'worker_service_commissions', 'day_closings', 'day_closing_lines'];
  v_all_tables CONSTANT TEXT[] := ARRAY['business_config', 'user_profiles', 'services', 'workers', 'clients', 'appointments', 'appointment_services', 'payments', 'worker_service_commissions', 'day_closings', 'day_closing_lines'];
  -- Orden de aplicación seguro por FK: primero appointments, luego la puente.
  v_apply_order CONSTANT TEXT[] := ARRAY['services', 'workers', 'clients', 'appointments', 'appointment_services', 'payments', 'worker_service_commissions', 'day_closings', 'day_closing_lines'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authentication is required' USING ERRCODE = '28000';
  END IF;

  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' THEN
    RAISE EXCEPTION 'SYNC_INPUT: changes must be an object' USING ERRCODE = '22023';
  END IF;

  IF v_last_pulled_at < 0 THEN
    RAISE EXCEPTION 'SYNC_INPUT: lastPulledAt must be non-negative' USING ERRCODE = '22023';
  END IF;

  FOR v_table IN SELECT jsonb_object_keys(p_changes) LOOP
    IF NOT (v_table = ANY (v_all_tables)) THEN
      RAISE EXCEPTION 'SYNC_INPUT: unsupported collection %', v_table USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT business_id, role INTO v_business_id, v_role
  FROM public.user_profiles WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authenticated user has no profile' USING ERRCODE = '28000';
  END IF;

  IF v_role <> 'owner' THEN
    RAISE EXCEPTION 'SYNC_FORBIDDEN: only owners can push generic changes' USING ERRCODE = '42501';
  END IF;

  -- Aplicar en orden FK-seguro.
  FOREACH v_table IN ARRAY v_apply_order LOOP
    IF p_changes ? v_table THEN
      -- created + updated -> upsert; deleted -> soft delete.
      FOR v_bucket IN SELECT unnest(ARRAY['created', 'updated']) LOOP
        v_entries := p_changes -> v_table -> v_bucket;
        IF v_entries IS NOT NULL AND jsonb_typeof(v_entries) = 'array' THEN
          FOR v_record IN SELECT * FROM jsonb_array_elements(v_entries) LOOP
            PERFORM public.sync_apply_record(
              v_table, v_record, v_business_id, v_last_pulled_at,
              v_bucket = 'created'
            );
          END LOOP;
        END IF;
      END LOOP;

      v_entries := p_changes -> v_table -> 'deleted';
      IF v_entries IS NOT NULL AND jsonb_typeof(v_entries) = 'array' THEN
        FOR v_record IN SELECT * FROM jsonb_array_elements(v_entries) LOOP
          PERFORM public.sync_apply_soft_delete(
            v_table, (v_record #>> '{}')::UUID, v_business_id, v_last_pulled_at
          );
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', TRUE);
END;
$function$;

-- ============================================================
-- 7. Sync: sync_apply_record (columnas de salario en workers y tablas nuevas)
-- ============================================================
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
        INSERT INTO public.day_closing_lines (
          id, business_id, closing_id, worker_id, worked, appointments_done, collected,
          commission_calculated, commission_final, commission_currency, salary,
          salary_currency, note, is_deleted
        )
        SELECT source.id, p_business_id, source.closing_id, source.worker_id,
          COALESCE(source.worked, TRUE), COALESCE(source.appointments_done, 0),
          source.collected, source.commission_calculated, source.commission_final,
          source.commission_currency, source.salary, source.salary_currency,
          NULLIF(source.note, ''), COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, closing_id UUID, worker_id UUID, worked BOOLEAN, appointments_done INTEGER,
          collected TEXT, commission_calculated TEXT, commission_final INTEGER,
          commission_currency TEXT, salary INTEGER, salary_currency TEXT, note TEXT,
          is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          worked = EXCLUDED.worked, appointments_done = EXCLUDED.appointments_done,
          collected = EXCLUDED.collected,
          commission_calculated = EXCLUDED.commission_calculated,
          commission_final = EXCLUDED.commission_final,
          commission_currency = EXCLUDED.commission_currency, salary = EXCLUDED.salary,
          salary_currency = EXCLUDED.salary_currency, note = EXCLUDED.note,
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
          commission_final = source.commission_final,
          commission_currency = source.commission_currency, salary = source.salary,
          salary_currency = source.salary_currency, note = NULLIF(source.note, ''),
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, closing_id UUID, worker_id UUID, worked BOOLEAN, appointments_done INTEGER,
          collected TEXT, commission_calculated TEXT, commission_final INTEGER,
          commission_currency TEXT, salary INTEGER, salary_currency TEXT, note TEXT,
          is_deleted BOOLEAN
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

-- ============================================================
-- 8. Sync: sync_pull (gate v7 y tablas nuevas, filtradas para el trabajador)
-- ============================================================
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
  -- 7 (00030, cierre del día).
  IF p_schema_version NOT IN (1, 2, 3, 4, 5, 6, 7) THEN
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

  -- Un cliente anterior a v7 rechaza colecciones que no conoce (parseChanges de la app): las
  -- tablas del cierre del día solo van a clientes que las tienen en su schema local.
  IF p_schema_version < 7 THEN
    v_changes := v_changes - 'day_closings' - 'day_closing_lines';
  END IF;

  RETURN jsonb_build_object('changes', v_changes, 'timestamp', v_timestamp);
END;
$function$;
