import { useState } from 'react';

import type { SelectOption } from '../components/modals';
import { loadContactOptions } from './deviceContacts';

/**
 * Importar desde contactos en los formularios de alta (clientes y trabajadores): lee la agenda,
 * abre el selector y entrega nombre y teléfono del contacto elegido. `modalProps` se pasa tal
 * cual a <SelectModal>, que cada pantalla monta donde corresponde.
 */
export function useContactImport(onPick: (name: string, phone: string) => void) {
  const [options, setOptions] = useState<SelectOption[]>([]);
  const [open, setOpen] = useState(false);

  // Un teléfono por opción, sin duplicados (F12).
  const importContacts = async () => {
    const loaded = await loadContactOptions();
    if (!loaded) return;
    setOptions(loaded);
    setOpen(true);
  };

  const modalProps = {
    visible: open,
    title: 'Elegir contacto',
    options,
    searchable: true,
    searchPlaceholder: 'Buscar contacto...',
    selected: '',
    onSelect: (value: string) => {
      const picked = options.find((o) => o.value === value);
      if (picked) onPick(picked.label, picked.subtitle ?? '');
    },
    onClose: () => setOpen(false),
  };

  return { importContacts, modalProps };
}
