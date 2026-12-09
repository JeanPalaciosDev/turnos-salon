# Knowledge — turnos-salon

Base de conocimiento versionada del proyecto. Cada hallazgo reutilizable
(arquitectura descubierta, convención, decisión de diseño y su porqué, ubicación
clave, gotcha) vive acá como un `.md` en git, y el manager lo registra además en la
biblioteca semántica de KiroCrew con `knowledge_add_document`, pasando la ruta del
archivo como `source_uri` estable para que futuras búsquedas lo encuentren sin duplicar.

> **Ojo:** `.kiro/` está en `.gitignore` (línea 35), así que este knowledge NO viaja por
> git: vive solo en esta máquina. Si se clona el repo en otra parte, hay que copiarlo a
> mano. Lo que sí está versionado son las migraciones, el código y los comentarios de
> código.

## Índice

| Archivo | Qué contiene |
|---|---|
| `local-dev-environment.md` | Levantar y probar en local: Supabase, Docker, puertos reservados por Hyper-V, desfase de reloj, Playwright vs la herramienta `browser`, límites del harness. |
| `android-device-live-testing.md` | Probar en vivo en un teléfono Android por USB: development build, Metro con `localhost`, `adb reverse`, errores de instalación y de conexión, pendiente de JSI. |
| `worker-link-management.md` | Vinculación de trabajadores: icono de estado en el listado, Desvincular, código pendiente, comportamiento sin conexión y gotcha de eliminaciones pendientes al reiniciar kong. |
| `sync-schema-pitfalls.md` | Gate de versión de `sync_pull`, listas de columnas de `sync_apply_record`, el bug del trigger compartido, y la técnica de extraer/inyectar funciones SQL grandes. Migraciones 00014–00016. |
| `design-audit-2026-11.md` | Auditoría de contraste de las 14 paletas, reglas de color de estado, glifos por estado, apilamiento de popovers, áreas táctiles, y los pendientes a nivel paleta. |
| `ui-redesign-2026-09.md` | Historia del rediseño de UI y sus decisiones. |
| `playwright-review-setup.md` | Setup original de revisión con Playwright (ver también la skill `turnos-web-review`). |

## Herramientas derivadas de este knowledge

Estos tres scripts SÍ están versionados (viven fuera de `.kiro/`) y automatizan lo que
antes se diagnosticaba a mano:

| Comando | Qué hace |
|---|---|
| `npm run doctor` (raíz) | Diagnostica el entorno local: Docker, contenedores, edge runtime caído, migraciones sin aplicar, gate de `sync_pull` vs `SCHEMA_VERSION`, desfase de reloj, puerto de Metro, destino de `.env.local`. Sale con 1 si hay fallos y cada hallazgo trae su comando de arreglo. |
| `npm run audit:contrast` (apps/mobile) | Audita el contraste de las 14 paletas. Enganchado al `build`, así que una regresión de color rompe el build. |
| `npm run review:mobile` (apps/mobile) | Revisión visual a viewport 390×844 con el Chrome del sistema: login, navegación por rutas, cambio de paleta/modo y capturas. |
| `sync-refresh-alternativas.md` | Cómo se actualizan los listados desde el servidor hoy (arranque, primer plano, foco, recarga manual, límite de 10 s) y las alternativas futuras (Realtime, polling, foco de ventana). |

La skill `turnos-supabase-migrations` cubre el checklist de 9 puntos para una tabla
sincronizada y las trampas de PL/pgSQL que ni `tsc` ni Vitest detectan.

Convención:
- Un archivo por tema, título claro (`kebab-case.md`).
- Nunca guardar secretos ni valores sensibles: referenciarlos por nombre de clave.
- El diseño de una feature grande puede vivir como spec en `.kiro/specs/` y ser
  referenciado desde acá.
