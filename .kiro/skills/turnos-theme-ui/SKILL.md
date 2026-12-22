---
name: "turnos-theme-ui"
description: "Construir o modificar UI de apps/mobile en turnos-salon (Expo + React Native + StyleSheet) respetando el sistema de tema conmutable en caliente y la identidad visual del salón. Úsala siempre que toques una pantalla, un componente o un estilo: evita la trampa de StyleSheet.create de módulo, aplica los tokens de las 14 paletas y los patrones de estado de cita, tipografía e interacción táctil."
---

# Skill: UI y sistema de tema de turnos-salon

Fuente de verdad visual: `.kiro/steering/design.md`. Historial del rediseno:
`.kiro/knowledge/ui-redesign-2026-09.md`. Esta skill condensa lo que hay que respetar
para no romper el tema conmutable ni la identidad del salon.

## Cuando usarla

- Creas o editas cualquier pantalla de `apps/mobile/app/**`.
- Creas o editas un componente de `apps/mobile/src/components/**`.
- Tocas un estilo, un color, una tipografia o un espaciado.
- Agregas un estado de cita, un badge, un modal o una tarjeta.

## Regla dura #1 — ningun color de tema en un StyleSheet.create de modulo

`StyleSheet.create` se evalua UNA sola vez al importar el modulo. Un color de tema dentro
de el NO repinta al cambiar de paleta/modo. Toda clase con color se define asi:

```tsx
import { createStyles, useTheme } from '../../theme';

const useStyles = createStyles((t) => ({
  card: { backgroundColor: t.palette.bgSurface, borderRadius: t.radius.card },
}));

export function Componente() {
  const styles = useStyles();          // dentro del componente
  const { palette } = useTheme();      // colores dinamicos por prop van inline
  return <View style={styles.card} />;
}
```

- Formas (no varian con el tema): `t.spacing` (base 4), `t.radius` (control 8 / card 12 /
  modal 16 / pill 999), `t.typeScale`, `t.tabularNums`, `t.personColors`, `t.elevation`.
- Sombras: `themedShadow(t, 'card' | 'fab' | 'panel' | 'modal')` (aplica `shadowColor` de la
  paleta activa).
- Colores dinamicos por prop (estado de cita, color de persona): van INLINE con `palette`,
  no en el StyleSheet.
- Texto: `<AppText variant="small" tone="secondary">` (`components/atoms`) en lugar de `<Text>` con
  un estilo que solo repite la tipografia y el color. Si el estilo lleva algo mas, extender
  `...t.typeScale.small`.
- Antes de crear un estilo de tarjeta, fila, boton de icono, separador o nota: `Card`, `ListRow`,
  `SquareButton`, `Divider`, `Chevron`, `ListNote`. Tabla completa en
  `.kiro/knowledge/code-hygiene.md`, "Piezas compartidas".

## Tokens de color disponibles (`t.palette.*`)

Neutros/marca: `bgBase bgSurface bgSunken borderSubtle borderStrong textPrimary textSecondary
textMuted brandPrimary brandPrimaryPressed brandSoft accentWarm btnPrimaryText`.
Estados de cita (borde + fondo tenue): `statusConfirmedBorder/Bg statusPendingBorder/Bg
statusActiveBorder/Bg statusDoneBorder/Bg statusCancelledBorder/Bg statusNoshowBorder/Bg`.
Overlay/sombra: `overlayModal shadowColor`.

Hay 14 paletas (7 colores x 2 modos) en dos archivos AUTO-GENERADOS (no editar a mano):

- `apps/mobile/src/theme/palettes.generated.ts`: base del diseño (de `extract-palettes.mjs`;
  el HTML de diseño ya no está en el repo, así que este archivo es la fuente).
- `apps/mobile/src/theme/palettes.tinted.generated.ts`: la que USA la app. La genera
  `scripts/tint-palettes.mjs`: cada familia tiñe neutros (fondos, bordes, textos, brandSoft) con
  su tono; la tarjeta clara sigue blanca; el botón primario se satura hasta 4,6:1; estados y
  colores de persona no cambian. `getPalette`/`PALETTES` de `theme/index.ts` apuntan a la teñida.
- `npm run build` (mobile) corre tint → validate-palettes (ambos) → audit-contrast (teñida).
  Para retocar intensidad, editar `NEUTRAL_SATURATION` en el script, nunca el archivo generado.

El tema elegido se guarda por dispositivo en `secureStore` (clave `turnos_theme`) desde
`ThemeProvider`; el selector vive en Ajustes (`ThemePanel` en línea), visible para owner y
worker. El header ya no tiene el 🖌. La barra de estado y el `contentStyle` del Stack raíz
siguen el modo/paleta (`app/_layout.tsx`, `ThemedRoot`).

## Patrones de identidad (design.md)

- Estado de cita: SIEMPRE borde lateral de color 3-4px + fondo tenue + ICONO (nunca solo
  color; es regla de accesibilidad/daltonismo). Nunca rojo/verde de semaforo.
- Tipografia: Fraunces solo para titulos y nombres + Public Sans (UI y cifras) via expo-font.
  Dinero, horas, contadores y codigos con `t.typeScale.figure`/`figureLarge`, nunca con `h2` ni
  `display` (son Fraunces), y con `t.tabularNums` para alinear en vertical.
- Moneda: formato `$45,00 USD`. Montos son ENTEROS en unidad minima (`4500` = $45,00);
  el `$` es presentacion, se formatea al render, nunca se almacenan flotantes.
