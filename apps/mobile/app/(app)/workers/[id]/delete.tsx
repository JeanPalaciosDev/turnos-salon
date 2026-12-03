import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { returnTo } from '../../../../src/navigation/navigate';
import { deleteWorker } from '../../../../src/workers/workerRepository';
import { ConfirmModal } from '../../../../src/components/modals';

/** Confirmar eliminación de trabajador, modal. Borrado lógico (is_deleted); conserva historial. */
export default function WorkerDeleteModal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [busy, setBusy] = useState(false);

  const onConfirm = async () => {
    if (!profile || !id || busy) return;
    setBusy(true);
    try {
      await deleteWorker(profile, id);
      await syncNow();
      returnTo('/(app)/workers');
    } catch (e) {
      setBusy(false);
      Alert.alert('No se pudo eliminar', e instanceof Error ? e.message : 'Intenta de nuevo.');
    }
  };

  return (
    <ConfirmModal
      visible
      title="¿Eliminar trabajador?"
      message="El trabajador se quitará de la lista. Su historial de turnos y comisiones se conserva."
      confirmLabel={busy ? 'Eliminando…' : 'Eliminar'}
      cancelLabel="Cancelar"
      onConfirm={() => void onConfirm()}
      onCancel={() => router.back()}
    />
  );
}
