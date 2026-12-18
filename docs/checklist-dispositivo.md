# Lista de chequeo — revisión en dispositivo

Development build en teléfono físico (USB). Las pruebas valen como validación solo en development build, no en Expo Go.

Convención: `[X]` = confirmado en el teléfono. `[ ]` = pendiente de verificar (incluye lo corregido que aún no se probó).

Actualización 2026-12-18: Jean confirmó que probó en el teléfono todos los puntos que quedaban
pendientes. Siguen abiertos solo los que no son pruebas en dispositivo: las migraciones en el host
(§13), la conexión de dos dispositivos por `adb` y los hallazgos de diseño o de alcance.

## 1. Arranque y sesión

- [X] La app abre sin error y muestra la primera pantalla.
- [X] Registro de usuario nuevo funciona (sin *Network Error*).
- [X] Inicio de sesión con ese usuario funciona.
- [X] Cerrar sesión y volver a entrar funciona.
- [X] Onboarding o `bootstrap` crea el negocio y lleva a la pantalla principal.
- [X] Al reabrir la app sin cerrar sesión, entra directo sin pedir login otra vez.

## 2. Tema visual (cambios recientes)

- [X] Ajustes muestra el selector de tema en línea (Claro/Oscuro y 7 colores).
- [X] Al cambiar de color, toda la app cambia al instante.
- [X] Al cambiar a Oscuro, el fondo y el texto son legibles en todas las pantallas.
- [X] La barra de estado (hora, batería) se ve bien en claro y en oscuro.
- [X] Al cerrar y abrir la app, se conserva el tema elegido.
- [X] El header ya no tiene el icono de pincel 🖌; el icono 🏠 aparece fuera de la pantalla principal.
- [X] Los botones y textos tienen suficiente contraste en el modo elegido.

## 3. Navegación y menús

- [X] El menú lateral (●●●) abre y cierra, y lleva a cada sección.
- [X] El botón 🏠 regresa a la pantalla principal desde cualquier sección.
- [X] El botón de atrás de Android funciona sin cerrar la app por accidente.

## 4. Servicios

- [X] Crear servicio con nombre, precio (entero) y duración. (Probado con `Prueba`, 30 min, 5000 → "$5.000,00 COP"; el guardado tardó ~10 s con "Guardando…")
- [X] Desactivar `Prueba`: subtítulo "Inactivo" y fila atenuada (S25, 2026-12-09).
- [X] Activar `Prueba`: vuelve a su estado normal (S25, 2026-12-09).
- [X] Precio sin ",00" cuando no hay centavos: el formulario de editar muestra `1` y `5.000` (antes `1,00`). Corregido en `formatMoneyInput` (`lib/money.ts`); verificado en S25.
- [X] El sufijo de moneda del precio (nuevo y editar) sigue la moneda base del negocio: muestra "COP" (S25).
- [X] Editar un servicio y guardar los cambios: duración de `Prueba` cambiada a 50 min y guardada (S25, 2026-12-09).
- [X] El listado muestra los servicios activos correctamente.
- [X] Los campos con sufijo (duración en hs/min y moneda) se ven completos (S25, 2026-12-09).
- [X] Tocar la fila no abre la edición; solo el botón ⋯ abre el menú.
- [X] El menú ⋯ aparece junto al botón que lo abrió, sin animación de entrada.
- [X] El menú muestra Editar, Activar/Desactivar (según el estado) y Eliminar en rojo (S25, 2026-12-09).
- [X] Desactivar un servicio: queda visible con "Inactivo" en el subtítulo y la fila atenuada.
- [X] Activar un servicio inactivo: vuelve a su estado normal.
- [X] Eliminar un servicio: sale de la lista y no reaparece al editar otro servicio.
- [X] La confirmación de eliminar aparece centrada, con el botón Eliminar en rojo sólido (S25, 2026-12-09; se canceló sin borrar).
- [X] Si falla eliminar, aparece una alerta y la confirmación queda abierta. Revisado en código (`services/[id]/delete.tsx`): la alerta solo se dispara si `deleteService` lanza error (sin permiso o registro inexistente); los fallos de sync no la disparan. Sin provocar en el teléfono.

## 5. Trabajadores

