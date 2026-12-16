---
area: Entorno y pruebas
tipo: Operativo
resumen: "Development build en teléfono Android por USB: APK, Metro con localhost, adb reverse, sync caído, JSI de WatermelonDB."
actualizado: 2026-12-16
---

# Prueba en vivo en un dispositivo Android (development build + USB)

Flujo verificado el 2026-11-27 en la PC de Jean (Windows, VPN siempre activa, teléfono Android por USB). Permite ver cada cambio de código en el teléfono sin reconstruir el APK. Un development build es obligatorio: WatermelonDB usa SQLite nativo y Expo Go no es representativo.

## Resumen del flujo

1. Instalar el APK de desarrollo una sola vez.
2. Levantar Docker y Supabase local.
3. Levantar Metro desde `apps/mobile` anunciando `localhost`.
4. Crear los `adb reverse` y abrir la app con `http://localhost:8114`.

Solo se reconstruye el APK al cambiar código nativo: instalar o actualizar una librería con módulos nativos, cambiar `app.json` o subir el SDK. Los cambios de TypeScript, JSX y estilos se ven con Fast Refresh.

## 1. Instalar el APK (una vez)

```powershell
cd D:\Work\turnos-salon\apps\mobile
npx expo run:android --device
```

Compila con el SDK local (Android Studio) e instala por USB. `android/` está en gitignore y se regenera con prebuild. La alternativa en la nube es `eas build -p android --profile development`, que puede toparse con el `403` histórico de subida.

Paquete instalado: `com.turnossalon.app`. Scheme: `turnos-salon`.

### Error `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user`

El teléfono bloqueó la instalación por USB; no es un fallo del proyecto. Es típico de Xiaomi/MIUI/HyperOS, Oppo, Vivo y Realme. En Opciones de desarrollador activar **Instalar vía USB** y **Depuración USB (ajustes de seguridad)**. Mirar la pantalla del teléfono durante la instalación: el cuadro de confirmación desaparece en segundos y, si no se acepta, se cancela. En Samsung puede hacer falta desactivar Play Protect o la verificación de apps por USB.

Reintento sin recompilar:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices
& $adb install -r -d D:\Work\turnos-salon\apps\mobile\android\app\build\outputs\apk\debug\app-debug.apk
```

`adb devices` debe mostrar el dispositivo como `device`, no `unauthorized`.

## 2. Backend local

Docker Desktop debe estar encendido. Con el motor apagado no hay nada en el puerto `54321` y el login falla con `Network request failed`.

```powershell
cd D:\Work\turnos-salon\backend\supabase
npx supabase start
npx supabase migration up --local
```

`start` no aplica migraciones sobre un volumen existente. Si el sync responde 500, `docker start supabase_edge_runtime_turnos-salon`. `npm run doctor` desde la raíz diagnostica todo esto.

`apps/mobile/.env.local` queda con `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` (la anon key va en su clave, nunca imprimirla). Con `adb reverse` esa URL funciona desde el teléfono, así que no hace falta una IP LAN.

## 3. Metro

Debe lanzarse desde `apps/mobile`, nunca desde la raíz ni desde `backend/supabase`:

```powershell
cd D:\Work\turnos-salon\apps\mobile
$env:REACT_NATIVE_PACKAGER_HOSTNAME = "localhost"
npx expo start --dev-client --port 8114 -c
```

Puerto 8114 explícito: con Docker encendido el 8081 puede estar reservado por Hyper-V.

Comprobación de que el scheme es el correcto: el anuncio debe decir `exp+turnos-salon://`. Si dice `exp+turnossupabase://`, Metro arrancó desde `backend/supabase` (paquete `@turnos/supabase`) y la app instalada no lo reconoce.

## 4. Conectar el teléfono

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb reverse tcp:8114 tcp:8114
& $adb reverse tcp:54321 tcp:54321
& $adb reverse --list
```

En el launcher de la app: **Enter URL manually** y `http://localhost:8114`. Hay que repetir los `reverse` si se desconecta el cable o se reinicia adb. Con el cable, la VPN de la PC no interviene.

## Gotchas confirmados

- **Tras reiniciar Metro, la app sigue con el JS viejo.** Si Metro se cayó (cable desconectado, terminal cerrada), al levantarlo de nuevo la app no se recarga sola: muestra pantallas sin los cambios aunque el bundle ya los tenga (2026-12-16). Arreglo, sin tocar el teléfono: `adb -s <serial> shell am start -a android.intent.action.VIEW -d "'exp+turnos-salon://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8114'" com.turnossalon.app`. Para confirmar que Metro sirve el código nuevo: descargar `http://127.0.0.1:8114/node_modules/expo-router/entry.bundle?platform=android&dev=true` y buscar un texto nuevo.
- **La IP de la VPN no sirve.** `10.8.0.17` (interfaz `backend-jean`) solo es alcanzable desde la VPN; el teléfono está en el Wi-Fi `192.168.100.x`. Por eso se usa USB con `adb reverse`, que no depende de ninguna IP.
- **Metro anunció una IP inexistente** (`192.168.1.179`, red anterior) en el manifest, y el teléfono no pudo bajar el bundle. Síntoma en el teléfono: pantalla "There was a problem loading the project... Unable to load script... `index.android.bundle`", porque la app cae al bundle embebido, que un build de desarrollo no tiene. Arreglo: `REACT_NATIVE_PACKAGER_HOSTNAME=localhost` más `adb reverse`.
- Verificar qué anuncia Metro antes de abrir la app:

