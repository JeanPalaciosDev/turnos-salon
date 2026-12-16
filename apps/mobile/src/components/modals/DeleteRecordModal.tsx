import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { UserProfile } from '@turnos/core';

import { useAuth } from '../../auth/AuthProvider';
import { returnTo } from '../../navigation/navigate';
import { ConfirmModal } from './ConfirmModal';

interface DeleteRecordModalProps {
  /** "¿Eliminar cliente?" */
  title: string;
  message: string;
  /** Listado al que se vuelve después de borrar. */
  listHref: string;
  /** Borrado lógico del registro `id` de la ruta. */
  onDelete: (profile: UserProfile, id: string) => Promise<unknown>;
}

/**
 * Ruta modal que confirma el borrado lógico del registro de la URL (`[id]/delete`), sincroniza
 * en segundo plano y vuelve al listado. Si falla, avisa y deja el modal abierto.
 */
export function DeleteRecordModal({ title, message, listHref, onDelete }: DeleteRecordModalProps) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, syncNow } = useAuth();
  const [busy, setBusy] = useState(false);

  const onConfirm = async () => {
    if (!profile || !id || busy) return;
    setBusy(true);
    try {
      await onDelete(profile, id);
      void syncNow();
      returnTo(listHref);
    } catch (e) {
      setBusy(false);
      Alert.alert('No se pudo eliminar', e instanceof Error ? e.message : 'Intenta de nuevo.');
    }
  };

  return (
    <ConfirmModal
      visible
      title={title}
      message={message}
      confirmLabel={busy ? 'Eliminando…' : 'Eliminar'}
      cancelLabel="Cancelar"
      onConfirm={() => void onConfirm()}
      onCancel={() => router.back()}
    />
  );
}
