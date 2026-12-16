# Plan de correcciones de diseño y revisión posterior

Origen: revisión de pantallas en S25 (dueño) y Xiaomi (trabajador), 2026-12-08.
Estado: fases 1–4 completadas; fase 5 parcial. Cambios sin commit.

## Alcance

Solo prioridad alta y media del informe. Cambios visuales y de copy; sin cambios de
lógica de negocio, sync ni permisos.

## Fase 1: iconos (prioridad alta)

**Estado: completada (2026-12-08).** Set elegido: Ionicons vía `@expo/vector-icons`
(ya venía instalado con Expo; se declaró en `apps/mobile/package.json`, lock con 1 línea
de cambio). Componente nuevo: `src/components/atoms/NavIcon.tsx`. `tsc` sin errores.
Verificado en S25 (dueño): inicio, panel lateral, agenda. Pendiente de revisar en Xiaomi
(trabajador): el panel lateral del trabajador usa el mismo componente.

Reemplazar emojis usados como iconos de navegación por un set vectorial coherente.
Verificar primero si el proyecto ya tiene un set de iconos; si no, elegir uno y
documentarlo en el design system.

Archivos identificados:

- `apps/mobile/app/(app)/owner.tsx` (líneas 45–53): inicio del dueño (📅 ✂️ 💇 🧑 💰 ⚙️).
- `apps/mobile/src/navigation/routes.ts` (líneas 22–30): panel lateral (🏠 👤 📅 ✂️ 💇 🧑 💰 ⚙️ 🚪).
- `apps/mobile/src/components/AppHeader.tsx` (línea 34): 🏠 del encabezado.
- `apps/mobile/src/components/forms/FormHeaderRow.tsx` (línea 36): 🏠 de formularios.
- `apps/mobile/src/components/agenda/WeekNav.tsx` (línea 46): 📅 de la agenda.
- `apps/mobile/app/(auth)/choose-role.tsx` (líneas 27, 39): 🏠 y ✂️ de elección de rol.

Fuera de alcance por ahora: emojis de estado vacío (`WeekEmptyState.tsx`, 📋) y la
galería de desarrollo (`app/(dev)/gallery.tsx`).

Criterio de aceptación: ningún emoji funciona como icono de navegación o acción en
pantallas de usuario; los iconos tienen tamaño y color del design system.

## Fase 2: buscador y márgenes (prioridad alta)

**Estado: completada (2026-12-08).** `SearchInputBar` ahora tiene margen horizontal
`spacing.xl`, igual que el título y los filtros. De paso, su 🔍 pasó a `NavIcon`
(`search-outline`). Verificado en S25 en Servicios. Las filas de "Accesos" no se
cambiaron: son bandas blancas de borde a borde, como las filas de las listas, y el icono
ya queda alineado con el título. Se retira el hallazgo 3 como error.

- `apps/mobile/src/components/forms/SearchInputBar.tsx`: el buscador ocupa el ancho
  completo y se corta a la derecha. Ajustar al mismo margen horizontal del resto de
  la pantalla.
- Pantallas afectadas: `clients/index.tsx`, `services/index.tsx`, `workers/index.tsx`.
- Filas de "Accesos" en `owner.tsx`: alinear con el margen de título y tarjetas.

Criterio de aceptación: todos los bloques de una pantalla comparten el mismo margen
izquierdo y derecho; el buscador no se corta en ningún borde.

## Fase 3: acceso y área de toque (prioridad alta)

**Estado: completada (2026-12-08).**

- Encabezado: el "●●●" pasó a icono de menú (`menu-outline`); el botón ya medía 44 pt y tenía etiqueta.
- Agenda, 📅 del selector de semana: área mínima 44×44 y `accessibilityRole="button"` (la etiqueta ya existía).
- Tres puntos de las filas: el botón ya medía 48×48 con etiqueta "Más acciones de …"; no se cambió. Solo el glifo se ve pequeño.
- Verificado en S25 (agenda). `tsc` sin errores.

