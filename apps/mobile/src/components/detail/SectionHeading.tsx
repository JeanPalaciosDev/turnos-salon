import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';

interface SectionHeadingProps {
  title: string;
  action?: { label: string; onPress: () => void };
  /** Dentro de un contenedor que ya tiene margen lateral: no agrega el propio. */
  flush?: boolean;
}

export function SectionHeading({ title, action, flush = false }: SectionHeadingProps) {
  const styles = useStyles();

  return (
    <View style={[styles.row, flush && styles.flush]}>
      <Text style={styles.title}>{title}</Text>
      {action && (
        <Pressable onPress={action.onPress} hitSlop={8}>
          {({ pressed }) => (
            <Text style={[styles.action, pressed && styles.actionPressed]}>
              {action.label}
            </Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.md,
  },
  flush: { paddingHorizontal: 0 },
  title: {
    flex: 1,
    ...t.typeScale.h3,
    color: t.palette.textPrimary,
  },
  action: {
    ...t.typeScale.small,
    color: t.palette.brandPrimary,
  },
  actionPressed: {
    color: t.palette.brandPrimaryPressed,
  },
}));
