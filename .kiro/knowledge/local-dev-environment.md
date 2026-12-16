---
area: Entorno y pruebas
tipo: Operativo
resumen: "Levantar Supabase local y Expo web en Windows: secuencia, gotchas del CLI, puertos de Hyper-V, desfase de reloj, límites del harness."
actualizado: 2026-12-15
---

# Entorno de desarrollo local (Windows + Docker + Expo web)

Hallazgos de la sesión 2026-11-18/20, levantando y probando el sistema completo en
local. Cada punto costó tiempo de diagnóstico; están en el orden en que muerden.

## Secuencia que funciona

```powershell
# 1. Docker Desktop (si el daemon está apagado)
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"

# 2. Stack de Supabase
cd D:\Work\turnos-salon\backend\supabase
npx supabase start

# 3. Edge runtime: `supabase start` NO lo relevanta si quedó Exited
docker start supabase_edge_runtime_turnos-salon

# 4. Migraciones pendientes sobre un volumen que ya existía
npx supabase migration up --local

# 5. Env de la app apuntando a local
cd D:\Work\turnos-salon\apps\mobile
npm run env:local

# 6. Metro en un puerto NO reservado (ver más abajo)
npx expo start --web --port 19006
```

Verificación rápida de que todo está vivo:

```powershell
docker ps --filter "name=supabase" --format "{{.Names}} | {{.Status}}"
# sync sirviendo y exigiendo token = 401 (500 significa edge runtime caído)
Invoke-WebRequest -Uri "http://127.0.0.1:54321/functions/v1/sync" -Method POST -UseBasicParsing
```

## Gotchas del CLI de Supabase (2.115.0)

- **`supabase db connect` no existe.** Los subcomandos son `diff/dump/push/pull/reset/
  lint/query/...`, y `--linked` va DESPUÉS del subcomando. Para consultas puntuales
  conviene el SQL Editor del dashboard o `docker exec ... psql`.
- **`[local_smtp]` se ignora**; la sección que aplica sigue siendo `[inbucket]`, aunque
  el CLI avise que está obsoleta. Renombrarla deja el contenedor de correo encendido.
- **La versión de Postgres la manda `.temp/postgres-version`**, que el CLI sincroniza del
  proyecto VINCULADO (hoy 17.11), y **pisa `[db] major_version` de `config.toml`**. Si el
  volumen local se creó con otra mayor, el arranque falla con
  `database files are incompatible with server`. Se resuelve alineando `major_version` y
  recreando el volumen con `supabase stop --no-backup` (borra los datos locales).
- **Los apagados de servicios solo surten efecto en un arranque LIMPIO.** Un stack ya
  creado conserva los contenedores viejos, así que `[realtime] enabled = false` y
  compañía parecen no funcionar. Con arranque limpio quedan 7 contenedores
  (db, kong, auth, rest, edge_runtime, studio, pg_meta) en vez de 10.
- **`supabase start` NO aplica migraciones nuevas sobre un volumen existente.** La base se
  queda en la migración donde estaba mientras el repo avanza. Es una trampa silenciosa:
  la app falla por schema viejo sin decirlo. Usar `migration up --local`.

## El proyecto hospedado se pausa

Plan free: tras ~1 semana sin uso el proyecto queda `INACTIVE`, su dominio **deja de
resolver DNS** y la app se cuelga sin error claro (se queda en "Creando…"). Se detecta así:

```powershell
npx supabase projects list -o json   # mirar "status"
Resolve-DnsName <ref>.supabase.co    # si no resuelve, está pausado
```

Despausar es manual desde el dashboard y tarda minutos; justo después la base corta
conexiones con `57P01 terminating connection due to administrator command`, que es
transitorio: esperar y reintentar, no es un problema de credenciales.

El `28P01 password authentication failed for user "supabase_admin"` es otra cosa: el CLI
necesita la **db password** del proyecto (distinta del login de cuenta y del token).
Se cachea con `npx supabase link --project-ref <ref>`.

## Puertos reservados por Hyper-V: el 8081 no sirve con Docker encendido

Al arrancar Docker, Hyper-V/WSL reserva rangos TCP. En esta máquina incluye **8013–8512**,
o sea el puerto por defecto de Metro. El síntoma engaña: **no hay ningún proceso
ocupándolo**, `Get-NetTCPConnection` no muestra nada, y el bind falla con
*"Intento de acceso a un socket no permitido por sus permisos de acceso"* (WSAEACCES).

```powershell
netsh interface ipv4 show excludedportrange protocol=tcp
# prueba de bind real, más fiable que mirar conexiones:
$l=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, 8081); $l.Start()
```

