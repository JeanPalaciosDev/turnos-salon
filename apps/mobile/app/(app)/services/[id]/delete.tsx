import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '../../../../src/auth/AuthProvider';
import { returnTo } from '../../../../src/navigation/navigate';
import { deleteService } from '../../../../src/services/serviceRepository';
import { ConfirmModal } from '../../../../src/components/modals';

/**
 * Pantalla 8 — Confirmar eliminación de servicio (§8.6), modal.
 * Borrado lógico (is_deleted): el servicio deja de aparecer en las listas.
 */
export default function ServiceDeleteModal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [busy, setBusy] = useState(false);

  const onConfirm = async () => {
    if (!profile || !id || busy) return;
    setBusy(true);
    try {
      await deleteService(profile, id);
      await syncNow();
      returnTo('/(app)/services');
    } catch (e) {
      setBusy(false);
      Alert.alert('No se pudo eliminar', e instanceof Error ? e.message : 'Intenta de nuevo.');
    }
  };

  return (
    <ConfirmModal
      visible
      title="¿Eliminar servicio?"
      message="El servicio se quitará de la lista. Los turnos ya registrados lo conservan."
      confirmLabel={busy ? 'Eliminando…' : 'Eliminar'}
      cancelLabel="Cancelar"
      onConfirm={() => void onConfirm()}
      onCancel={() => router.back()}
    />
  );
}
