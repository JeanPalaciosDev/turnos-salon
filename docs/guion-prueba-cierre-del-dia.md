# Guion de prueba en el teléfono: cierre del día, "Mis días" y estadísticas

Guion paso a paso para probar las fases 1, 2 y 3 del spec `.kiro/specs/cierre-del-dia/` (commit
`619550e`) y los ajustes de interfaz hechos durante la prueba (2026-12-17, sin commit): calendario
de la agenda, menú ⋯ en las pantallas de edición, estado editable en el detalle del turno, pie de
acciones en una sola fila, "Trabajó hoy" que conserva los montos y detalle de solo lectura del día
cerrado y resumen del cierre con selector por moneda. Incluye la fase 4 (2026-12-17, sin commit):
comisión y salario pagados en varias monedas (migración `00032`, base local v9). Cada paso dice
qué hacer y qué deberías ver. Al terminar, marca los puntos de
`docs/checklist-dispositivo.md` §12c (y los pendientes de §12b del final) y anota lo que falle.

Las cifras esperadas se calcularon con las funciones reales de la app. Suponen que en los días de
prueba no hay otros turnos ni cierres. Si los hay, la diferencia debe ser exactamente lo que ellos
aportan.

## 0. Preparación

Equipos:

- **S25**: cuenta del dueño.
- **Xiaomi**: cuenta del trabajador **SyncA** (vinculado con código de invitación).

Pasos:

1. Supabase local y `supabase_edge_runtime_turnos-salon` corriendo (`npm run doctor` en verde,
   debe decir `local v9, aceptada`).
2. Metro en 8114 y, en cada teléfono, `adb reverse tcp:8114 tcp:8114` y `adb reverse tcp:54321 tcp:54321`.
3. Recarga la app en los dos teléfonos.
   - **Esperado:** abre sin error y sincroniza. La base local pasó a v9 (desde v6, v7 u v8). Si
     falla aquí, copia el error de Metro y detente: lo demás depende de esto.
   - Si ya habías cerrado días antes de la fase 4, ábrelos: deben mostrar las mismas comisiones y
     salarios que antes de recargar (la app los convirtió a montos por moneda al migrar).
4. Carga los datos de los pasos 1 y 2 (tasa, fichas, turnos y cobros) con el script, desde la
   raíz del repo. Vuelve a correrlo cuando quieras reiniciar el escenario: deja los turnos y
   cobros como al principio y anula los cierres del 30/11, 14/12 y 15/12.

   ```powershell
   Get-Content backend/supabase/snippets/seed-guion-cierre-del-dia.sql -Raw | docker exec -i supabase_db_turnos-salon psql -U postgres -d postgres -v ON_ERROR_STOP=1
   ```

   Luego sincroniza los teléfonos. Si prefieres cargarlo a mano, sigue los pasos 1 y 2 como
   están; si no, solo revisa lo que dicen.
5. En el S25, **Ajustes**: moneda base **CUP**, USD aceptada con tasa **1 USD = 400 CUP** y
   comisiones activadas (el script ya lo deja así). Si usas otra tasa, cambia el 4.000 del día
   15 por 10 × tu tasa.
6. Agenda de los días **30/11, 14/12 y 15/12**: solo deben tener los turnos del paso 2. Si tienen
   otros de pruebas anteriores, cancélalos. Para llegar a cada día usa el botón del **calendario**
   de la agenda.
   - **Esperado:** el calendario abre una ventana con el mes; al elegir un día y confirmar, la
     agenda salta a esa semana con ese día seleccionado (no abre el alta de un turno).

## 1. Ficha del trabajador (S25)

Con el script, SyncA y A ya quedan así: haz solo los pasos 3 y 4.

1. Edita **SyncA**: comisión **10 %**, **Salario por día 2.000 CUP**. Guarda.
2. Edita **A**: comisión **10 %**, Salario por día **vacío**. Guarda.
3. Vuelve a abrir las dos fichas.
   - **Esperado:** SyncA conserva 2.000 CUP; A no tiene salario.
   - **Esperado en Editar trabajador:** abajo hay un solo botón, **Guardar**, a todo el ancho. Las
     demás acciones están en el **⋯** del encabezado (arriba a la derecha): Configurar comisión,
     Vincular cuenta y, separada y en rojo, Eliminar trabajador.
   - Toca un campo para que salga el teclado: el pie ocupa una sola fila y deja ver los campos.
   - Abre el ⋯ con el teclado visible: el teclado se cierra y aparece el menú. Toca fuera del menú
     para cerrarlo sin hacer nada.
