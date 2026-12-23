# Estructura y stack

Monorepo con Turborepo + npm workspaces (`packages/*`, `apps/*`, `backend/*`).
Node >= 20, npm 10.8.0. TypeScript estricto en todo el repo.

## Layout

```text
packages/
  core/          Lógica de dominio pura: tipos, validadores y permisos owner/worker.
                 Sin dependencias de RN/Supabase. Tests con Vitest.
  models/        Schema y modelos WatermelonDB (schema.ts, migrations.ts, index.ts).
apps/
  mobile/        Expo SDK 52 + React Native 0.76.9 + Expo Router.
    app/         Rutas: (auth), (onboarding), (app)/services, home.
    src/auth/    Sesión, perfil, bootstrap, UUID v7 (AuthProvider).
    src/database/ WatermelonDB, modelos locales, scope de caché y sync.
    src/services/ Repositorio offline-first de servicios.
    src/lib/     supabase.ts (cliente + SecureStore).
    eas.json     Perfiles EAS: development, preview, production.
backend/
  supabase/
    migrations/  00001–00036: schema, RLS, RPCs, sync, privacidad de workers, modelo del rediseño,
                 invite codes, comisiones, ajustes, soft delete en sync, RPCs del worker,
                 endurecimiento de permisos, cierre del día, pagos en varias monedas,
                 duración y precio opcionales en servicios, turnos solapados y varios
                 trabajadores por turno con cobros por servicio.
                 Una línea por migración en .kiro/knowledge/migrations-catalog.md.
    functions/   sync (pull/push autenticado) y validate-slot.
```

## Stack efectivo (no asumir otras libs)

- Estado auth: React Context (`AuthProvider`). **Zustand NO está instalado.**
- Caché remota: WatermelonDB + sync explícito. **React Query NO está instalado.**
- UI: componentes nativos + `StyleSheet`. **Tamagui NO está instalado.**
- Persistencia de sesión: `expo-secure-store`.
- IDs offline: **UUID v7 generados en cliente**.
- Testing: **Vitest** en `packages/core` (dominio) y en `apps/mobile` (repositorios con WatermelonDB
  en memoria, `src/test/`). Pruebas SQL del sync: `npm run test:sql` (necesita Supabase local).

Antes de introducir una dependencia nueva, verificar que no exista ya un patrón equivalente
y confirmarlo. No agregar librerías de estado, UI o data-fetching sin acuerdo previo.

## Comandos (desde la raíz salvo que se indique)

- `npm run build` — turbo build de todos los paquetes (core/models compilan TS real).
- `npm run test` — turbo test (Vitest en core y en la app).
- `npm run lint` — ESLint, knip (sin uso), jscpd (duplicados) y markdownlint; falla con cualquier
  hallazgo. `npm run lint:fix` corrige lo automático. Detalle en `.kiro/knowledge/code-hygiene.md`.
- `npm run typecheck` — `tsc --noEmit` en `apps/mobile`.
- `npm run verify` — build, tests, typecheck y lint. Correrlo antes de cerrar una tarea.
- En `packages/core`: `npm run test` (o `test:watch`).
- En `apps/mobile`: `npm run assets:generate` para regenerar iconos/splash.

El `build` de `apps/mobile` y de Supabase no produce artefactos reales: dependen de EAS/CLI.
