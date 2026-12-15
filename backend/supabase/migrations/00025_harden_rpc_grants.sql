-- Migración 00025 — Endurecer permisos de ejecución de RPCs (Etapa 2 de la revisión integral)
--
-- 1. set_own_appointment_status (00024) se creó sin REVOKE/GRANT, así que quedó con el
--    privilegio por defecto de PUBLIC: anon podía invocarla. La protegía el chequeo
--    auth.uid() IS NULL dentro de la función, pero el patrón del repo (00012, 00013, 00017,
--    00022) es que solo authenticated pueda ejecutar las RPC SECURITY DEFINER.
--
-- 2. link_worker_profile (00009) es del flujo de invitación por email, reemplazado por los
--    códigos de 6 dígitos de 00012 (la Edge Function invite-worker se retiró del repo). Seguía
--    ejecutable por authenticated: un dueño podía vincular como trabajador suyo cualquier
--    cuenta sin negocio conociendo su uid, sin código ni consentimiento de esa persona.
--    Se revoca la ejecución; la función queda en la base solo como histórico.
--
-- Sin cambios de schema ni de sync. Se revoca también a anon de forma explícita porque en un
-- proyecto hospedado los privilegios por defecto pueden otorgarse a anon además de PUBLIC.

REVOKE ALL ON FUNCTION public.set_own_appointment_status(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_own_appointment_status(UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_own_appointment_status(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.link_worker_profile(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.link_worker_profile(UUID, UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.link_worker_profile(UUID, UUID, TEXT) FROM authenticated;
