import { View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from '../atoms';

/** Mensaje centrado de un listado vacío o de una búsqueda sin resultados. */
export function ListEmptyState({ text }: { text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.empty}>
      <AppText tone="muted" align="center">{text}</AppText>
    </View>
  );
}

const useStyles = createStyles((t) => ({
  empty: { padding: t.spacing.xxl, alignItems: 'center' },
}));
