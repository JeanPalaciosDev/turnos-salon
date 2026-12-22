---
area: Proceso y plataforma
tipo: Canónico
resumen: "Lint del proyecto (npm run verify), errores de las inspecciones del IDE, piezas compartidas contra duplicados y qué avisos son falsos positivos."
actualizado: 2026-12-22
---

# Higiene de código: inspecciones del IDE

El 2026-12-15 se exportaron las inspecciones de JetBrains (WebStorm/IDEA) sobre todo el repo y se
corrigieron en la tarea 3.12 de `specs/revision-integral/tasks.md`. Esta
nota dice qué apareció, por qué pasó y cómo evitarlo. Al final está la lista para cerrar una tarea.

## Por qué se acumularon

- **`npm run lint` no revisa nada.** Existe en la raíz (`turbo run lint`), pero ningún paquete
  define un script `lint` y no hay configuración de ESLint. Turbo termina "en verde" sin haber
  revisado un archivo.
- **`tsc` no avisa de lo que sobra.** `apps/mobile/tsconfig.json` hereda de `expo/tsconfig.base`
  sin `noUnusedLocals` ni `noUnusedParameters`: un import o una variable sin uso compila igual.
- **Borrar deja huérfanos.** Al borrar un formulario o una pantalla quedan sin llamadas las
  funciones del repositorio que solo usaba ella, y tsc no lo detecta porque siguen exportadas.

Desde el 2026-12-15 todo esto lo revisa `npm run lint` (sección siguiente).

## Lint del proyecto (desde el 2026-12-15)

`npm run lint` corre cuatro herramientas. Todas fallan ante cualquier hallazgo (ESLint con
`--max-warnings 0`; jscpd con `--threshold 0`).

| Script | Herramienta y config | Qué detecta |
|---|---|---|
| `lint:code` | ESLint 9 + typescript-eslint con tipos (`eslint.config.mjs`) | Imports y variables sin uso, promesas sin `void`, asignaciones que no se leen, imports duplicados, `React` por defecto o como global, rutas largas a un archivo que su carpeta reexporta, dependencias de hooks, componentes definidos dentro del render, `!`, `any` sin tipar, `switch` incompleto. Además, reglas del proyecto: `@turnos/core` sin React/Expo/Supabase/WatermelonDB, sin Zustand/React Query/Tamagui y ningún texto `service_role` en la app. |
| `lint:unused` | knip (`knip.jsonc`) | Archivos, exports y dependencias sin uso entre archivos: lo que queda huérfano al borrar una pantalla. |
| `lint:dupes` | jscpd (argumentos en `package.json`) | Bloques repetidos de 8 líneas o más. Falla con un solo bloque. Al crearlo había 35 (3,99 %); se extrajeron todos el 2026-12-15 (ver "Piezas compartidas"). |
| `lint:md` | markdownlint (`.markdownlint-cli2.jsonc`) | Listas pegadas a un párrafo, bloques de código sin lenguaje, títulos sin línea en blanco. |

- `npm run lint:fix` corrige solo lo automático (ESLint y markdown).
- `npm run typecheck` es `tsc --noEmit` en `apps/mobile`.
- `npm run verify` es todo junto: build, tests, typecheck y lint. Es lo que se corre antes de
  cerrar una tarea.
- Fuera del lint: `backend/` (Edge Functions en Deno) y los `*.generated.ts` (los regeneran los
  scripts del tema; el build reescribe `palettes.tinted.generated.ts`).

### Excepciones decididas

- `||` con textos no se marca: una cadena vacía cuenta como "sin valor" a propósito.
- `require()` solo para assets (fuentes, imágenes), tipado con `as number`.
- Un export que solo se usa en su propio archivo no es un error (`ignoreExportsUsedInFile`).
- En `knip.jsonc` hay dependencias que Expo usa sin import (`react-dom`, `react-native-web`,
  `lokijs`, `rxjs`…). `expo-build-properties` (sin uso desde que salió de los plugins de `app.json`)
  y `@turnos/core` en `packages/models` se desinstalaron el 2026-12-15.

### Trampas al corregir

- **`--fix` sobre valores `any`.** ESLint borra un `!` "innecesario" si el valor es `any`. Al tipar
  ese valor después, tsc falla. Tipa primero y corre `--fix` después.
- **Variables de entorno de Expo.** Expo solo reemplaza el acceso literal
  `process.env.EXPO_PUBLIC_*`; copiar `process.env` a otra variable rompe el reemplazo. Desde que
  la app tiene Vitest (2026-12-16), los tipos de Node tipan `process.env.X` como `string | undefined`:
  no hace falta cast.
- **RPC de Supabase.** Sin tipos generados de la base, `rpc()` devuelve `any`. Usa
  `callRpc<T>()` de `src/lib/supabase.ts` con la forma esperada.
