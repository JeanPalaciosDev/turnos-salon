import { Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { fitText } from '../../lib/fitText';
import { AppText, Card } from '../atoms';

export type StatTile = { label: string; value: string; detail?: string };

/** Mosaico de cifras clave en dos columnas: la etiqueta arriba y la cifra grande debajo. */
export function StatTiles({ tiles }: { tiles: StatTile[] }) {
  const styles = useStyles();
  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <Card
          key={tile.label}
          style={styles.tile}
          accessible
          accessibilityLabel={[tile.label, tile.value, tile.detail].filter(Boolean).join(', ')}
        >
          <AppText variant="small" tone="secondary" {...fitText(tile.label)}>
            {tile.label}
          </AppText>
          {/* Un renglón por moneda cuando la cifra trae varias ("$150 CUP\n$2 USD"). */}
          <Text style={styles.value} {...fitText(tile.value)}>
            {tile.value}
          </Text>
          {tile.detail ? <AppText variant="micro" tone="secondary">{tile.detail}</AppText> : null}
        </Card>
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
  },
  value: {
    ...t.typeScale.figure,
    color: t.palette.textPrimary,
    ...t.tabularNums,
  },
}));