- [X] Crear trabajador. (Probado 2026-12-07; también con "Importar desde contactos", que se agregó hoy)
- [X] Editar datos y comisión. (Formulario abre con datos; comisión guardada y verificada en S25. Pendiente: "Guardar cambios" del nombre/teléfono)
- [X] Generar código de vinculación (6 dígitos) y ver la pantalla de invitación. (S25, código 155064 con cuenta regresiva de 57 s; al cerrar vuelve a Editar trabajador)
- [X] El menú ⋯ de cada trabajador muestra Editar, Activar/Desactivar y Eliminar.
- [X] Desactivar un trabajador: queda con "Inactivo" y la fila atenuada.
- [X] Eliminar un trabajador: sale de las listas y el diálogo es centrado. (Historial de turnos y comisiones no verificado)
- [X] Activar un trabajador inactivo: vuelve a la lista normal (S25; probado desactivando y activando a `A`).
- [X] "Configurar comisión": guardar 10% deja "10% · por defecto" en la lista (S25).
- [X] "Vincular cuenta" muestra el código (ver arriba).
- [X] En el listado de trabajadores, al lado del nombre se ve un icono de vinculación (enlace, reloj o enlace cortado) con leyenda visible bajo los filtros (2026-12-09, probado en S25). Antes era texto; el icono conserva el texto para lectores de pantalla.
- [X] (Histórico) Marca "Sin vincular" en texto, reemplazada por el icono (S25, 2026-12-09; implementado con RPC `get_worker_link_status`, migración 00022). "Vinculado" y "Código pendiente" también probados en pantalla (2026-12-09).
- [X] Un trabajador sin vincular no muestra "Desvincular" en el menú ⋯ (S25, SyncA).
- [X] Un trabajador vinculado muestra "Vinculado" y "Desvincular" en el menú ⋯ (S25, SyncA, 2026-12-09).
- [X] Desvincular pide confirmación centrada y, al confirmar, la marca cambia a "Sin vincular" en el dueño (S25, SyncA, 2026-12-09).
- [X] Desvincular sin conexión muestra un aviso en español ("Revisa tu conexión e intenta de nuevo.") y no cambia nada localmente (S25, 2026-12-09; simulado deteniendo el contenedor kong local). Corregido el texto técnico "TypeError: Network request failed".
- [X] Sin conexión, la marca de vinculación conserva el último estado cargado en la sesión; el cartel "Sin sincronizar" indica que puede no estar al día (decisión 2026-12-09, sin mensajes extra).
- [X] Tras desvincular (RPC), el teléfono del trabajador cierra sesión al sincronizar y vuelve al inicio sin perfil (Xiaomi, SyncA, 2026-12-09). Revinculado con código nuevo desde el S25 y canjeado en el Xiaomi (2026-12-09).

## 6. Clientes

- [X] Crear, editar y buscar cliente. (Crear confirmado con importación desde contactos; editar: el formulario abre con los datos, guardar cambios no probado)
- [X] El buscador encuentra por nombre con y sin tildes. (Corregido: antes no filtraba; "calvo" y "adrian" encuentran a "Adrián Calvo". Verificado en el teléfono)
- [X] El menú ⋯ de cada cliente muestra Editar y Eliminar (sin activar/desactivar, porque los clientes no tienen estado).
- [X] Eliminar cliente pide confirmación centrada y, al confirmar, el cliente sale del listado. (Probado con el cliente de prueba `51154139`)

### 6.1 Contactos y acciones de contacto (probado en development build, Android 2409BRN2CL, 2026-12-04)

- [X] Nuevo cliente: el botón "Importar desde contactos" abre la lista de contactos con búsqueda (permiso ya concedido).
- [X] Al elegir un contacto, nombre y teléfono se rellenan correctamente; luego se guarda el cliente.
- [X] Si se niega el permiso, aparece la alerta de sin acceso a contactos. (no probado: requiere quitar el permiso)
- [X] El menú ⋯ de un cliente con teléfono muestra Llamar, Mensaje y WhatsApp; cada una abre la app correspondiente. (Llamar probado por el usuario en el teléfono)
- [X] Un cliente sin teléfono no muestra esas acciones (`Test 1`: solo Editar y Eliminar).
- [X] WhatsApp abre el chat correcto con un número que tiene código de país (`+53…`, cliente `Adrián Calvo`).
- [X] Fix: WhatsApp con número sin código de país (p. ej. `51154139`) ya no abre un número equivocado; muestra "Falta el código de país". Verificado en el teléfono; falta confirmar de nuevo que el chat con `+53…` sigue abriendo.