Usar un puerto fuera de los rangos: **19006** funciona (también 19000, 3000, 8600, 9000).
No conviene `net stop winnat` para liberarlos: pide admin y corta la red de los
contenedores de Supabase que estén sirviendo.

Expo, si no es interactivo, no puede responder el prompt de puerto y se queda en
`Skipping dev server`: hay que pasarle `--port` explícito.

## Desfase de reloj: rompe la sesión con "JWT issued at future"

Si Windows va adelantado respecto a la VM de Docker, la app falla con
`JWT issued at future` al cargar el perfil o llamar RPCs, aunque las credenciales sean
correctas. El navegador participa: supabase-js decide la validez de la sesión con el
reloj del navegador, mientras GoTrue emite con el reloj de la VM.

Para diagnosticar hay que traer una **tercera fuente**, porque host y VM se contradicen:

```powershell
$r = Invoke-WebRequest -Uri "https://www.cloudflare.com" -Method Head -UseBasicParsing
[datetime]::Parse($r.Headers['Date']).ToUniversalTime()        # hora real
(Get-Date).ToUniversalTime()                                    # host
docker exec supabase_db_turnos-salon date -u "+%H:%M:%S"        # VM
```

En esta máquina el **host** estaba 1 h adelantado porque `w32time` estaba **detenido**.
No sirve forzar el reloj de la VM: el hipervisor lo resincroniza y vuelve solo (probado
con `hwclock -s` y con `date -s` en un contenedor privilegiado). El arreglo es del lado de
Windows y pide admin:

```powershell
Set-Service w32time -StartupType Automatic; Start-Service w32time; w32tm /resync /force
```

Un token emitido y validado enteramente del lado del servidor sigue funcionando con el
desfase (comprobado: `POST /auth/v1/signup` + `GET /rest/v1/...` dan 200), así que el
problema aparece solo cuando el navegador maneja la sesión.

## Revisión visual: usar viewport MÓVIL

Es una app móvil; revisarla a 1920px es engañoso y desperdicia el turno. **390×844**.

La herramienta `browser` del dashboard sirve para navegación guiada pero tiene límites:

- Solo abre loopback si el origen está en Settings → Browser → Local preview origins
  (`dashboard.browser_local_origins`). El agente **no** debe editar ese ajuste.
- **No permite fijar el viewport**, así que no vale para revisión visual móvil.
- Se **niega** a escribir en campos `[password]`: hay que usar
  `ask {kind:'credentials', targets:['password=eN']}` y lo escribe la persona.
- Tras un `ask`, `screenshot` falla con `asked_value_on_page` mientras el campo tenga
  valor; usar `snapshot`.
- RN Web **no expone Text al snapshot de accesibilidad**: los mensajes de error de
  formulario son invisibles ahí. Para verificar texto, screenshot.

Para revisión móvil, Playwright con el Chrome del sistema:

```js
chromium.launchPersistentContext(profileDir, {
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false, slowMo: 80, viewport: { width: 390, height: 844 },
});
```

Gotchas de Playwright contra RN Web:

- `input` a secas también matchea la pantalla anterior, que Expo Router deja montada y
  oculta. Usar **`input:visible`**.
- `type()` **agrega** al valor existente: si el campo viene precargado hay que limpiar
  (`click` + `Ctrl+A`) o queda "4060" al escribir "60" sobre "40".
- `accessibilityLabel` de un Pressable sale como **`aria-label`**, no como `role=button`;
  los Pressable enfocables llevan `tabindex="0"`.
- NUNCA `npx playwright install` (los CDN están bloqueados en esta máquina).
- Los scripts de revisión van a la raíz como `.cjs` y **no se commitean**: borrarlos al
  terminar.

Para entrar con Playwright hace falta una contraseña conocida. En la base **local** de
desarrollo se puede fijar así (nunca en un entorno real):

```sql
UPDATE auth.users SET encrypted_password = crypt('<pass>', gen_salt('bf'))
WHERE email = 'owner.local@salon.test';
```

## Límites del harness del agente

- `run_in_background` con un comando que parece arrancar un servidor queda **bloqueado**.
  Alternativa que funciona: `Start-Process` desacoplado con `-RedirectStandardOutput`.
- El **batch guard** rechaza un comando emitido en el mismo paso que una escritura de
  archivo ("the file write in this same step has not finished"). No es cancelación del
  usuario: hay que reemitirlo en el paso siguiente. Conviene separar escritura y ejecución.
- Pedir permisos que expiran sin respuesta devuelve "User denied tool execution", que es
  **engañoso**: nadie lo rechazó. No reintentar a ciegas ni disculparse.
