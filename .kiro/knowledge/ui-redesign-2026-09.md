---
area: UI y diseño
tipo: Observación
resumen: "Historia del rediseño de UI 2026-09: 27 rutas, tema conmutable, decisiones que no se reabren y sesiones de reconexión de datos."
actualizado: 2026-12-15
---

# Rediseño de UI de apps/mobile (2026-09)

Registro del rediseño completo de la UI de `apps/mobile` (turnos-salon): reemplazo directo de
todas las pantallas por las 27 rutas del documento `Turnos Salon - Sistema de Diseño.html`,
como **maquetado navegable** (sin backend, sin validación, sin permisos). Fuente del plan:
`README.md` de la raíz del repo (27 rutas, 14 paletas, 7 fases).

## Alcance y regla rectora

- Se reemplaza `app/**` y `src/theme/**`. **NO se toca** la capa de datos de `src/`
  (`auth/AuthProvider`, `database/*`, `lib/supabase.ts`, los `*Repository.ts`, `inviteWorker.ts`,
  `status.ts`): queda intacta pero sin conectar, para reconectar pantalla por pantalla en la
  tarea 18 del spec.
- **Maquetado navegable:** la única lógica permitida es estado local de UI (día seleccionado,
  chip activo, modal abierto, tema puesto). Los botones solo navegan.

## Sistema de tema — la trampa técnica (lo más importante)

`StyleSheet.create` se evalúa UNA vez al importar el módulo. Un color de tema dentro de un
`StyleSheet.create` de nivel de módulo NO repinta al cambiar de tema. Por eso:

- Regla dura: **ningún color de tema en un `StyleSheet.create` de módulo.** Todo estilo con color
  se define con `const useStyles = createStyles((t) => ({...}))` y dentro del componente
  `const styles = useStyles()`. Los colores dinámicos por prop (status, personColor) van inline.
- El tema conmutable y el reemplazo de pantallas son el MISMO trabajo (no se pueden separar en
  dos entregas), porque el `src/theme` viejo eran objetos planos y todas las pantallas viejas
  hacían exactamente el antipatrón.

## Arquitectura del tema (Fases 0–1)

- `src/theme/palettes.generated.ts` — **14 paletas** (7 colores × 2 modos), 31 tokens c/u,
  AUTO-GENERADO por `apps/mobile/scripts/extract-palettes.mjs` desde el CSS del HTML de diseño.
  Re-correr el script si el diseño cambia; NO editar a mano. Test de paridad de claves enganchado
  al build (una paleta incompleta revienta el build, no en runtime).
- `src/theme/tokens.ts` — spacing (base 4), radius (control 8 / card 12 / modal 16 / pill 999),
  fontFamily (Fraunces + Public Sans), typeScale (display/h2/h3/body/small/micro), tabularNums,
  personColors (`#C9A9A6`/`#A6C0C9`/`#C9C2A6`, sin variante oscura), elevation.
- `src/theme/ThemeProvider.tsx` — `ThemeProvider` (default carmelita + light, sin persistencia),
  `useTheme()` (devuelve paleta resuelta + setMode/setColor/toggleMode), `COLOR_FAMILIES`.
- `src/theme/createStyles.ts` — `createStyles((t)=>({...}))` (memoiza `StyleSheet.create` por
  identidad de paleta) y `themedShadow(t, 'card'|'fab'|'panel'|'modal')`.
- `src/theme/index.ts` — barrel. Mantiene una capa de compat DEPRECADA (`colors`/`spacing`/
  `typography`/`theme` planos) SOLO para las pantallas viejas; ninguna pantalla nueva la usa.

## 7 familias de color

carmelita (default `#8C6A56`), morado `#8B6FA8`, azul `#5F7FA6`, rosa `#B5708C`, verde `#6E8F5C`,
amarillo `#9C7830`, naranja `#C1703C`. Varían por color×modo: brand-primary/-pressed/-soft y
accent-warm. Varían solo por modo: neutros, 7 estados de cita, overlay, sombra, btn-primary-text.