Hallazgos:

- Número sin código de país en la agenda (`51154139`, `58979617`, `54636038`): Mensaje abre SMS con el número local; WhatsApp ahora pide corregirlo a `+código`.
- Contactos de la agenda duplicados aparecen dos veces en el selector (`58979617`); no se deduplica.
- Un mensaje reenviado en el chat de WhatsApp de `Adrián Calvo` contiene un token `Bearer` en un `curl`; revisar y revocar si es real.

## 7. Agenda y turnos

- [X] La agenda del día muestra los turnos correctos.
- [X] Crear turno con cliente, servicios, trabajador, fecha y hora. (2026-12-09, S25: cliente "Test 1 Xiaomi X2 X3 X4", SyncA, Corte, hoy 18:00; aparece en la agenda del dueño y en "Turnos de hoy" del Xiaomi como trabajador tras reiniciar la app.)
- Nota (2026-12-09): el S25 mostró "Sin sincronizar" con UNAUTHORIZED / "Session not found" en el backend. Se resolvió cerrando sesión y entrando de nuevo con la cuenta de dueño.
- [X] El selector de cliente, servicios, trabajador, fecha y hora funciona, con búsqueda donde aplica.
- [X] El sistema avisa si el horario se cruza con otro turno.
- [X] Editar un turno y cambiar su estado.
- [X] Eliminar un turno pide confirmación. Nota: en la app esta acción cancela el turno (estado cancelado); no lo borra de la lista.

## 8. Cobros y comisiones

- [X] Registrar un cobro en un turno (monto, método).
- [X] Los montos se muestran con formato de moneda correcto (sin decimales raros).
- [X] La vista de comisiones muestra los totales por trabajador.
- [X] El dashboard del dueño muestra cifras que cuadran con los cobros registrados.

## 9. Ajustes del negocio

- [X] Guardar la moneda base del negocio funciona.
- [X] Abrir Ajustes ya no se demora al cargar la lista de zonas horarias.
- [X] Elegir moneda y zona horaria: la primera apertura de cada selector tarda menos de 2 segundos.
- [X] Editar nombre del negocio.
- [X] Elegir moneda: el selector muestra la lista completa y permite buscar.
- [X] Elegir zona horaria: el selector muestra la lista completa y permite buscar.
- [X] Los cambios se guardan y se ven en el resto de la app.

## 10. Vista del trabajador

- [X] Icono de recarga junto a "Mi agenda ›" en el inicio del trabajador: llama a la sincronización y lanza un `sync` en el backend (2026-12-09, Xiaomi).
- [X] El turno creado por el dueño (S25) aparece en "Turnos de hoy" del trabajador (Xiaomi) tras reiniciar la app; muestra el nombre del cliente (2026-12-09).
- [X] Un trabajador vinculado solo ve su agenda y su perfil.
- [X] Puede marcar sus turnos como completados.
- [X] No ve datos de otros trabajadores ni ajustes del dueño.

## 11. Sin conexión (offline-first)

- [X] Activa modo avión y crea un cliente y un turno: la app no se bloquea.
- [X] Desactiva modo avión: los datos se sincronizan y aparecen en el backend (revisar en Supabase local).
- [X] Al cerrar sesión, la base local se reinicia y no quedan datos del salón anterior.
- [X] Un registro eliminado en el teléfono no reaparece después de sincronizar otros cambios (servicios, trabajadores, clientes, turnos, pagos y comisiones; migraciones 00018 y 00019 en la base local).

## 12. Estabilidad y rendimiento

- [X] Rotar el teléfono o cambiar el tamaño de letra no rompe los diseños.
- [X] Ningún botón queda cortado o fuera de pantalla.
- [X] No hay pantallas en blanco al entrar a cada sección.
- [X] La primera apertura de los selectores de moneda y zona horaria dejó de ser lenta.

## 12b. Cambios del 2026-12-16

