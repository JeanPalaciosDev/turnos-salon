-- Migración 00035 — Varios trabajadores por turno y cobros por servicio
--
-- Decisión de Jean (2026-12-23): a una misma clienta la pueden atender varias personas en un solo
-- turno, y cada cobro tiene que decir qué servicio paga (y, por lo tanto, a quién suma).
--
--   appointment_services.worker_id   Quién hace ese servicio. NULL = el trabajador principal del
--                                    turno (appointments.worker_id). El cliente guarda el valor
--                                    solo cuando es distinto del principal.
--   payments.appointment_service_id  Servicio que paga el cobro. NULL = cobro del turno entero
--                                    (los anteriores): se reparte por precio, como hasta ahora.
--   payments.payment_group_id        Une los cobros que se registraron juntos (un pago que cubre
--                                    varios servicios), para mostrarlos y anularlos como uno.
--
-- Por qué NULL y no un relleno: los turnos anteriores ya significan lo correcto sin tocar filas, y
-- si un teléfono sin actualizar cambia el trabajador del turno, sus servicios lo siguen.
--
-- Trabajador: recibe los turnos en los que participa, con SOLO sus servicios. En su copia del
-- turno, worker_id es él mismo, service_id es su primer servicio e is_shared dice si hay más
-- personas; nunca recibe quiénes son ni los cobros. Así también funciona la app sin actualizar.
--
-- Schema local v10. Un cliente anterior no manda las columnas nuevas: sync_apply_record conserva
-- lo guardado. Un teléfono que pasa de v9 a v10 recibe otra vez las filas que las usan
-- (p_migration), porque las había descartado al bajarlas.
--
-- Funciones recreadas con extract-and-inject desde la definición vigente. La Edge Function sync no
-- cambia: no hay tablas nuevas.

ALTER TABLE public.appointment_services
  ADD COLUMN worker_id UUID REFERENCES public.workers(id);

ALTER TABLE public.payments
  ADD COLUMN appointment_service_id UUID REFERENCES public.appointment_services(id),
  ADD COLUMN payment_group_id UUID;

CREATE INDEX idx_appointment_services_worker
  ON public.appointment_services (worker_id) WHERE is_deleted = FALSE AND worker_id IS NOT NULL;
CREATE INDEX idx_payments_appointment_service
  ON public.payments (appointment_service_id) WHERE is_deleted = FALSE;

-- ---------------------------------------------------------------- helpers