- **Promesa en una prop que espera `void`** (`onPress`, `onSelect`): `(x) => void accion(x)`.
- **Dependencias de hooks.** Usa `profile` entero, no `profile?.id`: su identidad solo cambia con
  el ámbito, que es cuando hay que recargar.
- **Borrar en cadena.** Al borrar un export sin uso, knip puede descubrir otro detrás (así cayó la
  capa de compatibilidad del tema). Corre knip hasta que quede limpio.

## Errores reales y cómo evitarlos

### Funciones exportadas sin uso

Qué pasó: al borrar `AppointmentForm` quedaron sin llamadas `createAppointment`,
`updateAppointment`, su tipo `AppointmentDraft` y su validación. También estaban sin uso
`getPaymentsForAppointment`, `getBusinessSettings` y `getCommissionsEnabled`, además de
`preflightSlot` y `completeOwnAppointment` (reemplazadas por otras vías).

Cómo evitarlo:

- Al borrar un archivo, busca cada símbolo que importaba y que solo él usaba
  (`grep -rn "\bNombre\b" apps/mobile/app apps/mobile/src`). Si queda solo la definición, bórralo
  en el mismo cambio, junto con sus tipos y helpers.
- Al reemplazar una vía (por ejemplo una RPC por otra), borra la función cliente vieja y actualiza
  las notas que la citan (`grep -rn` en `.kiro` y `docs`).
- Una RPC o Edge Function sin cliente no se borra del repo sin una migración nueva y una decisión
  de despliegue: se anota en el catálogo de migraciones.

### Imports sin uso

Qué pasó: `useEffect` en el detalle de turno, `useTheme` en `SideNav` y cuatro componentes en la
galería quedaron importados después de refactorizar.

Cómo evitarlo: al quitar el último uso de algo, revisa el bloque de imports del archivo. tsc no
lo marca (ver arriba).

### Código duplicado entre pantallas o funciones

Qué pasó:

- El detalle y la edición del turno repetían la carga del turno con los nombres de servicios,
  cliente y profesional. Ahora usan `loadAppointmentDetail` (`src/appointments/appointmentDetail.ts`).
- Las altas de cliente y trabajador repetían el estado y los handlers de importar contactos.
  Ahora usan el hook `useContactImport` (`src/lib/useContactImport.ts`).
- Crear y editar un turno repetían el cálculo de la hora de fin por la suma de duraciones. Ahora
  usan `deriveEndTimeForServices` (privada de `appointmentRepository.ts`).

Cómo evitarlo: antes de copiar un bloque de otra pantalla, búscalo. Si dos pantallas necesitan
la misma lectura, va a una función en `src/<dominio>/`; si comparten estado y handlers de UI, a
un hook en `src/lib/`. La lógica pura y testeable va a `@turnos/core`.

### Promesas ignoradas

Qué pasó: `startAutoRefresh()` y `stopAutoRefresh()` de supabase-js devuelven una promesa que se
descartaba en silencio (`AuthProvider.tsx`).

Cómo evitarlo: si una promesa se dispara a propósito sin esperar, escribe `void llamada()`. Es la
misma convención que `void syncNow()` en los formularios (ver la fila de F3 en [[gotchas]]).

### Asignaciones redundantes

Qué pasó: `let tasas = null; try { tasas = … } catch { tasas = null }` en el repositorio de
comisiones.

Cómo evitarlo: una lectura que puede fallar y tiene valor por defecto va en una función que
devuelve el valor (`readExchangeRates`), y se asigna con `const`.

### Tipos de React usados sin importar

Qué pasó: la galería usaba `React.ReactNode` sin importar `React` (el JSX automático no lo
necesita, pero el tipo sí).

Cómo evitarlo: importa solo el tipo, `import { type ReactNode } from 'react'`.

### Rutas de import largas

Qué pasó: había imports a un archivo (`components/AppScreen`, `database/models`,
`atoms/NavIcon`, `modals/ModalPanel`) cuando su carpeta tiene un `index.ts` que lo reexporta.

Cómo evitarlo: importa desde la carpeta (`src/components`, `src/database`, `components/atoms`,
`components/modals`). En los repositorios, `database` y los modelos van en un solo import desde
`'../database'`. Antes de acortar, revisa que el `index.ts` no importe algo que vuelva al archivo
de origen: un ciclo de imports en Metro deja valores `undefined` al arrancar.

### Markdown que se ve distinto de lo que se escribió

Qué pasó:

- Un comando de terminal (`node -e …`) estaba en un bloque marcado `javascript`.
- Una lista que empezaba en 7 justo debajo de una línea de texto se mostraba como párrafo: una
  lista numerada solo interrumpe un párrafo si empieza en 1.
- Un párrafo con "9.", "12." y "14." al inicio de línea se partía en listas sueltas.

Cómo evitarlo: marca cada bloque con el lenguaje real (`powershell`, `sql`, `ts`); deja una
línea en blanco antes de cada lista; escribe las enumeraciones largas como lista, un ítem por
línea.

