-- Migración 00036 — Permisos de ejecución de las funciones
--
-- Problema (2026-12-23): las migraciones anteriores hacían REVOKE ... FROM PUBLIC, pero el proyecto
-- alojado concede EXECUTE por separado a anon y authenticated en cada función nueva (privilegios por
-- defecto de Supabase). Las funciones internas del sync, que son SECURITY DEFINER y reciben el
-- negocio como argumento, quedaban expuestas como RPC. En la base local no pasa.
--
--   1. Funciones internas: solo las llaman otras funciones SECURITY DEFINER (sync_push y
--      validate_appointment_slot), que se ejecutan como su dueño. Nadie más las necesita.
--   2. RPC de la app y de las Edge Functions: exigen sesión; se quitan a anon.
--   3. Las funciones que se creen después ya no reciben ese permiso. Una RPC nueva necesita su
--      REVOKE ... FROM PUBLIC y su GRANT EXECUTE ... TO authenticated.
--
-- Sin cambios: get_user_business_id, get_user_role y get_user_worker_id, que usan las policies de
-- RLS y solo devuelven datos de la propia sesión; is_currency_amounts y day_closing_legacy_amount,
-- que no leen datos; y las funciones de trigger, que no se pueden llamar como RPC.
--
-- No cambia el schema local ni la app: no necesita OTA.

-- ---------------------------------------------------------------- 1. internas

REVOKE ALL ON FUNCTION public.sync_apply_business_config(jsonb, uuid, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_apply_record(text, jsonb, uuid, bigint, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_apply_soft_delete(text, uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_raise_write_failure(text, uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_appointment_slot_available(uuid, uuid, text, text, text, text, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- 2. RPC con sesión

REVOKE ALL ON FUNCTION public.bootstrap_owner_business(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_own_appointment(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.generate_worker_invite_code(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_worker_link_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_worker_invite_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_commissions_enabled(boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_push(jsonb, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unlink_worker(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_business_settings(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.validate_appointment_slot(uuid, text, text, text, uuid) FROM PUBLIC, anon;

-- ---------------------------------------------------------------- 3. funciones futuras

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- ---------------------------------------------------------------- comprobación

-- Un REVOKE no quita lo que concedió otro rol y tampoco avisa: si algo sigue abierto o si la app
-- perdió una RPC, la migración falla y no se aplica nada.
DO $check$
DECLARE
  v_open text;
  v_lost text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_open
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.prosecdef
    AND p.proname NOT IN ('get_user_business_id', 'get_user_role', 'get_user_worker_id')
    AND NOT EXISTS (SELECT 1 FROM pg_depend e WHERE e.objid = p.oid AND e.deptype = 'e')
    AND (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      OR (
        has_function_privilege('authenticated', p.oid, 'EXECUTE')
        AND (p.proname LIKE 'sync\_apply\_%' OR p.proname LIKE 'assert\_%' OR p.proname = 'sync_raise_write_failure')
      )
    );
  IF v_open IS NOT NULL THEN
    RAISE EXCEPTION '00036: siguen expuestas: %', v_open;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_lost
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname IN (
      'bootstrap_owner_business', 'complete_own_appointment', 'generate_worker_invite_code',
      'get_worker_link_status', 'redeem_worker_invite_code', 'set_commissions_enabled',
      'set_exchange_rates', 'set_own_appointment_status', 'sync_pull', 'sync_push', 'unlink_worker',
      'update_business_settings', 'validate_appointment_slot', 'worker_in_appointment',
      'get_user_business_id', 'get_user_role', 'get_user_worker_id'
    )
    AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE');
  IF v_lost IS NOT NULL THEN
    RAISE EXCEPTION '00036: la app perdió el acceso a: %', v_lost;
  END IF;
END;
$check$;