4. En "Nuevo trabajador", el campo de salario aparece con su moneda (no hace falta guardar).
   - **Esperado:** el pie muestra **[ Cancelar ] [ Guardar … ]** en una sola fila, Cancelar a la
     izquierda.
5. Abre la edición de un **servicio**, de un **cliente** y de un **turno**.
   - **Esperado:** en las tres, un solo botón abajo y un ⋯ arriba con **Eliminar** (en rojo).
     Elegirlo pide la confirmación de siempre; puedes cancelarla.

## 2. Cargar los turnos (S25)

Clientes: **Test 1**, **Test 2** y **Test 3** (el script los busca por ese nombre exacto). Ponle a
**Test 3** un teléfono real tuyo: lo usa el enlace de WhatsApp del paso 5.5.

Con el script, los turnos y cobros ya están cargados: revisa la agenda de esos días y el
pendiente de abajo. Usan el primer servicio activo por nombre (hoy, "Corte").

| Día | Hora | Trabajador | Cliente | Cobro | Estado final |
|---|---|---|---|---|---|
| 30/11 (lun) | 10:00 | A | Test 2 | 10.000 CUP | Finalizado |
| 14/12 (lun) | 10:00 | SyncA | Test 1 | 1.000 CUP | Finalizado |
| 14/12 (lun) | 11:00 | A | Test 2 | 3.000 CUP | Finalizado |
| 14/12 (lun) | 12:00 | SyncA | Test 1 | — | Ausente |
| 15/12 (mar) | 10:00 | SyncA | Test 1 | 2.000 CUP | Finalizado |
| 15/12 (mar) | 16:00 | A | Test 2 | 5.000 CUP + 10 USD | Finalizado |
| 15/12 (mar) | 17:00 | A | Test 1 | — | Cancelado |
| 15/12 (mar) | 18:00 | SyncA | Test 1 | — | déjalo **En curso** por ahora |
| 20/10 (mar) | 10:00 | A | Test 3 | 1.000 CUP | Finalizado |

Registra los cobros antes de pasar cada turno a Finalizado.

- **Pendiente de §12b:** en el detalle del turno del 15/12 a las 16:00 aparece un solo recuadro
  **"Total cobrado" 9.000 CUP** con la nota "Aproximado, con las tasas de cambio de Ajustes."

## 3. Cierre del día, fase 1 (S25)

### 3.1 Día bloqueado y confirmación sin cobro

1. Abre **Cierre del día** desde el inicio (y comprueba que también está en el menú lateral). Ve
   al **15/12** con las flechas o el calendario.
   - **Esperado:** aviso de turno sin resolver con enlace al de las 18:00; "Cerrar día"
     desactivado. Aparecen SyncA y A, y también cualquier otro trabajador activo aunque no haya
     tenido turnos.
2. Toca el enlace: abre el detalle de ese turno.
   - **Esperado:** el recuadro de estado de arriba ("En curso") tiene una flecha ▾.
3. Toca el recuadro de estado y elige **Finalizado**.
   - **Esperado:** se abre la lista de estados con el cliente y la hora; al elegir Finalizado
     pregunta "¿Finalizar sin cobro?". Toca **Cancelar**: sigue En curso.
4. Repite y toca **Aceptar**.
   - **Esperado:** el recuadro pasa a Finalizado sin salir del detalle. Vuelve atrás: el Cierre
     del día ya no muestra el aviso y "Cerrar día" está activo.
5. (Opcional) Cambiar el estado desde la agenda sigue funcionando igual.

### 3.2 Cerrar el 14/12

1. Abre el **14/12**.
   - **Esperado en el borrador:** SyncA comisión **100** ("Según las reglas"), salario **2.000**;
     A comisión **300**, salario **0**.
   - **Esperado en el pie:** un solo botón, **Cerrar día**, sin ⋯.
   - **Esperado en el resumen:** la tarjeta de siempre (Cobrado, Comisiones, Salarios y Neto).
     Como ese día todo es en CUP, no hay chips de moneda ni nota de conversión.
