---
area: Entorno y pruebas
tipo: Operativo
resumen: "Setup original de revisión visual con Playwright y el Chrome del sistema (ver skill turnos-web-review)."
actualizado: 2026-12-15
---

# Revisión visual con Playwright — turnos-salon

## Setup

- **Playwright** instalado como `devDependency` del monorepo (raíz).
- **Chrome del sistema**: `C:/Program Files/Google/Chrome/Application/chrome.exe`.  
  No se usan browsers de Playwright (los CDNs están bloqueados en esta PC).
- Scripts de revisión: `review-flow*.cjs` en la raíz. No commitear.
- Screenshots: `screenshots/` en la raíz. No commitear.

## Configuración local

| Servicio | URL / Dato |
|---|---|
| Expo web | `http://localhost:8081` (ó el puerto que elija; 8119 en la última sesión) |
| Supabase local — API | `http://127.0.0.1:54321` |
| Supabase local — BD | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Supabase Studio | `http://127.0.0.1:54323` |
| Mailpit | `http://127.0.0.1:54324` |
| Anon key | variable `EXPO_PUBLIC_SUPABASE_ANON_KEY` en `.env.local` |
| Edge runtime | **STOPPED** por defecto (supabase_storage, imgproxy, edge_runtime, pooler) |

## Cómo lanzar una revisión

1. **Levantar Supabase local** (el usuario lo hace, no el agente):

   ```powershell
   cd D:\Work\turnos-salon\backend\supabase
   npx supabase start
   ```

2. **Levantar Expo web** (el usuario lo hace):

   ```powershell
   cd D:\Work\turnos-salon\apps\mobile
   npx expo start --web
   ```

   Anotar el puerto que usa (puede no ser 8081).
3. **Correr Playwright** desde el agente:
   - Usar `chromium.launch({ executablePath: CHROME, headless: false })`.
   - El usuario quiere ver el browser abierto (**headed**, no headless).
   - Usar `slowMo: 150-300` para que se vea.

## Gotchas críticos

1. **No `fill()` directo en React Native Web**: los `TextInput` de RN en web
   no actualizan el state con `fill()` de Playwright. Usar:

   ```javascript
   async function fillInput(page, locator, value) {
     await locator.click();
     await locator.fill('');
     await locator.type(value, { delay: 30 });
   }
   ```

2. **No `getByPlaceholder()` con caracteres especiales**: los placeholders
   tienen tildes (`Martina Ríos`, no `Rios`). Preferir locator por index:
   `p.locator('input').nth(0)`.
3. **Edge runtime stopped**: las Edge Functions (`sync`, `validate-slot`)
   no corren por defecto en Supabase local. El sync no funciona sin ellas.
   Para activarlas: `npx supabase functions serve` (el usuario lo hace).
4. **Workers locales vs remotos**: los workers creados en la app web viven
   en LokiJS (WatermelonDB web), no en PostgreSQL, hasta que sync corra.
   Las RPCs (como `generate_worker_invite_code`) buscan en PostgreSQL.
   Para probar E2E completo: activar Edge Functions y dejar que sync corra.
5. **Port de Expo**: puede cambiar (8081, 8119, etc.) si el puerto está
   ocupado. Siempre preguntar o leer la salida de `expo start`.
6. **No `npx playwright install`**: los CDNs de Playwright
   (`cdn.playwright.dev`, `playwright.azureedge.net`) dan timeout en esta PC.
   Siempre usar Chrome del sistema vía `executablePath`.
7. **Scripts en CJS**: el monorepo no soporta ESM directo (type not set en
   root `package.json`). Usar `.cjs` con `require('playwright')`.
8. **Base64 para SQL y scripts**: en Windows/PowerShell, los backticks y
   dollar-signs de PL/pgSQL corrompen los template literals. Escribir
   archivos grandes vía base64:

   ```powershell
   node -e "const fs=require('fs');const b='...b64...';fs.writeFileSync(path,Buffer.from(b,'base64').toString('utf8'));"
   ```

## Viewport

Usar `390 × 844` (para simular móvil).

## Consultas directas a Supabase local

```powershell
cd D:\Work\turnos-salon\backend\supabase
npx supabase db query "SELECT ... FROM ..."
```

Ejemplos:

- Owner más reciente: `SELECT email FROM user_profiles WHERE role='owner' ORDER BY updated_at DESC LIMIT 1`
- Workers: `SELECT id, name FROM workers WHERE is_deleted=false`
- Invite codes: `SELECT * FROM worker_invite_codes WHERE is_used=false`
- Aplicar migraciones pendientes: `npx supabase migration up`
- Reset completo: `npx supabase db reset`
