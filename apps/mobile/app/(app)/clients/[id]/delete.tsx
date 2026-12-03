import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { returnTo } from '../../../../src/navigation/navigate';
import { deleteClient } from '../../../../src/clients/clientRepository';
import { ConfirmModal } from '../../../../src/components/modals';

/** Confirmar eliminación de cliente, modal. Borrado lógico; el cliente se oculta del listado. */
export default function ClientDeleteModal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [busy, setBusy] = useState(false);

  const onConfirm = async () => {
    if (!profile || !id || busy) return;
    setBusy(true);
    try {
      await deleteClient(profile, id);
      await syncNow();
      returnTo('/(app)/clients');
    } catch (e) {
      setBusy(false);
      Alert.alert('No se pudo eliminar', e instanceof Error ? e.message : 'Intenta de nuevo.');
    }
  };

  return (
    <ConfirmModal
      visible
      title="¿Eliminar cliente?"
      message="El cliente se ocultará del listado."
      confirmLabel={busy ? 'Eliminando…' : 'Eliminar'}
      cancelLabel="Cancelar"
      onConfirm={() => void onConfirm()}
      onCancel={() => router.back()}
    />
  );
}
