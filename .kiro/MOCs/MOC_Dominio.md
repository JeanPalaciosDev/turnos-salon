---
area: Dominio y negocio
tipo: MOC
resumen: "Reglas de negocio: turnos y estados, rol trabajador, vinculación, cobros, comisiones, permisos."
---

# Dominio y negocio

Vuelve al [[00_Index]]. Notas en `.kiro/knowledge/` salvo que la ruta diga otra cosa.

| Nota | Tipo | Resumen |
|---|---|---|
| `.kiro/steering/product.md` | Canónico | Producto, roles owner/worker, principios (offline-first, privacidad, enteros, server-wins). |
| `.kiro/specs/mvp-turnos/requirements.md` | Canónico | Requisitos R1–R10 del MVP. |
| [[appointment-statuses]] | Canónico | Los 6 estados de turno, nombres visibles, quién los cambia y por qué vía. |
| [[worker-role-scope]] | Canónico | Qué datos recibe y qué puede escribir un trabajador vinculado; pantallas del worker. |
| [[worker-link-management]] | Decisión | Icono de vinculación, Desvincular, código pendiente, comportamiento sin conexión. |
| `.kiro/specs/mvp-turnos/tasks.md` tarea 14 | Decisión | Cobros como registro de caja: sin saldo ni gate de pago; validación intrínseca. |
| `.kiro/specs/mvp-turnos/tasks.md` tarea 15 | Decisión | Comisiones opcionales por negocio, modelos `percentage`/`fixed_per_service`, excepciones por servicio. |
| [[sync-schema-pitfalls#Modelo de comisiones (tarea 15)]] | Canónico | Reparto de lo recaudado por precio snapshot y redondeo único por turno. |
| `.kiro/specs/mvp-turnos/tasks.md` tarea 20 | Feature | Ajustes del negocio (nombre, moneda, zona) por RPC. Cambiar la moneda no convierte montos previos. |
| `.kiro/specs/cierre-del-dia/` | Spec | Cierre del día: comisión final y salario por trabajador, tasas congeladas, "Mis días" del trabajador y estadísticas. Pendiente de implementar. |
| `.kiro/specs/mvp-turnos/design.md` "Decisiones vigentes" | Decisión | Monedas aceptadas: la base más hasta 3 con su tasa (`exchange_rates`); precio de servicio y cobro eligen entre ellas; reparto de comisiones con pesos en la base. |

Procedimientos: skills `turnos-domain-sync` y `turnos-vitest-testing`.

Código clave: `packages/core/src/` (`permissions.ts`, `validators.ts`, `payments.ts`,
`commissions.ts`), repositorios en `apps/mobile/src/*/`.