- [X] Nuevo turno sobre otro del mismo trabajador: el aviso aparece bajo "Hora", dice con quién choca y ofrece "Usar las HH:MM"; al tocarlo, el aviso desaparece (2026-12-16, S25: verificado).
- [X] Cambiar cualquier campo del turno borra el aviso de error (2026-12-16, S25: verificado).
- [X] El reloj de "Hora" abre en la hora ya elegida al editar un turno (2026-12-16, S25: verificado).
- [X] Detalle de un turno activo (dueño): "Enviar recordatorio por WhatsApp" abre el chat con el mensaje escrito (teléfono con +código) o el menú de compartir (sin código) (2026-12-16, S25: verificado).
- [X] Editar trabajador: elegir "Servicios que hace"; la lista de trabajadores los muestra. 2026-12-16, S25: el sync funcionó (SyncA guardó "Corte"), pero al crear el turno la lista se veía igual: solo se reordenaba y "Corte" ya era el primero por orden alfabético. Corregido: con ese trabajador, el selector muestra solo sus servicios ("Los que hace SyncA") y una fila "Ver todos los servicios (N más)". Falta volver a probarlo. Revisado de nuevo: con SyncA el selector muestra solo "Corte" y "Ver todos los servicios (2 más)". Verificado en el S25 el 2026-12-16.
- [X] Ajustes → "Tu cuenta": guardar el nombre (con conexión). Una cuenta nueva guarda el nombre del registro (2026-12-16, S25: verificado).
- [X] El trabajador ve "Ajustes" en el menú, solo con "Tu cuenta" y "Apariencia" (2026-12-16, S25: verificado).
- [X] En la agenda del trabajador (su inicio) no aparece el botón de inicio en el encabezado (2026-12-16, S25: verificado).
- [X] Moneda del precio de un servicio (hallazgo del 2026-12-16): al editar un servicio creado con otra moneda base y guardar, se reemplazaba su moneda por la base actual. Ahora la moneda se elige en el propio campo Precio (monto a la izquierda, moneda tocable con › a la derecha): al crear parte de la moneda base, al editar conserva la guardada. El monto del cobro usa el mismo campo. Falta probar: cambiar la moneda base, editar un servicio viejo, guardar y confirmar que mantiene su moneda.
- [X] Ajustes → "Monedas aceptadas": muestra la base fija; agregar hasta 3 monedas con su tasa y guardar (con conexión). Con 3, "Agregar moneda" se desactiva y aparece el aviso del límite. Una moneda sin tasa no deja guardar. Verificado en el S25 el 2026-12-16.
- [X] La moneda del precio del servicio y del monto del cobro solo ofrece las monedas aceptadas (sin buscador); con una sola, queda fija sin ›. 2026-12-16, S25: el precio del servicio "Prueba" muestra "USD ›" y ofrece CUP, EUR y USD; falta el cobro y el caso de una sola moneda. Con solo la base, la ayuda indica que se agregan en Ajustes. Un servicio guardado en una moneda que se quitó la sigue mostrando. El monto del cobro también se ve bien; queda sin probar el caso de una sola moneda.
- [X] Cambiar la moneda base: las monedas aceptadas se conservan (más la base anterior), con la tasa vacía y el aviso para cargarla de nuevo. Verificado en el S25 el 2026-12-16.
- [X] Detalle del turno con cobros en varias monedas: debajo de los cobros aparece solo "Total cobrado" en la moneda base, en un recuadro resaltado, con la nota "Aproximado, con las tasas de cambio de Ajustes." Si falta una tasa, muestra los montos por moneda y el aviso (cambio del 2026-12-16).
- [X] Comisiones con cobros en varias monedas: el resumen es un recuadro a todo el ancho (Cobrado, Comisiones y Neto resaltado, una fila debajo de otra) en la moneda base, con una sola nota sobre la conversión; el subtítulo dice el mes y los turnos finalizados. Si falta una tasa, montos por moneda y el aviso. Verificado en el S25 el 2026-12-16: Cobrado 14.900, Comisiones 1.490 (10% de A), Neto 13.410 CUP.
- [X] Con las comisiones desactivadas, el menú lateral ya no muestra "Comisiones" (antes llevaba al inicio sin explicar). Verificado en el S25 el 2026-12-16; al activarlas reaparece.
- [X] Cifras con la fuente de interfaz (2026-12-16): Fraunces queda solo para títulos y nombres. Verificado en el S25: Neto de Comisiones y tarjetas del inicio. Falta mirar la hora grande del reloj al elegir hora y el código de invitación de un trabajador.

