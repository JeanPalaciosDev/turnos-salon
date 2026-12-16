import type { Session } from '@supabase/supabase-js';

import { getSupabaseClient } from '../lib/supabase';

/** Nombre de la persona que usa la cuenta, guardado al registrarse (metadatos de Supabase Auth). */
export function accountName(session: Session | null): string {
  const value: unknown = session?.user.user_metadata.full_name;
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Cambia el nombre de la cuenta. Necesita conexión: vive en Supabase Auth, no en la base local.
 * La sesión se actualiza sola (evento USER_UPDATED).
 */
export async function updateAccountName(name: string): Promise<void> {
  const fullName = name.trim();
  if (!fullName) throw new Error('Escribe tu nombre.');
  const { error } = await getSupabaseClient().auth.updateUser({ data: { full_name: fullName } });
  if (error) throw new Error(`No se pudo guardar el nombre. Revisa la conexión. (${error.message})`);
}
