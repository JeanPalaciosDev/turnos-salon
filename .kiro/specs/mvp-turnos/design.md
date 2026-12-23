# Diseño técnico — MVP Gestor de Turnos

> Este documento describe la arquitectura objetivo y el estado real de implementación.
> "Implementado" = existe código versionado. Las validaciones locales se indican explícitamente
> y no sustituyen pruebas en dispositivo o contra un proyecto Supabase alojado.

## Estado real por área

> Actualizado el 2026-12-16. "Validado localmente" = probado contra Supabase local; nada del
> schema nuevo está desplegado en el host todavía.

| Área | Estado | Alcance actual |
|---|---|---|
| Monorepo | En código | Turborepo + `@turnos/core` + `@turnos/models` + Expo + Supabase. `npm run verify` (build, tests, typecheck y lint estricto) en verde. Móvil y Supabase dependen de EAS/CLI. |
| Dominio compartido | En código | Tipos, validadores, permisos owner/worker, estados de turno, cobros, comisiones por moneda y tasas de cambio en `packages/core`, con 106 tests en verde. La app suma 15 tests de repositorios (turnos y cobros) y `npm run test:sql` 22 pruebas del sync. |
| Esquema remoto | Validado localmente | Migraciones `00001`–`00029` (catálogo en `knowledge/migrations-catalog.md`). En el host faltan de `00010` en adelante (Etapa 6 de la revisión integral). |
| WatermelonDB/SQLite | En código | `SCHEMA_VERSION` 10. Base aislada por `business_id`, rol y `worker_id`; se reinicia al cambiar de ámbito. La v10 falta probarla en dispositivo. |
| Sync offline | Validado localmente | Pull/push, Edge Function `sync`, cursor global, borrados lógicos en el pull y limpieza del alcance del trabajador. Falta E2E en dispositivo y contra el host. |
| Auth y onboarding | Probado en dispositivo (local) | Email/password, SecureStore, alta del salón y vinculación del trabajador por código de 6 dígitos. |
| ABM servicios, clientes y trabajadores | Parcial en dispositivo | Alta, edición, borrado lógico, importación de contactos y gestión de vinculación. Falta probar "Guardar cambios" en clientes y trabajadores (checklist §5–§6). Las pantallas se reescribieron el 2026-12-15 sobre piezas compartidas: falta repasarlas en el teléfono. |
| Agenda y turnos | En código | Agenda diaria y semanal, cambio de estado por popover, turnos solapados permitidos (00034), un trabajador por servicio (00035); el trabajador cambia el estado de sus turnos por RPC. |
| Cobros, comisiones y dashboard | En código | Cobros por servicio del turno en varias monedas (00035), comisiones por regla y por servicio, panel de ingresos. Cobros por servicio validados por Jean en el S25 (2026-12-23). |
| Sistema de diseño | En código | Tema conmutable con 14 paletas (`src/theme`), fuentes Fraunces/Public Sans locales. Ver `steering/design.md`. |
| Release | Bloqueado | Sin binario con el schema v5. Upload EAS bloqueado por `403` histórico; OTA sin decidir. |

## Stack efectivo

- Expo SDK 52 + React Native 0.76.9 + Expo Router. TypeScript estricto.
- WatermelonDB 0.28 + SQLite adapter. `@supabase/supabase-js` 2.112.4. `expo-secure-store`.
- `react-native-url-polyfill` + `react-native-get-random-values` (Supabase y UUID v7).
- Estado auth: React Context (`AuthProvider`). Sin Zustand, sin React Query, sin Tamagui.
- Testing: Vitest en `packages/core`.
- Distribución: EAS Build + `expo-dev-client` 5.0.20.

## Arquitectura

```text
packages/
  core/     dominio: tipos, validadores, permisos, estados, cobros y comisiones
  models/   schema y modelos WatermelonDB
apps/mobile/
  app/      (auth) (app) (dev): agenda, turnos, clientes, servicios, trabajadores,
            comisiones, ajustes
  src/      auth, database, sync, repositorios por área (appointments, clients,
            services, workers, commissions, business), components, theme, lib
backend/supabase/
  migrations/ 00001–00029   functions/ sync, validate-slot
```

### Flujo de autenticación

1. La app lee `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` de `apps/mobile/.env.local`.
2. `AuthProvider` restaura la sesión de SecureStore y refresca el token según estado de la app.
3. Sin sesión → sign-in/sign-up por email/password.
4. Sesión sin `user_profiles` → onboarding; `bootstrap_owner_business` crea negocio y perfil en transacción.
5. Con perfil → calcula ámbito local, reinicia WatermelonDB si cambió, dispara pull/push contra `functions/v1/sync`.
6. Antes de cada sync posterior, refresca el perfil para detectar cambios de ámbito y purgar datos ajenos.
7. Al cerrar sesión, la UI confirma y borra la base local (sincronizar antes).

### Sincronización

- **Modelo:** server-wins. PostgreSQL asigna `sync_version` (cursor de pull); `updated_at` es auditoría.
- **IDs:** UUID v7 en cliente para altas offline.
- **Flujo:** cambios locales → push autenticado → servidor aplica/rechaza → pull posterior al cursor → merge.
- **Buckets:** altas locales viajan en `created`. `sendCreatedAsUpdated` activo solo para aplicar como
  creación las filas remotas que el servidor devuelve en `updated`.
- **Conflicto de slots:** no aplica desde 00034: un trabajador puede tener turnos cruzados (atiende clientas intercaladas). Se borró la exclusión GiST.
- **Soft deletes:** `is_deleted` en services/workers/clients/appointments/payments. Desactivar servicio es `is_active=false`.

