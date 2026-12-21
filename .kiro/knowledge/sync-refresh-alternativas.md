---
area: Sync y backend
tipo: Decisión
resumen: "Cuándo baja la app los cambios del servidor (arranque/ámbito, primer plano, cada 2 min, tras guardar, recarga) y por qué la navegación ya no sincroniza."
actualizado: 2026-12-21
---

# Actualización de listados: alternativas futuras

Estado actual (2026-12-21): el teléfono recibe cambios del servidor en estos casos, todos en
`AuthProvider`:

- Al quedar lista la sesión o si cambia el ámbito (cuenta, negocio, rol o trabajador). La
  renovación del token NO sincroniza: el efecto depende de una clave de ámbito, no de la
  identidad de `syncNow`.
- Al volver a primer plano (`AppState` → `active`), salvo que el último sync empezara hace
  menos de 10 s (`AUTO_SYNC_MIN_INTERVAL_MS`).
- Cada 2 minutos con la app en primer plano (`PERIODIC_SYNC_INTERVAL_MS`), contados desde el
  último sync de cualquier origen.
- Después de cada guardado (`syncNow()` en formularios y acciones) y con los iconos de recarga.

**La navegación no sincroniza** (2026-12-21). Antes cada listado pedía un pull al recibir el foco;
como casi siempre habían pasado más de 10 s, casi cada cambio de vista sincronizaba y el aviso
`SyncNotice` (una franja dentro del contenido) empujaba la pantalla. Ahora el estado se muestra en
`SyncIndicator`, en un espacio fijo del encabezado, y `syncStatus` agrupa los syncs en curso: pasa a
`syncing` con el primero y toma el resultado del último.

## Alternativas para una etapa posterior (no implementar en la primera etapa)

1. **Realtime de Supabase.** El servidor avisa de cambios y la app se actualiza al instante. Es lo más inmediato, pero exige una suscripción por tabla y más trabajo para mantenerla, sobre todo con RLS y la vista de trabajador.
2. **Polling mientras la pantalla está abierta.** Un pull cada 30–60 s solo en el listado visible. Es simple, pero gasta batería y datos.
3. **Pull al hacer foco en la ventana de la app,** sin tocar cada pantalla. Menos código, pero menos preciso que por pantalla.

Recomendación para cuando haga falta: Realtime, si un trabajador debe ver un turno nuevo en segundos.

Relacionado: [[worker-link-management]], [[worker-role-scope]].
