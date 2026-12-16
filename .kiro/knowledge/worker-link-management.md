---
area: Dominio y negocio
tipo: Decisión
resumen: "Vinculación de trabajadores (marca en listado, Desvincular, código pendiente) y su comportamiento sin conexión."
actualizado: 2026-12-15
---

# Vinculación de trabajadores

## Qué hace

- El dueño ve en el listado de Trabajadores un icono por fila: enlace (vinculado), reloj (código pendiente) o enlace cortado (sin vincular). La leyenda queda visible bajo los filtros.
- En el menú ⋯ de un trabajador vinculado aparece "Desvincular", con confirmación centrada.

## Decisiones

- **Estado en servidor, no en sync.** `get_worker_link_status()` y `unlink_worker()` (migración `00022_worker_link_management.sql`) leen y escriben `user_profiles` y `worker_invite_codes`. No se agregaron campos al sync ni se tocó `SCHEMA_VERSION`. **Why:** evita el gate de versión del sync y no deja registros locales que el servidor rechace.
- **Desvincular solo con conexión.** Se hace por RPC y nunca escribe local. Sin red muestra "Revisa tu conexión e intenta de nuevo.".
- **Sin conexión, se conserva el último estado cargado en la sesión.** No se guarda en disco. El cartel "Sin sincronizar" ya indica que puede estar desactualizado.
- **El trabajador desvinculado cierra sesión** al sincronizar y vuelve al inicio sin perfil.

## Cómo se probó (2026-12-09)

- S25 (dueño) y Xiaomi (trabajador), con el flujo completo: vincular con código, ver "Vinculado", desvincular, volver a "Sin vincular".
- Código pendiente: generado sin canjear, se ve el reloj.
- Desvincular sin conexión: simulado deteniendo `supabase_kong_turnos-salon`.

## Pendientes

- La migración `00022` está solo en local; no está desplegada.
- Commiteado en `acdd86f` y `3e5c301` (2026-12-09).

## Gotcha

- Detener kong para simular falta de conexión deja pendientes las eliminaciones locales. Al reiniciar kong y sincronizar, se envían al servidor. Revisar antes de reiniciar.

Relacionado: [[worker-role-scope]], [[android-device-live-testing]], [[local-dev-environment]].