### Turnos con varios trabajadores y cobros por servicio (00035)

- `appointment_services.worker_id` vacío = el trabajador principal (`appointments.worker_id`, el del
  primer servicio). Solo se guarda cuando es otro.
- `payments.appointment_service_id` = servicio que paga. Vacío = cobro del turno entero (los
  anteriores), repartido por precio.
- `payments.payment_group_id` solo deja constancia de los cobros registrados en una misma acción:
  cada uno se muestra y se anula por separado.
- El precio del servicio no interviene en los cobros: es una aproximación.
- El reparto vive en `packages/core/src/appointmentLines.ts`; cierre, comisiones y estadísticas lo
  comparten. La duración de un servicio repartido cuenta una sola vez.

### RBAC

- `user_profiles.role` = `owner | worker`, con `worker_id` opcional.
- Owner: gestiona su negocio y hace push genérico. Repositorio/rutas revalidan `canManage*` antes de mutar.
- Worker: recibe solo su perfil/worker/appointments; sin push genérico; completa vía `complete_own_appointment`.
- Migraciones `00007`/`00008` aplican aislamiento en RLS directo y en `sync_pull` (`SECURITY DEFINER`).

## Sistema de diseño (UI)

Fuente de identidad visual: `.kiro/steering/design.md`. La implementación vive en `apps/mobile/src/theme/`.

- `colors.ts`: neutros cálidos, acento de marca, estados de cita (`border` + `bg` tenue), colores de
  persona para profesionales y overlays/sombra. Regla dura: sin rojo/verde de semáforo.
- `spacing.ts`: escala base 4, radios (`control`/`card`/`panel`/`pill`) y sombras cálidas.
- `typography.ts`: escala `display`…`micro` + `bodyStrong`. `fontFamilies` mapea cada peso a una
  familia estática propia (RN no aplica bien el eje `fontWeight` sobre una sola familia variable).
- `index.ts`: reexporta todo y expone un objeto `theme`.

Fuentes: Fraunces (display/números) y Public Sans (UI), TTF estáticos en `assets/fonts/` bajo OFL.
Se cargan con `useFonts` en `app/_layout.tsx`, que devuelve `null` hasta tenerlas listas; si fallan,
la app sigue con la fuente del sistema. Pendiente: pre-bundlear vía config plugin de `expo-font` en
`app.json` y confirmar la aplicación visual en un development build (Expo Go no es representativo).

Elementos de firma: la tarjeta de cita con borde lateral de color + esquinas tipo ficha ya está
implementada (`src/components/agenda/AppointmentCard.tsx`). La línea de "ahora"
(`src/components/agenda/NowLine.tsx`) está cableada en la agenda semanal: como la vista es una
lista cronológica de tarjetas y no una grilla horaria, la línea se intercala entre las tarjetas,
antes de la primera cita que aún no empezó (solo en el día de hoy), en vez de posicionarse por
offset de píxeles.

## Modelo de datos

Entidades: `BusinessConfig`, `UserProfile`, `Service`, `Worker`, `Client`, `Appointment`, `Payment`.
Todas las sincronizadas incluyen `updated_at` y `sync_version`; las operativas usan `is_deleted` cuando aplica.

Decisiones vigentes:

- Montos como enteros en unidad mínima. El formulario muestra ejemplo `5000 = $50,00`.
- `Payment` admite múltiples líneas por appointment, cada una en su moneda real. Las columnas
  de tipo de cambio quedan solo con el histórico anterior a F9 (2026-12-15).
- Comisiones y dashboard se calculan en `core` por moneda real (porcentaje por cobro en su
  moneda). El total en `base_currency` es solo visual, con las tasas manuales de Ajustes
  (`business_config.exchange_rates`, migración 00028).
- El precio de un servicio tiene su propia moneda (`default_price_currency`), elegible y
  distinta de la base si hace falta (2026-12-16). Al repartir un cobro entre servicios de
  monedas distintas, los pesos se llevan a la base con `comparablePriceWeights` (core).
- Monedas aceptadas (2026-12-16): la base más hasta 3 (`MAX_EXTRA_CURRENCIES`), cada una con su
  tasa contra la base. Se guardan en el mismo `business_config.exchange_rates`, sin migración: las
  claves de `rates` son las monedas aceptadas (`acceptedCurrencies`). Los selectores de moneda del
  servicio y del cobro solo ofrecen esas; lo ya guardado en otra moneda la conserva. El límite se
  valida en la app, no en la RPC `set_exchange_rates`. Al cambiar la base, las monedas se conservan
  (más la base anterior) y se piden de nuevo sus tasas.
- Un usuario pertenece a un único negocio (RPC bootstrap + `user_profiles.id` único).

## Riesgos conocidos

- WatermelonDB usa módulos nativos (SQLite/JSI): validar en development build, no en Expo Go.
- IP LAN de Supabase local puede cambiar; firewall debe permitir acceso privado del teléfono.
- El reset local al cambiar ámbito protege privacidad pero borra cambios no sincronizados (la UI lo advierte).
- Falta flujo seguro de provisión de workers; nunca meter service-role en el bundle.
- `app.json` contiene owner y `projectId` EAS; no revincular sin confirmación.
- Auditoría: vulnerabilidades transitivas cuya corrección exige saltos mayores (Expo 57 / RN 0.86). No `audit fix` sin plan.
- Upload EAS falló con `403` histórico; aislar red/cuenta antes de reintentar.