-- El turno tiene servicios activos de más de un trabajador.
CREATE FUNCTION public.appointment_is_shared(p_appointment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COUNT(DISTINCT COALESCE(l.worker_id, a.worker_id)) > 1
  FROM public.appointment_services l
  JOIN public.appointments a ON a.id = l.appointment_id
  WHERE l.appointment_id = p_appointment_id AND l.is_deleted = FALSE;
$function$;

-- El trabajador de la sesión participa en el turno. SECURITY DEFINER: la usan las policies de
-- appointments y appointment_services, que se consultarían entre sí sin fin.
CREATE FUNCTION public.worker_in_appointment(p_appointment_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.id = p_appointment_id
      AND a.business_id = public.get_user_business_id()
      AND (
        a.worker_id = public.get_user_worker_id()
        OR EXISTS (
          SELECT 1 FROM public.appointment_services l
          WHERE l.appointment_id = a.id AND l.is_deleted = FALSE
            AND l.worker_id = public.get_user_worker_id()
        )
      )
  );
$function$;

-- El turno tal como lo recibe un trabajador que participa en él.
CREATE FUNCTION public.appointment_for_worker(p_appointment public.appointments, p_worker_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT to_jsonb(p_appointment) || jsonb_build_object(
    'worker_id', p_worker_id,
    'service_id', COALESCE(
      (SELECT l.service_id FROM public.appointment_services l
       WHERE l.appointment_id = p_appointment.id AND l.is_deleted = FALSE
         AND COALESCE(l.worker_id, p_appointment.worker_id) = p_worker_id
       ORDER BY l.id LIMIT 1),
      -- Turno anterior a la tabla puente: su único servicio está en el propio turno.
      CASE WHEN NOT EXISTS (
        SELECT 1 FROM public.appointment_services l
        WHERE l.appointment_id = p_appointment.id AND l.is_deleted = FALSE
      ) THEN p_appointment.service_id END
    ),
    'is_shared', public.appointment_is_shared(p_appointment.id)
  );
$function$;

REVOKE ALL ON FUNCTION public.appointment_is_shared(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.appointment_for_worker(public.appointments, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.worker_in_appointment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.worker_in_appointment(uuid) TO authenticated;

-- ---------------------------------------------------------------- validación

CREATE OR REPLACE FUNCTION public.validate_business_relationships()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_TABLE_NAME = 'user_profiles' THEN
    IF NEW.worker_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.workers
      WHERE id = NEW.worker_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'worker_id must belong to the profile business';
    END IF;

  ELSIF TG_TABLE_NAME = 'appointments' THEN
    -- Opcional desde 00010: la fuente de verdad de servicios es appointment_services.
    IF NEW.service_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.services
      WHERE id = NEW.service_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'service_id must belong to the appointment business';
    END IF;

    -- Opcional desde 00010: los turnos "Sin asignar" no tienen trabajador.
    IF NEW.worker_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.workers
      WHERE id = NEW.worker_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'worker_id must belong to the appointment business';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.clients
      WHERE id = NEW.client_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'client_id must belong to the appointment business';
    END IF;

  ELSIF TG_TABLE_NAME = 'payments' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.appointments
      WHERE id = NEW.appointment_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'appointment_id must belong to the payment business';
    END IF;

    -- 00035: el servicio que se paga tiene que ser de ese mismo turno.
    IF NEW.appointment_service_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.appointment_services
      WHERE id = NEW.appointment_service_id AND appointment_id = NEW.appointment_id
    ) THEN
      RAISE EXCEPTION 'appointment_service_id must belong to the payment appointment';
    END IF;

  ELSIF TG_TABLE_NAME = 'appointment_services' THEN
    -- 00035: trabajador que hace el servicio. NULL = el trabajador principal del turno.
    IF NEW.worker_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.workers
      WHERE id = NEW.worker_id AND business_id = NEW.business_id
    ) THEN
      RAISE EXCEPTION 'worker_id must belong to the appointment service business';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER validate_appointment_service_worker
  BEFORE INSERT OR UPDATE ON public.appointment_services
  FOR EACH ROW EXECUTE FUNCTION public.validate_business_relationships();

-- ---------------------------------------------------------------- RLS (segunda barrera)

DROP POLICY "Worker can view own appointments" ON public.appointments;
CREATE POLICY "Worker can view own appointments" ON public.appointments
  FOR SELECT USING (
    business_id = public.get_user_business_id()
    AND public.get_user_role() = 'worker'
    AND public.worker_in_appointment(id)
  );

DROP POLICY "Worker can view own appointment_services" ON public.appointment_services;
CREATE POLICY "Worker can view own appointment_services" ON public.appointment_services
  FOR SELECT TO authenticated USING (
    business_id = public.get_user_business_id()
    AND EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND COALESCE(appointment_services.worker_id, a.worker_id) = public.get_user_worker_id()
    )
  );

-- ---------------------------------------------------------------- RPC del trabajador

CREATE OR REPLACE FUNCTION public.set_own_appointment_status(p_appointment_id uuid, p_status text)
 RETURNS appointments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  updated_appointment public.appointments;
BEGIN
  IF auth.uid() IS NULL OR public.get_user_role() <> 'worker' THEN
    RAISE EXCEPTION 'Only workers can change the status of their own appointments';
  END IF;

  IF p_status NOT IN ('created', 'pending', 'in_progress', 'done', 'no_show') THEN
    RAISE EXCEPTION 'Status not allowed for workers';
  END IF;

  -- 00035: en un turno compartido el estado de fin lo decide el dueño; si no, el primero que
  -- termina cerraría el turno de los demás.
  IF public.appointment_is_shared(p_appointment_id) AND public.worker_in_appointment(p_appointment_id) AND (
    p_status IN ('done', 'no_show')
    OR EXISTS (SELECT 1 FROM public.appointments WHERE id = p_appointment_id AND status IN ('done', 'no_show'))
  ) THEN
    RAISE EXCEPTION 'Este turno es compartido: solo el dueño puede finalizarlo o reabrirlo.';
  END IF;

  UPDATE public.appointments
  SET status = p_status
  WHERE id = p_appointment_id
    AND business_id = public.get_user_business_id()
    AND public.worker_in_appointment(id)
    AND status <> 'cancelled'
    AND is_deleted = FALSE
  RETURNING * INTO updated_appointment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment status cannot be changed';
  END IF;

  -- No revela al trabajador principal ni su servicio.
  IF updated_appointment.worker_id IS DISTINCT FROM public.get_user_worker_id() THEN
    updated_appointment.worker_id := public.get_user_worker_id();
    updated_appointment.service_id := NULL;
  END IF;

  RETURN updated_appointment;
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_own_appointment(p_appointment_id uuid)
 RETURNS appointments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  completed_appointment public.appointments;
BEGIN
  IF auth.uid() IS NULL OR public.get_user_role() <> 'worker' THEN
    RAISE EXCEPTION 'Only workers can complete their own appointments';
  END IF;

  -- 00035: en un turno compartido el estado de fin lo decide el dueño; si no, el primero que
  -- termina cerraría el turno de los demás.
  IF public.appointment_is_shared(p_appointment_id) AND public.worker_in_appointment(p_appointment_id) THEN
    RAISE EXCEPTION 'Este turno es compartido: solo el dueño puede finalizarlo o reabrirlo.';
  END IF;

  UPDATE public.appointments
  SET status = 'done'
  WHERE id = p_appointment_id
    AND business_id = public.get_user_business_id()
    AND public.worker_in_appointment(id)
    AND status IN ('created', 'pending', 'in_progress')
    AND is_deleted = FALSE
  RETURNING * INTO completed_appointment;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment cannot be completed';
  END IF;

  -- No revela al trabajador principal ni su servicio.
  IF completed_appointment.worker_id IS DISTINCT FROM public.get_user_worker_id() THEN
    completed_appointment.worker_id := public.get_user_worker_id();
    completed_appointment.service_id := NULL;
  END IF;

  RETURN completed_appointment;
END;
$function$;

-- ---------------------------------------------------------------- sync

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
          id, business_id, appointment_id, service_id, worker_id, duration_minutes,
          price_amount, price_currency, is_deleted
        )
        SELECT source.id, p_business_id, source.appointment_id, source.service_id,
          source.worker_id, source.duration_minutes, source.price_amount, source.price_currency,
          COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, service_id UUID, worker_id UUID, duration_minutes INTEGER,
          price_amount INTEGER, price_currency TEXT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          appointment_id = EXCLUDED.appointment_id, service_id = EXCLUDED.service_id,
          -- Un cliente anterior a v10 no manda la clave: se conserva lo guardado (00035).
          worker_id = CASE WHEN p_record ? 'worker_id' THEN EXCLUDED.worker_id ELSE appointment_services.worker_id END,
          duration_minutes = EXCLUDED.duration_minutes, price_amount = EXCLUDED.price_amount,
          price_currency = EXCLUDED.price_currency, is_deleted = EXCLUDED.is_deleted
        WHERE appointment_services.business_id = p_business_id
          AND appointment_services.sync_version <= p_last_pulled_at;

      WHEN 'payments' THEN
        INSERT INTO public.payments (
          id, business_id, appointment_id, appointment_service_id, payment_group_id,
          amount, currency, method,
          exchange_rate, exchange_base_currency, paid_at, is_deleted
        )
        SELECT source.id, p_business_id, source.appointment_id,
          source.appointment_service_id, source.payment_group_id, source.amount,
          source.currency, source.method, source.exchange_rate,
          source.exchange_base_currency, source.paid_at, COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, appointment_service_id UUID, payment_group_id UUID,
          amount INTEGER, currency TEXT, method TEXT,
          exchange_rate NUMERIC, exchange_base_currency TEXT, paid_at BIGINT, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          appointment_id = EXCLUDED.appointment_id,
          appointment_service_id = CASE WHEN p_record ? 'appointment_service_id' THEN EXCLUDED.appointment_service_id ELSE payments.appointment_service_id END,
          payment_group_id = CASE WHEN p_record ? 'payment_group_id' THEN EXCLUDED.payment_group_id ELSE payments.payment_group_id END,
          amount = EXCLUDED.amount,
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
          worker_id = CASE WHEN p_record ? 'worker_id' THEN source.worker_id ELSE target.worker_id END,
          duration_minutes = source.duration_minutes, price_amount = source.price_amount,
          price_currency = source.price_currency,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, service_id UUID, worker_id UUID, duration_minutes INTEGER,
          price_amount INTEGER, price_currency TEXT, is_deleted BOOLEAN
        )
        WHERE target.id = source.id AND target.business_id = p_business_id
          AND target.sync_version <= p_last_pulled_at;

      WHEN 'payments' THEN
        UPDATE public.payments AS target SET
          appointment_id = source.appointment_id,
          appointment_service_id = CASE WHEN p_record ? 'appointment_service_id' THEN source.appointment_service_id ELSE target.appointment_service_id END,
          payment_group_id = CASE WHEN p_record ? 'payment_group_id' THEN source.payment_group_id ELSE target.payment_group_id END,
          amount = source.amount,
          currency = source.currency, method = source.method,
          exchange_rate = source.exchange_rate,
          exchange_base_currency = source.exchange_base_currency,
          paid_at = source.paid_at,
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, appointment_id UUID, appointment_service_id UUID, payment_group_id UUID,
          amount INTEGER, currency TEXT, method TEXT,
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
  -- Alcance del trabajador (00035): turnos activos en los que participa y turnos con cambios
  -- (del turno o de alguno de sus servicios) desde su último pull. Vacíos para el dueño.
  v_mine UUID[] := '{}';
  v_touched UUID[] := '{}';
  -- El teléfono acaba de pasar a v10: lo que bajó con el schema anterior perdió las columnas nuevas.
  v_resend BOOLEAN := COALESCE(p_schema_version >= 10 AND (p_migration ->> 'from')::INTEGER < 10, FALSE);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'SYNC_UNAUTHORIZED: authentication is required' USING ERRCODE = '28000';
  END IF;

  -- Versiones de schema local admitidas: 1 (inicial), 2 (00010), 3 (00013), 4 (00016),
  -- 5 (00028, business_config.exchange_rates), 6 (00029, workers.service_ids) y
  -- 7 (00030, cierre del día), 8 (00031, fecha del cierre en cada línea), 9 (00032, pagos en
  -- varias monedas) y 10 (00035, trabajador por servicio y cobros por servicio).
  IF p_schema_version NOT IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 10) THEN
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

  IF v_role <> 'owner' THEN
    v_mine := ARRAY(
      SELECT a.id FROM public.appointments a
      WHERE a.business_id = v_business_id AND a.is_deleted = FALSE AND (
        a.worker_id = v_worker_id
        OR EXISTS (SELECT 1 FROM public.appointment_services l WHERE l.appointment_id = a.id AND l.is_deleted = FALSE AND l.worker_id = v_worker_id)
      )
    );
    IF p_last_pulled_at IS NOT NULL THEN
      v_touched := ARRAY(
        SELECT a.id FROM public.appointments a
        WHERE a.business_id = v_business_id AND (
          (a.sync_version > v_last_pulled_at AND a.sync_version <= v_timestamp)
          OR EXISTS (SELECT 1 FROM public.appointment_services l WHERE l.appointment_id = a.id AND l.sync_version > v_last_pulled_at AND l.sync_version <= v_timestamp)
          OR (v_resend AND a.id = ANY (v_mine))
        )
      );
    END IF;
  END IF;

  IF p_last_pulled_at IS NULL THEN
    v_as := jsonb_build_object(
      'created', CASE WHEN v_role = 'owner'
        THEN COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sync_version) FROM public.appointment_services AS x WHERE x.business_id = v_business_id AND x.is_deleted = FALSE), '[]'::JSONB)
        -- El trabajador recibe solo los servicios que hace él, no los de sus compañeros.
        ELSE COALESCE((SELECT jsonb_agg(to_jsonb(x) || jsonb_build_object('worker_id', v_worker_id) ORDER BY x.sync_version) FROM public.appointment_services AS x JOIN public.appointments a ON a.id = x.appointment_id WHERE x.appointment_id = ANY (v_mine) AND x.is_deleted = FALSE AND COALESCE(x.worker_id, a.worker_id) = v_worker_id), '[]'::JSONB)
      END,
      'updated', '[]'::JSONB,
      'deleted', '[]'::JSONB
    );
    v_changes := jsonb_build_object(
      'business_config', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(b) ELSE to_jsonb(b) - 'exchange_rates' END ORDER BY b.sync_version) FROM public.business_config AS b WHERE b.id = v_business_id), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'user_profiles', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(profile) ORDER BY profile.sync_version) FROM public.user_profiles AS profile WHERE profile.business_id = v_business_id AND (v_role = 'owner' OR profile.id = auth.uid())), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'services', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.sync_version) FROM public.services AS s WHERE s.business_id = v_business_id AND s.is_deleted = FALSE), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'workers', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.sync_version) FROM public.workers AS w WHERE w.business_id = v_business_id AND w.is_deleted = FALSE AND (v_role = 'owner' OR w.id = v_worker_id)), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'clients', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(c) ELSE (to_jsonb(c) - 'phone' - 'notes') END ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND c.is_deleted = FALSE AND (v_role = 'owner' OR EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.id = ANY (v_mine)))), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
      'appointments', jsonb_build_object('created', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(ap) ELSE public.appointment_for_worker(ap, v_worker_id) END ORDER BY ap.sync_version) FROM public.appointments AS ap WHERE ap.business_id = v_business_id AND ap.is_deleted = FALSE AND (v_role = 'owner' OR ap.id = ANY (v_mine))), '[]'::JSONB), 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB),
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
      'updated', CASE WHEN v_role = 'owner'
        THEN COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.sync_version) FROM public.appointment_services AS x WHERE x.business_id = v_business_id AND x.is_deleted = FALSE AND x.sync_version <= v_timestamp AND (x.sync_version > v_last_pulled_at OR (v_resend AND x.worker_id IS NOT NULL))), '[]'::JSONB)
        ELSE COALESCE((SELECT jsonb_agg(to_jsonb(x) || jsonb_build_object('worker_id', v_worker_id) ORDER BY x.sync_version) FROM public.appointment_services AS x JOIN public.appointments a ON a.id = x.appointment_id WHERE x.appointment_id = ANY (v_mine) AND x.appointment_id = ANY (v_touched) AND x.is_deleted = FALSE AND COALESCE(x.worker_id, a.worker_id) = v_worker_id), '[]'::JSONB)
      END,
      'deleted', CASE WHEN v_role = 'owner'
        THEN COALESCE((SELECT jsonb_agg(x.id ORDER BY x.sync_version) FROM public.appointment_services AS x WHERE x.business_id = v_business_id AND x.is_deleted = TRUE AND x.sync_version > v_last_pulled_at AND x.sync_version <= v_timestamp), '[]'::JSONB)
        -- Trabajador: los servicios que se quitaron, pasaron a otra persona o cuyo turno se borró.
        ELSE COALESCE((SELECT jsonb_agg(x.id ORDER BY x.sync_version) FROM public.appointment_services AS x JOIN public.appointments a ON a.id = x.appointment_id WHERE x.appointment_id = ANY (v_touched) AND (x.is_deleted = TRUE OR a.is_deleted = TRUE OR COALESCE(x.worker_id, a.worker_id) IS DISTINCT FROM v_worker_id)), '[]'::JSONB)
      END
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
          'updated', COALESCE((SELECT jsonb_agg((to_jsonb(c) - 'phone' - 'notes') ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND c.is_deleted = FALSE AND EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.id = ANY (v_mine))), '[]'::JSONB),
          'deleted', COALESCE((SELECT jsonb_agg(c.id ORDER BY c.sync_version) FROM public.clients AS c WHERE c.business_id = v_business_id AND (
            (c.is_deleted = TRUE AND c.sync_version > v_last_pulled_at AND c.sync_version <= v_timestamp)
            OR (EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.id = ANY (v_touched) AND a.id <> ALL (v_mine))
                AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.client_id = c.id AND a.id = ANY (v_mine)))
          )), '[]'::JSONB))
        END,
      'appointments', jsonb_build_object('created', '[]'::JSONB, 'updated', COALESCE((SELECT jsonb_agg(CASE WHEN v_role = 'owner' THEN to_jsonb(ap) ELSE public.appointment_for_worker(ap, v_worker_id) END ORDER BY ap.sync_version) FROM public.appointments AS ap WHERE ap.business_id = v_business_id AND ap.is_deleted = FALSE AND (
        (v_role = 'owner' AND ap.sync_version > v_last_pulled_at AND ap.sync_version <= v_timestamp)
        OR (v_role <> 'owner' AND ap.id = ANY (v_mine) AND ap.id = ANY (v_touched))
      )), '[]'::JSONB), 'deleted', COALESCE((SELECT jsonb_agg(ap.id ORDER BY ap.sync_version) FROM public.appointments AS ap WHERE ap.business_id = v_business_id AND (
        (v_role = 'owner' AND ap.is_deleted = TRUE AND ap.sync_version > v_last_pulled_at AND ap.sync_version <= v_timestamp)
        OR (v_role <> 'owner' AND ap.id = ANY (v_touched) AND ap.id <> ALL (v_mine))
      )), '[]'::JSONB)),
      'appointment_services', v_as,
      'payments', jsonb_build_object('created', '[]'::JSONB, 'updated', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.sync_version) FROM public.payments AS p WHERE p.business_id = v_business_id AND p.is_deleted = FALSE AND p.sync_version <= v_timestamp AND (p.sync_version > v_last_pulled_at OR (v_resend AND p.appointment_service_id IS NOT NULL))), '[]'::JSONB) ELSE '[]'::JSONB END, 'deleted', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(p.id ORDER BY p.sync_version) FROM public.payments AS p WHERE p.business_id = v_business_id AND p.is_deleted = TRUE AND p.sync_version > v_last_pulled_at AND p.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END),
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
