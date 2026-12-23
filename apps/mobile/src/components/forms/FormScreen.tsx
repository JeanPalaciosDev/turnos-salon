import { type ReactNode, useState } from 'react';
import { Keyboard, ScrollView } from 'react-native';
import { router } from 'expo-router';

import { createStyles } from '../../theme';
import { AppScreen } from '../AppScreen';
import { Button } from '../atoms';
import { FormFooter } from './FormFooter';
import { FormHeaderRow } from './FormHeaderRow';
import { FormHint } from './FormHint';
import { FormMenu, type FormMenuAction } from './FormMenu';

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
  /** Texto del botón que sale sin guardar. */
  cancelLabel?: string;
  /**
   * Acciones del menú ⋯ del encabezado (pantallas de edición). Con menú, el pie lleva solo el
   * botón principal, para que el teclado no tape los campos. Sin menú, el pie suma "Cancelar".
   */
  menuActions?: readonly FormMenuAction[];
  /** Fuera del scroll: modales del formulario. */
  overlay?: ReactNode;
  children: ReactNode;
}

/**
 * Armazón de las pantallas de alta y edición: encabezado con ← (y ⋯ si hay acciones), campos
 * con scroll, errores y pie con el botón principal. El ← es la única salida y no descarta datos
 * sin aviso.
 */
export function FormScreen({
  title,
  errors = [],
  submitLabel,
  busy,
  onSubmit,
  submitDisabled = false,
  cancelLabel = 'Cancelar',
  menuActions,
  overlay,
  children,
}: FormScreenProps) {
  const styles = useStyles();
  const [menuOpen, setMenuOpen] = useState(false);
  const hasMenu = menuActions !== undefined && menuActions.length > 0;

  return (
    <AppScreen header={false}>
      <FormHeaderRow
        title={title}
        onBack={() => router.back()}
        onMenu={
          hasMenu
            ? () => {
                Keyboard.dismiss();
                setMenuOpen(true);
              }
            : undefined
        }
      />
      <ScrollView contentContainerStyle={styles.body}>
        {children}
        {errors.map((msg) => (
          <FormHint key={msg} text={msg} variant="error" />
        ))}
      </ScrollView>

      {overlay}

      <FormFooter>
        {hasMenu ? null : (
          <Button variant="secondary" label={cancelLabel} onPress={() => router.back()} />
        )}
        <Button
          variant="primary"
          label={busy ? 'Guardando…' : submitLabel}
          onPress={() => void onSubmit()}
          disabled={busy || submitDisabled}
        />
      </FormFooter>

      {hasMenu ? (
        <FormMenu visible={menuOpen} actions={menuActions} onClose={() => setMenuOpen(false)} />
      ) : null}
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: { padding: t.spacing.xl, gap: t.spacing.xs },
}));
