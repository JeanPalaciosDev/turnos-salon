import { Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { fitText } from '../../lib/fitText';
import { useStatTextStyles } from '../lists';

interface RankRowProps {
  rank: number;
  label: string;
  value: string;
  detail?: string;
  /** Proporción frente al primero del ranking, de 0 a 1: el largo de la barra. */
  ratio: number;
}

/** Fila de un ranking: posición, nombre, cifra y una barra proporcional al primero. */
export function RankRow({ rank, label, value, detail, ratio }: RankRowProps) {
  const styles = useStyles();
  const text = useStatTextStyles();
  // Una barra mínima visible aunque la cifra sea muy chica frente al primero.
  const width = `${Math.round(Math.min(1, Math.max(ratio, 0.03)) * 100)}%` as const;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={[`${rank}. ${label}`, value, detail].filter(Boolean).join(', ')}
    >
      <View style={styles.line}>
        <Text style={styles.rank}>{rank}</Text>
        <View style={styles.info}>
          <Text style={text.label} {...fitText(label)}>
            {label}
          </Text>
          {detail ? <Text style={text.detail}>{detail}</Text> : null}
        </View>
        <Text style={text.value} {...fitText(value)}>
          {value}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.bar, { width }]} />
      </View>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: { paddingVertical: t.spacing.sm, gap: t.spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm },
  rank: {
    width: 16,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textMuted,
    ...t.tabularNums,
  },
  info: { flex: 1 },
  track: {
    height: 6,
    marginLeft: 16 + t.spacing.sm,
    borderRadius: t.radius.pill,
    backgroundColor: t.palette.bgSunken,
    overflow: 'hidden',
  },
  bar: { height: 6, borderRadius: t.radius.pill, backgroundColor: t.palette.brandPrimary },
}));
