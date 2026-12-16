---
name: "turnos-vitest-testing"
description: "Escribir y correr tests unitarios con Vitest en packages/core de turnos-salon (dominio puro: validadores, solapamiento de turnos, permisos owner/worker, montos enteros, comisiones). Úsala al agregar o actualizar tests, reproducir un bug con un test que falle antes del fix, o verificar el paquete. Captura la convención de archivos, el patrón de fixtures y el gotcha de fechas fijas."
---

# Skill: testing con Vitest (packages/core) de turnos-salon

Fuente: `packages/core/vitest.config.ts`, suites existentes y `.kiro/steering/working-rules.md`.
Vitest solo esta previsto para `packages/core` (dominio PURO: sin React Native ni Supabase).
La UI y los repositorios NO se testean con Vitest; su verificacion es `npx tsc --noEmit` +
dev build en dispositivo.

## Cuando usarla

- Agregas o actualizas un test de `packages/core`.
- Reproduces un bug con un test que falle antes del fix y pase despues.
- Verificas el paquete tras tocar `packages/core` o `packages/models`.

## Que testear (y que no)

- SI: validadores (`validateService`, `validateClient`, `validateWorker`), solapamiento
  (`hasTimeOverlap`, `validateNoOverlap`), permisos owner/worker (`canView/Create/Edit/Cancel/
  CompleteAppointment`, `canManage*`, `canView*`), calculo de montos enteros y comisiones.
- NO automaticamente: no agregues tests salvo que se pidan o esten explicitamente pendientes en
  el spec/PLAN. Para un bug, PRIMERO el test que reproduce (rojo), despues el fix (verde).

## Convencion de archivos y setup

- Tests colocados junto al codigo: `src/<modulo>.test.ts` (p. ej. `src/validators.test.ts`,
  `src/overlap.test.ts`, `src/permissions.test.ts`). Hoy hay 3 suites = 43 tests.
- `vitest.config.ts` tiene `globals: true`, asi que `describe/it/expect` estan disponibles sin
  importar; aun asi los tests existentes los importan explicito
  (`import { describe, it, expect } from 'vitest'`). Sigue el estilo del archivo que edites.
- Tipos de dominio desde `./types`; funciones desde `./validators` o `./permissions`.

## Patron de fixtures (de permissions.test.ts)

Construir perfiles y entidades como constantes tipadas y derivar variantes con spread:

```ts
const ownerUser: UserProfile = { id: 'u-owner', business_id: 'b1', role: 'owner',
  worker_id: undefined, email: 'owner@salon.test', updated_at: 0, sync_version: 0 };
const workerUser: UserProfile = { ...ownerUser, id: 'u-worker', role: 'worker', worker_id: 'w1',
  email: 'worker@salon.test' };
const appointmentDeOtro: Appointment = { ...appointmentDeW1, id: 'a2', worker_id: 'w2' };
```

Casos a cubrir siempre en permisos: owner puede todo; worker solo lo suyo (worker_id coincide);
worker NO puede sobre lo ajeno. En solapamiento: adyacentes NO solapan, mismo intervalo SI,
ignora `status='cancelled'`, respeta `excludeId` (edicion del propio turno), detecta multiples
conflictos.

## Gotchas

- **Fechas fijas en fixtures**: un literal como `'2026-06-01'` en tests de disponibilidad/hora
  caduca cuando `now` lo supera y rompe el test. Usar fecha relativa (`FUTURE_DAY = hoy + N`).
- **Montos enteros**: nunca flotantes; las aserciones de precio/comision comparan enteros en
  unidad minima (`4500` = $45,00).
- **Editar bloques de tests**: al reemplazar con strReplace e ir de 3 `it` a 2, incluir el `})`
  de cierre del `it` eliminado en el `oldStr`; dejarlo fuera deja un `})` huerfano -> TS1128
  "Declaration or statement expected" y "Test suite failed to run".
- **Encoding (Windows)**: editar `.test.ts` con acentos SOLO con las herramientas de edicion;
  nunca `(Get-Content)-replace | Set-Content` (corrompe `multiples`->`mÃºltiples`). Recuperar
  con `git checkout -- <archivo>` y rehacer.

## Repositorios de la app (apps/mobile)

Desde 2026-12-16 la app tambien tiene Vitest para los repositorios offline-first:

- `apps/mobile/vitest.config.ts` carga `src/test/setup.ts`, que reemplaza
  `src/database/database.ts` por `src/database/__mocks__/database.ts` (WatermelonDB con LokiJS en
  memoria, mismo schema y modelos) y mockea `lib/supabase` y el polyfill de UUID.
- Datos: `src/test/fixtures.ts` (`seedBusiness`, perfiles `owner`/`worker`). Cada test empieza
  con `resetMemoryDatabase()` + `seedBusiness()`.
- Para leer un observable usa `firstValueFrom` (rxjs): una suscripcion abierta al reiniciar la
  base dispara "Database subscribers were detected".
- No prueba SQLite/JSI ni el sync contra el servidor: eso sigue siendo dispositivo y
  `npm run test:sql`.

## Correr y verificar

Desde la raiz (turbo) o desde `packages/core`:

- `npm run test` -> `vitest run` (una pasada; es lo que corre el pipeline).
- `npm run test:watch` -> `vitest` (modo watch; NO arrancarlo bloqueante desde el agente,
  pídeselo al usuario).
- Tras tocar `packages/core`/`packages/models`: `npm run build` + `npm run test`.
- Reportar el conteo real passed/failed citando la salida. Arreglar antes de reportar.
- Antes de atribuir un fallo a tu cambio, confirma empiricamente (restaurar la version de git
  del spec y correrla con tu fix) que no estaba ya roto.

Todo queda en working directory, sin commits.
