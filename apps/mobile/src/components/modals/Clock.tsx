import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useHourFormat } from '../../lib/hourFormat';
import { createStyles, useTheme } from '../../theme';
import { AppText, Chip } from '../atoms';
import { ConfirmCancelRow } from './ConfirmCancelRow';

interface ClockProps {
  hour?: number;
  minute?: number;
  onConfirm: (hour: number, minute: number) => void;
  onCancel: () => void;
}

type Step = 'hour' | 'minute';
type AmPm = 'AM' | 'PM';

const CLOCK_SIZE = 240;
const CLOCK_RADIUS = CLOCK_SIZE / 2; // 120
const NUMBER_RADIUS = 95; // radio al centro de cada número
const INNER_NUMBER_RADIUS = 62; // anillo interior del reloj de 24 horas
const NUMBER_BOX = 36;
const INNER_NUMBER_BOX = 30; // más chico: en el anillo interior hay menos espacio

/** Genera los 12 posiciones para hora (1-12) o minuto (0,5,10,...55). */
function getClockNumbers(step: Step): string[] {
  if (step === 'hour') {
    return ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
  }
  return ['0', '5', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
}

/** Calcula top/left para el centro de cada número (position absolute). */
function numberPosition(index: number, radius: number, box: number): { top: number; left: number } {
  // El ángulo 0° apunta arriba (12 en punto); giramos en sentido horario.
  const angle = (index * 30 - 90) * (Math.PI / 180);
  const cx = CLOCK_RADIUS + radius * Math.cos(angle) - box / 2;
  const cy = CLOCK_RADIUS + radius * Math.sin(angle) - box / 2;
  return { left: cx, top: cy };
}

/** Hora 0–23 de una posición del reloj (0 = arriba) en la mitad AM o PM. */
function toHour24(index: number, amPm: AmPm): number {
  return index + (amPm === 'PM' ? 12 : 0);
}

/** Mitad AM/PM de cada anillo en 24 horas: afuera 1–12, adentro 13–23 y 00. */
function ringHalf(index: number, inner: boolean): AmPm {
  return (index === 0) === inner ? 'AM' : 'PM';
}

/** Ángulo (grados) de la manecilla para el índice dado (0 = arriba, CW). */
function handAngle(index: number): number {
  return index * 30 - 90;
}

/**
 * Reloj analógico de dos pasos. Paso 1: elegir hora (1-12 + AM/PM).
 * Con formato de 24 horas no hay AM/PM: dos anillos, 1–12 afuera y 13–00 adentro.
 * Paso 2: elegir minutos (00, 05, 10, ..., 55). Al confirmar devuelve
 * la hora en formato 24h.
 */
export function Clock({ hour, minute, onConfirm, onCancel }: ClockProps) {
  const now = new Date();
  const initHour = hour ?? now.getHours();
  const initMinute = minute ?? 0;

  const initAmPm: AmPm = initHour < 12 ? 'AM' : 'PM';
  // selectedHour es siempre 1-12 para la visualización del reloj
  const initDisplayHour = initHour % 12 === 0 ? 12 : initHour % 12;
  // índice dentro de los números del reloj de hora (12 está en posición 0)
  const initHourIndex = initDisplayHour === 12 ? 0 : initDisplayHour;
  // índice dentro de los números del reloj de minuto (00 en posición 0, cada 5 min)
  const initMinuteIndex = Math.round(initMinute / 5) % 12;

  const [step, setStep] = useState<Step>('hour');
  const [selectedHourIndex, setSelectedHourIndex] = useState(initHourIndex);
  const [selectedMinuteIndex, setSelectedMinuteIndex] = useState(initMinuteIndex);
  const [amPm, setAmPm] = useState<AmPm>(initAmPm);

  const styles = useStyles();
  const { tabularNums } = useTheme();
  const is24h = useHourFormat() === '24h';

  const numbers = getClockNumbers(step);

  /** Número visible en el readout para la hora (1-12). */
  const displayHour = selectedHourIndex === 0 ? 12 : selectedHourIndex;
  /** Número visible en el readout para los minutos. */
  const displayMinute = selectedMinuteIndex * 5;

  const hour24 = toHour24(selectedHourIndex, amPm);
  const readoutHH = String(is24h ? hour24 : displayHour).padStart(2, '0');
  const readoutMM = String(displayMinute).padStart(2, '0');

  const activeIndex = step === 'hour' ? selectedHourIndex : selectedMinuteIndex;
  const handDeg = handAngle(activeIndex);
  // Longitud de la manecilla: del centro al borde del número
  const showRings = is24h && step === 'hour';
  const innerActive = showRings && amPm === ringHalf(selectedHourIndex, true);
  const handLength = innerActive ? INNER_NUMBER_RADIUS : NUMBER_RADIUS;

  /** Números de la cara: un anillo, o dos al elegir la hora en 24 horas. */
  const marks = numbers.map((num, index) => ({
    index,
    label: step === 'minute' ? num.padStart(2, '0') : num,
    radius: NUMBER_RADIUS,
    box: NUMBER_BOX,
    half: showRings ? ringHalf(index, false) : undefined,
  }));
  if (showRings) {
    marks.push(
      ...numbers.map((_, index) => {
        const half = ringHalf(index, true);
        const label = String(toHour24(index, half)).padStart(2, '0');
        return { index, label, radius: INNER_NUMBER_RADIUS, box: INNER_NUMBER_BOX, half };
      }),
    );
  }

  const handleConfirm = () => {
    onConfirm(hour24, displayMinute);
  };

  return (
    <View style={styles.container}>
      {/* Readout */}
      <View style={styles.readout}>
        <Pressable onPress={() => setStep('hour')}>
          <Text style={[styles.readoutSegment, tabularNums, step === 'hour' && styles.readoutActive]}>
            {readoutHH}
          </Text>
        </Pressable>
        <AppText variant="figureLarge" tone="muted">:</AppText>
        <Pressable onPress={() => setStep('minute')}>
          <Text style={[styles.readoutSegment, tabularNums, step === 'minute' && styles.readoutActive]}>
            {readoutMM}
          </Text>
        </Pressable>
        {is24h ? null : (
          <Text style={[styles.readoutSegment, styles.readoutAmPm]}>{amPm}</Text>
        )}
      </View>

      {/* Toggle AM/PM */}
      {is24h ? null : (
        <View style={styles.amPmRow}>
          <Chip label="AM" selected={amPm === 'AM'} onPress={() => setAmPm('AM')} />
          <Chip label="PM" selected={amPm === 'PM'} onPress={() => setAmPm('PM')} />
        </View>
      )}

      {/* Cara analógica */}
      <View style={styles.clockFace}>
        {/* Manecilla */}
        <View
          style={[
            styles.hand,
            {
              height: handLength,
              top: CLOCK_RADIUS - handLength,
              transformOrigin: `1px ${handLength}px`,
              transform: [{ rotate: `${handDeg + 90}deg` }],
            },
          ]}
        />
        {/* Punto central */}
        <View style={styles.centerDot} />

        {/* Números */}
        {marks.map(({ index, label, radius, box, half }) => {
          const pos = numberPosition(index, radius, box);
          const isSelected = index === activeIndex && (half === undefined || half === amPm);
          return (
            <Pressable
              key={label}
              style={[
                styles.numberBtn,
                { top: pos.top, left: pos.left, width: box, height: box, borderRadius: box / 2 },
                isSelected && styles.numberBtnSelected,
              ]}
              onPress={() => {
                if (step === 'hour') {
                  setSelectedHourIndex(index);
                  if (half) setAmPm(half);
                  // Auto-avanzar al paso de minutos al elegir hora
                  setStep('minute');
                } else {
                  setSelectedMinuteIndex(index);
                }
              }}
              accessibilityLabel={label}
            >
              <Text
                style={[
                  styles.numberText,
                  isSelected && styles.numberTextSelected,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ConfirmCancelRow onCancel={onCancel} onConfirm={handleConfirm} />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    alignItems: 'center',
    gap: t.spacing.lg,
  },

  // Readout
  readout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.xs,
  },
  readoutSegment: {
    ...t.typeScale.figureLarge,
    color: t.palette.textMuted,
  },
  readoutActive: {
    color: t.palette.brandPrimary,
  },
  readoutAmPm: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    marginLeft: t.spacing.sm,
    color: t.palette.textMuted,
  },

  // Toggle AM/PM
  amPmRow: {
    flexDirection: 'row',
    gap: t.spacing.sm,
  },

  // Cara analógica
  clockFace: {
    width: CLOCK_SIZE,
    height: CLOCK_SIZE,
    borderRadius: CLOCK_RADIUS,
    backgroundColor: t.palette.bgSunken,
    position: 'relative',
  },

  // Manecilla: parte desde el centro. Se rota alrededor del extremo inferior
  // (transformOrigin no existe en RN, así que posicionamos partiendo del centro
  // y usamos la altura completa con translateY).
  hand: {
    position: 'absolute',
    width: 2,
    backgroundColor: t.palette.brandPrimary,
    left: CLOCK_RADIUS - 1,
    borderRadius: 1,
  },

  // Punto central
  centerDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: t.palette.brandPrimary,
    top: CLOCK_RADIUS - 4,
    left: CLOCK_RADIUS - 4,
  },

  // Números en la cara
  numberBtn: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberBtnSelected: {
    backgroundColor: t.palette.brandPrimary,
  },
  numberText: {
    ...t.typeScale.small,
    color: t.palette.textPrimary,
  },
  numberTextSelected: {
    color: t.palette.btnPrimaryText,
  },

}));