## Piezas compartidas (contra duplicados)

Antes de copiar una pantalla parecida, revisa si ya existe la pieza:

| Necesitas | Usa |
|---|---|
| Texto con la tipografía y el color del tema | `AppText` (`variant`, `tone`, `align`); si el estilo lleva algo más, `...t.typeScale.x` en `createStyles`, nunca `fontSize`/`lineHeight`/`fontFamily` por separado |
| Tarjeta (superficie, esquinas y sombra) | `Card` |
| Botón cuadrado de un ícono (volver, menú, flechas, recargar) | `SquareButton` (`filled` o `plain`) |
| Flecha › de fila o campo tocable | `Chevron` |
| Línea separadora | `Divider` (`spaced` dentro de menús, `label` para "o") |
| Fila de listado a todo el ancho | `ListRow` (con `onPress` es un botón); con avatar y menú ⋯, `ListItem` |
| Aclaración bajo una tarjeta o listado | `ListNote`; bajo un campo, `FormHint` |
| Formulario de alta o edición (encabezado, cuerpo con scroll, errores, Cancelar y Guardar) | `FormScreen` + `useFormSubmit` (`src/lib/useFormSubmit.ts`) |
| Nombre y teléfono de una persona | `ContactFields`, `PhoneField` (`components/forms`); clientes: `ClientFormFields` |
| Campos de servicio o de turno | `ServiceFormFields` + `useServiceFormState`; `AppointmentDraftFields` |
| Error de validación de un repositorio | Extender `ValidationError`; mostrarlo con `errorMessages()` (`src/lib/errors.ts`) |
| Modal de borrado lógico `[id]/delete` | `DeleteRecordModal` |
| Buscador modal (crear nuevo, opciones, confirmar) | `PickerScreen`; filas `PickerOptionRow` / `ServiceOptionRow` sobre `OptionRow` |
| Encabezado de modal con título y × | `PickerModalHeader` (`compact` en popovers) |
| Pie Cancelar/Confirmar de calendario y reloj | `ConfirmCancelRow` |
| Listado vacío o búsqueda sin resultados | `ListEmptyState`; filtro sin tildes: `matchesSearch` (`src/lib/search.ts`) |
| Moneda base y zona horaria del negocio | `BusinessLocaleFields` |
| Formulario de turno con solapamiento junto a Hora | `useAppointmentForm` + `AppointmentDraftFields overlap` |
| Monto con moneda elegible entre las aceptadas (servicio, cobro) | `MoneyField` (sufijo tocable de `FieldWithSuffix`) |
| Moneda de una lista completa con búsqueda (moneda base) | `CurrencyField` |
| Columnas comunes de un modelo sincronizado | Heredar de `SyncedModel` (o `CommissionRuleModel`) en `database/models.ts` |

## Falsos positivos (no se corrigen)

| Aviso | Por qué no es un error | Qué hacer |
|---|---|---|
| Ortografía y gramática (Grazie, SpellChecking): más de 11.000 avisos | Revisa el español con el diccionario inglés; también marca `appt`, `supabase` | Activar el español en *Settings → Editor → Natural Languages* |
| `export default` sin uso en `app/**` | Expo Router carga las rutas por nombre de archivo | Ignorar |
| `setItem`/`removeItem` sin uso en `lib/supabase.ts` | Es el adaptador de almacenamiento que llama supabase-js | Ignorar |
| `schemaDefinition` sin uso en `packages/models` | Lo usa `apps/mobile/src/database/database.ts`; el IDE no sigue el uso entre paquetes | Ignorar |
| `conflicts` de `AppointmentOverlapError` sin uso | Reservado para la tarea 5.2 (mostrar el turno que choca) | Usarlo en 5.2 |
| `throw` atrapado localmente en `syncNow` | Llevar el error al mismo `catch` que el resto del sync es intencional | Ignorar |
| `x === true` "se puede simplificar" | En valores leídos de la base local también descarta `null` | Ignorar |
| Formato de tablas markdown | Solo pide alinear columnas con espacios; la tabla se ve igual | Ignorar |
| Numeración en `specs/mvp-turnos/tasks.md` | `- [x] 2. …` es el número de la tarea, no una lista | Ignorar |

## Antes de cerrar una tarea

1. `npm run verify` en verde (build, tests, typecheck y lint).
2. Si knip marca algo sin uso, bórralo; no lo agregues a `knip.jsonc` sin un motivo escrito.
3. Si jscpd falla, extrae el duplicado a una pieza compartida (ver "Piezas compartidas"); no subas
   el umbral.
4. Si cambiaste una función que citan las notas, actualiza `.kiro` y `docs` (eso no lo ve el lint).
5. Los reportes exportados del IDE (`*.xml`) no se commitean: se borran o se guardan fuera del repo.