## Componentes (Fase 3) — `src/components/`

~51 componentes en 6 carpetas + barrels: `atoms/` (Button 3 variantes, FabButton, IconButton,
BackArrow, Chip, StatusChip 6 estados, ToggleSwitch, Divider, LinkText, Avatar, ServiceTag,
ServiceCountPill, ColorSwatch), `forms/` (FormGroup, FormLabel, FormInput con estado focus,
FormHint, FormSelect, FieldWithSuffix, DurationField, CurrencySelect, SearchInputBar, ToggleRow,
FormFooter, FormHeaderRow), `lists/` (ListItem, ListScreenHeader, FilterBar, QuickGrid,
QuickList, StatCard), `agenda/` (DayPill, DaySelectorRow, WeekNav, WeekList, WeekEmptyState,
AppointmentCard, NowLine), `modals/` (ModalPanel, ConfirmModal, PickerModalHeader,
PickerOptionRow, PickerCreateRow, ServiceOptionRow, Calendar con prop `allowPast`, Clock de dos
pasos), `detail/` (DetailRow, DetailStatusBanner, BrandBlock, SectionHeading, HomeHeader).
El chrome (AppScreen, AppHeader, ThemePanel, SideNav) y `src/navigation/routes.ts` se hicieron en
la Fase 2.

Gotcha resuelto (2026-12-15): `tabularNums` tenía tipo `{ fontVariant: readonly ['tabular-nums'] }` y
TS lo rechazaba en `style` de `<Text>`, así que se usaba `tabularNums as any`. Ahora está tipado
como `Pick<TextStyle, 'fontVariant'>` en `theme/tokens.ts` y se pasa directo, sin cast.

## 27 rutas (Fase 4) — `app/`

22 del diseño + 5 derivadas (2 ediciones trabajador/cliente + 3 modales de borrado). Estructura:
splash `/` (delay → login, sin AuthProvider), `(auth)/{login,register}`, `(app)/{owner,worker,
agenda}`, y árboles services/workers/clients (index, new, `[id]/edit`, `[id]/delete`) +
appointments (`[id]/index`, new, `[id]/edit`, `[id]/delete`, pick-date, pick-time, pick-services,
pick-client, pick-worker). Los **9 modales** usan `presentation: 'modal'` en
`app/(app)/_layout.tsx`. Se borraron las pantallas viejas y el grupo `(onboarding)`.

## Decisiones tomadas (no reabrir)

1. Reemplazo directo, no construcción en paralelo.
2. Componentes en `apps/mobile/src/components/` (no en package nuevo ni core).
3. Modales como `presentation: 'modal'`.
4. Splash como ruta con delay.
5. Ediciones de trabajador/cliente por analogía con Servicios 7b.
6. Moneda unificada `$45,00 USD`.
7. Se elimina "¿Olvidaste tu contraseña?".
8. Se agrega "Cerrar sesión" al side nav.
9. El `+` del FAB usa `btnPrimaryText` (no `#FFFFFF`) por contraste en oscuro — única desviación
   deliberada del CSS.
10. Calendar con dos variantes (`allowPast`).
11. Clock de dos pasos.
12. Tocar fila de lista no hace nada; solo el ✎ entra a editar.
13. FilterBar solo en Servicios.
14. Botón "Marcar completado" del worker no hace nada por ahora.

## Fases 5–7

- Fase 5 (paridad visual real: 27 rutas × claro/oscuro × 7 colores contra el HTML) requiere
  development build — NO validada en código; se hace en dispositivo/navegador.
- Fase 6: galería de componentes en `app/(dev)/gallery.tsx` con controles de tema vivos.
- Fase 7: documentación — nota de cambio de layout en `design.md §4` (vista semanal reemplaza
  la grilla multi-columna) + anotaciones de tareas 5/6/9/10/11/12 + tareas nuevas 18a (done) y
  18 (reconexión de datos).

