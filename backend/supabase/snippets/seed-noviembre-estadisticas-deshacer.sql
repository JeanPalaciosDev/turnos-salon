-- Quita lo que agregó seed-noviembre-estadisticas.sql en Supabase LOCAL: anula (is_deleted)
-- todas las filas con ID 01a2b100-…, incluidos los trabajadores Laura y Marcos y los 20 clientes.
-- Los teléfonos lo reciben al sincronizar. Los cierres de noviembre que el script anuló al
-- correr no vuelven: hay que cerrar esos días de nuevo desde la app.
--
-- Uso, desde la raíz del repo (PowerShell):
--   Get-Content backend/supabase/snippets/seed-noviembre-estadisticas-deshacer.sql -Raw |
--     docker exec -i supabase_db_turnos-salon psql -U postgres -d postgres -v ON_ERROR_STOP=1

BEGIN;

UPDATE public.day_closing_lines SET is_deleted = true
WHERE NOT is_deleted AND (id::text LIKE '01a2b100-%' OR closing_id::text LIKE '01a2b100-%');
UPDATE public.day_closings SET is_deleted = true WHERE NOT is_deleted AND id::text LIKE '01a2b100-%';
UPDATE public.payments SET is_deleted = true WHERE NOT is_deleted AND id::text LIKE '01a2b100-%';
UPDATE public.appointment_services SET is_deleted = true WHERE NOT is_deleted AND id::text LIKE '01a2b100-%';
UPDATE public.appointments SET is_deleted = true WHERE NOT is_deleted AND id::text LIKE '01a2b100-%';
UPDATE public.clients SET is_deleted = true WHERE NOT is_deleted AND id::text LIKE '01a2b100-%';
UPDATE public.workers SET is_deleted = true, is_active = false
WHERE NOT is_deleted AND id::text LIKE '01a2b100-%';

COMMIT;
