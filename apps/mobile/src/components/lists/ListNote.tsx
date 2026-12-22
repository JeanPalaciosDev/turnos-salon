import type { ReactNode } from 'react';

import { createStyles } from '../../theme';
import { AppText } from '../atoms';

/** Aclaración debajo de una tarjeta o de un listado, alineada con el margen de la pantalla. */
export function ListNote({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <AppText variant="small" tone="secondary" style={styles.note}>
      {children}
    </AppText>
  );
}

const useStyles = createStyles((t) => ({
  note: { paddingHorizontal: t.spacing.xl, paddingTop: t.spacing.sm },
}));
