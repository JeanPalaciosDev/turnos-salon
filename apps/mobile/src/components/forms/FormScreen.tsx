import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';

import { createStyles } from '../../theme';
import { AppScreen } from '../AppScreen';
import { Button } from '../atoms';
import { FormFooter } from './FormFooter';
import { FormHeaderRow } from './FormHeaderRow';
import { FormHint } from './FormHint';

interface FormScreenProps {
  title: string;
  /** Errores del último envío, uno por línea, debajo de los campos. */
  errors?: readonly string[];
  /** Texto del botón principal ("Guardar servicio"). Mientras `busy`, dice "Guardando…". */
  submitLabel: string;
  busy: boolean;
  onSubmit: () => Promise<void>;
  /** Deshabilita el botón principal además de mientras `busy`. */
  submitDisabled?: boolean;
  /** Botones bajo el principal. Por defecto, "Cancelar" (vuelve atrás). */
  secondaryActions?: ReactNode;
  /** Fuera del scroll: modales del formulario. */
  overlay?: ReactNode;
  children: ReactNode;
}

/**
 * Armazón de las pantallas de alta y edición: encabezado con ←, campos con scroll, errores y pie
 * con el botón principal. El ← es la única salida y no descarta datos sin aviso.
 */
export function FormScreen({
  title,
  errors = [],
  submitLabel,
  busy,
  onSubmit,
  submitDisabled = false,
  secondaryActions,
  overlay,
  children,
}: FormScreenProps) {
  const styles = useStyles();

  return (
    <AppScreen header={false}>
      <FormHeaderRow title={title} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.body}>
        {children}
        {errors.map((msg) => (
          <FormHint key={msg} text={msg} variant="error" />
        ))}
      </ScrollView>

      {overlay}

      <View style={styles.footerWrap}>
        <FormFooter>
          <Button
            variant="primary"
            label={busy ? 'Guardando…' : submitLabel}
            onPress={() => void onSubmit()}
            disabled={busy || submitDisabled}
          />
          {secondaryActions ?? (
            <Button variant="secondary" label="Cancelar" onPress={() => router.back()} />
          )}
        </FormFooter>
      </View>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: { padding: t.spacing.xl, gap: t.spacing.xs },
  footerWrap: { paddingBottom: t.spacing.lg },
}));
