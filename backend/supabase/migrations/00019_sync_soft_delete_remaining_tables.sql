-- Migración 00019 — El sync respeta is_deleted también en appointments, appointment_services,
-- payments y worker_service_commissions. Continúa la 00018 (services, workers, clients).
-- Antes, sync_apply_record forzaba is_deleted = FALSE en cada push, así que un borrado
-- lógico (p. ej. un turno eliminado) se revertía al sincronizar otro cambio.
-- Ahora: en INSERT el valor por defecto es FALSE; en UPDATE/upsert se usa el is_deleted que
-- envía el cliente y, si no lo envía, se conserva el valor del servidor.
-- No editar migraciones ya aplicadas: esta es una migración nueva numerada.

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
          commission_currency, phone, is_active, is_deleted
        )
        SELECT source.id, p_business_id, source.name, source.commission_type,
          source.commission_value, source.commission_currency, source.phone,
          COALESCE(source.is_active, TRUE), COALESCE(source.is_deleted, FALSE)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, commission_type TEXT, commission_value INTEGER,
          commission_currency TEXT, phone TEXT, is_active BOOLEAN, is_deleted BOOLEAN
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name, commission_type = EXCLUDED.commission_type,
          commission_value = EXCLUDED.commission_value,
          commission_currency = EXCLUDED.commission_currency, phone = EXCLUDED.phone,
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
          is_active = COALESCE(source.is_active, target.is_active),
          is_deleted = COALESCE(source.is_deleted, target.is_deleted)
        FROM jsonb_to_record(p_record) AS source(
          id UUID, name TEXT, commission_type TEXT, commission_value INTEGER,
          commission_currency TEXT, phone TEXT, is_active BOOLEAN, is_deleted BOOLEAN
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
