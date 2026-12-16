---
name: "turnos-web-review"
description: "Revisar visualmente la UI de turnos-salon corriendo en Expo web contra Supabase local en esta PC, cuando la herramienta browser o Playwright son problemáticos. Úsala para abrir la app con el agente, correr un smoke test, o consultar la base local. Captura el camino confiable (túnel exp.direct) y los gotchas de React Native Web, Playwright y edge functions."
---

# Skill: revision visual web de turnos-salon

Fuente: `.kiro/knowledge/playwright-review-setup.md` y `.kiro/knowledge/ui-redesign-2026-09.md`
(sesiones de smoke test 2026-09). Vale para la build WEB (LokiJS/IndexedDB), que es solo
herramienta de desarrollo: NUNCA cierra una validacion E2E (el gap ~5% vs SQLite obliga a dev
build nativo).

## Cuando usarla

- Quieres revisar visualmente una pantalla o correr un smoke test con el agente.
- Necesitas consultar la base de datos local mientras pruebas.
- Vas a automatizar un flujo con Playwright en esta PC.

## El camino confiable: herramienta browser contra localhost (2026-11-19)

ACTUALIZADO: la herramienta `browser` del dashboard YA abre `http://localhost:8081`, siempre que
el origen este listado en Settings -> Browser -> Local preview origins
(`dashboard.browser_local_origins`, host:port exacto). El agente NO debe editar ese ajuste; si
falta, pedirselo al usuario. Con el origen agregado, el ciclo es
`navigate` -> `snapshot` -> `click/type` con los `ref` del snapshot, y NO hace falta Playwright.

Gotcha de contrasenas: la herramienta se NIEGA a escribir en un campo `[password]`. Usar
`ask {kind:'credentials', targets:['password=eN']}` y el usuario la escribe en la hoja de Kiro;
el agente nunca ve el valor. Tras un `ask`, `screenshot` falla con `asked_value_on_page` mientras
el campo siga con valor: usar `snapshot` en su lugar.

Si se usa Playwright: `input` a secas tambien matchea los campos de la pantalla anterior, que
Expo Router deja montada y oculta en el DOM; hay que usar `input:visible`.

Camino alternativo (tunel), si el origen local no esta permitido:

1. El usuario levanta `npx expo start --tunnel` en `apps/mobile` (NO lo arranca el agente).
2. La URL web usable es la parte des-escapada del deep-link: `https://<slug>.exp.direct`
   (el deep-link completo `exp+turnos-salon://expo-development-client/?url=...` es para dev
   client movil; para web se usa solo el `https://<slug>.exp.direct`).
3. Ese `https://` publico lo abre la herramienta `browser` del dashboard sin rechazo de
   localhost y sin necesitar Chromium.

Gotcha del snapshot: RN-web NO expone el texto de ListItem/StatCard al snapshot de
accesibilidad (solo botones/textbox/link con role). Para verificar contenido de filas, usar
screenshot o pedir confirmacion visual al usuario; la navegacion y el estado de la DB si se
verifican por URL + consola.

## Supabase local (el usuario lo levanta)

| Servicio | URL |
|---|---|
| Expo web | `http://localhost:8081` (o el puerto que elija; mirar la salida de expo) |
| Supabase API | `http://127.0.0.1:54321` |
| Supabase BD | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Supabase Studio | `http://127.0.0.1:54323` |
| Mailpit | `http://127.0.0.1:54324` |

- `apps/mobile/.env.local` apunta a la local: `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`
  y `EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable key sb_publishable_... que imprime supabase start>`
  (el CLI nuevo usa `sb_publishable_`/`sb_secret_`, no JWT anon/service_role).
- ACTUALIZADO (2026-11-19): con `[edge_runtime] enabled = true` en `config.toml`, `supabase start`
  SI levanta el contenedor `supabase_edge_runtime` y sirve las funciones; verificado con
  `POST /functions/v1/sync` -> 401 sin token. `functions serve` solo hace falta para hot reload.
- Perfil minimo: `config.toml` apaga storage, realtime, analytics, pooler e inbucket, y deja
  7 contenedores (db, kong, auth, rest, edge_runtime, studio, pg_meta) en vez de 10. Los apagados
  solo surten efecto en un arranque LIMPIO: un stack ya creado conserva los contenedores viejos.