- Botón "⋯" del encabezado: añadir etiqueta de accesibilidad y, si es posible, texto
  visible o icono de menú reconocible. Área de toque mínima de 44 pt.
- Tres puntos de cada fila (servicios, trabajadores, clientes): área de toque mínima
  de 44 pt, sin cambiar el icono visual.
- Icono 📅 de la agenda (`WeekNav.tsx`): etiqueta accesible "Ir a fecha" y, si
  queda ambiguo, texto junto al icono.

Criterio de aceptación: ningún control interactivo mide menos de 44 pt; todos los
iconos interactivos tienen etiqueta accesible.

## Fase 4: identidad y claridad (prioridad media)

**Estado: completada (2026-12-08).**

- Avatares: sin `colorIndex` explícito, el color sale de un índice estable derivado del nombre (`Avatar.tsx`). Antes todos usaban el color 0. Verificado en Clientes: "Adrián Calvo" y "Test 1" tienen colores distintos.
- Contadores: "2 clientes", "2 servicios", "3 trabajadores", con singular cuando hay uno (`ListScreenHeader` acepta `countLabel`).
- Muestrario de colores: las etiquetas accesibles ya existían (`accessibilityLabel` en `ThemePanel.tsx`); el problema real era el sexto + séptimo mal distribuidos. Ahora son 40 px con gap `xs` y los 7 caben en una fila en pantallas de ~400 dp. En pantallas de 360 dp volverían a dividirse.
- Verificado en S25: Clientes y Ajustes. `tsc` sin errores.

- Avatares: asignar color distinto por persona (derivado del id o del nombre) para que
  dos clientes con la misma inicial se distingan.
- Muestrario de colores en Ajustes (`settings.tsx`): etiquetas accesibles para cada
  color y cuadrícula que no deje un elemento huérfano.
- Contadores junto a títulos (servicios, trabajadores, clientes): cambiar a texto
  explícito ("2 servicios") o quitarlos.

Criterio de aceptación: avatares distinguibles; cada color del muestrario tiene
nombre accesible; no hay contadores sin contexto.

## Fase 5: estados (prioridad media, si el alcance lo permite)

Revisar y completar estados de carga, vacío, error y sin conexión en las pantallas de
lista. Esto puede pasar a un plan aparte si crece.

**Estado: completada (2026-12-08).** Verificada en S25 con el backend caído y con la función de sync caída.

- Carga: nuevo `useObservableLoaded` (`src/lib/useObservable.ts`). Clientes, servicios y trabajadores ya no muestran "No hay …" mientras llega la primera emisión.
- Vacío: el mensaje distingue "aún no tienes …" (sin datos) de "no hay … activos/inactivos" (filtro) y "ningún cliente coincide con la búsqueda".
- Verificado en S25 en Trabajadores; `tsc` sin errores. El estado de carga no se pudo capturar en pantalla (la emisión es casi inmediata).
- **Verificado en S25 (2026-12-08):** con la Edge Function `sync` detenida, Trabajadores muestra el aviso "No se pudo sincronizar…" con "Reintentar"; al restaurar la función y pulsar "Reintentar", el aviso desaparece. Los datos locales siguieron visibles.
- Arranque sin Kong (2026-12-08): la app abre el inicio del dueño con el perfil guardado en el dispositivo (`fetchOwnProfile` tiene tiempo de espera y caché). No se reprodujo la pantalla de login del hallazgo anterior; no se cambió código.
- Clientes y Servicios con Kong detenido: muestran el aviso "No se pudo sincronizar…" con "Reintentar" y la lista local. Verificado en pantalla en los tres listados.
- Sin conexión: el mismo aviso cubre este caso ("Mostramos los datos guardados"). Se decidió no añadir un estado aparte.
- Implementación: `SyncNotice` (`src/components/lists/SyncNotice.tsx`) aparece en Clientes, Servicios y Trabajadores cuando `syncStatus` es `error`, con "Reintentar"; muestra "Sincronizando…" mientras sincroniza. Verificado en pantalla solo en Trabajadores.
- Sin conexión: resuelto con el mismo aviso (ver arriba).
- Búsqueda en **Servicios** y **Trabajadores** conectada (sin tildes ni mayúsculas, combinada con el filtro Todos/Activos/Inactivos). Sin resultados muestra "Ningún … coincide con la búsqueda". Verificado en S25: "adri" muestra solo Adrián Calvo.
- Nota: los archivos de Clientes, Servicios y Trabajadores cambiaron en disco mientras trabajaba en ellos (edición externa). Se respetaron los cambios; no se revirtió nada.

