# Encargo Fase 3 — Componentes (pegar en sesión nueva del generalist-turnos)

Eres el generalist-turnos de turnos-salon. Ejecuta la **Fase 3 (componentes)** del rediseño de UI
tú mismo. Asume que no tienes contexto previo: lee lo que se indica y avanza.

## Contexto obligatorio ANTES de escribir

1. Lee `README.md` de la raíz (plan completo de rediseño, 27 rutas, 7 fases) y
   `.kiro/steering/design.md` (identidad visual). El archivo
   `Turnos Salon - Sistema de Diseño.html` de la raíz es la referencia visual; su
   CSS ya fue transcrito a tokens en las Fases 0-1 — NO lo vuelvas a extraer para esto.
2. **Fases 0-1-2 YA ESTÁN HECHAS y en verde (tsc).** No las rehagas. Lo que existe:
   - `apps/mobile/src/theme/palettes.generated.ts` — 14 paletas (7 colores × 2 modos), 31 tokens c/u.
   - `apps/mobile/src/theme/tokens.ts` — spacing, radius (control/card/modal/pill), fontFamily,
     typeScale (display/h2/h3/body/small/micro), tabularNums, personColors, elevation.
   - `apps/mobile/src/theme/ThemeProvider.tsx` — `ThemeProvider`, `useTheme()`, `COLOR_FAMILIES`.
   - `apps/mobile/src/theme/createStyles.ts` — `createStyles((t)=>({...}))` y `themedShadow(t, key)`.
   - `apps/mobile/src/theme/index.ts` — barrel del tema.
     Ojo: hay una capa de compat DEPRECADA (`colors`/`spacing`/`theme` planos) para las
     pantallas viejas de `app/` — NO la uses en componentes nuevos. Usa `import { createStyles, useTheme } from '<ruta>/theme'`.
   - Chrome ya hecho en `apps/mobile/src/components/`: `AppScreen`, `AppHeader`, `ThemePanel`,
     `SideNav`, y el barrel `components/index.ts`. Manifiesto de rutas en
     `apps/mobile/src/navigation/routes.ts`. **NO toques nada de esto.**
3. **NO tocar** (README §3): `src/auth`, `src/database`, `src/lib/supabase.ts`, los `*Repository.ts`.

## Regla dura del tema (§5.2) — la más importante

`StyleSheet.create` se evalúa una sola vez al importar el módulo. NINGÚN color de tema
puede vivir en un `StyleSheet.create` de nivel de módulo. TODO estilo con color se define
como `const useStyles = createStyles((t) => ({...}))` y dentro del componente
`const styles = useStyles()`. Colores desde `t.palette.*`
(bgBase, bgSurface, bgSunken, borderSubtle, borderStrong, textPrimary, textSecondary,
textMuted, brandPrimary, brandPrimaryPressed, brandSoft, accentWarm,
statusConfirmedBorder/Bg, statusPendingBorder/Bg, statusActiveBorder/Bg, statusDoneBorder/Bg,
statusCancelledBorder/Bg, statusNoshowBorder/Bg, overlayModal, shadowColor, btnPrimaryText).
Formas desde `t.spacing`, `t.radius`, `t.typeScale`, `t.tabularNums`, `t.personColors`,
`t.elevation` + `themedShadow(t, 'card'|'fab'|'panel'|'modal')`.

Otras reglas: hover del HTML → `pressed` con onPressIn/onPressOut. Horas/duraciones/precios
con `t.tabularNums`. Moneda SIEMPRE "$45,00 USD" (montos enteros en unidad mínima, formatear
al render). Comentarios: solo funcionalidad, nada de proceso. NO agregues dependencias.
NO arranques `expo start` ni watchers. Entorno Windows/PowerShell: comandos con `;` no `&&`.
PROHIBIDO git commit/push/reset/rebase/merge — deja todo en working directory para revisión.

## Qué construir (§9 del README) — carpetas nuevas bajo apps/mobile/src/components/

Un archivo `.tsx` por componente + un `index.ts` por carpeta. Puedes consolidar el barrel
raíz `components/index.ts` al final tú mismo.

- **atoms/** (§9.1): Button (primary/secondary/danger-ghost, pressed), FabButton
  (56×56, radio 28, bg brandPrimary, ícono + 24px con `t.palette.btnPrimaryText` — NO #FFFFFF
  hardcodeado, es la decisión #9; `themedShadow(t,'fab')`; absolute right:24 bottom:32),
  IconButton (36×36, variante danger), BackArrow, Chip (variante selected), StatusChip
  (7 variantes creado/pendiente/curso/finalizado/ausente/cancelado, punto de color + borde
  en la activa), ToggleSwitch (on/off), Divider (línea con label centrado), LinkText,
  Avatar (inicial en Fraunces), ServiceTag (variante removible con ×), ServiceCountPill, ColorSwatch.
- **forms/** (§9.2): FormGroup, FormLabel (requerido * y "(opcional)"), FormInput
  (CON estado focus: onFocus/onBlur → borde 2px accentWarm), FormHint, FormSelect (chevron;
  variante con avatar de persona), FieldWithSuffix, DurationField (segmentos hs/min),
  CurrencySelect, SearchInputBar (estilada, sin lógica), ToggleRow, FormFooter, FormHeaderRow.
- **lists/** (§9.3): ListItem (avatar, nombre, subtítulo, badge activo/inactivo, slot de
  acciones), ListScreenHeader, FilterBar (Todos/Activos/Inactivos, estado local), QuickGrid,
  QuickList, StatCard.
- **agenda/** (§9.4): DayPill (selected/today + punto "tiene turnos"), DaySelectorRow, WeekNav
  (‹ título › + 📅), WeekList (variantes default/pending/active/done), WeekEmptyState
  ("No hay turnos agendados para este día"), AppointmentCard (4 variantes de estado, borde
  lateral + fondo tenue), NowLine.
- **modals/** (§9.5): ModalPanel (overlay `t.palette.overlayModal` + panel radio 16 abajo,
  base de todos), ConfirmModal (reutilizable con copy por props), PickerModalHeader,
  PickerOptionRow (radio), PickerCreateRow ("Crear nuevo X", siempre primero), ServiceOptionRow
  (checkbox), Calendar (cabecera de mes, navegación, días de semana, grilla, días
  deshabilitados + hint, PROP `allowPast: boolean` — dos variantes §8.4/§8.7), Clock
  (DOS PASOS: hora y luego minutos; cara analógica, manecilla, punto central, AM/PM, readout).
- **detail/** (§9.6): DetailRow (variante muted y variante con chips de servicios),
  DetailStatusBanner, BrandBlock (cuadro brandSoft con inicial Fraunces + nombre + tagline),
  SectionHeading, HomeHeader (saludo Fraunces + subgreeting).

## Cómo ejecutar

Los 6 grupos son mayormente independientes y particionan por carpeta. Hazlos secuencial
tú mismo (tienes write+shell). `Calendar`/`Clock` son los más caros: déjalos al final.
Dependencias de import: forms/lists/agenda/modals/detail importan átomos de `atoms/`, así
que construye `atoms/` PRIMERO.

## Cierre

`npx tsc --noEmit` en `apps/mobile` en VERDE. Reporta qué archivos creaste y la señal final
(DONE / NEEDS_CHANGES / BLOCKED). No marques nada como validado en dispositivo (eso es Fase 5
con development build). Todo en working directory, sin commits.
