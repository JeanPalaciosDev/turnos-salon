-- Migración 00028 — Tasas de cambio del negocio para conversión solo visual (F9)
--
-- Decisión de Jean (2026-12-15): cada cobro conserva su monto y moneda reales; la conversión a la
-- moneda base es solo visual, con tasas que el dueño carga a mano en Ajustes. La comisión
-- porcentual se calcula por cobro, en su moneda (cambio en @turnos/core, sin SQL).
--
-- Diseño: columna business_config.exchange_rates (TEXT con JSON) en lugar de una tabla nueva.
-- business_config ya viaja completo en el pull y el dueño lo edita por RPC online, igual que
-- update_business_settings; no hace falta tabla, RLS, trigger ni cambios en sync_push
-- (sync_apply_business_config solo aplica name/base_currency/timezone, así que la columna no
-- se puede escribir por el push genérico).
--
-- Formato: {"base":"COP","rates":{"USD":4000000000}}. Cada tasa es un entero en millonésimas
-- de la moneda base por 1 unidad de la moneda (4000000000 = 1 USD vale 4000 COP). Se guarda la
-- base a la que se refieren: si el dueño cambia la moneda base, la app detecta que las tasas
-- quedaron viejas. TEXT y no JSONB para que llegue como string a la columna local de WatermelonDB.
--
-- sync_pull: gate ampliado a la versión 5 del schema local y business_config sin
-- exchange_rates para el trabajador. Recreada con extract-and-inject desde la vigente (00026).

ALTER TABLE public.business_config
  ADD COLUMN IF NOT EXISTS exchange_rates TEXT NOT NULL DEFAULT '{}'
  CONSTRAINT business_config_exchange_rates_object CHECK (jsonb_typeof(exchange_rates::jsonb) = 'object');

CREATE OR REPLACE FUNCTION public.set_exchange_rates(p_rates jsonb)
 RETURNS public.business_config
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_business_id UUID;
  v_role TEXT;
  v_base TEXT;
  v_key TEXT;
  v_value JSONB;
  updated_business public.business_config;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required' USING ERRCODE = '28000';
  END IF;

  SELECT business_id, role INTO v_business_id, v_role
  FROM public.user_profiles WHERE id = auth.uid();

  IF NOT FOUND OR v_role <> 'owner' THEN
    RAISE EXCEPTION 'Only owners can change the exchange rates' USING ERRCODE = '42501';
  END IF;

  IF p_rates IS NULL OR jsonb_typeof(p_rates) <> 'object' THEN
    RAISE EXCEPTION 'Exchange rates must be a JSON object' USING ERRCODE = '22023';
  END IF;

  SELECT base_currency INTO v_base FROM public.business_config WHERE id = v_business_id;

  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(p_rates) LOOP
    IF v_key !~ '^[A-Z]{3}$' OR v_key = v_base THEN
      RAISE EXCEPTION 'Invalid currency for an exchange rate: %', v_key USING ERRCODE = '22023';
    END IF;
    -- Tasa en millonésimas de la moneda base por unidad de la moneda: entero positivo.
    IF jsonb_typeof(v_value) <> 'number'
      OR (v_value #>> '{}')::NUMERIC <> trunc((v_value #>> '{}')::NUMERIC)
      OR (v_value #>> '{}')::NUMERIC <= 0
      OR (v_value #>> '{}')::NUMERIC > 9007199254740991 THEN
      RAISE EXCEPTION 'Invalid exchange rate for %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE public.business_config
  SET exchange_rates = jsonb_build_object('base', v_base, 'rates', p_rates)::TEXT
  WHERE id = v_business_id
  RETURNING * INTO updated_business;

  RETURN updated_business;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_exchange_rates(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_exchange_rates(JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_exchange_rates(JSONB) TO authenticated;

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

  -- Versiones de schema local admitidas: 1 (inicial), 2 (00010), 3 (00013), 4 (00016) y
  -- 5 (00028, business_config.exchange_rates).
  IF p_schema_version NOT IN (1, 2, 3, 4, 5) THEN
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
      'worker_service_commissions', jsonb_build_object('created', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(wsc) ORDER BY wsc.sync_version) FROM public.worker_service_commissions AS wsc WHERE wsc.business_id = v_business_id AND wsc.is_deleted = FALSE), '[]'::JSONB) ELSE '[]'::JSONB END, 'updated', '[]'::JSONB, 'deleted', '[]'::JSONB)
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
      'worker_service_commissions', jsonb_build_object('created', '[]'::JSONB, 'updated', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(to_jsonb(wsc) ORDER BY wsc.sync_version) FROM public.worker_service_commissions AS wsc WHERE wsc.business_id = v_business_id AND wsc.is_deleted = FALSE AND wsc.sync_version > v_last_pulled_at AND wsc.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END, 'deleted', CASE WHEN v_role = 'owner' THEN COALESCE((SELECT jsonb_agg(wsc.id ORDER BY wsc.sync_version) FROM public.worker_service_commissions AS wsc WHERE wsc.business_id = v_business_id AND wsc.is_deleted = TRUE AND wsc.sync_version > v_last_pulled_at AND wsc.sync_version <= v_timestamp), '[]'::JSONB) ELSE '[]'::JSONB END)
    );
  END IF;

  RETURN jsonb_build_object('changes', v_changes, 'timestamp', v_timestamp);
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_pull(BIGINT, INTEGER, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_pull(BIGINT, INTEGER, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.sync_pull(BIGINT, INTEGER, JSONB) TO authenticated;