- Elementos de firma: la linea de "ahora" (`NowLine`) y las tarjetas de cita tipo ficha
  (borde lateral + esquinas redondeadas).
- Interaccion: el hover del HTML se traduce a `pressed` (onPressIn/onPressOut o el render-prop
  `({ pressed }) => ...` de Pressable).

## Gotchas confirmados

- `t.tabularNums` está tipado como `Pick<TextStyle, 'fontVariant'>`: se pasa directo,
  `style={[styles.x, t.tabularNums]}`, sin `as any`.
- En RN + web NO envolver en `<Modal>` de react-native una pantalla que YA es ruta modal de
  Expo Router (`presentation: 'modal'`): produce doble modal y conflicto de foco/aria-hidden.
  Usar `ModalPanel` (overlay + panel con Views), que ya resuelve esto.
- Expo Router no devuelve datos con `router.back()`: los modales buscadores llenan el store
  de borrador `apps/mobile/src/appointments/appointmentDraft.ts` y la pantalla padre lo lee.
- El `+` del FAB usa `t.palette.btnPrimaryText` (NO `#FFFFFF`) por contraste en modo oscuro.

## Donde vive cada pieza

- Tema: `apps/mobile/src/theme/` (`palettes.generated.ts`, `tokens.ts`, `ThemeProvider.tsx`,
  `createStyles.ts`, `index.ts` barrel).
- Componentes: `apps/mobile/src/components/{atoms,forms,lists,agenda,modals,detail}/` (~51),
  mas chrome `AppScreen/AppHeader/ThemePanel/SideNav` y `src/navigation/routes.ts` (manifiesto
  del side nav: agregar una pantalla al nav se hace SOLO ahi).
- Pantallas: `apps/mobile/app/**` (27 rutas; los 9 modales con `presentation: 'modal'` en
  `app/(app)/_layout.tsx`).
- Hook de datos reactivos: `apps/mobile/src/lib/useObservable.ts`.

Capa de compat DEPRECADA en `theme/index.ts` (`colors`/`spacing`/`typography`/`theme` planos):
solo para pantallas viejas, NO usar en codigo nuevo.

## Verificacion

Tras tocar la app: `npx tsc --noEmit` en `apps/mobile` (en verde). No arranques `expo start`
bloqueante; pídeselo al usuario. Todo queda en working directory, sin commits.

## Reglas de estado y accesibilidad (auditoría 2026-11-20)

Detalle y mediciones en `.kiro/knowledge/design-audit-2026-11.md`.

- **El color de un estado NUNCA es color de texto ni de ícono.** Ese color sobre su
  propio fondo tenue cae a 2,44:1 (Finalizado) en los modos claros; 28 de 84
  comprobaciones fallaban 4,5:1. Va en el borde lateral y el punto. El texto y el ícono
  van en `textPrimary`, que pasa 4,5:1 sobre los 6 fondos tenues en las 14 paletas.
  `design.md` §2.4 y §5 ya están corregidos: no revertir a "texto del color del estado".
- **Un glifo por estado**, porque la forma es lo que distingue sin color:
  `○` creado · `⏱` pendiente · `●` en curso · `✓` finalizado · `⃠` ausente · `✕` cancelado.
  El mapa está duplicado en `AppointmentCard` y `DetailStatusBanner` (deuda conocida).
- **Un cambio de mapeo de estado se aplica en TRES lugares**: `app/(app)/agenda.tsx`
  (`toCardStatus`), `atoms/StatusChip.tsx` y `detail/DetailStatusBanner.tsx`. `created` e
  `in_progress` compartían color en los tres; `created` usa ahora `statusConfirmed`.
- **Popovers del header**: `AppScreen` renderiza `AppHeader` ANTES del body, así que el
  `zIndex` interno de un popover no alcanza (no cruza contextos de apilamiento). Hace
  falta `zIndex` en la barra del header y `zIndex: 0` en el body. Y anclar el popover con
  `left: 0`, no `right: 0`: el 🖌 mide 22px y vive en el borde izquierdo, así que un panel
  de 184px con `right: 0` se sale de la pantalla.
- **Áreas táctiles mínimas 44px.** Usar `hitSlop` para agrandar el área sin cambiar el
  tamaño visual (es lo que mantiene el diseño del header intacto). Pendientes conocidos:
  `ToggleSwitch` 24px de alto.
- **Dinero**: un solo formateador, `formatMoney` de `src/lib/money.ts`, con agrupación
  manual de miles. NO usar `toLocaleString('es')`: en Hermes sin ICU puede caer a en-US e
  invertir los separadores, dando `10,000.00` en nativo y `10.000,00` en web.
- **Fechas visibles**: `formatIsoDateLong` de `src/lib/clock.ts`. Nunca mostrar ISO crudo
  (`2026-11-20`), choca con la voz de §8 y con el formato de la agenda.
- Lo que ya cumple y no hay que "mejorar": escala tipográfica (1,42–1,46x de interlineado),
  espaciado base 4 y radios. Los 7 modos oscuros pasan todo el contraste.

**Revisar SIEMPRE a viewport móvil (390×844).** Los dos bugs del panel de tema solo se ven
ahí: a ancho de escritorio el panel se recortaba sin llamar la atención. La herramienta
`browser` no permite fijar viewport; usar Playwright (ver
`.kiro/knowledge/local-dev-environment.md`).
