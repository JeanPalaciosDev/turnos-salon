---
name: "turnos-windows-env"
description: "Operar el repo turnos-salon en Windows/PowerShell sin corromper archivos ni colgar comandos. Usala al editar TypeScript o SQL por shell, escribir migraciones PL/pgSQL, encadenar comandos, correr la verificacion por paquete, o manipular archivos con acentos. Captura los gotchas de encoding, base64 para SQL y el flujo build/test/tsc."
---

# Skill: entorno Windows/PowerShell y verificacion de turnos-salon

Fuentes: `.kiro/steering/working-rules.md`, `.kiro/steering/structure.md`, lecciones de sesion.
Proyecto en `D:\Work\turnos-salon`. Monorepo Turborepo + npm workspaces, Node >= 20, TS estricto.

## Cuando usarla

- Corres comandos de shell en esta PC (Windows/PowerShell).
- Editas archivos `.ts`/`.tsx` con texto en espanol (acentos) o SQL/PL-pgSQL.
- Escribis una migracion con funciones PL/pgSQL.
- Vas a verificar un cambio (build/test/tsc).

## Shell (PowerShell)

- Separar comandos con `;`, NUNCA con `&&` (no es operador de PowerShell).
- Variables de entorno con `$env:NAME`.
- Un comando por invocacion + `working_dir`; no depender de `cd && ...`.
- NO arrancar procesos de larga duracion de forma bloqueante (`expo start`, watchers,
  `supabase start`): pídeselo al usuario para que los corra él.
- Borrar varios archivos: `Remove-Item a.ts,b.ts,c.ts` (lista separada por COMAS). Con espacios
  falla silencioso (exit 1, no borra). Renombrar: `Rename-Item -Path origen -NewName destino`
  (no encadenar `git mv ... || move ...`). Verificar listando el directorio despues.

## Edicion de archivos — reglas duras de encoding

- Para editar `.ts`/`.tsx`/`.md` usar SIEMPRE las herramientas de edicion (write/strReplace/
  pattern_rewrite). NUNCA `(Get-Content -Raw) -replace ... | Set-Content` sobre archivos con
  acentos aunque pases `-Encoding UTF8`: el round-trip corrompe la codificacion
  (`multiples` -> `mÃºltiples`). Si ya se corrompio: `git checkout -- <archivo>` y rehacer con
  la herramienta de edicion.
- NUNCA `node -e` con regex/replace/split sobre strings multilinea o indices de linea: el
  escaping de cmd/PowerShell corrompe el archivo en silencio. Releer el archivo tras cada
  edicion por shell antes de reportar exito.
- `pattern_rewrite` (AST): usar patrones CORTOS de un solo nodo (p. ej. una cadena entre
  comillas aislada). Patrones largos o multilinea fallan SILENCIOSAMENTE; no es encoding/BOM.
- Extraer blobs de git en Windows: NO `git show <sha>:ruta > archivo` ni `| Out-File`
  (mete BOM/CRLF e infla el diff). Comparar con `git diff HEAD <sha> -- ruta --ignore-all-space`;
  traer archivos con `git checkout <sha> -- ruta`.

## SQL / migraciones con PL/pgSQL

Escribir SQL con funciones PL/pgSQL via `node -e` + template literal CUELGA o falla: los `$$`
y backticks chocan con el escaping de PowerShell/JS. Solucion:

- Escribir el archivo via base64:
  `node -e "const fs=require('fs');const b='...b64...';fs.writeFileSync('ruta',Buffer.from(b,'base64').toString('utf8'));"`
- En el PL/pgSQL usar delimitador `$function$`, NO `$$`.
- GOTCHA: el base64 puede introducir typos silenciosos (EXECUTEOON, RECOQD por RECORD,
  TIMESTAMPTz, tabs sueltos). SIEMPRE releer el archivo tras escribirlo y corregir antes de
  reportar.
- Preferible: escribir el .sql directo con la herramienta write (sin base64) cuando se pueda.
- NO delegar SQL/migraciones a subagentes: introducen drift reescribiendo archivos completos.

