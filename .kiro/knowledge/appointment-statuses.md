---
area: Dominio y negocio
tipo: Canónico
resumen: "Los 6 estados de turno: valores, nombres visibles, quién puede cambiarlos y por qué vía."
actualizado: 2026-12-15
---

# Estados de turno

Desde `00010` un turno tiene 6 estados. Este es el resumen canónico; el detalle de cada cambio
está en `docs/checklist-dispositivo.md` (§14) y en [[migrations-catalog]].

## Valores y nombres visibles

| Valor en base | Nombre visible | Glifo | Sigue por atender | El worker lo puede completar |
|---|---|---|---|---|
| `created` | Creado | ○ | Sí | Sí |
| `pending` | Pendiente | | Sí | Sí |
| `in_progress` | En curso | ● | Sí | Sí |
| `done` | Finalizado | | No | — |
| `no_show` | Ausente | ⊘ | No | — |
| `cancelled` | Cancelado | | No | — |

- Nombres unificados el 2026-12-11 en tarjeta, popover, formulario y detalle.
- **Sin control de solapamiento desde `00034`** (decisión de Jean, 2026-12-21): un trabajador
  atiende varias clientas a la vez intercalándolas, así que sus turnos pueden cruzarse en
  cualquier estado. Se borró la GiST `appointments_no_overlapping_active_slots`;
  `assert_appointment_slot_available` solo valida formato y orden de la hora y
  `validate_appointment_slot` nunca devuelve conflictos. La app ya no valida en local.
- `occupiesSlot` / `SLOT_FREEING_STATUSES` de `@turnos/core` quedan solo para distinguir los
  turnos por atender (p. ej. el recordatorio). Antes (`00027`, F6) definían qué estados
  ocupaban el horario.

## Quién cambia el estado

| Actor | Vía | Estados permitidos | Sin conexión |
|---|---|---|---|
| Dueño | Popover de la agenda → escritura local + push genérico | Los 6 | Sí (offline-first) |
| Trabajador | RPC `set_own_appointment_status` (`00024`) | Todos menos `cancelled`; no reabre un cancelado. En un turno compartido, tampoco pone ni saca `done`/`no_show` (`00035`) | No: requiere red y no escribe local; el pull trae el cambio |
| Trabajador | RPC `complete_own_appointment` (`00023`), botón "Marcar próximo turno completado" | `created`/`pending`/`in_progress` → `done`, salvo en turnos compartidos | No |

- "Editar turno" ya no tiene selector de estado (2026-12-11): el estado solo se cambia desde el
  popover de la agenda y desde la tarjeta del inicio del trabajador.
- Cancelar es una transición de estado, no un borrado lógico: el turno sigue en la base y en la
  agenda del dueño; la vista del trabajador oculta los cancelados.

## Dónde vive en el código

- `apps/mobile/src/appointments/appointmentRepository.ts`: `setOwnAppointmentStatus` (RPC
  `set_own_appointment_status`, `00024`), `setAppointmentStatus` y `cancelAppointment`. La app ya
  no usa `complete_own_appointment` (`00023`): `completeOwnAppointment` y `COMPLETABLE_STATUSES` se
  borraron el 2026-12-15 (tarea 3.12 de la revisión integral).
- **Fuente única de presentación (F7, 2026-12-15):** `apps/mobile/src/appointments/status.ts`.
  Etiqueta, glifo y tokens de color por valor de dominio (`created`…`cancelled`), más
  `APPOINTMENT_STATUS_ORDER` y `toAppointmentStatus` (valor desconocido → Creado). La usan
  `AppointmentCard`, `StatusPopover`, `StatusChip`, `DetailStatusBanner` y el detalle del turno.
  Para renombrar un estado o cambiar su glifo o color se toca solo ese archivo. Ya no existen
  `toCardStatus` ni las claves `confirmed/active/noshow` o `creado/curso/ausente`.