```powershell
(Invoke-WebRequest http://localhost:8114/ -UseBasicParsing -Headers @{'expo-platform'='android';'Accept'='application/expo+json'}).Content | Select-String "launchAsset.*?url"
```

  Debe contener `localhost`, no una IP LAN. El `Content` llega como bytes; para leerlo hay que decodificarlo con UTF8.

- **Dos Metro a la vez** (el de `expo run:android` en 8113 y el de `expo start` en 8114) confunden. Cerrar uno antes de empezar.
- **La lista automática de servidores del launcher** solo descubre servidores en la misma red; con VPN, WSL y varias interfaces no los encuentra. Usar la URL manual.
- El teléfono usa su propio Wi-Fi o datos, no la VPN de la PC. Un Supabase alojado accesible solo por VPN no se vería desde el teléfono; con el Supabase local más `adb reverse tcp:54321` no hay ese problema.

## Ciclo rápido tras un cambio nativo

Sin pasar por `expo run:android` (más rápido y no levanta otro Metro):

```powershell
cd D:\Work\turnos-salon\apps\mobile\android
.\gradlew.bat app:assembleDebug "-PreactNativeArchitectures=arm64-v8a"
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r -d app\build\outputs\apk\debug\app-debug.apk
```

Si se tocó `app.json` o un config plugin, antes `npx expo prebuild --platform android --no-install` (sin `--clean`, para no borrar `android/`).

## Sync caído: síntomas engañosos

- El contenedor `supabase_edge_runtime_turnos-salon` se detiene solo (estaba `Exited (255)` desde hacía 4 días). Todo `/functions/v1/sync` da 500, pero las RPC por `/rest/v1/rpc/...` siguen funcionando. Resultado: un guardado por RPC llega al servidor y la pantalla parece no guardar, porque el teléfono nunca recibe el pull. Diagnóstico: `docker logs --since 40m supabase_kong_turnos-salon` (muestra `rpc/... 200` y `sync 500` con "DNS resolution failed" hacia el edge runtime). Arreglo: `docker start supabase_edge_runtime_turnos-salon`; sin token, `sync` debe responder 401.
- Probar una RPC con la anon key devuelve 404 si la función solo tiene `GRANT ... TO authenticated`: PostgREST oculta funciones sin permiso. No significa que la función no exista.
- `syncNow()` de `AuthProvider` no lanza excepción: deja el fallo en `syncStatus`/`syncErrorMessage`. Las pantallas que dependen del pull deben mostrarlo (Ajustes ya lo hace).

## Primer pull y `sendCreatedAsUpdated`

En un primer pull (base vacía, `lastPulledAt` nulo) `sync_pull` devuelve las filas en `created`. Con `sendCreatedAsUpdated` activo, WatermelonDB las aplica pero registra `[Sync] 'sendCreatedAsUpdated' option is enabled, and yet server sends some records as 'created'`. `apps/mobile/src/database/sync.ts` (`mergeCreatedIntoUpdated`) mueve `created` a `updated` en el pull; con esa opción el efecto es idéntico (crea si no existe).

## Actualización: JSI de WatermelonDB en Android (2026-11-27)

Causa del aviso `JSI SQLiteAdapter not available`: el módulo nativo `native/android-jsi` de WatermelonDB no se enlaza solo (el autolinking solo conoce `native/android`), así que `WMDatabaseJSIBridge` no existía y el adaptador caía al modo asíncrono.

Arreglo: config plugin local `apps/mobile/plugins/withWatermelonDBJSI.js`, registrado en `app.json`. Es idempotente y modifica `settings.gradle` (incluye `:watermelondb-jsi`), `app/build.gradle` (dependencia), `gradle.properties` (`android.packagingOptions.pickFirsts=**/libc++_shared.so`) y `MainApplication.kt` (registra `WatermelonDBJSIPackage`). Como `android/` está en gitignore, el plugin se aplica en cada prebuild.

Verificado en el dispositivo (2026-11-27): APK reconstruido con `gradlew app:assembleDebug -PreactNativeArchitectures=arm64-v8a` (48 s, incremental) e instalado con `adb install -r -d`. Logcat: `WMDatabaseJSIBridge: Successfully installed Watermelon DB JSI Bindings!` y `watermelondb.jsi: Opened database at /data/user/0/com.turnossalon.app/turnos-salon.db`.

Gotchas:

- Recargar con `r` en Metro NO basta tras un cambio nativo. Comprobar que el APK es nuevo: debe contener `lib/arm64-v8a/libwatermelondb-jsi.so` (listar el zip) y su fecha debe ser posterior al cambio.
- El modo JSI abre la base en otra ruta (`/data/user/0/<pkg>/turnos-salon.db`) que el modo asíncrono (`.../databases/turnos-salon.db`). Al pasar a JSI la app arranca con base local vacía y vuelve a bajar todo del servidor; los cambios locales no sincronizados del modo viejo quedan en el archivo viejo. Sin impacto en desarrollo; relevante si algún usuario real ya tuviera un build sin JSI. El camino viejo de `JSIModulePackage` no existe en New Architecture/Bridgeless; aquí el módulo se expone como un `ReactPackage` normal vía interop.