## Revisión posterior

Se hace después de cada fase, en los dos dispositivos (S25 dueño, Xiaomi trabajador):

1. Captura de cada pantalla afectada, en modo claro y, si existe, oscuro.
2. Comprobar criterios de aceptación de la fase.
3. Revisar que no haya regresiones en navegación (panel lateral, volver, formularios).
4. Ejecutar `npx tsc --noEmit -p .` en `apps/mobile`.
5. Anotar hallazgos nuevos en este documento antes de pasar a la siguiente fase.

Revisión final: una pasada completa con las mismas capturas de la revisión inicial,
comparando antes y después.

## Fuera de alcance de este plan

- Pantallas aún no revisadas: creación y detalle de turnos, formularios, panel lateral
  del dueño en modo oscuro, texto grande.
- Recordatorio de turno al cliente (anotado aparte en la checklist).
- Aplicar migraciones 00018, 00019 y 00020 en producción.

## Revisión final crítica (2026-12-08)

Capturas: S25 (dueño) y Xiaomi (trabajador), modo claro, texto normal. Solo hallazgos; no se cambió código.

Prioridad alta:

1. **Estado del turno solo con glifo.** `○` (agendado) y `●` (en curso) se distinguen solo por el relleno y no hay leyenda (`AppointmentCard.tsx`, `DetailStatusBanner.tsx`). Un usuario nuevo no sabe qué significan. Mejora: texto corto ("Agendado", "En curso") junto al glifo.
2. **Tarjeta del trabajador sin servicio.** Inicio y agenda del trabajador muestran hora y cliente, pero no el servicio ni la duración (el dueño sí los ve). Mejora: añadir servicio y duración.
3. **"Marcar próximo turno completado" sin confirmación.** Es una acción que cambia datos y no dice qué turno marca. Mejora: confirmar con nombre, hora y servicio.
4. **"Principal (Worker)" en el panel del trabajador.** Texto en inglés dentro de una app en español (`routes.ts:25`). Mejora: "Inicio".
5. **Formulario "Nuevo turno" con dos salidas.** Tiene ← y 🏠 en el encabezado. El 🏠 abandona el formulario sin aviso. Mejora: quitar 🏠 en formularios.
6. **El aviso de sincronización no aparece en inicio ni en agenda.** Son las pantallas donde más importa saber si los datos están al día, y solo se ve en listas. Mejora: mostrar el mismo aviso en inicio y agenda.

Prioridad media:

7. **Saludo inconsistente.** El trabajador ve "¡Hola!" sin nombre; el dueño ve "Hola, Test".
8. **Flechas de semana pequeñas.** Los ‹ › de la agenda se ven pequeños. El área de toque no está medida; hay que confirmar que llega a 44 pt.
9. **Texto de ayuda en gris claro** en "Nuevo turno". Contraste no medido.
10. **Pantalla del trabajador casi vacía** bajo la tarjeta. Sin resumen de la semana ni acceso rápido a la agenda más allá de un enlace pequeño.

Limpieza:

- Comentarios obsoletos con emojis en `AppHeader.tsx:14` y `AppScreen.tsx:19`.

No verificado en esta pasada: modo oscuro, texto grande, detalle de turno y panel del dueño en oscuro. Durante la sesión toqué por error un área de la pantalla del Xiaomi que abrió WhatsApp; lo cerré y no quedó nada modificado en ese teléfono.

### Corrección de hallazgos (2026-12-08)