## Divergencias de dominio diferidas (README §11) — bloquean la reconexión de turnos

El diseño describe un modelo que la base actual (`00001_initial_schema.sql`) no guarda, a decidir
antes de la tarea 18: 6 estados de cita vs 4 (CHECK); servicios múltiples por turno vs
`service_id` único; trabajador opcional ("Sin asignar") vs `worker_id NOT NULL` — y es la columna
de la exclusión GiST anti-solapamiento, así que hay que replantearla; "Plazo de reaplicación"
en servicios; Teléfono en trabajador (hoy tiene comisión, no teléfono); "Última visita" en cliente.

## Verificación

Cada fase cerró con `npx tsc --noEmit` en `apps/mobile` en verde. Fase 0 además `npm run build` +
`npm run test` desde la raíz. Todo quedó en working directory, sin commits. Entorno Windows/
PowerShell (comandos con `;`, no `&&`); no arrancar `expo start` bloqueante.

## Fase 3 (2026-09) — reconexión de datos + app web-capable + modelo de dominio

Decisión de Jean: **respetar el diseño por encima del schema**. Se conectaron TODAS las pantallas
a datos reales y se hizo la app usable en web y móvil con el mismo código.

### App web-capable (mismo código web + móvil)

Fronteras de plataforma que Metro resuelve por extensión (`.native.ts`/`.web.ts`), SIN tocar el
bundle nativo:

- `src/database/dbAdapter.{native,web}.ts` — SQLiteAdapter (JSI) ↔ LokiJSAdapter (IndexedDB).
- `src/lib/secureStore.{native,web}.ts` — expo-secure-store ↔ localStorage.
- Contratos `dbAdapter.ts`/`secureStore.ts` con `export declare const` (para que tsc resuelva el
  símbolo; Metro sustituye la implementación real en runtime). `database.ts`/`supabase.ts`
  consumen las abstracciones. `app.json` declara `web.bundler=metro`.
- Deps nuevas: react-dom, react-native-web, @expo/metro-runtime, lokijs.
- WatermelonDB SÍ corre en web con LokiJS (~95% equivalente a SQLite; el smoke test final del
  SQLite real sigue siendo development build). Modelos usan `_getRaw/_setRaw` (sin decoradores),
  así que NO hace falta el plugin babel de WatermelonDB en web.

### Migración 00010 — modelo de dominio del diseño

6 estados de cita (`created/pending/in_progress/done/no_show/cancelled`), tabla puente
`appointment_services` (multi-servicio, con snapshot de duración/precio), `worker_id` opcional,
campos nuevos (`services.reapplication_days`, `workers.phone`, `clients.last_visit`). La exclusión
GiST de `00004` NO se tocó: `EXCLUDE (worker_id WITH =)` ignora filas con `worker_id NULL`, así que
los turnos "Sin asignar" no compiten por la agenda de nadie. `packages/models` subió a SCHEMA_VERSION
2 con la migración WatermelonDB declarativa; el traductor a los helpers reales (createTable/addColumns)
vive en `apps/mobile/src/database/database.ts`. `@turnos/core` actualizó `AppointmentStatus` a 6
estados y `service_id`/`worker_id` opcionales.

### Migración 00011 — sync de appointment_services

La Edge Function `sync` es delgada (delega en RPCs). `00011`: `appointment_services` sincronizable
(sync_version por secuencia + trigger set_sync_metadata + RLS owner/worker vía join a
appointments.worker_id); `sync_apply_record`/`sync_apply_soft_delete`/`sync_raise_write_failure`/
`sync_push`/`sync_pull` recreadas con la tabla puente; `sync_pull` acepta schema v2; corregido el
default de status `scheduled`→`created`. `TABLE_NAMES` ampliado en `functions/sync/index.ts` y en
`apps/mobile/src/database/sync.ts`.

### Pantallas conectadas

