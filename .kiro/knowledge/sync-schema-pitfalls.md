---
area: Sync y backend
tipo: Canónico
resumen: "Gate de versión de sync_pull, trigger compartido, columnas explícitas de sync_apply_record, técnica para editar SQL grande y modelo de comisiones."
actualizado: 2026-12-15
---

# Trampas del sync y del schema (migraciones 00014–00016)

Tres bugs del servidor encontrados al ejecutar el sistema de verdad en local
(2026-11-19). Ninguno lo detectaban `tsc`, el build ni los tests de dominio: todos
aparecieron recién al hacer push/pull contra Postgres. Es la lección transversal:
**verde en CI no dice nada del sync**.

## 1. `sync_pull` tiene un gate de versión de schema

```sql
IF p_schema_version NOT IN (1, 2) THEN
  RAISE EXCEPTION 'SYNC_INPUT: unsupported local schema version'
```

Subir `SCHEMA_VERSION` en `packages/models/src/schema.ts` **rompe TODA la
sincronización** hasta que una migración nueva amplíe esa lista. El síntoma es
engañoso: la app sigue funcionando offline-first y guardando en local, pero nada
llega al servidor, y los logs del edge runtime sí muestran las llamadas a `sync`.

**Regla:** cada bump de `SCHEMA_VERSION` necesita su migración que amplíe el gate.
Corregido en `00014` (acepta 1–3) y `00016` (acepta 1–4).

## 2. El trigger `validate_business_relationships()` y el cortocircuito que no existe

```sql
-- MAL: PL/pgSQL evalúa la expresión completa, así que debe resolver
-- NEW.worker_id incluso cuando el trigger corre sobre `payments`.
IF TG_TABLE_NAME = 'user_profiles' AND NEW.worker_id IS NOT NULL THEN
```

El trigger está en `user_profiles`, `appointments` y `payments`. Como `payments` no
tiene `worker_id`, **toda inserción de pago fallaba** con
`record "new" has no field "worker_id"`. O sea: la feature de cobros entera era
inutilizable del lado del servidor y nadie lo había notado.

**Regla:** en un trigger compartido entre tablas, el acceso a una columna va ANIDADO
dentro de la rama de su tabla, nunca en la misma expresión que `TG_TABLE_NAME`.
PL/pgSQL planifica la sentencia recién al entrar en la rama.

El mismo trigger exigía `service_id` y `worker_id` siempre presentes, contradiciendo
a `00010`, que los volvió opcionales (turnos "Sin asignar" y servicios múltiples por
tabla puente). Ahora solo se validan cuando vienen con valor. Corregido en `00015`.

## 3. `sync_apply_record` lleva listas de columnas EXPLÍCITAS por tabla

El push no es genérico: hay una rama `WHEN '<tabla>' THEN` con `INSERT ... SELECT ...
FROM jsonb_to_record(p_record) AS source(...)` y otra para el `UPDATE`, con los nombres
de columna escritos a mano.

Consecuencias:

- Agregar una **columna sincronizada** a una tabla existente obliga a editar su rama,
  además del schema local. Si no, el dato nunca sube.
- Agregar una **tabla sincronizada** obliga a tocar: la tabla + trigger + RLS, las
  allowlists de `sync_raise_write_failure` y `sync_apply_soft_delete`, las tres listas
  de `sync_push` (`v_mutable_tables`, `v_all_tables`, `v_apply_order`), dos bloques de
  `sync_pull` (pull inicial e incremental), `TABLE_NAMES` en
  `backend/supabase/functions/sync/index.ts` y en `apps/mobile/src/database/sync.ts`,
  el schema local + `SCHEMA_VERSION` + paso de migración, y el gate de versión.

En cambio **`sync_pull` usa `to_jsonb(fila)`**, así que en la dirección pull una columna
nueva viaja sola. De ahí que el flag `commissions_enabled` de `00013` funcionara al
bajar sin tocar nada más.

## Técnica para editar funciones SQL grandes sin transcribirlas

Reproducir a mano una función de 10.000 caracteres es donde se introduce drift. Lo que
funcionó: **extraer la definición viva, inyectar el cambio con aserciones, y escribir la
migración nueva**.

```js
// pg_get_functiondef da la definición real desplegada
const sql = `SELECT pg_get_functiondef(p.oid) FROM pg_proc p
  JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='${name}';`;
// ...y cada inyección valida su anclaje:
function replaceOnce(text, find, replace, label) {
  const parts = text.split(find);
  if (parts.length !== 2) throw new Error(`${label}: anclaje x${parts.length - 1}`);
  return parts[0] + replace + parts[1];
}
```

Si un anclaje no coincide, falla en vez de emitir SQL dudoso. Después hay que **releer
el archivo generado** y verificar: listas con la tabla nueva, ramas nuevas presentes,
gate de versión, y delimitadores `$function$` balanceados (2 por función).

Y verificar el resultado **ejecutando el sync real**, no solo aplicando la migración.

## Prueba de restricciones sin dejar datos

Patrón útil: un `DO $do$ ... $do$` con `BEGIN/EXCEPTION WHEN others` por caso, envuelto
en `BEGIN; ... ROLLBACK;`. Cada caso imprime OK o FALLA con `RAISE NOTICE` y la
transacción se revierte. Vive en `backend/supabase/snippets/`.

Ojo: una prueba que hace `SELECT ... FROM tabla LIMIT 1` para alimentar el insert da
`INSERT 0 0` si la tabla está vacía, y eso **parece un pase** cuando en realidad el
trigger nunca corrió. Sembrar los datos dentro de la misma transacción.

## Modelo de comisiones (tarea 15)

- La comisión **por defecto** de cada trabajador ya vivía en columnas de `workers` y ya
  sincronizaba: no hizo falta migración, solo exponerla en la UI. Conviene comprobar
  siempre si la rama de `sync_apply_record` ya incluye las columnas antes de diseñar.
- Las **excepciones por servicio** sí necesitaron tabla nueva (`00016`,
  `worker_service_commissions`), siguiendo el patrón de `appointment_services`.
- Cuando un turno tiene varios servicios con porcentajes distintos y un solo cobro, lo
  recaudado se reparte en proporción al **precio snapshot** de la tabla puente
  (`apportionAmount`, método del resto mayor, las partes suman exactamente el total).
  Los porcentajes se acumulan como **numerador entero** y se redondea UNA vez por turno:
  así, sin excepciones, el resultado es idéntico al de aplicar el porcentaje al total.
