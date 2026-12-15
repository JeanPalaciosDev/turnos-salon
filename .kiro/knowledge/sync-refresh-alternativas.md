---
area: Sync y backend
tipo: Decisión
resumen: "Cuándo baja la app los cambios del servidor (arranque, primer plano, foco, recarga, límite de 10 s) y alternativas futuras."
actualizado: 2026-12-15
---

# Actualización de listados: alternativas futuras

Estado actual (etapa 1, 2026-12-09): el teléfono recibe cambios del servidor en estos casos:

- Al arrancar la app (`AuthProvider`, cuando el estado pasa a `ready`).
- Al volver a primer plano (`AppState` → `active`), vía `requestSync()`.
- Al enfocar un listado (Clientes, Servicios, Trabajadores, Agenda), vía `useFocusEffect`.
- Con el icono de recarga de la cabecera de listado (`ListScreenHeader`), que llama a `syncNow()` sin límite.

`requestSync()` no repite el pull si el último empezó hace menos de 10 s (`AUTO_SYNC_MIN_INTERVAL_MS`).

## Alternativas para una etapa posterior (no implementar en la primera etapa)

1. **Realtime de Supabase.** El servidor avisa de cambios y la app se actualiza al instante. Es lo más inmediato, pero exige una suscripción por tabla y más trabajo para mantenerla, sobre todo con RLS y la vista de trabajador.
2. **Polling mientras la pantalla está abierta.** Un pull cada 30–60 s solo en el listado visible. Es simple, pero gasta batería y datos.
3. **Pull al hacer foco en la ventana de la app,** sin tocar cada pantalla. Menos código, pero menos preciso que por pantalla.

Recomendación para cuando haga falta: Realtime, si un trabajador debe ver un turno nuevo en segundos.

Relacionado: [[worker-link-management]], [[worker-role-scope]].
