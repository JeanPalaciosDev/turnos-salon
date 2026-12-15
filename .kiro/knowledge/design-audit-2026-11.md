---
area: UI y diseño
tipo: Verificación
resumen: "Auditoría de contraste de las 14 paletas, glifo por estado, popovers, áreas táctiles, dinero, fechas y paletas teñidas."
actualizado: 2026-12-15
---

# Auditoría de diseño y accesibilidad (2026-11-20)

Dos corridas de crítica de diseño sobre las 14 paletas, midiendo contraste WCAG desde
los tokens y revisando las pantallas a viewport móvil (390×844). Los scripts de medición
eran temporales; lo que importa son las conclusiones y los umbrales.

## El error de diseño de fondo: color de estado como color de TEXTO

`design.md` §5 prescribía para el badge de estado *"fondo tenue del estado + texto del
color de borde del estado"*. Medido sobre las 14 paletas, ese par cae hasta **2,44:1**:

| Estado | Peor contraste (modo claro) |
|---|---|
| Finalizado | 2,44:1 |
| Pendiente | 2,75:1 |
| Confirmada | 3,14:1 |
| Creado / En curso | 4,02:1 |

**28 de 84 comprobaciones** bajo 4,5:1, todas en los 7 modos claros (los oscuros dan
7,98:1). O sea: la especificación misma producía el fallo, y el código la implementaba
fielmente. Afectaba a `StatusChip` **y** a `DetailStatusBanner`, que son componentes
distintos con el mismo defecto.

**Regla vigente:** el color del estado va en el borde lateral, el punto y nada más. El
texto siempre en `textPrimary`, que pasa 4,5:1 sobre los 6 fondos tenues en las 14
paletas (peor caso 10,58:1). `design.md` §2.4 y §5 ya quedaron corregidos.

Corolario que descubrió la segunda corrida: **el ícono de estado tampoco puede llevar el
color del estado**. Al agregarlo con `color: border` falló 3:1 en 14 de 84 casos. En la
tarjeta el ícono es el único portador no cromático del estado, así que debe ser legible:
va en `textPrimary` y lo que distingue es la **forma del glifo**.

## Un glifo por estado

`design.md` §2.4 exige que el estado nunca se comunique solo por color, y `AppointmentCard`
no mostraba ningún ícono. Glifos vigentes, uno por cada estado del modelo del rediseño:

`○` creado · `⏱` pendiente · `●` en curso · `✓` finalizado · `⃠` ausente · `✕` cancelado

`○`/`●` se distinguen por el relleno. El mapa quedó **duplicado** en `AppointmentCard` y
`DetailStatusBanner`, y hay un tercero en `appointments/status.ts` que es código muerto;
las tres usan vocabularios de claves distintos (dominio en inglés, tarjeta en inglés,
detalle en español). Consolidarlos es deuda pendiente.

## Estados que colisionaban

`created` e `in_progress` compartían el color `statusActive` en **tres** lugares
(`agenda.tsx`, `StatusChip`, `DetailStatusBanner`), así que dos de los seis estados eran
indistinguibles, y `statusConfirmed` (verde salvia) quedaba sin usar. `created` pasó a
`statusConfirmed`. Al cambiar un mapeo de estado hay que buscar los tres.

## Popovers del header: orden de apilamiento

`AppScreen` renderiza `AppHeader` **antes** del body, así que un popover del header queda
tapado por el contenido aunque tenga `zIndex` alto: el `zIndex` no cruza contextos de
apilamiento. Hizo falta `zIndex: 20` en la barra del header y `zIndex: 0` en el body.

Además `ThemePanel` estaba anclado con `right: 0` al contenedor del 🖌, que mide 22px y
vive en el borde **izquierdo**: el panel de 184px caía fuera de la pantalla y sus opciones
eran inalcanzables en móvil. Va con `left: 0`.

Los dos bugs juntos tenían la feature de 14 paletas inaccesible desde la app, y solo se
ven probando a 390px: a ancho de escritorio el panel se recortaba sin llamar la atención.

## Áreas táctiles

`design.md` §1 dice que el staff la usa "con las manos ocupadas", así que el mínimo de
44px pesa. Medidos: FabButton 56 ✓, Button 48 ✓, FormInput/FieldWithSuffix 44 ✓,
**IconButton 36**, **Chip ~35**, **ToggleSwitch 24**, **botón de tema 22**, nav ~20.

