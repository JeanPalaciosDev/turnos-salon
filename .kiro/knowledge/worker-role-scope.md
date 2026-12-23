---
area: Dominio y negocio
tipo: Canónico
resumen: "Qué ve y qué puede hacer un trabajador vinculado: datos que recibe, escrituras por RPC y pantallas."
actualizado: 2026-12-23
---

# Alcance del rol trabajador

Resumen del rol worker tal como quedó en diciembre de 2026. La regla de producto está en
`.kiro/steering/product.md`; aquí está cómo se implementó.

## Qué datos recibe (pull)

- Su propio perfil y su registro de trabajador (`00007`).
- Solo los turnos en los que participa (`worker_in_appointment`, `00035`). De un turno compartido
  recibe sus servicios y la marca `is_shared`, nunca los servicios ni los trabajadores ajenos.
- El **nombre** de los clientes con al menos un turno suyo, sin teléfono ni notas (`00020`,
  decisión "Opción A" del 2026-12-08).
- El catálogo de servicios completo (`sync_pull` no filtra `services` por rol) y las filas de
  `appointment_services` de sus turnos.
- No recibe datos de otros trabajadores, cobros ni excepciones de comisión.
- **F1/F2 (corregido en `00026`, 2026-12-15):** antes, si el dueño reasignaba un turno o lo
  dejaba "Sin asignar", el trabajador anterior lo seguía viendo junto con el cliente. Ahora el
  pull incremental del trabajador manda en `deleted` los turnos cambiados que ya no son suyos,
  sus `appointment_services` y los clientes sin turnos suyos. Al asignarle un turno existente
  también recibe sus líneas de servicio. Recibe IDs (sin datos) de turnos ajenos modificados:
  WatermelonDB ignora los que no tiene. Límite: el cliente anterior de un turno al que el dueño
  le cambió el cliente queda en el teléfono hasta el próximo pull inicial.

## Qué puede escribir

- Nada por el push genérico: `sync_push` lo rechaza.
- Estado de sus turnos por RPC online: `set_own_appointment_status` y `complete_own_appointment`
  (ver [[appointment-statuses]]). En un turno compartido no puede poner ni sacar Finalizado o
  Ausente: lo hace el dueño (`00035`).
- Canjear un código de vinculación (`redeem_worker_invite_code`, `00012`).

## Pantallas

- **Inicio = agenda semanal** (decisión de Jean 2026-12-15, F11). La pantalla `worker.tsx` se
  borró. La agenda del trabajador: sin crear turnos ni abrir el detalle, oculta "Sin asignar" y
  los cancelados, y cambia estados con el selector (RPC `set_own_appointment_status`). "Hoy"
  siempre marcado y calculado con la zona del negocio.
- Panel lateral: Agenda semanal y Cerrar sesión.

## Desvinculación

Si el dueño lo desvincula (`unlink_worker`, `00022`), el teléfono del trabajador cierra sesión
al sincronizar y vuelve al inicio sin perfil. Ver [[worker-link-management]].

## Pendiente

- Validar en el Xiaomi que solo ve su agenda y que no ve datos ajenos (checklist §10).
- `00020`–`00024` solo están en la base local.
