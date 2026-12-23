---
area: Transversal
tipo: Índice
resumen: "Índice de gotchas por tema: una línea por trampa y la sección de la nota donde está explicada."
actualizado: 2026-12-16
---

# Gotchas: índice

Cada gotcha vive una sola vez, en la nota de su tema. Aquí solo hay una línea para decidir si
te afecta y el enlace a la explicación. Antes de tocar un área, lee su bloque.

## Sync y schema

| Trampa | Dónde |
|---|---|
| `business_config.exchange_rates` es solo del dueño: `sync_pull` la quita para el worker y se escribe únicamente por la RPC `set_exchange_rates` (el push genérico no la aplica). Sus claves son además las monedas aceptadas del negocio (máx. 3 además de la base, límite solo en la app) | migración `00028` |
| Subir `SCHEMA_VERSION` sin ampliar el gate de `sync_pull` corta toda la sincronización en silencio | [[sync-schema-pitfalls#1. `sync_pull` tiene un gate de versión de schema]] |
| En un trigger compartido, leer `NEW.col` junto a `TG_TABLE_NAME` rompe las tablas sin esa columna | [[sync-schema-pitfalls#2. El trigger `validate_business_relationships()` y el cortocircuito que no existe]] |
| `sync_apply_record` lista columnas a mano: una columna o tabla nueva no sube si no se agrega a su rama | [[sync-schema-pitfalls#3. `sync_apply_record` lleva listas de columnas EXPLÍCITAS por tabla]] |
| Transcribir funciones SQL grandes introduce drift: extraer con `pg_get_functiondef` e inyectar | [[sync-schema-pitfalls#Técnica para editar funciones SQL grandes sin transcribirlas]] |
| Un test de restricción con `SELECT ... LIMIT 1` sobre tabla vacía da `INSERT 0 0` y parece pase | [[sync-schema-pitfalls#Prueba de restricciones sin dejar datos]] |
| Antes de `00018`/`00019` el push forzaba `is_deleted = FALSE` y revivía borrados | [[migrations-catalog]] |
| Primer pull llega en `created` aunque `sendCreatedAsUpdated` esté activo | [[android-device-live-testing#Primer pull y `sendCreatedAsUpdated`]] |
| `syncNow()` no lanza: el fallo queda en `syncStatus`/`syncErrorMessage` | [[android-device-live-testing#Sync caído: síntomas engañosos]] |
| Una RPC con `GRANT ... TO authenticated` da 404 con la anon key (PostgREST la oculta) | [[android-device-live-testing#Sync caído: síntomas engañosos]] |
| Estado del servidor por RPC (vinculación) en vez de por sync, para no tocar el gate | [[worker-link-management#Decisiones]] |
| Una RPC creada sin `REVOKE`/`GRANT` queda ejecutable por `anon` (pasó con `00024`) | [[migrations-catalog#Al agregar una migración]] |
| `REVOKE ... FROM PUBLIC` no alcanza en el host: concede `EXECUTE` aparte a `anon` y `authenticated`. Revocar a los tres en las funciones internas y verificar con `has_function_privilege` en el host, porque en local no se nota (`00036`) | [[migrations-catalog#Al agregar una migración]] |
| Cerrar sesión sin red: `auth.signOut()` devuelve error y la base local no se limpia (S2, corregido) | Etapa 2 de `specs/revision-integral/tasks.md` |
| No tomar el access token del estado de React: puede estar vencido al volver de segundo plano (F4). Pedirlo al cliente con `getSession()` | `getSyncAccessToken` en `AuthProvider.tsx` |
| No hacer `await syncNow()` en formularios: nunca lanza y solo bloquea; el error se ve en `SyncIndicator` del encabezado (F3) | Etapa 3 de `specs/revision-integral/tasks.md` |
| Nunca inventar la moneda base: `getBusinessBaseCurrency` puede ser `null`; para dinero usar `requireBusinessBaseCurrency` (F5) | `serviceRepository.ts` |
| Etiqueta, glifo o color de un estado de turno: solo en `src/appointments/status.ts` (F7) | [[appointment-statuses#Dónde vive en el código]] |
| No hay control de solapamiento desde `00034`: no reintroducirlo sin hablarlo con Jean (los trabajadores atienden clientas intercaladas). Los teléfonos sin la OTA todavía lo validan en local | [[appointment-statuses]] |
| Para "hoy" usar `todayIso`/`todayDate(timeZone)` del negocio, nunca `new Date()` (F11) | `src/lib/clock.ts` |

## Dominio

| Trampa | Dónde |
|---|---|
| Las etiquetas de estado están duplicadas en cinco archivos con tres vocabularios de claves | [[appointment-statuses#Dónde vive en el código]] |
| Cancelar es cambio de estado, no borrado lógico | [[appointment-statuses#Quién cambia el estado]] |
| Servicio con duración 0 = "sin duración fija" y precio 0 = "a definir". Si un turno tiene al menos uno sin duración fija, todo el turno se guarda con fin = inicio y la agenda muestra solo la hora de inicio. Un servicio de precio 0 junto a otro con precio recibe 0 en el reparto de la comisión | migración `00033`, `packages/core/src/validators.ts` |
| `business_config` no se muta por push: flag de comisiones y ajustes van por RPC | [[migrations-catalog]] |
| Agregar una columna a una tabla que creó un paso local anterior: el `create_table` viejo toma el schema actual y la crearía dos veces al saltar versiones; usar `omitColumns` | skill `turnos-supabase-migrations`, migración `00031` |
| Una tabla sincronizada nueva rompe el sync de los teléfonos con la versión anterior (rechazan colecciones desconocidas): `sync_pull` debe omitirla para `p_schema_version` viejas | skill `turnos-supabase-migrations`, migración `00030` |
| El precio de un servicio guarda su propia moneda: al editar, no reemplazarla por la base (pasaba hasta el 2026-12-16). Monto y moneda se eligen juntos con `MoneyField`, solo entre las monedas aceptadas (`acceptedCurrencies`) | `.kiro/specs/mvp-turnos/design.md` |
| Con precios en monedas distintas, el reparto de un cobro entre servicios usa pesos convertidos a la base (`comparablePriceWeights`); sin tasa, usa los montos tal cual | `packages/core/src/currency.ts` |
| Dinero por moneda real: los totales son `CurrencyAmounts` (`{ COP: …, USD: … }`), nunca se suman monedas distintas. El total en la base es solo visual (`convertToBase`, `describeAmounts`); una moneda sin tasa se informa, no cuenta como 0 (F9) | `packages/core/src/currency.ts` |
| Quién hizo un servicio: `appointment_services.worker_id` vacío = el trabajador principal del turno. Para dinero o participación usar `appointmentLines.ts`, nunca `appointments.worker_id` solo | migración `00035`, `packages/core/src/appointmentLines.ts` |
| El precio de un servicio es solo una aproximación: nunca calcular con él lo que falta cobrar ni validar un cobro (decisión de Jean, 2026-12-23). Solo reparte los cobros anteriores a `00035`, que no indican servicio | `packages/core/src/appointmentLines.ts` |
| Reasignar un turno no envía `deleted` al trabajador anterior: queda una copia fantasma | [[worker-role-scope#Qué datos recibe (pull)]] |
| El token de `syncNow` sale del estado de React y puede estar vencido al volver de segundo plano | F4 en `specs/revision-integral/tasks.md` |
| Comisión porcentual: repartir lo recaudado por precio snapshot y redondear una vez por turno | [[sync-schema-pitfalls#Modelo de comisiones (tarea 15)]] |

## UI y tema

| Trampa | Dónde |
|---|---|
| Ningún color en `StyleSheet.create` de módulo: el tema se conmuta en caliente | [[ui-redesign-2026-09#Sistema de tema — la trampa técnica (lo más importante)]] y skill `turnos-theme-ui` |
| Color de estado usado como color de texto no pasa contraste | [[design-audit-2026-11#El error de diseño de fondo: color de estado como color de TEXTO]] |
| Popovers del header: orden de apilamiento | [[design-audit-2026-11#Popovers del header: orden de apilamiento]] |
| Una ruta modal desde la que se navega no puede usar el `<Modal>` nativo: en Android se cierra al abrir otra pantalla, reaparece encima cuando la app vuelve a primer plano (permiso de contactos) y al volver deja una capa invisible que bloquea los toques. Usar `ModalPanel` con `inRoute` | `PickerScreen.tsx` |
| La hora se guarda y compara en "HH:mm" de 24 horas; se muestra en 12 o 24 horas según Ajustes (preferencia del dispositivo) con `useFormatTime`; nunca mostrar `startTime` directo | `src/lib/hourFormat.ts` |
| `observe()` de WatermelonDB no avisa cuando se edita un registro de la lista: usar `observeWithColumns` con los campos visibles | `clientRepository.ts` |
| Doble modal rompía los buscadores en web | [[ui-redesign-2026-09#FIX importante: doble modal rompía los buscadores en web]] |
| El glifo ⃠ se veía roto en Android: Ausente usa ⊘ | [[appointment-statuses#Valores y nombres visibles]] |

## Entorno local (Windows, Docker, Supabase)

| Trampa | Dónde |
|---|---|
| `supabase start` no aplica migraciones nuevas sobre un volumen existente: `migration up --local` | [[local-dev-environment#Gotchas del CLI de Supabase (2.115.0)]] |
| La versión de Postgres la manda `.temp/postgres-version` y pisa `config.toml` | [[local-dev-environment#Gotchas del CLI de Supabase (2.115.0)]] |
| El edge runtime se detiene solo: `sync` da 500 mientras las RPC siguen en 200 | [[android-device-live-testing#Sync caído: síntomas engañosos]] |
| Hyper-V reserva 8013–8512 con Docker encendido: Metro en 8114 o 19006 | [[local-dev-environment#Puertos reservados por Hyper-V: el 8081 no sirve con Docker encendido]] |
| Reloj de Windows adelantado → "JWT issued at future" | [[local-dev-environment#Desfase de reloj: rompe la sesión con "JWT issued at future"]] |
| El proyecto hospedado (plan free) se pausa y deja de resolver DNS | [[local-dev-environment#El proyecto hospedado se pausa]] |
| Detener kong para simular "sin conexión" deja borrados locales pendientes que se envían al volver | [[worker-link-management#Gotcha]] |
| Harness: servidores en background bloqueados, batch guard, "User denied" engañoso | [[local-dev-environment#Límites del harness del agente]] |

## Dispositivo Android

| Trampa | Dónde |
|---|---|
| Metro anuncia una IP inexistente: `REACT_NATIVE_PACKAGER_HOSTNAME=localhost` + `adb reverse` | [[android-device-live-testing#Gotchas confirmados]] |
| `INSTALL_FAILED_USER_RESTRICTED` en Xiaomi: activar "Instalar vía USB" | [[android-device-live-testing#Error `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user`]] |
| Metro lanzado desde `backend/supabase` anuncia otro scheme | [[android-device-live-testing#3. Metro]] |
| JSI de WatermelonDB no se enlaza solo: config plugin `withWatermelonDBJSI.js`; cambia la ruta de la base | [[android-device-live-testing#Actualización: JSI de WatermelonDB en Android (2026-11-27)]] |
| Tras reiniciar Metro, la app sigue con el JS viejo: recargar con el deep link `exp+turnos-salon://expo-development-client/?url=…` | [[android-device-live-testing#Gotchas confirmados]] |
| Recargar con `r` no basta tras un cambio nativo | [[android-device-live-testing#Actualización: JSI de WatermelonDB en Android (2026-11-27)]] |

## Revisión web (RN Web, Playwright)

| Trampa | Dónde |
|---|---|
| `input` matchea la pantalla anterior montada: usar `input:visible`; `type()` agrega al valor | [[local-dev-environment#Revisión visual: usar viewport MÓVIL]] |
| RN Web no expone `Text` al snapshot de accesibilidad | [[local-dev-environment#Revisión visual: usar viewport MÓVIL]] |
| Nunca `npx playwright install` (CDN bloqueados) | [[playwright-review-setup#Gotchas críticos]] |
| Camino confiable: túnel exp.direct | skill `turnos-web-review` |

## Calidad de código

| Trampa | Dónde |
|---|---|
| Antes de cerrar una tarea: `npm run verify` (build, tests, typecheck y lint con ESLint, knip, jscpd y markdownlint) | [[code-hygiene#Lint del proyecto (desde el 2026-12-15)]] |
| `--fix` borra `!` sobre valores `any`; leer `process.env.EXPO_PUBLIC_*` en el lugar, sin copiar `process.env`; RPC con `callRpc<T>()` | [[code-hygiene#Trampas al corregir]] |
| Al borrar una pantalla o un formulario, sus funciones del repositorio quedan sin llamadas: búscalas y bórralas en el mismo cambio | [[code-hygiene#Funciones exportadas sin uso]] |
| Lectura o UI repetida en dos pantallas: función en `src/<dominio>/` o hook en `src/lib/`, no copiar | [[code-hygiene#Código duplicado entre pantallas o funciones]] |
| Promesa disparada sin esperar: `void llamada()` | [[code-hygiene#Promesas ignoradas]] |
| Acortar imports a un `index.ts` solo si no crea un ciclo (Metro deja `undefined`) | [[code-hygiene#Rutas de import largas]] |
| Lista numerada pegada a un párrafo y que no empieza en 1: se muestra como texto | [[code-hygiene#Markdown que se ve distinto de lo que se escribió]] |
| Avisos de ortografía en español, `export default` de rutas y otros falsos positivos del IDE | [[code-hygiene#Falsos positivos (no se corrigen)]] |
