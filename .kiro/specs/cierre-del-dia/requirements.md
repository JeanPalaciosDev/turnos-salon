# Requisitos — Cierre del día

> Feature acordada con Jean el 2026-12-16, en conversación. El avance ejecutable vive en
> `tasks.md` y el detalle técnico en `design.md`, ambos de este mismo spec.
> Este spec es independiente de `mvp-turnos`: se apoya en lo que ya existe (turnos, cobros,
> comisiones, monedas aceptadas), pero no reabre sus tareas.

## Introducción

Hoy las comisiones se calculan al vuelo a partir de los cobros y no queda registro de lo que
realmente se pagó a cada trabajador. El dueño quiere una vista diaria donde **cerrar el día**:
confirmar o corregir la comisión de cada trabajador, anotar su salario del día y saber cuánto se
cobró, cuánto se comisionó y cuánto quedó neto para el negocio. Cada trabajador, a su vez, quiere
su propio registro de lo ganado por día.

Con esos datos guardados se habilitan estadísticas que hoy son imposibles: ingreso promedio por
trabajador, neto promedio, mejores y peores días, etc.

## Glosario

- **Cierre:** registro de un día del negocio, hecho por el dueño. Hay como máximo uno por negocio
  y fecha (en la zona horaria del negocio).
- **Línea del cierre:** lo que corresponde a un trabajador en un cierre.
- **Comisión calculada:** la que resulta de las reglas actuales (`calculateWorkerCommission`).
  Se guarda solo como referencia.
- **Comisión final:** la que el dueño confirma o corrige. Es la que cuenta.
- **Salario de referencia:** monto diario en la ficha del trabajador que prellena su salario en
  cada cierre.
- **Estado de fin de un turno:** Finalizado (`done`), Ausente (`no_show`) o Cancelado
  (`cancelled`).

## Fuera de alcance (decidido)

- Arqueo de caja (contar el efectivo y compararlo con lo registrado): no se necesita por ahora.
- Reglas que limiten el ajuste de comisiones: la edición es libre; lo acordado entre dueño y
  trabajador queda fuera del sistema.
- Bloquear o marcar "desactualizado" un día cerrado cuando cambian sus turnos o cobros: por ahora
  el cierre queda libre de editar.

## Fase 1 — Cierre del día (dueño)

### R1. Salario de referencia en la ficha del trabajador

**Historia:** como dueño, quiero anotar el salario diario de cada trabajador para que cada cierre
lo proponga sin escribirlo cada vez.

1. La ficha del trabajador (crear y editar) tiene el campo opcional "Salario por día", con monto
   y moneda elegible entre las aceptadas (el mismo campo `MoneyField` del precio). Vacío equivale
   a 0.
2. Es solo referencia: cambiarlo no altera cierres ya guardados.
3. El trabajador ve su propio salario de referencia en su perfil; no ve el de los demás.

### R2. Pantalla "Cierre del día"

**Historia:** como dueño, quiero una pantalla por día con el resumen y una fila por trabajador.

1. Solo el dueño accede. Se llega desde el inicio y desde el menú lateral.
2. Tiene un selector de fecha; por defecto, hoy en la zona del negocio. Se puede elegir un día
   pasado, cerrado o no.
3. **Resumen del día:** Cobrado, Comisiones, Salarios y Neto = Cobrado − Comisiones − Salarios,
   en la moneda base, con el formato de recuadro de Comisiones. Cobrado se desglosa por método de
   pago.
4. **Una fila por cada trabajador activo**, atienda clientes o no, más cualquier trabajador
   inactivo que haya tenido turnos ese día. Cada fila muestra:
   - interruptor "Trabajó hoy": activado si tuvo algún turno no cancelado ese día; quien no tuvo
     turnos viene apagado y, si cobra salario, el dueño lo activa a mano (2026-12-23);
   - turnos finalizados del día y lo cobrado en ellos;
   - comisión calculada (referencia, no editable);
   - comisión final (editable, monto y moneda);
   - salario del día (editable, monto y moneda; prellenado con el de referencia);
   - nota opcional;
   - el total del trabajador: salario + comisión final.
