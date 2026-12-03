-- Migración 00017 — Edición de los ajustes del negocio (nombre, moneda base, zona horaria)
-- business_config no es mutable por el push genérico de sync, así que la edición va
-- por una RPC dedicada, SECURITY DEFINER y owner-only, igual que set_commissions_enabled.
-- El trigger de sync_version de business_config propaga el cambio a los dispositivos
-- en el siguiente pull.
--
-- No editar migraciones ya aplicadas: esta es una migración nueva numerada.

CREATE OR REPLACE FUNCTION public.update_business_settings(
  p_name TEXT,
  p_base_currency TEXT,
  p_timezone TEXT
)
RETURNS public.business_config
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
  v_business_id UUID;
  v_role TEXT;
  v_name TEXT := trim(COALESCE(p_name, ''));
  updated_business public.business_config;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  SELECT business_id, role INTO v_business_id, v_role
  FROM public.user_profiles WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The authenticated user has no profile';
  END IF;

  IF v_role <> 'owner' THEN
    RAISE EXCEPTION 'Only owners can change the business settings';
  END IF;

  IF char_length(v_name) = 0 OR char_length(v_name) > 100 THEN
    RAISE EXCEPTION 'The business name must have between 1 and 100 characters';
  END IF;

  IF p_base_currency IS NULL OR p_base_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'The base currency must be a 3-letter uppercase ISO code';
  END IF;

  IF p_timezone IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_timezone
  ) THEN
    RAISE EXCEPTION 'The time zone is not a valid IANA identifier';
  END IF;

  UPDATE public.business_config
  SET name = v_name,
      base_currency = p_base_currency,
      timezone = p_timezone
  WHERE id = v_business_id
  RETURNING * INTO updated_business;

  RETURN updated_business;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_business_settings(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_business_settings(TEXT, TEXT, TEXT) TO authenticated;