- Auth: splash enruta por `useAuth().status`; login/registro/bootstrap; "Cerrar sesión" → signOut
  (reset de caché). Repos: servicios/trabajadores/clientes con listas reactivas (hook
  `src/lib/useObservable`), validación de @turnos/core, baja lógica, syncNow tras mutar.
- Turnos: `appointmentServiceRepository` (tabla puente), `createAppointmentWithServices`/
  `updateAppointmentWithServices`/`setAppointmentStatus`, store de borrador
  `src/appointments/appointmentDraft.ts` (los modales buscadores llenan el borrador porque Expo
  Router no devuelve datos con back()). Agenda con nombres resueltos por mapas id→nombre.
  Worker: "Marcar completado" → completeOwnAppointment.

### Lecciones operativas de la sesión

- `spawn_run` con `cwd` fuera de `~/workspace…` se rechaza; se agregó `D:\Work` a
  `subagent_cwd_allowed_roots` en el config global (requiere reiniciar el gateway).
- Los subagentes `kirocrew-lite` reportaron ✅ una tarea de EDICIÓN sin aplicar cambios; tsc pasó
  verde porque el mockup ya compilaba. Verificar el DIFF real (grep de imports), no el reporte.
- NUNCA editar .ts con acentos vía `(Get-Content)-replace|Set-Content` (corrompe encoding).

### Pendiente para E2E (Supabase + dispositivo)

Aplicar 00010+00011 (`supabase db push`), redeployar `sync` (`supabase functions deploy sync`),
validar el flujo completo en development build. `knowledge.auto_add_documents` se puso en true en
el config global (requiere reiniciar el gateway) para poder registrar knowledge en la biblioteca.

## Sesión 2026-09-22 (tarde) — Supabase local, fixes de web, entorno de browser

### Supabase LOCAL aplicado y verde

- `npx supabase start` (Docker) + `npx supabase db reset` aplicaron las 11 migraciones
  (00001–00011) SIN error, incluidas 00010 y 00011. Esto VALIDA el SQL contra Postgres 15 real.
- Edge Functions locales sirviéndose (`npx supabase functions serve sync`): sync, invite-worker,
  validate-slot. Project URL local: <http://127.0.0.1:54321>. CLI Supabase 2.115.0 vía `npx supabase`
  (no global). NO linkeado a proyecto remoto.