2. Cambia la comisión de SyncA a **150** y escribe una nota corta en A. Toca **Cerrar día**.
   - **Esperado:** pasa al detalle del día cerrado. Cobrado **4.000**, Comisiones **450**,
     Salarios **2.000**, Neto **1.550**.
3. Sal y vuelve a entrar.
   - **Esperado:** dice "Día cerrado" y abre el **detalle**, sin campos para escribir. Una fila
     por trabajador que trabajó, con estas líneas, una debajo de otra: nombre; turnos y lo que
     cobró; **Comisión**; **Salario**; la nota (en cursiva). A la derecha, "A pagar".
   - SyncA: Comisión 150, Salario 2.000, A pagar **2.150**. A: Comisión 300, Salario 0, A pagar
     **300**, con su nota.
   - Abajo, el botón **Editar cierre** y a su derecha el **⋯**, en una sola fila.
4. Toca el **⋯**.
   - **Esperado:** se abre una hoja desde abajo titulada "Día cerrado" con la fecha y dos
     acciones: Compartir por WhatsApp y Actualizar con los datos actuales.
5. Elige **Compartir por WhatsApp**.
   - **Esperado:** abre el menú de compartir con el resumen (no hace falta enviarlo).
6. Toca **Editar cierre**.
   - **Esperado:** el subtítulo dice "Editando el día cerrado", vuelven los campos y el pie
     muestra **[ Cancelar ] [ Guardar cambios ]** en una sola fila, sin ⋯.
7. Cambia la nota de A y toca **Cancelar**.
   - **Esperado:** vuelve al detalle y la nota no cambió.
8. Entra otra vez a **Editar cierre** y cambia de día con las flechas.
   - **Esperado:** el otro día abre normal; al volver al 14/12 está en el detalle, sin cambios.

### 3.3 Cerrar el 15/12 y tasas congeladas

1. Abre el **15/12**.
   - **Esperado:** SyncA comisión **200**, salario **2.000**. A tiene la comisión en **dos filas**,
     **500 CUP** y **1 USD**, sin convertir, cada una con su ✕ para quitarla; "Según las reglas:
     $500 CUP + $1 USD"; salario **0**. Debajo de cada monto aparece **+ Agregar moneda** mientras
     quede alguna moneda aceptada sin usar (en A ya no, porque usa las dos).
2. Toca **Cerrar día**.
   - **Esperado:** sobre el resumen hay tres chips: **Total en CUP** (elegido), **Solo CUP** y
     **Solo USD**. Cada chip muestra la misma tarjeta con estas cifras:

     | Chip | Cobrado | Comisiones | Salarios | Neto |
     |---|---|---|---|---|
     | Total en CUP | 11.000 CUP | 1.100 CUP | 2.000 CUP | 7.900 CUP |
     | Solo CUP | 7.000 CUP | 700 CUP | 2.000 CUP | 4.300 CUP |
     | Solo USD | 10 USD | 1 USD | 0 USD | 9 USD |

   - La nota de abajo cambia con el chip: en Total, "Convierte USD a CUP con las tasas del día
     del cierre"; en Solo CUP o Solo USD, "Solo lo que se cobró y pagó en …, sin convertir".
   - Cambia de día y vuelve: si el otro día no tiene USD, vuelve a Total en CUP.
   - En el detalle, A muestra "Comisión $500 CUP + $1 USD" y, en "A pagar", **500 CUP** y **1 USD**
     en dos renglones (no se convierte: es lo que se le entrega de cada moneda).
3. En Ajustes cambia la tasa a **1 USD = 500 CUP**. Vuelve al 15/12, toca **Editar cierre**,
   cambia la nota de A y toca **Guardar cambios**.
   - **Esperado:** vuelve al detalle con la nota nueva. En Total en CUP, el Cobrado sigue en
     **11.000** (no 12.000): usa las tasas congeladas del día del cierre.
4. Vuelve a dejar la tasa en **400**.

### 3.4 Cerrar sin conexión y "Trabajó hoy" (30/11)

