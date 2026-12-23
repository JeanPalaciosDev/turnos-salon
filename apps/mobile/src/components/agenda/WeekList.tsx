import { FlatList, View } from 'react-native';

import { createStyles } from '../../theme';
import type { AppointmentStatus } from '@turnos/core';

import { AppointmentCard, type AppointmentCardLine } from './AppointmentCard';
import { NowLine } from './NowLine';

interface WeekListItem {
  id: string;
  time: string;
  /** Hora de fin, para mostrar el rango en la tarjeta. */
  endTime?: string;
  clientName: string;
  clientPhone?: string;
  lines: AppointmentCardLine[];
  shared?: boolean;
  status: AppointmentStatus;
  colorIndex?: number;
}

interface WeekListProps {
  items: WeekListItem[];
  onItemPress: (id: string) => void;
  /** Pulsar el estado de una tarjeta (solo owner). Sin esta prop el estado no es pulsable. */
  onStatusPress?: (id: string) => void;
  /**
   * Índice ante el cual se dibuja la línea de "ahora": la línea va antes del
   * item en esta posición. Un valor igual a items.length la dibuja al final
   * (todas las citas del día ya empezaron). undefined no la muestra (el día
   * seleccionado no es hoy).
   */
  nowIndex?: number;
}

export function WeekList({ items, onItemPress, onStatusPress, nowIndex }: WeekListProps) {
  const styles = useStyles();

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      ItemSeparatorComponent={ItemSeparator}
      ListFooterComponent={
        nowIndex === items.length && items.length > 0 ? (
          <View style={styles.nowWrap}>
            <NowLine />
          </View>
        ) : null
      }
      renderItem={({ item, index }) => (
        <>
          {index === nowIndex ? (
            <View style={styles.nowWrap}>
              <NowLine />
            </View>
          ) : null}
          <AppointmentCard
            time={item.time}
            endTime={item.endTime}
            clientName={item.clientName}
            clientPhone={item.clientPhone}
            lines={item.lines}
            shared={item.shared}
            status={item.status}
            colorIndex={item.colorIndex}
            onPress={() => onItemPress(item.id)}
            onStatusPress={onStatusPress ? () => onStatusPress(item.id) : undefined}
          />
        </>
      )}
    />
  );
}

function ItemSeparator() {
  const styles = useStyles();
  return <View style={styles.separator} />;
}

const useStyles = createStyles((t) => ({
  content: {
    paddingHorizontal: 0,
    paddingVertical: t.spacing.md,
  },
  separator: {
    height: t.spacing.sm,
  },
  nowWrap: {
    paddingVertical: t.spacing.sm,
  },
}));
