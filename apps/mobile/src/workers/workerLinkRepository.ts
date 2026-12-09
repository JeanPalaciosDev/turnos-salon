import { canManageWorkers, type UserProfile } from '@turnos/core';

import { getSupabaseClient } from '../lib/supabase';

export type WorkerLinkState = {
  isLinked: boolean;
  hasPendingCode: boolean;
};

/**
 * Estado de vinculación de cada trabajador del negocio. Requiere conexión: el
 * estado vive en el servidor (user_profiles y worker_invite_codes), no en el sync.
 */
export async function fetchWorkerLinkStatus(
  profile: UserProfile
): Promise<Record<string, WorkerLinkState>> {
  if (!canManageWorkers(profile)) return {};

  const { data, error } = await getSupabaseClient().rpc('get_worker_link_status');
  if (error) throw new Error(error.message);

  const status: Record<string, WorkerLinkState> = {};
  for (const row of (data ?? []) as Array<{
    out_worker_id: string;
    out_is_linked: boolean;
    out_has_pending_code: boolean;
  }>) {
    status[row.out_worker_id] = {
      isLinked: row.out_is_linked,
      hasPendingCode: row.out_has_pending_code,
    };
  }
  return status;
}

/**
 * Desvincula la cuenta del trabajador. Se hace solo en el servidor: nunca se
 * escribe localmente, para no dejar registros pendientes que el sync rechace.
 */
export async function unlinkWorker(profile: UserProfile, workerId: string): Promise<void> {
  if (!canManageWorkers(profile)) {
    throw new Error('Solo la cuenta owner puede desvincular trabajadores');
  }

  const { error } = await getSupabaseClient().rpc('unlink_worker', { p_worker_id: workerId });
  if (error) throw new Error('No se pudo desvincular. Revisa tu conexión e intenta de nuevo.');
}
