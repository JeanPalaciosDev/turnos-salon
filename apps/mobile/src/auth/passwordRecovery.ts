import { getSupabaseClient } from '../lib/supabase';

/**
 * Recuperación de contraseña con un código (sin enlaces ni deep links). El código llega por correo
 * si el proyecto tiene SMTP y la plantilla "Reset password" muestra `{{ .Token }}` (en local:
 * `backend/supabase/templates/recovery.html`), o lo genera soporte con `npm run recovery-code`.
 */

/** Largo aceptado del código: Supabase envía 6 dígitos por defecto y admite hasta 10. */
export const RECOVERY_CODE_MIN_LENGTH = 6;
export const RECOVERY_CODE_MAX_LENGTH = 10;

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** Traduce los mensajes de Supabase Auth a textos para el usuario. */
function toRecoveryError(message: string): Error {
  const text = message.toLowerCase();
  if (text.includes('email address')) {
    return new Error('Ingresa un correo válido.');
  }
  if (text.includes('expired') || text.includes('invalid') || text.includes('otp')) {
    return new Error('El código no es válido o ya venció. Pide uno nuevo.');
  }
  // Sin SMTP propio, Supabase solo envía a miembros del equipo: el código se pide a soporte.
  if (text.includes('sending') || text.includes('not authorized')) {
    return new Error(
      'No pudimos enviar el correo. Pide tu código a soporte y toca "Ya tengo un código".'
    );
  }
  if (text.includes('rate limit') || text.includes('security purposes')) {
    return new Error('Espera un momento antes de pedir otro código.');
  }
  if (text.includes('different from the old')) {
    return new Error('La contraseña nueva debe ser distinta de la anterior.');
  }
  if (text.includes('at least') || text.includes('weak')) {
    return new Error('La contraseña es muy débil. Usa al menos 6 caracteres.');
  }
  if (text.includes('fetch') || text.includes('network')) {
    return new Error('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
  }
  return new Error('No se pudo completar la recuperación. Inténtalo de nuevo.');
}

/**
 * Pide el código de recuperación. Supabase responde igual exista o no la cuenta (evita
 * revelar qué correos están registrados), así que la pantalla siempre avanza.
 */
export async function requestPasswordResetCode(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized.includes('@')) {
    throw new Error('Ingresa un correo válido.');
  }
  const { error } = await getSupabaseClient().auth.resetPasswordForEmail(normalized);
  if (error) throw toRecoveryError(error.message);
}

/**
 * Canjea el código: abre una sesión de recuperación para esa cuenta. Es de un solo uso, por eso
 * la pantalla recuerda que ya se verificó y, si falla el cambio de contraseña, solo reintenta ese paso.
 */
export async function verifyPasswordResetCode(email: string, code: string): Promise<void> {
  const token = code.trim();
  if (!new RegExp(`^\\d{${RECOVERY_CODE_MIN_LENGTH},${RECOVERY_CODE_MAX_LENGTH}}$`).test(token)) {
    throw new Error('Ingresa el código completo que te llegó por correo.');
  }
  const { error } = await getSupabaseClient().auth.verifyOtp({
    email: normalizeEmail(email),
    token,
    type: 'recovery',
  });
  if (error) throw toRecoveryError(error.message);
}

/** Guarda la contraseña nueva en la sesión abierta por `verifyPasswordResetCode`. */
export async function setNewPassword(password: string): Promise<void> {
  const { error } = await getSupabaseClient().auth.updateUser({ password });
  if (error) throw toRecoveryError(error.message);
}
