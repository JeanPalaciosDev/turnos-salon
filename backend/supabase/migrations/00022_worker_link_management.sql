-- Migración 00022 — Estado de vinculación de trabajadores y desvinculación
--
-- La vinculación vive en user_profiles (role = 'worker', worker_id = trabajador).
-- Esta migración NO toca las tablas sincronizadas ni el gate de sync: el estado se
-- consulta por RPC cuando el dueño tiene conexión, y la desvinculación también es
-- una RPC (nunca un push local que pueda sobrescribir el servidor).
--
-- Solo el owner del negocio puede usar ambas funciones.

-- ============================================================
-- 1. Estado de vinculación por trabajador
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_worker_link_status()
RETURNS TABLE (
  out_worker_id UUID,
  out_is_linked BOOLEAN,
  out_has_pending_code BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.get_user_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Solo la cuenta owner puede consultar la vinculación de trabajadores'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    w.id,
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.worker_id = w.id AND up.role = 'worker'
    ),
    EXISTS (
      SELECT 1 FROM public.worker_invite_codes wic
      WHERE wic.worker_id = w.id AND NOT wic.is_used AND wic.expires_at > NOW()
    )
  FROM public.workers w
  WHERE w.business_id = public.get_user_business_id()
    AND NOT w.is_deleted;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_worker_link_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_worker_link_status() TO authenticated;

-- ============================================================
-- 2. Desvincular un trabajador
-- ============================================================
-- Borra el perfil de la cuenta trabajador (la cuenta de auth.users se conserva y
-- puede volver a vincularse con un código nuevo) e invalida los códigos pendientes.
CREATE OR REPLACE FUNCTION public.unlink_worker(p_worker_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_business_id UUID;
BEGIN
  IF public.get_user_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Solo la cuenta owner puede desvincular trabajadores'
      USING ERRCODE = '42501';
  END IF;

  v_business_id := public.get_user_business_id();

  IF NOT EXISTS (
    SELECT 1 FROM public.workers
    WHERE id = p_worker_id AND business_id = v_business_id AND NOT is_deleted
  ) THEN
    RAISE EXCEPTION 'Trabajador no encontrado';
  END IF;

  DELETE FROM public.user_profiles
  WHERE worker_id = p_worker_id
    AND business_id = v_business_id
    AND role = 'worker';

  UPDATE public.worker_invite_codes
  SET is_used = TRUE
  WHERE worker_id = p_worker_id AND NOT is_used;
END;
$function$;

REVOKE ALL ON FUNCTION public.unlink_worker(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlink_worker(UUID) TO authenticated;