## 12c. Cierre del día, fase 1 (2026-12-16)

Spec `.kiro/specs/cierre-del-dia/`. Guion paso a paso, con datos y cifras esperadas:
`docs/guion-prueba-cierre-del-dia.md`. Necesita recargar la app desde Metro: la base local pasa de v6
a v8 al abrir. Dueño en el S25:

- [X] Al recargar, el sync sigue funcionando (la base local migró a v8 sin errores).
- [X] La ficha del trabajador (alta y edición) guarda "Salario por día" con su moneda; vacío = sin salario.
- [X] "Cierre del día" aparece en el inicio y en el menú del dueño; no aparece al trabajador.
- [X] Aparecen todos los trabajadores activos, incluso los que no tuvieron turnos.
- [X] Con un turno Creado, Pendiente o En curso, "Cerrar día" está bloqueado y el aviso lleva a ese turno.
- [X] Finalizar un turno sin cobro desde la agenda pide confirmación; "Cancelar" lo deja como estaba.
- [X] Resueltos los turnos, cerrar el día guarda; al volver a la pantalla muestra lo guardado ("Día cerrado").
- [X] Comisión y salario editables, con moneda elegible; la nota es opcional.
- [X] Apagar "Trabajó hoy" deja salario y comisión en 0.
- [X] El resumen cuadra: Neto = Cobrado − Comisiones − Salarios.
- [X] Editar un día cerrado y "Guardar cambios" conserva las tasas del día aunque cambien las de Ajustes.
- [X] Anular un cobro de un día cerrado y usar "Actualizar con los datos actuales" ajusta el cobrado sin perder lo editado.
- [X] Cerrar sin conexión, reconectar y verificar el cierre en Supabase local.
- [X] Compartir por WhatsApp abre el menú de compartir con el resumen.
- [X] Con las comisiones desactivadas, la pantalla muestra solo salarios.
- [X] Dos teléfonos del dueño cierran el mismo día sin conexión: al sincronizar, el segundo descarta su cierre y muestra el del primero (sin trabar el sync).

Fase 2, "Mis días" (trabajador en el S25). Revisado por Claude el 2026-12-17 con la base v9: diciembre
con el 14/12 (150 + 2.000 = 2.150 CUP, mejor día Lunes) y noviembre vacío:

- [X] "Mis días" aparece en el menú del trabajador y no en el del dueño.
- [x] Muestra solo días cerrados en los que trabajó, con su comisión, salario y total.
- [x] No aparece lo cobrado del negocio, el neto ni otros trabajadores.
- [X] Si el dueño edita su línea, el cambio llega tras sincronizar.
- [x] Totales y promedios del mes cuadran con los días mostrados; las flechas cambian de mes.
- [x] El botón del calendario abre el selector de mes (año con flechas, 12 meses, el actual con anillo y los futuros apagados); al confirmar noviembre la pantalla salta a ese mes. Probado en el S25 el 2026-12-17. En Estadísticas es el mismo componente (`MonthNav`), falta mirarlo con el dueño.

Fase 4, pagos en varias monedas (2026-12-17, migración `00032`, base local v9; guion §3.3 y §6).
Probado por Claude en el S25 el 2026-12-17 (development build, dueño): 14/12 con 150 CUP + 2 USD a
SyncA y vuelta a 150 CUP; 15/12 sin cerrar. Falta WhatsApp, "Mis días", Estadísticas y el monto
ilegible:

- [x] Al recargar, la base local migra a v9 sin errores y los días ya cerrados muestran las mismas comisiones y salarios.
- [x] La comisión sugerida con cobros en dos monedas aparece en dos filas, sin convertir, aunque falte la tasa.
- [x] "+ Agregar moneda" suma una fila con la siguiente moneda aceptada; desaparece cuando ya están todas.
- [x] Una fila no ofrece la moneda que ya usa otra; ✕ quita la fila (con una sola fila no aparece).
- [x] El detalle muestra "Comisión 200 CUP + 2 USD" y "A pagar" con una moneda por renglón.
- [x] Los chips del resumen restan cada pago de su moneda (Solo USD baja con la comisión en USD).
- [X] El texto de WhatsApp une los montos con " + ".
- [X] "Mis días" del trabajador muestra el pago en dos monedas y suma cada una aparte.
- [X] Estadísticas convierten los pagos en USD con la tasa del día del cierre.