1. Activa el modo avión. Abre el **30/11**.
2. Apaga **"Trabajó hoy"** en SyncA.
   - **Esperado:** se ocultan su comisión, salario y nota, y el resumen baja los Salarios a 0.
3. Vuelve a encenderlo.
   - **Esperado:** el salario reaparece en **2.000**, no en 0 (la comisión sugerida es 0 porque
     ese día no tuvo turnos). Si los habías cambiado a mano, reaparecen tus valores.
4. Apágalo otra vez y toca **Cerrar día**.
   - **Esperado:** guarda sin conexión. Cobrado **10.000**, Comisiones **1.000**, Salarios **0**,
     Neto **9.000**. En el detalle SyncA no aparece como fila: queda en "No trabajaron: SyncA."
5. Toca **Editar cierre** y enciende "Trabajó hoy" en SyncA.
   - **Esperado:** el salario aparece en **2.000**, no en 0. Toca **Cancelar**.
6. Quita el modo avión y espera la sincronización. En Supabase Studio (`http://localhost:54323`),
   tabla `day_closings`, deben aparecer los tres cierres.

### 3.5 Comisiones desactivadas

1. En Ajustes, desactiva las comisiones y abre el 14/12.
   - **Esperado:** el resumen no tiene la fila Comisiones y las filas de los trabajadores muestran
     solo el Salario; "A pagar" es solo el salario.
2. Vuelve a activarlas.

### 3.6 Muchas monedas en el resumen (opcional)

1. En Ajustes acepta dos monedas más (por ejemplo EUR y MXN) con su tasa. En un día sin cerrar,
   registra un cobro en cada una.
   - **Esperado:** aparece un chip "Solo …" por moneda; si no caben, la fila de chips se
     desplaza de lado con el dedo. La nota de Total nombra todas las monedas que convierte.
2. Anula esos cobros y quita las monedas de prueba.

## 4. "Mis días", fase 2 (Xiaomi, SyncA)

1. Sincroniza (recarga o vuelve a primer plano). Abre el menú.
   - **Esperado:** aparece **"Mis días"** (y en el S25 del dueño no aparece).
2. Mes **diciembre 2026**.
   - **Esperado:** días 14/12 (comisión 150, salario 2.000, total **2.150**) y 15/12 (200 +
     2.000 = **2.200**). Resumen: Comisiones **350**, Salarios **4.000**, Total del mes **4.350**.
     Promedios: por día trabajado **2.175**, comisión por día **175**, tu mejor día **Martes**.
3. Revisa que **no** aparezca lo cobrado del negocio, el neto, ni A ni sus cifras.
4. Flecha al **noviembre**.
   - **Esperado:** vacío, porque el 30/11 no trabajó.
5. Toca el botón del **calendario**.
   - **Esperado:** se abre el selector de mes: el año arriba con sus flechas y los 12 meses;
     noviembre está elegido y diciembre tiene un anillo (es el mes actual). La flecha del año
     siguiente está apagada. Elige **Dic** y **Confirmar**: vuelve a diciembre. **Cancelar** cierra
     sin cambiar el mes.

## 5. Estadísticas, fase 3 (S25)

1. Abre **Estadísticas** desde el inicio (y comprueba que también está en el menú lateral). Mes
   **diciembre 2026**.
2. **Días cerrados**:
   - **Esperado:** subtítulo "2 días cerrados"; Cobrado **15.000**, Comisiones **1.550**,
     Salarios **4.000**, Neto **9.450**.
   - Neto promedio **4.725**, "−48 % frente a Noviembre 2026" (noviembre: 9.000).
   - Mejor día **Martes** (7.900), peor día **Lunes** (1.550); costo de personal **37 %**.
3. **Por trabajador**:
   - **Esperado:** SyncA primero: **2.175** por día; 2 días, genera **3.000**, cuesta **4.350**,
     1 ajuste (+50). Luego A: **600** por día; 2 días, genera **12.000**, cuesta **1.200**.
4. **Clientes que más aportan, servicios, horas pico y ausentes**: incluyen todos los turnos
   Finalizados del mes, también los de pruebas anteriores. Contrástalos con la agenda: Test 2 suma
   12.000 de los días de prueba y Test 1 3.000, más lo que ya tuvieran. El 14/12 (lunes) suma un
   Ausente y el 15/12 (martes) un Cancelado.
