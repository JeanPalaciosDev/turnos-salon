import { Text } from 'react-native';

import { createStyles } from '../../theme';

interface ChevronProps {
  /** Dentro de una píldora o un sufijo, más chico. */
  small?: boolean;
  /** Fila que se despliega y está abierta: apunta hacia arriba. */
  open?: boolean;
}

/** Flecha que indica que la fila o el campo se puede tocar. */
export function Chevron({ small = false, open = false }: ChevronProps) {
  const styles = useStyles();
  return <Text style={[styles.chevron, small && styles.small]}>{open ? '⌃' : '›'}</Text>;
}

const useStyles = createStyles((t) => ({
  chevron: { fontSize: 18, lineHeight: 22, color: t.palette.textMuted },
  small: { fontSize: 14, lineHeight: 18 },
}));