- `apps/mobile/.env.local` debe apuntar a la local: EXPO_PUBLIC_SUPABASE_URL=<http://127.0.0.1:54321>
  y EXPO_PUBLIC_SUPABASE_ANON_KEY=<Publishable key `sb_publishable_...` que imprime supabase start>
  (el CLI nuevo usa sb_publishable_/sb_secret_en vez de JWT anon/service_role). Reiniciar Metro con
  `npx expo start --web -c` tras cambiar env. Confirmación de email en local va a Mailpit
  (<http://127.0.0.1:54324>) o desactivar con [auth.email] enable_confirmations=false en config.toml.

### FIX importante: doble modal rompía los buscadores en web

- Síntoma: /appointments/pick-client no abría en web; warning aria-hidden (foco retenido bajo un
  ancestro aria-hidden). Causa raíz: las rutas pick-* ya se presentan como modal por Expo Router
  (presentation:'modal'), pero ModalPanel las envolvía ADEMÁS en un <Modal> de react-native-web →
  doble modal → conflicto de foco/aria en web.
- Fix: ModalPanel reescrito SIN el <Modal> de RN — solo overlay + panel (bottom sheet) con
  View/Pressable; el "modal" lo da la ruta. Se propagó a todo lo que usa ModalPanel: ConfirmModal
  (4 deletes), los 3 buscadores de entidad, y SelectModal. pick-date/pick-time usan View directo
  (nunca tuvieron el problema). Grep confirmó CERO usos del <Modal> de RN en apps/mobile.
- LECCIÓN: en RN+web, no envolver en <Modal> de react-native una pantalla que ya es ruta modal de
  Expo Router; usar overlay con Views.

### Selectores en el bootstrap

- Moneda base y Zona horaria del alta de negocio (app/(auth)/bootstrap.tsx) pasaron de FormInput
  a FormSelect + un componente nuevo reutilizable src/components/modals/SelectModal.tsx (single
  select desde una lista de opciones, sobre ModalPanel). Opciones curadas de moneda (ARS/USD/UYU/
  BRL/CLP/EUR) y zona horaria (Buenos Aires/Montevideo/Santiago/São Paulo/México/Bogotá/Madrid).

### Entorno de browser (limitación conocida)

- Revisar la web local con el agente es problemático en esta PC: la herramienta `browser` del
  dashboard rechaza localhost; playwright-cli está pero NO puede descargar Chromium (cdn.playwright.dev
  y azureedge dan timeout aun con 3000s); el attach a Chrome (extensión de Playwright instalada)
  conecta pero NO persiste entre invocaciones de shell del agente (proceso aislado). Token de
  extensión disponible: PLAYWRIGHT_MCP_EXTENSION_TOKEN (salta el prompt de aprobación).
- Camino confiable pendiente de probar: `npx expo start --tunnel` → URL exp.direct pública →
  abrir con la herramienta `browser` del dashboard (persistente, sin descargas, sin rechazo de
  localhost). Costo: expone el dev server mientras corre.

## Sesión 2026-09-22 (noche) — smoke test web contra Supabase local + 2 fixes

### El túnel exp.direct SÍ funciona con la herramienta `browser` del dashboard

- Jean levantó `npx expo start --tunnel` y pasó la URL. El deep-link que da Expo es
  `exp+turnos-salon://expo-development-client/?url=https%3A%2F%2F<slug>.exp.direct` (para dev
  client móvil); la URL WEB usable es la parte des-escapada: `https://<slug>.exp.direct`.
  Ese `https://` público lo abre la herramienta `browser` del dashboard SIN el rechazo de
  localhost y SIN necesitar Chromium. **Este es el camino confiable confirmado** para que el
  agente revise la web (reemplaza el problema documentado arriba).
- Gotcha del snapshot: RN-web NO expone el texto de los ListItem/StatCard al snapshot de
  accesibilidad (solo botones/textbox/link con role). Para verificar contenido de filas, pedir a
  Jean que confirme visualmente o usar screenshot (que renderiza en el panel de Jean, no da
  archivo al agente). La navegación y el estado de la DB sí se verifican por URL + consola.

### Smoke test ejecutado (flujo real contra Supabase local, LokiJS en IndexedDB)

Verificado end-to-end en web, SIN errores de consola (solo warnings inofensivos: `shadow*`
deprecado en RN-web, fuente Fraunces lenta por túnel):

- **Splash → /login**: status signed-out enruta bien. LokiJS inicializó IndexedDB + schema OK.
- **Registro** (<test-web-1@salon.local>): signup con enable_confirmations=false autenticó de
  inmediato → **/bootstrap** (sin pasar por Mailpit, como se esperaba).
- **Bootstrap** ("Salón Web Test", ARS, Buenos Aires) → RPC bootstrap_owner_business OK →
  **/owner**. Los selectores de moneda/zona horaria funcionan.
- **/owner**: stat cards ("5 Turnos hoy", "14:30 Próximo turno") y quick-grid renderizan. OJO:
  el owner sigue siendo MOCKUP con datos de ejemplo (no conectado a datos reales); las listas y
  la agenda sí leen datos reales. Esto es lo esperado por el plan.
- **/services**: lista VACÍA (confirma que lee la DB real, no mockup). FAB "Crear" y filter-bar
  (Todos/Activos/Inactivos, solo en Servicios) OK.
- **Crear servicio** ("Corte + Color", 45 min, precio 45,00) → guardó y volvió a la lista, que
  ahora muestra 1 fila con su ✎ (lista reactiva picó el cambio). createService + syncNow OK.

### BUG 1 (arreglado): los enlaces del side nav NO navegaban en web

- Síntoma: tocar cualquier enlace del SideNav (probado con "Trabajadores") no navegaba y el panel
  quedaba abierto; la URL seguía en /services tras 2 clics.
- Causa raíz: en `src/components/SideNav.tsx`, `go()` llamaba `onClose()` ANTES de
  `router.push()`. `onClose()` hace setState(navOpen=false) en el AppHeader, y el SideNav hace
  `if (!visible) return null` → se desmonta sincrónicamente el Pressable y en RN-web ese
  desmontaje cancela el router.push pendiente disparado desde el onPress del hijo.
- Fix: invertir el orden — `router.push(href)` PRIMERO, `onClose()` después (idem para el caso
  signOut → router.replace('/')). Editado `src/components/SideNav.tsx`.
- NO verificado aún en web (se arregló al final de la sesión). PENDIENTE: reabrir el túnel y
  confirmar que los 7 enlaces navegan y cierran el panel.

### BUG 2 (arreglado): la moneda del servicio no coincidía con la del negocio

- Síntoma (lo notó Jean): el negocio se creó con ARS pero el servicio guardó/mostró USD.
- Causa raíz: `app/(app)/services/new.tsx` tenía `useState('USD')` hardcodeado para la moneda,
  ignorando la moneda base del negocio. (El `UserProfile` de useAuth NO trae la moneda — solo
  business_id/role/worker_id/email; la moneda vive en la tabla `business_config.base_currency`.)
- Fix: usar el helper existente `getBusinessBaseCurrency(profile)` de serviceRepository.ts (lee
  business_config.base_currency de la DB local, default ARS) en un `useEffect` que prellena el
  sufijo de moneda del precio cuando hay profile. Editado `app/(app)/services/new.tsx` (import
  useEffect + getBusinessBaseCurrency, useState inicial 'ARS', efecto con guard `active`).
- NOTA: el servicio "Corte + Color" YA creado en el smoke test quedó con USD (se creó antes del
  fix). Al reprobar, crear uno nuevo para ver ARS. NO verificado en web aún.
- PENDIENTE relacionado (diferido): el alta de servicios muestra la moneda como sufijo fijo (no
  editable). Si se quiere permitir otra moneda por servicio, convertirlo en FormSelect/
  CurrencySelect como se hizo en el bootstrap. Por ahora hereda la del negocio, que es lo correcto.

### Estado al cerrar (2026-09-22 noche)

- 3 archivos editados, tsc `--noEmit` VERDE (exit 0), SIN commits: `src/components/SideNav.tsx`
  (bug 1), `app/(app)/services/new.tsx` (bug 2, +useEffect +import). build+43 tests seguían
  verdes al inicio de la sesión (no se re-corrieron tras los edits de UI, pero no tocan core/models).
- Túnel de Jean en esta sesión: `https://1zsy_vi-jeancydev-8082.exp.direct` (efímero, muere al
  cerrar expo). `.env.local` de apps/mobile apunta a Supabase local y funciona (registro/bootstrap/
  crear servicio confirmados). Supabase local corriendo en Docker.

### PENDIENTE para mañana (orden sugerido)

1. Reabrir túnel (`npx expo start --tunnel`), pasar URL, y **verificar los 2 fixes en web**:
   (a) los 7 enlaces del side nav navegan y cierran el panel; (b) crear un servicio nuevo muestra
   ARS (la moneda del negocio) en el sufijo del precio.
2. Continuar el smoke test donde quedó: crear **Trabajador** y **Cliente**, luego **crear turno
   multi-servicio con "Sin asignar"** (el caso worker_id NULL) → verificar agenda y sync.
3. Pulir lo que aparezca (empezar por flujo de turnos y modales apilados).
4. Diferidos: aplicar 00010+00011 al Supabase REMOTO (`supabase db push`) + `supabase functions
   deploy sync` para E2E cloud; invitación de workers (tarea 8); considerar CurrencySelect en el
   alta de servicios si se quiere moneda por servicio.