Patrón usado: **`hitSlop`**, que agranda el área pulsable sin tocar el tamaño visual, así
no se rompe el diseño del header. `Chip` recibió `minHeight: 44`.

## Pendiente a nivel paleta

Tres fallos viven en `palettes.generated.ts`, que es **autogenerado** desde el CSS de
`Turnos Salon - Sistema de Diseño.html`: hay que editar ese HTML y re-correr
`apps/mobile/scripts/extract-palettes.mjs`. Editar el generado se pierde.

- **Texto del botón primario**: blanco sobre `brandPrimary` falla 4,5:1 en 6 de 7 paletas
  claras. No aplica la excepción de texto grande (14px peso 600 < 18,66px en negrita).
  Carmelita, la paleta de firma, es la única que pasa (4,87:1). Oscurecimiento mínimo
  calculado: morado `#856BA1`, azul `#5A799E`, rosa `#A1647D`, verde `#617E51`,
  amarillo `#93712D`, naranja `#AC6435`.
- **`textMuted` (placeholder)**: 2,91:1 sobre tarjeta en las 7 paletas claras.
- **`statusDoneBorder`**: 2,91:1 sobre tarjeta, bajo el umbral no textual de 3:1. Es el
  borde del estado más frecuente en un historial, y usa el mismo gris que `textMuted`.

Son decisiones de identidad visual (cambian 6 de 7 temas), así que no se aplican sin
acuerdo explícito.

## Lo que está impecable y no hay que tocar

- **Escala tipográfica**: los 6 niveles caen en el rango 1,4–1,5x de interlineado que pide
  §3. Medidos: display 1,46x, h2 1,45x, h3 1,44x, body 1,43x, small 1,42x, micro 1,45x.
- **Espaciado y radios**: exactamente `4/8/12/16/24/32/48` y `8/12/16` + píldora.
- **Los 7 modos oscuros** pasan todas las comprobaciones de contraste.

## Formato de dinero

Había **dos** formateadores: `pick-services.tsx` con `toLocaleString('es')` (agrupaba
miles) y `src/lib/money.ts` sin agrupar, así que el mismo precio se veía `$10.000,00` en
una pantalla y `$10000,00` en otra. Unificado en `formatMoney` con agrupación **manual**,
a propósito: en Hermes sin ICU completo `toLocaleString('es')` puede caer a en-US e
**invertir los separadores** (`10,000.00`), dando resultados distintos en web y nativo.

## Fechas visibles

El detalle mostraba `2026-11-20 · 15:00`, ISO crudo, mientras la agenda a dos toques decía
"Viernes 20 · hoy". Hay `formatIsoDateLong` en `src/lib/clock.ts` para texto largo en
español. La tarjeta ahora muestra el **rango** (`15:00 – 15:45`) como pide la anatomía §4.

## Paletas teñidas por familia (2026-11-27)

Decisión de Jean: el color elegido tiñe toda la app, no solo los botones. Antes las 7
familias compartían fondos, bordes y textos (solo cambiaban `brand*` y `accentWarm`).

- `apps/mobile/scripts/tint-palettes.mjs` deriva `src/theme/palettes.tinted.generated.ts` desde
  `palettes.generated.ts`. La app (`ThemeProvider`, `theme/index.ts`) usa la teñida.
- El HTML del sistema de diseño ya no está en el repo, así que `extract-palettes.mjs` no se
  puede re-correr; la base generada queda como fuente.
- `npm run build` en mobile corre tint → validate (ambos archivos) → audit (sobre la teñida).
- Resultado: el texto blanco del botón primario cumple 4,6:1 en los 7 modos claros; se quitaron
  esos 6 pendientes de `KNOWN_PENDING`. Siguen pendientes `textMuted` y el borde Finalizado en
  claro (14 entradas). 252 comprobaciones en verde.
- Gotcha: re-teñir baja el contraste del texto en algunos oscuros (morado/azul/rosa `textMuted`
  cayó a 4,17–4,44:1). Por eso el script ajusta la luminosidad de cada texto hasta igualar el
  contraste original contra `bgSurface`.
