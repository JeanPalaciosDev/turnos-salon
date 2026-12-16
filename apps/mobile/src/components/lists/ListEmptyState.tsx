import { Text, View } from 'react-native';

import { createStyles } from '../../theme';

/** Mensaje centrado de un listado vacío o de una búsqueda sin resultados. */
export function ListEmptyState({ text }: { text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  empty: { padding: t.spacing.xxl, alignItems: 'center' },
  emptyText: {
    fontSize: t.typeScale.body.fontSize,
    lineHeight: t.typeScale.body.lineHeight,
    fontFamily: t.typeScale.body.fontFamily,
    color: t.palette.textMuted,
    textAlign: 'center',
  },
}));
