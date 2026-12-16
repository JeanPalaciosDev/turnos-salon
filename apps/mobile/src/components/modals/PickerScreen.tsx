import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';

import { createStyles } from '../../theme';
import { Button } from '../atoms';
import { ModalPanel } from './ModalPanel';
import { PickerCreateRow } from './PickerCreateRow';
import { PickerModalHeader } from './PickerModalHeader';

interface PickerScreenProps {
  title: string;
  subtitle?: string;
  /** Fila "Crear nuevo …" que abre el alta. */
  createLabel: string;
  createHref: string;
  /** Texto del botón de confirmar. */
  confirmLabel?: string;
  /** Guarda la selección (en el borrador); después se vuelve atrás. */
  onConfirm: () => void;
  /** Filas de opciones. */
  children: ReactNode;
}

/** Ruta modal de selección: encabezado, "Crear nuevo", opciones y botón de confirmar. */
export function PickerScreen({
  title,
  subtitle,
  createLabel,
  createHref,
  confirmLabel = 'Confirmar selección',
  onConfirm,
  children,
}: PickerScreenProps) {
  const styles = useStyles();

  return (
    <ModalPanel visible onClose={() => router.back()}>
      <PickerModalHeader title={title} subtitle={subtitle} onClose={() => router.back()} />
      <ScrollView style={styles.list}>
        <PickerCreateRow label={createLabel} onPress={() => router.push(createHref)} />
        {children}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          variant="primary"
          label={confirmLabel}
          onPress={() => {
            onConfirm();
            router.back();
          }}
        />
      </View>
    </ModalPanel>
  );
}

const useStyles = createStyles((t) => ({
  list: { marginHorizontal: -t.spacing.xl },
  footer: { paddingTop: t.spacing.md },
}));
