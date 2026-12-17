import { useState } from 'react';
import { Alert } from 'react-native';
import { type AppointmentStatus, canViewPayments } from '@turnos/core';

import { useAuth } from '../auth/AuthProvider';
import { ConfirmModal } from '../components/modals';
import { setAppointmentStatus, setOwnAppointmentStatus } from './appointmentRepository';
import { hasActivePayments } from './paymentRepository';

/**
 * Cambio de estado de un turno, compartido por la agenda y el detalle. El dueño cambia en local
 * (canEditAppointment); el trabajador, por RPC. Finalizar sin cobros pide confirmación (R5 del
 * cierre del día): `confirmModal` debe renderizarse en la pantalla.
 */
export function useAppointmentStatusChange(onChanged?: (id: string, status: AppointmentStatus) => void) {
  const { profile, syncNow } = useAuth();
  // Turno que se va a finalizar sin cobros: espera la confirmación del dueño.
  const [unpaidDoneId, setUnpaidDoneId] = useState<string | null>(null);

  const applyStatus = async (id: string, value: AppointmentStatus) => {
    if (!profile) return;
    try {
      if (profile.role === 'worker') await setOwnAppointmentStatus(profile, id, value);
      else await setAppointmentStatus(profile, id, value);
      onChanged?.(id, value);
      // syncNow (no requestSync): requestSync se omite si hubo sync hace <10 s y el cambio quedaría sin subir.
      void syncNow();
    } catch (e) {
      Alert.alert('No se pudo cambiar el estado', e instanceof Error ? e.message : undefined);
    }
  };

  const changeStatus = async (id: string, current: AppointmentStatus, value: AppointmentStatus) => {
    if (!profile || value === current) return;
    // Finalizar sin cobro pide confirmación; solo el dueño ve los cobros.
    if (value === 'done' && canViewPayments(profile)) {
      const paid = await hasActivePayments(profile, id).catch(() => true);
      if (!paid) {
        setUnpaidDoneId(id);
        return;
      }
    }
    await applyStatus(id, value);
  };

  const confirmModal = (
    <ConfirmModal
      visible={unpaidDoneId !== null}
      title="¿Finalizar sin cobro?"
      message="Este turno no tiene cobros registrados. Puedes finalizarlo igual y registrar el cobro después."
      confirmLabel="Aceptar"
      confirmVariant="primary"
      onConfirm={() => {
        const id = unpaidDoneId;
        setUnpaidDoneId(null);
        if (id) void applyStatus(id, 'done');
      }}
      onCancel={() => setUnpaidDoneId(null)}
    />
  );

  return { changeStatus, confirmModal };
}