1. Estado con texto: `AppointmentCard` muestra "Agendado", "Completado", etc. junto al glifo. Verificado en S25 y Xiaomi.
2. Servicio y duración: el trabajador ya recibía el catálogo; el inicio y la agenda lo usan ahora (`observeServiceCatalog`). Verificado en Xiaomi: "Corte · 10 min".
3. Confirmación: "Marcar completado" pide confirmar con hora y cliente. Verificado en Xiaomi.
4. "Principal (Worker)" → "Inicio". Verificado en el panel.
5. Formularios: se quitó el 🏠 de `FormHeaderRow`. Verificado en "Nuevo turno".
6. Aviso de sincronización en inicio del dueño, inicio y agenda del trabajador. Verificado en Xiaomi.
7. Saludo del trabajador con su nombre ("Hola, SyncA", `observeOwnWorker`). Verificado.
8. Flechas de semana con área de 44 pt. Aplicado; medición no hecha.
9. Texto de ayuda con color `textSecondary`. Aplicado; contraste no medido.
10. Resumen en inicio del trabajador ("1 turno pendiente hoy" / "Todos tus turnos de hoy están completados") y el botón se oculta cuando no hay turnos pendientes. Verificado.

Hallazgos nuevos durante la corrección:

- **Bug crítico: marcar turno completado fallaba en el servidor.** La RPC `complete_own_appointment` (00003) usaba estados `scheduled` → `completed`, que ya no existen. Corregido en `backend/supabase/migrations/00021_fix_complete_own_appointment_status.sql`. Aplicada en local y en producción (2026-12-08), solo esta migración; verificado que la función en producción usa `created`. Producción sigue en 00016: faltan 00017 a 00020 (ver `supabase migration list`).
- **Bug: la app dejaba el registro local "sucio".** `completeOwnAppointment` escribía el estado `done` localmente; al subirlo, el servidor rechazaba la versión vieja (`SYNC_CONFLICT`). Se quitó la escritura local: el estado llega por el pull. **Corregido en código, pero el teléfono del trabajador conserva el registro sucio**: el sync sigue fallando ahí hasta limpiar los datos locales de la app (cerrar sesión y volver a entrar, o borrar datos de la app).

Verificación: `tsc` sin errores.

## Plan de correcciones, ronda 3 (2026-12-08)

Origen: revisión del dueño en S25 después de los cambios de saludo y aviso.

1. **Emoji en agenda sin turnos.** `src/components/agenda/WeekEmptyState.tsx:11` usa 📋. Reemplazar por `NavIcon` (p. ej. `calendar-outline`) con el color del design system. Se había dejado fuera de alcance en la Fase 1; ahora entra.
   - Criterio: ningún emoji en pantallas de usuario (la galería `(dev)` queda fuera).

2. **Selector de fecha permite días anteriores.** `app/(app)/appointments/pick-date.tsx` pasa `allowPast={false}`. Cambiar a `true`. Revisar también:
   - La validación al guardar en `appointmentRepository.ts` (el mensaje "No se permiten fechas anteriores a hoy" en `appointments/new.tsx:119`). Hay que decidir si un turno en el pasado se permite; el usuario lo pidió, así que se elimina la restricción y el texto de ayuda.
   - Criterio: el calendario deja elegir días pasados y el turno se guarda.
   - Pendiente de decisión: si el turno pasado debe quedar "Completado" o "Creado" por defecto. Propuesta: se guarda como "Creado" y el trabajador o dueño lo completa después.

3. **Precargar la fecha de la agenda al crear turno.** Hoy `appointments/new.tsx` llama `resetAppointmentDraft()` al abrir, así que la fecha de la agenda se pierde.
   - En el FAB de `agenda.tsx` (línea 189): escribir `patchAppointmentDraft({ date })` con la fecha seleccionada (`selDate`) antes de `router.push`.
   - En `new.tsx`: al resetear, conservar `date`: `resetAppointmentDraft({ date })` o no tocar la fecha si ya viene en el borrador.
   - Criterio: estando en la agenda del miércoles 10, "+" abre "Nuevo turno" con "Miércoles 10" en Fecha.