5. **Clientes que no vuelven** (Test 3, última visita el 20/10, hace 57 días):
   - Con **30** o **45 días**: aparece Test 3 con su enlace **WhatsApp**, que abre el chat.
   - Con **60** o **90 días**: no aparece.
   - Agenda a Test 3 un turno futuro (cualquier día después de hoy) y vuelve: ya no aparece.
6. **Chips de moneda** (aparecen porque el mes tiene cobros en USD, y en otras monedas si quedaron
   de pruebas anteriores). Las cifras de los pasos 2 a 5 son las de **Total en CUP**.
   - **Esperado:** debajo del mes, "Total en CUP", "Solo CUP" y "Solo USD" (más los de otras
     monedas), con una nota que dice qué convierte y con qué tasas.
   - **Solo USD:** solo lo cobrado y pagado en USD, sin convertir: el Cobrado del 15/12 en USD y lo
     que pagaste en USD ese día. Por trabajador aparece solo quien tuvo movimientos en USD;
     clientes y servicios suman solo sus cobros en USD.
   - Un chip de una moneda sin cobros ni pagos en los días cerrados muestra el aviso "En los días
     cerrados de este mes no hubo cobros ni pagos en …" en lugar de promedios en 0.
   - Vuelve a **Total en CUP** antes del paso siguiente.
7. Flecha a **noviembre**.
   - **Esperado:** 1 día cerrado, Neto **9.000**; sin comparación si octubre no tiene cierres.
   - Vuelve a diciembre con el botón del **calendario** (selector de mes, igual que en "Mis días").
8. En el Xiaomi (trabajador) comprueba que Estadísticas no aparece en el menú.

### 5.1 Noviembre con volumen (opcional, después del §5)

Llena y cierra todo noviembre para ver Estadísticas y "Mis días" con datos de un mes real. Cambia
las cifras de noviembre del paso 7 y la comparación del paso 2, y cierra el 30/11 (el §3.4 lo
necesita abierto: si quieres repetirlo, corre antes el script del §0).

```powershell
Get-Content backend/supabase/snippets/seed-noviembre-estadisticas.sql -Raw | docker exec -i supabase_db_turnos-salon psql -U postgres -d postgres -v ON_ERROR_STOP=1
```

Agrega los trabajadores **Laura** (15 % y salario 1.500 CUP) y **Marcos** (300 CUP fijos por
servicio), 20 clientes y unos 316 turnos de lunes a sábado, con cobros en CUP y USD y el cierre de
cada día. Es determinista: correrlo de nuevo deja lo mismo. Sincroniza los teléfonos después.

1. **Estadísticas**, mes **noviembre 2026**, **Total en CUP**.
   - **Esperado:** "25 días cerrados"; Cobrado cerca de **869.600**, Comisiones **96.988**,
     Salarios **71.500** y Neto **701.112** (con la tasa 1 USD = 400 CUP).
   - Por trabajador aparecen los cuatro; cada uno trabajó 21 días y libró 4.
   - Los rankings de clientes, servicios y horas pico se llenan; las horas pico deben ser de
     17:00 a 19:00.
2. **Clientes que no vuelven**, con **30 días** (al 17/12): Teresa Molina (33 días), Mónica
   Aguirre (42), Verónica Silva (43) y Patricia León (44), además de Test 3. Las tres últimas
   solo vinieron del 2 al 5 de noviembre: con **45 días** empiezan a aparecer desde el 19/12.
3. **Solo USD**: lo cobrado en USD del mes (unos 429 USD) y lo pagado en USD.
4. En el Xiaomi (SyncA), **Mis días** de noviembre: 21 días trabajados con su comisión y salario;
   algunos con la nota "Se fue temprano" y medio salario.

Para quitarlo todo (trabajadores, clientes, turnos, cobros y cierres de noviembre):

```powershell
Get-Content backend/supabase/snippets/seed-noviembre-estadisticas-deshacer.sql -Raw | docker exec -i supabase_db_turnos-salon psql -U postgres -d postgres -v ON_ERROR_STOP=1
```

## 6. Pruebas que cambian las cifras (hazlas al final)