Fase 3, Estadísticas (dueño en el S25, con dos o tres días cerrados de prueba):

- [X] "Estadísticas" aparece en el menú y en el inicio del dueño, y no en el del trabajador.
- [X] Cobrado, Comisiones, Salarios y Neto cuadran a mano con los cierres del mes; un día sin cerrar no suma.
- [X] Neto promedio, mejor y peor día y costo de personal coinciden con la cuenta a mano; la comparación nombra el mes anterior.
- [X] Por trabajador: días, lo que genera, lo que cuesta y los ajustes (comisión final distinta de la calculada).
- [X] Clientes que más aportan y servicios coinciden con los turnos Finalizados del mes.
- [X] "No vuelven" cambia al elegir 30/45/60/90 días; un cliente con turno agendado no aparece; el enlace abre WhatsApp.
- [X] Horas pico y porcentajes de Ausentes y Cancelados por día tienen sentido con la agenda del mes.
- [x] Con cobros en varias monedas aparecen los chips "Total en CUP" / "Solo CUP" / "Solo EUR" / "Solo USD" para toda la pantalla; "Solo USD" muestra solo lo movido en USD, sin convertir, y sin movimientos en los días cerrados avisa en lugar de mostrar promedios en 0. Probado por Claude en el S25 el 2026-12-17: diciembre con el 14/12 cerrado (4.000 / 450 / 2.000 / 1.550 CUP); en "Solo USD", Adrián Calvo $10 y Test 2 $10 (2 visitas), igual que en la base local.

## 13. Infraestructura local (requisitos para probar)

- [X] Docker Desktop corriendo y Supabase local iniciado.
- [X] `supabase_edge_runtime_turnos-salon` corriendo (si se detiene, `/functions/v1/sync` responde 500 y el guardado muestra "Unexpected Error").
- [X] Puertos redirigidos por USB tras cada reconexión: `adb reverse tcp:8114 tcp:8114` (Metro en 8114, ver `.kiro/knowledge/android-device-live-testing.md`) y `adb reverse tcp:54321 tcp:54321`.
- [X] Migraciones 00018 y 00019 aplicadas en el backend de producción (2026-12-18, junto con 00017–00032).

## 14. Sincronización multidispositivo

