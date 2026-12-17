import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { createStyles, themedShadow, useTheme } from '../../theme';
import { fitText } from '../../lib/fitText';
import { NavIcon, type NavIconName } from '../atoms';

interface StatSectionHeaderProps {
  title: string;
  icon: NavIconName;
}

/** Título de una sección de estadísticas: ícono en un círculo de color suave y el nombre. */
export function StatSectionHeader({ title, icon }: StatSectionHeaderProps) {
  const styles = useStyles();
  const { palette } = useTheme();
  return (
    <View style={styles.header}>
      <View style={styles.iconCircle}>
        <NavIcon name={icon} size={18} color={palette.brandPrimary} />
      </View>
      <Text style={styles.title} accessibilityRole="header" {...fitText(title)}>
        {title}
      </Text>
    </View>
  );
}

interface StatSectionProps extends StatSectionHeaderProps {
  children: ReactNode;
  /** Aclaración al pie de la tarjeta. */
  note?: string;
}

/**
 * Una estadística en su propia tarjeta (título con ícono, contenido y nota opcional), para que se
 * vea dónde empieza y termina cada una.
 */
export function StatSection({ title, icon, children, note }: StatSectionProps) {
  const styles = useStyles();
  const shadow = themedShadow(useTheme(), 'card');
  return (
    <View style={[styles.card, shadow]}>
      <StatSectionHeader title={title} icon={icon} />
      {children}
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  card: {
    marginHorizontal: t.spacing.xl,
    marginTop: t.spacing.lg,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.md,
    borderRadius: t.radius.card,
    backgroundColor: t.palette.bgSurface,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.sm,
    paddingBottom: t.spacing.sm,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: t.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: t.palette.brandSoft,
  },
  title: {
    flex: 1,
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  note: {
    paddingTop: t.spacing.sm,
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));
