# Knowledge — turnos-salon

Base de conocimiento versionada del proyecto: un `.md` por tema con frontmatter
`area/tipo/resumen`. **El punto de entrada es `.kiro/00_Index.md`**: elige el área, abre su MOC
en `.kiro/MOCs/` y desde ahí la nota. Cómo escribir notas nuevas: `.kiro/PROTOCOL.md`.

`.kiro/` sí está versionado en git (desde el commit `ebe1c9c`); solo se ignoran
`.kiro/settings/.kirocrew-cli-settings.lock` y los enlaces de `.claude/skills/`.

## Notas de esta carpeta

| Archivo | Área | Qué contiene |
|---|---|---|
| `gotchas.md` | Transversal | Índice de gotchas por tema, con enlace a la sección de cada nota. |
| `migrations-catalog.md` | Sync y backend | Las migraciones (00001–00028), una línea cada una, y su estado de aplicación. |
| `sync-schema-pitfalls.md` | Sync y backend | Gate de versión de `sync_pull`, trigger compartido, columnas explícitas de `sync_apply_record`, técnica extraer/inyectar. |
| `sync-refresh-alternativas.md` | Sync y backend | Cuándo se actualizan los listados desde el servidor y alternativas futuras. |
| `appointment-statuses.md` | Dominio | Los 6 estados de turno, quién los cambia y dónde viven en el código. |
| `worker-role-scope.md` | Dominio | Qué ve y qué puede hacer el trabajador. |
| `worker-link-management.md` | Dominio | Vinculación, Desvincular, código pendiente y comportamiento sin conexión. |
| `ui-redesign-2026-09.md` | UI | Historia y decisiones del rediseño de UI. |
| `design-audit-2026-11.md` | UI | Auditoría de contraste de las 14 paletas y reglas de color de estado. |
| `local-dev-environment.md` | Entorno | Supabase local, Docker, puertos de Hyper-V, desfase de reloj, Playwright, límites del harness. |
| `android-device-live-testing.md` | Entorno | Teléfono Android por USB: development build, Metro con `localhost`, `adb reverse`, JSI. |
| `playwright-review-setup.md` | Entorno | Setup original de revisión con Playwright. |
| `code-hygiene.md` | Proceso | Errores de las inspecciones del IDE, cómo evitarlos y falsos positivos. |

## Herramientas derivadas de este knowledge

| Comando | Qué hace |
|---|---|
| `npm run doctor` (raíz) | Diagnostica el entorno local: Docker, contenedores, edge runtime caído, migraciones sin aplicar, gate de `sync_pull` vs `SCHEMA_VERSION`, desfase de reloj, puerto de Metro, destino de `.env.local`. Sale con 1 si hay fallos y cada hallazgo trae su comando de arreglo. |
| `npm run audit:contrast` (apps/mobile) | Audita el contraste de las 14 paletas. Enganchado al `build`, así que una regresión de color rompe el build. |
| `npm run review:mobile` (apps/mobile) | Revisión visual a viewport 390×844 con el Chrome del sistema: login, navegación por rutas, cambio de paleta/modo y capturas. |

## Convención

- Un archivo por tema, `kebab-case.md`, con el frontmatter de `.kiro/PROTOCOL.md`.
- Toda nota nueva se registra en el MOC de su área.
- Nunca guardar secretos ni valores sensibles: referenciarlos por nombre de clave.
- El diseño de una feature grande vive como spec en `.kiro/specs/` y se referencia desde el MOC.