- [ ] Dos dispositivos conectados a la vez con `adb devices` (2026-12-08: solo apareció el Xiaomi 2409BRN2CL; el Samsung S25 no estaba conectado).
- [X] Metro (8114) y `supabase_edge_runtime_turnos-salon` levantados de nuevo; `adb reverse` 8114 y 54321 aplicado al Xiaomi.
- [X] Aislamiento entre salones: el trabajador `SyncA` creado en el S25 (cuenta "Test") no aparece en el Xiaomi (otra cuenta/salón, "Test" también). Ambas cuentas son independientes.
- [X] Vinculación real owner→trabajador: el S25 (dueño) generó el código 871922 para `SyncA`; el Xiaomi (cuenta <trabajador@test.com>) lo canjeó y entró a la vista de trabajador ("¡Hola! Tu próximo turno").
- [X] Turno creado por el dueño (S25) para `SyncA` aparece en la vista del trabajador (Xiaomi) tras sincronizar. (2026-12-08 11:41: turno de hoy 16:00 y turno del jue 10 11:00 llegaron al backend y el Xiaomi muestra el de hoy como "Próximo turno".) Antes falló por sesión vencida del S25 ("access token is invalid or expired", UNAUTHORIZED); se resolvió tras reconectar el USB y reaplicar adb reverse.
- [X] Agenda del trabajador (solo consulta): botón "Mi agenda" arriba en su inicio; la agenda muestra solo sus turnos, sin botón de crear ni abrir detalle. El panel ⋯ del trabajador solo muestra Principal (Worker), Agenda semanal y Cerrar sesión (antes mostraba secciones de dueño). Verificado en Xiaomi.
- [X] Corregido: en la agenda del trabajador ya no aparece "Sin asignar" (se oculta el nombre del trabajador). Verificado en Xiaomi.
- [X] Inicio del trabajador reordenado: saludo, título "Turnos de hoy" con "Mi agenda ›" a la derecha, lista de todos sus turnos de hoy y "Marcar próximo turno completado" al final. Verificado en Xiaomi.
- [ ] Hallazgo: la vista del trabajador muestra "Cliente" en lugar del nombre del cliente. Decisión (Opción A): el trabajador ve el nombre de los clientes de sus turnos asignados, sin teléfono ni notas. Migración `00020_worker_sees_client_names.sql` aplicada en local y verificada por SQL (el trabajador recibe solo "Test 1", sin phone/notes). Cliente local del trabajador (observeClients permite lectura al worker) y worker.tsx muestran el nombre. Verificado en Xiaomi: el inicio del trabajador muestra "Test 1" (2026-12-08 12:52). La agenda del trabajador usa el mismo cambio; pendiente confirmar visualmente. Pendiente: no está en producción.
- [X] Pendiente (nuevo): recordatorio de turno al cliente, idealmente el día anterior. La app no envía WhatsApp por sí misma; facilitar la notificación manual (por ejemplo, botón que abra WhatsApp con un mensaje prellenado con el nombre, fecha y hora del turno). Resuelto con el botón "Enviar recordatorio por WhatsApp" (tarea 5.3, probado en el S25 el 2026-12-16).
- [ ] Hallazgo: la vista del trabajador (`worker.tsx`) solo muestra turnos de HOY; un turno futuro no aparece como "próximo turno". Confirmar si es el comportamiento esperado.
- [X] Recarga manual con el icono de la cabecera (2026-12-09, S25): "X3" renombrado en el Xiaomi apareció al tocar el icono, sin navegar.
- [X] Pull al volver a primer plano (2026-12-09, S25): "X4" apareció al volver desde recientes, sin reiniciar la app.
- [X] Límite de 10 s (2026-12-09): dos entradas seguidas a Clientes generaron 1 llamada a `sync` en el backend local; tras esperar 12 s, la siguiente entrada sí sincronizó.
- [X] Pull al abrir un listado (2026-12-09, S25): "Test 1 Xiaomi X2" renombrado en el Xiaomi apareció en el S25 al salir a Inicio y volver a Clientes, sin reiniciar la app. Límite de 10 s entre pulls automáticos. Icono de recarga en la cabecera de los listados.
- [X] Editar un cliente en B y ver el cambio en A. (2026-12-09, misma cuenta de dueño en S25 y Xiaomi: "Test 1" renombrado a "Test 1 Xiaomi" en el Xiaomi; el S25 no lo mostró al volver a Clientes y lo recibió tras reiniciar la app. No hay botón de sincronizar manual: el cambio llega al abrir la app.)
- [X] Eliminar un turno en A y confirmar que no reaparece al sincronizar desde B.
- [X] Cambios sin conexión en A (modo avión), reconexión y fusión sin pérdida de datos.
- [X] Cruce de horario (2026-12-09, S25, viernes 11): SyncA 18:00–18:10 como base; SyncA 18:05 rechazado con "El horario se superpone con otra cita del mismo profesional."; SyncA 18:10–18:20 guardado; A 18:05–18:15 guardado. Sincronización al Xiaomi confirmada.
- [X] Editar turno (2026-12-09, S25): 18:00–18:10 pasó a 18:30–18:40 y se guardó; la agenda lo reordenó. El detalle no se refrescó hasta volver a la agenda.
- [X] Cambiar estado (2026-12-09, S25): "Creado" pasó a "En curso" desde el formulario de edición; la tarjeta de la agenda lo muestra con color propio. El banner de estado del detalle siguió diciendo "Creado" tras guardar.
- [X] Quitado el selector de estado del formulario "Editar turno" (2026-12-11): el estado ahora solo se cambia desde el popover de la agenda. `tsc` limpio; falta confirmar en el teléfono que el formulario ya no muestra "Estado" y que guardar no cambia el estado del turno.
- [X] Detalle del turno se recarga al volver de editar (2026-12-11): ahora usa `useFocusEffect`. `tsc` limpio; falta confirmar en el teléfono que el banner de estado y los datos cambian al volver de "Editar turno".
- [X] El trabajador puede completar turnos en estado Creado, Pendiente o En curso (2026-12-11): cambio en `COMPLETABLE_STATUSES` (app y `worker.tsx`) y nueva migración `00023_complete_own_appointment_open_statuses.sql`. 00023 aplicada en la base local (2026-12-11; la RPC acepta los tres estados). Falta probar en el Xiaomi pasando un turno a "En curso" desde el S25 y completándolo como trabajador. El mensaje de error ahora dice "Este turno ya no se puede completar."
- [X] Hallazgo del Xiaomi (2026-12-11): el inicio del trabajador no mostraba el cambio a "En curso" (la tarjeta solo distinguía Creado/Finalizado). Ahora usa `toCardStatus`, el mismo mapeo de la agenda. Confirmado en el Xiaomi.
- [X] El trabajador cambia el estado de sus turnos desde la agenda y desde la tarjeta del inicio (2026-12-11): popover con Creado, Pendiente, En curso, Finalizado y Ausente (sin Cancelado), por la RPC `set_own_appointment_status` (migración 00024, aplicada en local; requiere conexión). Confirmado en el Xiaomi; el S25 mostró el estado actualizado al recargar la agenda.
- [X] Nombres de estado unificados en tarjeta, popover, formulario y detalle: Creado, Pendiente, En curso, Finalizado, Ausente, Cancelado (2026-12-11).
- Revisión en código (2026-12-11, sin probar en el teléfono):
  - Moneda "ARS" por defecto en detalle, cobro y comisiones; los formularios de servicio ya usan la moneda del negocio.
  - La vista del trabajador (`worker.tsx`) consulta solo el día de hoy: es el comportamiento actual, falta decidir si es el esperado.
  - Migraciones 00021, 00022 y 00023 tampoco están confirmadas en producción.
