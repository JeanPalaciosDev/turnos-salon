import { Pressable, Text, View } from 'react-native';

import { createStyles } from '../../theme';
import { AppText } from './AppText';

interface ServiceTagProps {
  label: string;
  removable?: boolean;
  onRemove?: () => void;
}

export function ServiceTag({ label, removable = false, onRemove }: ServiceTagProps) {
  const styles = useStyles();

  return (
    <View style={styles.pill}>
      <AppText variant="small">{label}</AppText>
      {removable && (
        <Pressable onPress={onRemove} hitSlop={6} accessibilityLabel="Quitar">
          <Text style={styles.remove}>×</Text>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: t.radius.pill,
    backgroundColor: t.palette.brandSoft,
    paddingHorizontal: t.spacing.md,
    paddingVertical: t.spacing.xs,
    gap: t.spacing.xs,
  },
  remove: {
    fontSize: 14,
    lineHeight: 18,
    color: t.palette.textMuted,
  },
}));
