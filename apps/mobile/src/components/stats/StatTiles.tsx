import { Text, View } from 'react-native';

import { createStyles, themedShadow, useTheme } from '../../theme';
import { fitText } from '../../lib/fitText';

export type StatTile = { label: string; value: string; detail?: string };

/** Mosaico de cifras clave en dos columnas: la etiqueta arriba y la cifra grande debajo. */
export function StatTiles({ tiles }: { tiles: StatTile[] }) {
  const styles = useStyles();
  const shadow = themedShadow(useTheme(), 'card');
  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <View
          key={tile.label}
          style={[styles.tile, shadow]}
          accessible
          accessibilityLabel={[tile.label, tile.value, tile.detail].filter(Boolean).join(', ')}
        >
          <Text style={styles.label} {...fitText(tile.label)}>
            {tile.label}
          </Text>
          {/* Un renglón por moneda cuando la cifra trae varias ("$150 CUP\n$2 USD"). */}
          <Text style={styles.value} {...fitText(tile.value)}>
            {tile.value}
          </Text>
          {tile.detail ? <Text style={styles.detail}>{tile.detail}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: t.spacing.sm,
    marginHorizontal: t.spacing.xl,
    marginTop: t.spacing.lg,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    gap: t.spacing.xs,
    padding: t.spacing.md,
    borderRadius: t.radius.card,
    backgroundColor: t.palette.bgSurface,
  },
  label: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  value: {
    fontSize: t.typeScale.figure.fontSize,
    lineHeight: t.typeScale.figure.lineHeight,
    fontFamily: t.typeScale.figure.fontFamily,
    color: t.palette.textPrimary,
    ...t.tabularNums,
  },
  detail: {
    fontSize: t.typeScale.micro.fontSize,
    lineHeight: t.typeScale.micro.lineHeight,
    fontFamily: t.typeScale.micro.fontFamily,
    color: t.palette.textSecondary,
  },
}));