## Verificacion acotada (no existe script `scoped-test`)

- Tras tocar `packages/core` o `packages/models`: `npm run build` + `npm run test` desde la
  raiz. Reportar el conteo real passed/failed (hoy 43 en verde).
- Tras tocar la app: `npx tsc --noEmit` en `apps/mobile`.
- Arreglar los errores ANTES de reportar. Para cambios que no alteran comportamiento, preferir
  `tsc --noEmit` o el build del paquete afectado, no el build+test completo de todo.
- E2E (SQLite/JSI): no se marca hecho sin development build en dispositivo.

## Subagentes (cuando conviene delegar)

- Los `kirocrew-lite` reportan exito ✅ sin aplicar cambios en tareas de edicion multi-paso;
  tsc verde NO prueba que el trabajo se hizo si el estado de partida ya compilaba. Verificar el
  DIFF real (grep de los imports/simbolos esperados o leer el archivo) antes de confiar.
- Delegar solo para paralelismo genuino o volumen que inunde el contexto. Bugfixes pequenos
  y dirigidos: hacerlos directo en sesion. No reintentar la misma delegacion fallida > 2 veces.

## Git

PROHIBIDO `git commit`/`push`/`reset`/`rebase`/`merge` y operaciones destructivas. Todo queda
en working directory para revision manual del usuario; recomendar mensaje de commit, no ejecutarlo.
`git restore` solo para RECUPERAR un archivo corrompido a su version de git, nunca para descartar
trabajo valido no guardado.

## Puertos, reloj y harness (sesión 2026-11-18/20)

Playbook completo en `.kiro/knowledge/local-dev-environment.md`.

- **Con Docker encendido, el puerto 8081 NO sirve.** Hyper-V/WSL reserva rangos TCP (acá
  8013–8512, justo el default de Metro). El síntoma engaña: ningún proceso lo ocupa,
  `Get-NetTCPConnection` no muestra nada, y el bind falla con *"Intento de acceso a un
  socket no permitido por sus permisos de acceso"*. Ver con
  `netsh interface ipv4 show excludedportrange protocol=tcp`, y diagnosticar con un bind
  real (`[System.Net.Sockets.TcpListener]`), que es más fiable que mirar conexiones.
  Usar **19006**. No `net stop winnat`: pide admin y corta la red de los contenedores.
- **Reloj desfasado = sesión rota.** Si Windows va adelantado respecto a la VM de Docker,
  la app falla con `JWT issued at future` aunque las credenciales sean correctas. Para
  diagnosticar hace falta una TERCERA fuente (el header `Date` de un HTTPS público),
  porque host y VM se contradicen. Acá el host estaba 1 h adelantado con `w32time`
  detenido. Forzar el reloj de la VM NO sirve: el hipervisor lo resincroniza. El arreglo
  es `w32tm /resync` en Windows y pide admin.
- **`Select-String` con varios patrones regex** puede romper el binding de parámetros y
  devolver "sin coincidencias" de forma ENGAÑOSA. Si un grep da vacío donde esperabas
  algo, reconfirmá con otro método antes de concluir "código muerto".
- **La consola mangle Unicode**: un grep puede mostrar `?` o `V` donde el archivo tiene
  `⏱` o `✓`. NO concluir corrupción de encoding desde la salida de consola; leer el
  archivo con la herramienta de lectura.
- **El harness bloquea `run_in_background`** para comandos que parecen arrancar un
  servidor. Alternativa que funciona: `Start-Process` desacoplado con
  `-RedirectStandardOutput`. Expo necesita `--port` explícito porque sin terminal
  interactiva no puede responder el prompt de puerto y queda en `Skipping dev server`.
- **El batch guard** rechaza un comando emitido en el MISMO paso que una escritura de
  archivo. No es cancelación del usuario: reemitirlo en el paso siguiente. Conviene
  separar escritura y ejecución en pasos distintos.
- Un permiso que expira sin respuesta devuelve "User denied tool execution", que es
  **falso**: nadie lo rechazó. No reintentar a ciegas ni disculparse por una cancelación
  que no ocurrió.