- GOTCHA del volumen: `supabase start` NO aplica migraciones nuevas sobre un volumen existente
  (la base quedo en `00012` mientras el repo tenia `00013`). Aplicar pendientes con
  `npx supabase migration up --local`; recrear desde cero con `db reset`.
- GOTCHA de version: la CLI toma la version de Postgres del proyecto VINCULADO
  (`.temp/postgres-version`, hoy 17.11) y eso PISA `[db] major_version` de la config. Si el
  volumen se creo con otra mayor, el arranque falla con "database files are incompatible";
  se resuelve alineando `major_version` y recreando con `supabase stop --no-backup`.
- Cambiar `.env.local` entre local y hospedado: `npm run env:local` / `npm run env:hosted` en
  `apps/mobile` (no imprime la clave, deja respaldo `.env.local.bak`). Reiniciar Metro con `-c`.
- Workers creados en la app web viven en LokiJS, no en Postgres, hasta que corra el sync; las
  RPCs (p. ej. `generate_worker_invite_code`) buscan en Postgres.
- Confirmacion de email local en Mailpit, o desactivar con `[auth.email] enable_confirmations=false`
  en `config.toml`. Reiniciar Metro con `npx expo start --web -c` tras cambiar env.
- Consultas directas: `npx supabase db query "SELECT ..."` desde `backend/supabase`.
  Reset completo: `npx supabase db reset`. Aplicar faltantes: `npx supabase migration up`.

## Playwright (si se usa en vez del tunel)

- Chrome del sistema: `C:/Program Files/Google/Chrome/Application/chrome.exe` via
  `chromium.launch({ executablePath: CHROME, headless: false })`. El usuario quiere ver el
  browser abierto (headed), `slowMo: 150-300`. NUNCA `npx playwright install` (CDNs bloqueados).
- RN Web: `fill()` directo NO actualiza el state de los `TextInput` de RN. Usar
  `locator.click(); locator.fill(''); locator.type(value, { delay: 30 })`.
- No `getByPlaceholder()` con tildes; preferir `locator('input').nth(i)`.
- Scripts en `.cjs` con `require('playwright')` (el monorepo no tiene `type:module`).
  Scripts `review-flow*.cjs` y `screenshots/` en la raiz: NO commitear.
- Viewport movil: `390 x 844`.

## Al terminar

No commitear scripts de revision ni screenshots. Los fixes de UI quedan en working directory.
Recordar que la revision web no sustituye el dev build nativo.

## Revisión visual: SIEMPRE a viewport móvil (2026-11-20)

Es una app móvil: revisarla a ancho de escritorio es engañoso y desperdicia el turno.
**390×844**. Dos bugs del panel de tema solo aparecieron a ese tamaño; a 1920px el panel
se recortaba sin llamar la atención.

La herramienta `browser` **no permite fijar el viewport**, así que no sirve para revisión
visual móvil: usar Playwright con el Chrome del sistema y `viewport: {width:390,height:844}`.
Sí sirve para navegación guiada y para que la persona escriba contraseñas
(`ask {kind:'credentials', targets:['password=eN']}`; la herramienta se niega a teclearlas).

Gotcha adicional de la herramienta: tras un `ask`, `screenshot` falla con
`asked_value_on_page` mientras el campo tenga valor; usar `snapshot`.

## Ciclo de vida del entorno local

Secuencia completa, puertos, y los gotchas del CLI en
`.kiro/knowledge/local-dev-environment.md`. Los tres que más muerden:

1. **`supabase start` NO relevanta el contenedor `edge_runtime` si quedó `Exited`**, y
   entonces `sync` devuelve 500. Arreglo: `docker start supabase_edge_runtime_turnos-salon`.
   Un 401 sin token significa que SÍ está sirviendo.
2. **`supabase start` NO aplica migraciones nuevas sobre un volumen existente.** La base se
   queda atrás del repo en silencio. Usar `npx supabase migration up --local`.
3. **Metro no puede usar el 8081 con Docker encendido** (rango reservado por Hyper-V):
   `npx expo start --web --port 19006`.

El proyecto hospedado del plan free **se pausa tras ~1 semana** sin uso: su dominio deja de
resolver DNS y la app se cuelga sin error claro. Comprobar con
`npx supabase projects list -o json` (campo `status`). Despausar es manual en el dashboard.
