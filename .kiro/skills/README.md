# Skills — turnos-salon

Skills del proyecto, una por carpeta con su `SKILL.md` (frontmatter `name` + `description`,
luego secciones markdown). Destilan el knowledge versionado (`.kiro/knowledge/`, `.kiro/specs/`,
`.kiro/steering/`) en guias accionables que el agente carga segun la tarea.

## Catalogo

| Skill | Cuando se activa |
|---|---|
| `turnos-domain-sync` | Logica de dominio en `packages/core`, repositorios, migraciones/edge functions; reglas offline-first, permisos owner/worker, RLS/RPCs, secretos. |
| `turnos-theme-ui` | UI de `apps/mobile`: sistema de tema conmutable (trampa de `StyleSheet.create`), 14 paletas, estados de cita, tipografia, patrones de interaccion. |
| `turnos-web-review` | Revision visual en Expo web contra Supabase local: tunel exp.direct + herramienta browser, gotchas de RN Web/Playwright/edge functions. |
| `turnos-windows-env` | Operar en Windows/PowerShell sin corromper archivos: encoding, base64 para PL/pgSQL, verificacion por paquete, cuando delegar a subagentes. |
| `turnos-deploy-eas` | Despliegue: builds EAS, decision/setup OTA (expo-updates), migraciones en el host Supabase, redeploy de `sync`, gotchas de channel/environment/403. |
| `turnos-vitest-testing` | Tests unitarios con Vitest en `packages/core`: convencion de archivos, patron de fixtures owner/worker, gotcha de fechas fijas, correr y verificar. |

## Como instalarlas

En este runtime (KiroCrew dashboard) las skills se registran desde **Settings -> Skills ->
Discover/Install** apuntando a la carpeta que contiene el `SKILL.md`. Estos manifiestos viven
versionados en el repo; una vez instalados, el agente los descubre por su `description` y los
carga cuando la tarea coincide.

## Convencion

- Un `SKILL.md` por carpeta `kebab-case`.
- El `description` del frontmatter es lo que decide cuando se activa: redactarlo orientado a la
  tarea ("usala cuando...").
- Nunca incluir secretos ni valores sensibles: referirlos por nombre de clave.
- Las skills son cache derivado del knowledge versionado; si una regla cambia, actualizar la
  fuente (`.kiro/steering` o el spec) y reflejarlo aqui.
