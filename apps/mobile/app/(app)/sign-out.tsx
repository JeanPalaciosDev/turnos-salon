import { useEffect, useState } from 'react';
import { router } from 'expo-router';

import { useAuth } from '../../src/auth/AuthProvider';
import { ConfirmModal } from '../../src/components/modals';
import { hasPendingLocalChanges } from '../../src/database/sync';

type Check = 'checking' | 'clean' | 'pending';

/**
 * Confirmar el cierre de sesión, modal centrado. Cerrar sesión reinicia la base local,
 * así que antes se intenta sincronizar y se revisa si quedaron cambios sin enviar: si
 * quedaron, se avisa que se perderán (regla de producto: sincronizar antes de confirmar).
 */
export default function SignOutModal() {
  const { signOut, syncNow } = useAuth();
  const [check, setCheck] = useState<Check>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      await syncNow();
      let pending = true;
      try {
        pending = await hasPendingLocalChanges();
      } catch (e) {
        console.warn('No se pudo revisar si hay cambios sin sincronizar', e);
      }
      if (active) setCheck(pending ? 'pending' : 'clean');
    })();
    return () => {
      active = false;
    };
    // Se revisa una sola vez al abrir la confirmación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onConfirm = async () => {
    if (check === 'checking' || busy) return;
    setBusy(true);
    try {
      await signOut();
    } finally {
      router.replace('/');
    }
  };

  const message =
    check === 'checking'
      ? 'Estamos enviando tus cambios al servidor…'
      : check === 'pending'
        ? 'Hay cambios que todavía no se enviaron al servidor. Si cierras sesión ahora, se perderán. Revisa tu conexión e intenta de nuevo más tarde.'
        : 'Tus datos están guardados en el servidor. Al cerrar sesión se borrarán de este teléfono.';

  const confirmLabel = busy
    ? 'Cerrando sesión…'
    : check === 'checking'
      ? 'Revisando…'
      : check === 'pending'
        ? 'Cerrar sesión de todos modos'
        : 'Cerrar sesión';

  return (
    <ConfirmModal
      visible
      title="¿Cerrar sesión?"
      message={message}
      confirmLabel={confirmLabel}
      cancelLabel="Cancelar"
      onConfirm={() => void onConfirm()}
      onCancel={() => router.back()}
    />
  );
}
