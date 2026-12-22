import { View, type ViewProps } from 'react-native';

import { createStyles, themedShadow } from '../../theme';

/** Superficie de tarjeta: fondo, esquinas y sombra. El espaciado lo pone cada lugar con `style`. */
export function Card({ style, ...rest }: ViewProps) {
  const styles = useStyles();
  return <View {...rest} style={[styles.card, style]} />;
}

const useStyles = createStyles((t) => ({
  card: {
    borderRadius: t.radius.card,
    backgroundColor: t.palette.bgSurface,
    ...themedShadow(t, 'card'),
  },
}));
