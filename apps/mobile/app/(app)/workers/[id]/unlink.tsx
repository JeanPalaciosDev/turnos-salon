import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { returnTo } from '../../../../src/navigation/navigate';
import { unlinkWorker } from '../../../../src/workers/workerLinkRepository';
import { ConfirmModal } from '../../../../src/components/modals';

/**
 * Confirmar desvinculación de un trabajador, modal centrado. Requiere conexión:
 * si falla, muestra aviso y la confirmación sigue abierta.
 */
export default function WorkerUnlinkModal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);

  const onConfirm = async () => {
    if (!profile || !id || busy) return;
    setBusy(true);
    try {
      await unlinkWorker(profile, id);
      returnTo('/(app)/workers');
    } catch (e) {
      setBusy(false);
      // El error técnico (p. ej. "Network request failed") no se muestra al usuario.
      console.warn('unlink_worker falló', e);
      Alert.alert('No se pudo desvincular', 'Revisa tu conexión e intenta de nuevo.');
    }
  };

  return (
    <ConfirmModal
      visible
      title="¿Desvincular trabajador?"
      message="La cuenta del trabajador dejará de ver el salón. Podrás volver a vincularla con un código nuevo."
      confirmLabel={busy ? 'Desvinculando…' : 'Desvincular'}
      cancelLabel="Cancelar"
      onConfirm={() => void onConfirm()}
      onCancel={() => router.back()}
    />
  );
}