5. Si las comisiones del negocio están desactivadas, la pantalla sigue disponible para los
   salarios, sin las columnas de comisión.
6. Un día sin cerrar muestra los valores calculados en vivo; un día cerrado, los guardados.

### R3. Cerrar el día

**Historia:** como dueño, quiero cerrar el día solo cuando todos sus turnos estén resueltos.

1. El botón "Cerrar día" queda bloqueado mientras haya turnos de ese día que no estén en un
   estado de fin. Un aviso dice cuántos y cuáles son, y permite abrir cada uno para resolverlo.
2. Los turnos finalizados sin cobro no bloquean el cierre.
3. Al cerrar se guardan: las líneas de todos los trabajadores, lo cobrado del día por moneda y
   por método, y las **tasas de cambio vigentes ese día** (congeladas).
4. Un trabajador con "Trabajó hoy" apagado queda guardado con salario y comisión final 0 y no
   cuenta para sus promedios.
5. El cierre funciona sin conexión y se sincroniza después, como el resto de la app.
6. Si otro dispositivo ya cerró ese mismo día, no se crea un segundo cierre: gana el del
   servidor y la pantalla muestra el sincronizado.

### R4. Editar un día cerrado

1. Un día cerrado se puede editar libremente: comisiones finales, salarios, "Trabajó hoy" y
   notas. Se guarda con "Guardar cambios".
2. Editarlo no recalcula las tasas congeladas ni lo cobrado guardado.
3. La pantalla ofrece "Actualizar con los datos actuales", que vuelve a tomar lo cobrado y las
   comisiones calculadas del día (por si se anuló o agregó un cobro después de cerrar) sin tocar
   los valores editados a mano ni las tasas. Quien figuraba sin turnos y sin trabajar, y ahora
   tiene turnos finalizados, pasa a "Trabajó hoy" con su comisión y su salario.

### R5. Confirmación al finalizar un turno sin cobro

**Historia:** como dueño, quiero que la app me avise si finalizo un turno sin registrar su cobro.

1. Cuando el dueño cambia un turno a Finalizado y el turno no tiene cobros activos, aparece una
   confirmación con "Aceptar" y "Cancelar". "Cancelar" deja el estado como estaba.
2. No aplica al trabajador: él no registra ni ve cobros.

### R6. Compartir el cierre por WhatsApp

1. Un día cerrado se puede compartir como texto por WhatsApp: fecha, resumen (Cobrado,
   Comisiones, Salarios, Neto) y una línea por trabajador que trabajó.
2. Se abre WhatsApp sin destinatario fijo, para elegir a quién enviarlo.

## Fase 2 — "Mis días" del trabajador

### R7. Registro propio del trabajador

**Historia:** como trabajador, quiero ver por día lo que gané por salario y comisión.

1. El trabajador tiene la pantalla "Mis días", con la lista de días cerrados del mes en los que
   aparece, y su comisión final, salario y total de cada uno.
2. Muestra los totales del mes y permite cambiar de mes.
3. Solo ve **días cerrados** y **su propia línea**: nunca lo cobrado del negocio, el neto, las
   tasas ni las líneas de otros trabajadores. Lo garantiza la base de datos (RLS y sync), no solo
   la pantalla.
4. Si el dueño edita un día cerrado, el trabajador ve el valor actualizado tras sincronizar.

### R8. Promedios del trabajador

1. "Mis días" muestra su ingreso promedio por día trabajado (salario + comisión final), su
   comisión promedio y su mejor día de la semana, en el período elegido.
2. Los días con "Trabajó hoy" apagado no cuentan.

## Fase 3 — Estadísticas del dueño

### R9. Estadísticas a partir de los cierres

Calculadas solo con días cerrados y en la moneda base con las tasas congeladas de cada cierre:

