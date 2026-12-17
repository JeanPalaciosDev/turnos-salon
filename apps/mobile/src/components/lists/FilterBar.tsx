import { ScrollView } from 'react-native';

import { Chip } from '../atoms';
import { createStyles } from '../../theme';

interface FilterBarProps {
  filters: string[];
  selected: string;
  onSelect: (value: string) => void;
  /** Sin margen lateral, para usarla dentro de una tarjeta. */
  flush?: boolean;
}

export function FilterBar({ filters, selected, onSelect, flush = false }: FilterBarProps) {
  const styles = useStyles();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.container, flush && styles.flush]}
    >
      {filters.map((filter) => (
        <Chip
          key={filter}
          label={filter}
          selected={filter === selected}
          onPress={() => onSelect(filter)}
        />
      ))}
    </ScrollView>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    flexDirection: 'row',
    gap: t.spacing.sm,
    paddingHorizontal: t.spacing.xl,
    paddingVertical: t.spacing.sm,
  },
  flush: { paddingHorizontal: 0 },
}));