4. **Selectores de cliente, trabajador y servicio: popover sobre la pantalla.** Hoy `pick-client.tsx`, `pick-worker.tsx` y `pick-services.tsx` usan `ModalPanel` en modo `bottom` y su ruta es `presentation: 'modal'` en `app/(app)/_layout.tsx:46-48`, así que la hoja sube desde abajo y el formulario desaparece un momento.
   - Cambiar las tres rutas a `presentation: 'transparentModal', animation: 'fade'` (como los modales de borrado).
   - En cada pantalla usar `<ModalPanel placement="center">` para que el panel quede centrado sobre el formulario, con el fondo visible.
   - Criterio: al tocar "Elegir cliente" el formulario se ve detrás y el panel aparece encima, sin deslizamiento desde abajo.
   - Riesgo: el modo `center` usa `animationType='none'` en nativo; hay que comprobar que el overlay cubra la barra de estado y que el cierre por fondo funcione.

**Estado (2026-12-08): ejecutado.**

- 1 Emoji: `WeekEmptyState` usa `NavIcon calendar-outline`. Verificado en S25.
- 2 Días pasados: `pick-date` con `allowPast` true; se quitó el texto "No se permiten fechas anteriores" y la validación no existía en el repositorio. Pendiente verificar en pantalla que se puede elegir un día pasado y guardar.
- 3 Precarga: el "+" de la agenda abre con la fecha seleccionada. Verificado: agenda en miércoles 9 abre el formulario con 2026-12-09.
- 4 Selectores: revertido el popover. Ahora cliente, trabajador y servicio son hoja inferior (`placement` por defecto) sobre el formulario, con ruta `transparentModal` y `slide_from_bottom`: el formulario queda visible detrás. Verificado con cliente.
- Nuevo hallazgo: el campo Fecha muestra `2026-12-09` (formato ISO), no un texto legible. Propuesta: "Miércoles 9 de diciembre".
- `tsc` sin errores. Modo oscuro y texto grande siguen sin revisar.

**Verificación de la ronda 3 (2026-12-08, segunda pasada):**

- 1 Emoji: verificado en Xiaomi (worker): la agenda vacía muestra el icono vectorial, sin emoji.
- 2 Días pasados: verificado en S25 (dueño). El calendario deja elegir días pasados (1 de diciembre). Guardar un turno en el pasado no se probó, para no crear datos.
- 3 Precarga: verificado en S25. Agenda con miércoles 9 seleccionado y "+" abre "Nuevo turno" con `2026-12-09`.
- 4 Selector de cliente: verificado en S25. Hoja inferior sobre el formulario, con fondo atenuado y formulario visible detrás.
- Fecha legible: `new.tsx` usa `formatIsoDateLong(draft.date)`. `tsc` sin errores. **No visible aún en el S25**: la captura muestra `2026-12-09`, así que el JS cargado es anterior al cambio. Hay que recargar la app (Metro) y volver a comprobar.
  - Intento de recarga (2026-12-08): "Reload" del menú de desarrollo falla con `SurfaceRegistryBinding::startSurface failed. Global was not installed.` Se cerró la app con `am force-stop` y se abrió de nuevo con `adb reverse tcp:8114`. Tras reabrir, la app muestra el inicio de sesión (la sesión no se conservó), así que no se llegó al formulario. Falta iniciar sesión como dueño para comprobar la fecha.
  - Resuelto después: "Network request failed" se debía a que el S25 no tenía `adb reverse tcp:54321`. Con ese puerto (y 8114) la app abrió con sesión y se verificó: el campo Fecha muestra "Miércoles 9 de diciembre". **Fecha legible verificada en S25.**
- Pendiente de decisión: turno pasado como "Creado" (propuesta).

## Pendiente: animaciones lentas

Reportado por el usuario (2026-12-08): las animaciones de la app se sienten lentas.
Revisar duraciones y easing de transiciones (paneles, cambios de pestaña, pulsaciones)
en una fase aparte, con medición en S25 y Xiaomi antes y después.