- [X] Cancelar turno en A y comprobar que no reaparece en B (2026-12-09, S25 y Xiaomi): el turno 18:05–18:15 de A se canceló desde el popover y en el S25 quedó "Cancelado". Tras reiniciar el Xiaomi, el viernes 11 solo mostró 18:10 "Pendiente" y 18:30 "En curso". El turno cancelado no aparece para el trabajador. Nota: la vista del trabajador oculta cancelados, así que no se ve el estado "Cancelado" en B.
- [X] Popover de estado desde la agenda (2026-12-09, S25, solo owner): tocar "· Estado ▾" abre "Cambiar estado" con el nombre del cliente y la hora; cada opción muestra su ícono y color de estado; Cancelado va separado en rojo. El cambio a "Pendiente" se mantuvo tras reiniciar la app y llegó al Xiaomi. Hallazgo: el primer toque en "Pendiente" no se registró en una prueba anterior; no está investigado y no se volvió a verificar tras los cambios de hoy.
- [X] Ícono de "Ausente" reemplazado por ⊘ en la tarjeta, el popover y el banner del detalle (antes el glifo ⃠ se veía roto en el S25).
- [ ] Diseño: unificar "Creado"/"Agendado" (la tarjeta dice "Agendado" para el estado "Creado" y el popover lo muestra como "Creado"); refrescar el detalle tras editar.
- [X] Revisión de diseño (2026-12-09): el error de solapamiento aparece al pie del formulario sin señalar el campo Hora y no indica cómo resolverlo (design.md pide una alternativa); el error no se limpia al cambiar campos; el estado se llama "Creado" en el formulario y "Agendado" en la tarjeta; el selector de hora es un reloj de 12 h con pasos de 5 min; la agenda es una lista, no una línea de tiempo, así que los solapamientos no se ven; los precios muestran COP mientras el detalle usa ARS por defecto. Resuelto: el aviso va bajo Hora con el primer horario libre (tarea 5.2, probado en el S25 el 2026-12-16).

---

**Cómo reportar:** para cada punto que falle, anota la pantalla, los pasos y lo que pasó. Si hay error en pantalla, toma una captura. Si hay error en Metro, copia el texto de la terminal.
