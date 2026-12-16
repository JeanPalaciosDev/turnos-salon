import { canManageWorkers, type UserProfile } from '@turnos/core';

import { callRpc } from '../lib/supabase';

export type InviteCodeResult = {
  code: string;
  expiresAt: string;
  workerId: string;
};

/**
 * Genera un código numérico de 6 dígitos para que el worker se vincule sin
 * necesitar una invitación por email. El código tiene TTL definido en la RPC;
 * el hash nunca se almacena en texto plano en la base.
 */
export async function generateInviteCode(
  profile: UserProfile,
  workerId: string
): Promise<InviteCodeResult> {
  if (!canManageWorkers(profile)) {
    throw new Error('Solo la cuenta owner puede generar códigos de invitación');
  }

  const { data, error } = await callRpc<{ code: string; expires_at: string; worker_id: string }>(
    'generate_worker_invite_code',
    { p_worker_id: workerId }
  );

  if (error) {
    // Los formularios ya no esperan al sync (F3): un trabajador recién creado puede no haber
    // llegado todavía al servidor cuando se pide su código.
    if (error.message.includes('El trabajador no existe')) {
      throw new Error(
        'El trabajador todavía no llegó al servidor. Revisa tu conexión e intenta de nuevo en unos segundos.'
      );
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error('No se recibió respuesta del servidor');

  return {
    code: data.code,
    expiresAt: data.expires_at,
    workerId: data.worker_id,
  };
}
