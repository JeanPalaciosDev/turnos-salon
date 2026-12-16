import { useEffect, useMemo, useState } from 'react';
import { FlatList } from 'react-native';

import { normalizeSearch } from '../../lib/search';
import { createStyles } from '../../theme';
import { SearchInputBar } from '../forms';
import { ModalPanel } from './ModalPanel';
import { PickerModalHeader } from './PickerModalHeader';
import { PickerOptionRow } from './PickerOptionRow';

export interface SelectOption {
  value: string;
  label: string;
  subtitle?: string;
  /** Texto adicional en el que también busca el filtro (p. ej. el identificador). */
  keywords?: string;
}

interface SelectModalProps {
  visible: boolean;
  title: string;
  options: SelectOption[];
  selected: string;
  onSelect: (value: string) => void;
  onClose: () => void;
  /** Muestra un campo de búsqueda que filtra por etiqueta, subtítulo, valor y palabras clave. */
  searchable?: boolean;
  searchPlaceholder?: string;
}


/**
 * Modal de selección única a partir de una lista de opciones. Reutiliza
 * ModalPanel + PickerOptionRow. Elegir una opción la confirma y cierra.
 * Con `searchable` filtra listas largas sin distinguir mayúsculas ni tildes.
 */
export function SelectModal({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
  searchable = false,
  searchPlaceholder = 'Buscar...',
}: SelectModalProps) {
  const styles = useStyles();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) setQuery('');
  }, [visible]);

  const indexed = useMemo(
    () =>
      searchable
        ? options.map((opt) => ({
            opt,
            haystack: normalizeSearch(
              [opt.label, opt.subtitle, opt.value, opt.keywords].filter(Boolean).join(' '),
            ),
          }))
        : [],
    [options, searchable],
  );

  const visibleOptions = useMemo(() => {
    const needle = normalizeSearch(query.trim());
    if (!searchable || needle === '') return options;
    return indexed.filter((entry) => entry.haystack.includes(needle)).map((entry) => entry.opt);
  }, [indexed, options, query, searchable]);

  return (
    <ModalPanel visible={visible} onClose={onClose}>
      <PickerModalHeader title={title} onClose={onClose} />
      {searchable ? (
        <SearchInputBar placeholder={searchPlaceholder} value={query} onChangeText={setQuery} />
      ) : null}
      <FlatList
        style={styles.list}
        data={visibleOptions}
        keyExtractor={(opt) => opt.value}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        windowSize={7}
        renderItem={({ item }) => (
          <PickerOptionRow
            label={item.label}
            subtitle={item.subtitle}
            selected={item.value === selected}
            onPress={() => {
              onSelect(item.value);
              onClose();
            }}
          />
        )}
      />
    </ModalPanel>
  );
}

const useStyles = createStyles((t) => ({
  list: { marginHorizontal: -t.spacing.xl },
}));
