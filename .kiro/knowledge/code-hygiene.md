---
area: Proceso y plataforma
tipo: Canónico
resumen: "Errores que detectaron las inspecciones del IDE (2026-12-15), cómo se corrigieron, cómo evitarlos y qué avisos son falsos positivos."
actualizado: 2026-12-15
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

Hasta que exista un lint real (tarea 7.3 del plan), la revisión de abajo se hace a mano.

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

1. `npm run build` y `npm run test` si tocaste `packages/*`; `npx tsc --noEmit` en `apps/mobile`.
2. Si borraste o reemplazaste algo: busca sus símbolos y borra los que quedaron sin uso.
3. Revisa los imports de cada archivo que tocaste.
4. Si copiaste un bloque de otro archivo, extráelo a una función o hook compartido.
5. Promesas que no esperas: `void`.
6. Si cambiaste una función que citan las notas, actualiza `.kiro` y `docs`.
7. Los reportes exportados del IDE (`*.xml`) no se commitean: se borran o se guardan fuera del repo.
