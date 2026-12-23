import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';

import { createStyles } from '../../theme';
import { Button } from '../atoms';
import { SearchInputBar } from '../forms';
import { ListEmptyState } from '../lists';
import { ModalPanel } from './ModalPanel';
import { PickerCreateRow } from './PickerCreateRow';
import { PickerModalHeader } from './PickerModalHeader';

/** Buscador opcional del selector: el filtrado lo hace la pantalla, que conoce sus datos. */
interface PickerSearch {
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  /** true cuando hay búsqueda y ninguna opción coincide: muestra el aviso de sin resultados. */
  noResults: boolean;
}

interface PickerScreenProps {
  title: string;
  subtitle?: string;
  /** Fila "Crear nuevo …" que abre el alta. */
  createLabel: string;
  createHref: string;
  /** Texto del botón de confirmar. */
  confirmLabel?: string;
  /** Hay algo elegido. Sin selección, el botón queda desactivado y muestra `emptyLabel`. */
  canConfirm: boolean;
  /** Texto del botón sin selección: dice qué falta ("Elige un cliente"). */
  emptyLabel: string;
  /** Guarda la selección (en el borrador); después se vuelve atrás. */
  onConfirm: () => void;
  search?: PickerSearch;
  /** Filas de opciones. */
  children: ReactNode;
}

/**
 * Ruta modal de selección: encabezado, buscador, "Crear nuevo", opciones y botón de confirmar.
 *
 * Va con `inRoute`, sin <Modal> nativo: en Android el <Modal> es una ventana aparte. Al abrir
 * "Crear nuevo" se cerraba, reaparecía encima del formulario cuando la app volvía a primer plano
 * (p. ej. tras el permiso de contactos) y, al volver, no se mostraba: quedaba la ruta transparente
 * vacía bloqueando los toques.
 */
export function PickerScreen({
  title,
  subtitle,
  createLabel,
  createHref,
  confirmLabel = 'Confirmar selección',
  canConfirm,
  emptyLabel,
  onConfirm,
  search,
  children,
}: PickerScreenProps) {
  const styles = useStyles();

  return (
    <ModalPanel visible inRoute onClose={() => router.back()}>
      <PickerModalHeader title={title} subtitle={subtitle} onClose={() => router.back()} />
      {search ? (
        <View style={styles.search}>
          <SearchInputBar
            placeholder={search.placeholder}
            value={search.query}
            onChangeText={search.onQueryChange}
          />
        </View>
      ) : null}
      {/* "handled": con el teclado abierto, el primer toque en una fila la elige (no solo cierra el teclado). */}
      <ScrollView
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <PickerCreateRow
          label={createLabel}
          onPress={() => router.push({ pathname: createHref, params: { fromPicker: '1' } })}
        />
        {children}
        {search?.noResults ? (
          <ListEmptyState text="Ninguna opción coincide con la búsqueda." />
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          variant="primary"
          label={canConfirm ? confirmLabel : emptyLabel}
          disabled={!canConfirm}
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
  // SearchInputBar trae el margen de las pantallas de listado; dentro del panel ya hay padding.
  search: { marginHorizontal: -t.spacing.xl },
  list: { marginHorizontal: -t.spacing.xl },
  footer: { paddingTop: t.spacing.md },
}));