1. **Edición que llega al trabajador.** En el S25, día 15/12, **Editar cierre**, salario de SyncA
   a **2.500**, **Guardar cambios**. Sincroniza el Xiaomi.
   - **Esperado:** el 15/12 muestra **2.700** y el Total del mes **4.850**.
2. **Actualizar con los datos actuales.** En el S25, anula el cobro de 3.000 del 14/12 a las
   11:00. Abre el 14/12 (en el detalle), toca **⋯** y elige **"Actualizar con los datos
   actuales"**.
   - **Esperado:** sigue en el detalle; el Cobrado baja a **1.000**; la comisión 150 de SyncA y
     la nota de A se conservan.
3. **Pagar en dos monedas (fase 4).** En el S25, día 15/12, **Editar cierre**. En la comisión de
   SyncA toca **+ Agregar moneda**.
   - **Esperado:** aparece una fila nueva en **USD**, vacía, con su ✕; el "+" desaparece porque
     ya no quedan monedas sin usar. Las dos filas muestran la moneda fija (sin ›): cada una solo
     ofrece las que no usa la otra, y con CUP y USD no queda ninguna libre.
   - Escribe **2** en USD y toca **Guardar cambios**.
   - **Esperado en el detalle:** SyncA "Comisión $200 CUP + $2 USD", "Salario $2.500 CUP", A pagar
     **2.700 CUP** y **2 USD** en dos renglones.
   - **Esperado en el resumen:** Total en CUP: Comisiones **1.900**, Salarios **2.500**, Neto
     **6.600**. Solo USD: Comisiones **3 USD**, Neto **7 USD**.
   - **⋯ → Compartir por WhatsApp:** la línea de SyncA dice "comisión $200 CUP + $2 USD, salario
     $2.500 CUP".
   - Sincroniza el Xiaomi: en "Mis días", el 15/12 dice "Comisión $200 CUP + $2 USD · Salario
     $2.500 CUP" y su total "$2.700 CUP + $2 USD"; el resumen del mes suma los 2 USD aparte, sin
     convertir.
4. **Quitar una moneda.** En el S25, 15/12, **Editar cierre**, toca el ✕ de la fila USD de A y
   **Guardar cambios**.
   - **Esperado:** A "Comisión $500 CUP" y A pagar **500 CUP**. Total en CUP: Comisiones
     **1.500**, Neto **7.000**. Solo USD: Comisiones **2 USD**, Neto **8 USD**.
5. **Monto ilegible.** En **Editar cierre** escribe "abc" en una comisión y toca **Guardar
   cambios**.
   - **Esperado:** no guarda y muestra "La comisión debe tener montos de 0 o mayores". Toca
     **Cancelar**.
6. **Doble cierre (opcional, necesita el dueño en dos teléfonos).** Con los dos sin conexión,
   cierra el mismo día en ambos y reconecta.
   - **Esperado:** el segundo descarta su cierre, muestra el del primero y el sync no se traba.

## 7. Pendientes sueltos de §12b

- [ ] Editar un servicio creado con otra moneda: al guardar conserva su moneda.
- [ ] Con solo la moneda base aceptada, el precio y el cobro muestran la moneda fija, sin ›.
- [ ] Cifras en la fuente de interfaz: la hora grande del reloj al elegir hora y el código de
  invitación de un trabajador.

## 8. Pie de acciones en otras pantallas

Regla nueva: el pie lleva siempre **una sola fila** de botones del mismo ancho, el secundario a la
izquierda y el principal a la derecha.

- [ ] Nuevo servicio / Nuevo cliente / Nuevo trabajador: **[ Cancelar ] [ Guardar … ]**.
- [ ] Código de invitación de un trabajador, con el código vencido: **[ Cerrar ] [ Nuevo código ]**.
- [ ] Vincular cuenta de trabajador (pantalla de entrada): **[ Volver ] [ Vincular ]**.
- [ ] Crear salón (primer arranque, si puedes probarlo): un solo botón a todo el ancho.
- [ ] El ancho de "Guardar" en Editar trabajador y el de "Guardar cambios" en Cierre del día
  coincide (salvo el espacio del ⋯).

## Cómo reportar

Para cada punto que falle anota el paso, lo que viste y lo que esperabas. Si hay error en
pantalla, toma una captura; si lo hay en Metro, copia el texto de la terminal.