1. Neto promedio por día y comparación con el período anterior.
2. Mejor y peor día de la semana por neto.
3. Costo de personal: (salarios + comisiones finales) / cobrado.
4. Por trabajador: ingreso promedio por día trabajado, lo que genera (cobrado en sus turnos)
   frente a lo que cuesta, y cantidad y monto de ajustes de comisión.

### R10. Estadísticas a partir de turnos y cobros

1. Clientes que más aportan en el período.
2. Clientes que no vuelven (sin turnos hace más de N días, configurable), con acceso al botón de
   WhatsApp.
3. Servicios más hechos y servicios que más ingresan.
4. Horas pico: franjas con más turnos.
5. Tasa de Ausente y de Cancelado, por día de la semana.

## Fase 4 — Pagos en varias monedas

> Acordada con Jean el 2026-12-17, durante la prueba en el teléfono. Detalle técnico en
> `design.md` (D8–D12); avance en `tasks.md`.

**Problema:** hoy la comisión final y el salario de cada trabajador son un monto en **una**
moneda (D5). Si los clientes pagaron casi todo en USD y el dueño le paga al trabajador 100 CUP y
2 USD, tiene que convertir y anotar un total en CUP que no existió, y el Neto por moneda deja de
reflejar lo que queda en cada caja.

### R11. Comisión y salario en varias monedas

**Historia:** como dueño, quiero registrar lo que le pago a cada trabajador en las monedas en que
realmente se lo pago.

1. En el cierre, la comisión final y el salario de cada trabajador son una lista de montos, uno
   por moneda (por ejemplo, comisión 100 CUP + 2 USD). Cada moneda aparece una sola vez y solo se
   puede elegir entre las aceptadas por el negocio.
2. Cada concepto empieza con una fila y tiene "+ Agregar moneda" mientras queden monedas
   aceptadas sin usar. Las filas agregadas se pueden quitar; la primera no.
3. **Comisión sugerida:** la comisión calculada **en las mismas monedas en que pagaron los
   clientes**, sin convertir (si un cliente pagó 10 USD, la comisión sugerida incluye su parte en
   USD). Ya no hace falta una tasa para sugerirla.
4. **Salario sugerido:** el salario de referencia de la ficha, en su moneda. La ficha sigue con
   un solo monto y una moneda (R1).
5. Un monto vacío o en 0 no se guarda. Sin montos, la comisión o el salario valen 0.
6. Con "Trabajó hoy" apagado, se guardan vacíos; al reactivarlo vuelven los montos que tenía el
   formulario (mismo comportamiento que hoy).
7. Los cierres ya guardados se convierten solos: cada monto y moneda actual pasa a ser una lista
   de un elemento.

### R12. Mostrar los montos por moneda

1. **Resumen del cierre:** chips "Total en {base}" (todo convertido con las tasas del cierre o de
   Ajustes) y "Solo {moneda}" por cada moneda presente (lo que se movió en esa moneda, sin
   convertir). Sin chips si solo hay una moneda. *Hecho el 2026-12-17, antes de esta fase.*
2. **Detalle del día cerrado:** "Comisión 100 CUP + 2 USD", "Salario 2.000 CUP" y "A pagar" con
   el total convertido a la base y, debajo, el desglose si hay más de una moneda.
3. **Compartir por WhatsApp:** cada línea con sus montos por moneda, unidos con " + ".
4. **"Mis días" (trabajador):** comisión, salario y total del día por moneda, sin convertir (el
   trabajador no recibe las tasas, R7.3).
5. **Estadísticas (dueño):** sin cambios visibles; cada cierre se sigue convirtiendo con sus
   tasas congeladas.

## Requisitos no funcionales

- **NF1.** Montos enteros en unidad mínima; cada monto conserva su moneda real (F9).
- **NF2.** Offline-first: cerrar y editar funcionan sin red.
- **NF3.** Privacidad: lo del negocio y las líneas de otros nunca llegan al teléfono de un
  trabajador (pull filtrado en el servidor).
- **NF4.** Toda escritura revalida el permiso de `@turnos/core` antes de escribir localmente.
- **NF5.** Textos en español neutro.
