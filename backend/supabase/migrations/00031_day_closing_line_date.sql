-- 00031: fecha del cierre en cada línea (spec cierre-del-dia, fase 2 "Mis días").
--
-- El trabajador recibe sus líneas pero nunca day_closings (D7): sin esta columna no sabe a qué
-- día corresponde cada una. La fecha se copia del cierre en el servidor (trigger), así que el
-- cliente no puede falsearla, y el cierre ya no puede cambiar de fecha para que la copia no
-- quede vieja. sync_pull acepta el schema local v8 (columna nueva en WatermelonDB).

-- ---------------------------------------------------------------- 1. columna
ALTER TABLE public.day_closing_lines ADD COLUMN IF NOT EXISTS closing_date TEXT;

UPDATE public.day_closing_lines AS l
SET closing_date = c.closing_date
FROM public.day_closings AS c
WHERE c.id = l.closing_id AND l.closing_date IS DISTINCT FROM c.closing_date;

ALTER TABLE public.day_closing_lines ALTER COLUMN closing_date SET NOT NULL;
ALTER TABLE public.day_closing_lines DROP CONSTRAINT IF EXISTS day_closing_lines_closing_date_format;
ALTER TABLE public.day_closing_lines ADD CONSTRAINT day_closing_lines_closing_date_format
  CHECK (closing_date ~ '^\d{4}-\d{2}-\d{2}$');

-- "Mis días" del trabajador filtra por su id y el mes.
CREATE INDEX IF NOT EXISTS idx_day_closing_lines_worker_date
  ON public.day_closing_lines (worker_id, closing_date)
  WHERE NOT is_deleted;

-- ---------------------------------------------------------------- 2. trigger de relaciones
-- Igual que en 00030, más: la línea copia la fecha de su cierre y un cierre no cambia de fecha.
CREATE OR REPLACE FUNCTION public.validate_day_closing_relationships()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_closing_date TEXT;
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

    IF TG_OP = 'UPDATE' THEN
      IF NEW.closing_date IS DISTINCT FROM OLD.closing_date THEN
        RAISE EXCEPTION 'SYNC_INPUT: a day closing cannot change its date' USING ERRCODE = 'P0001';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'day_closing_lines' THEN
    SELECT closing_date INTO v_closing_date
    FROM public.day_closings
    WHERE id = NEW.closing_id AND business_id = NEW.business_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'closing_id must belong to the line business';
    END IF;

    NEW.closing_date := v_closing_date;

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

-- ---------------------------------------------------------------- 3. sync_pull: gate v8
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
  IF p_schema_version NOT IN (1, 2, 3, 4, 5, 6, 7, 8) THEN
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
