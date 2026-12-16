import 'react-native-url-polyfill/auto';

import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';

import { secureStore } from './secureStore';

// Expo solo inlinea el acceso literal `process.env.EXPO_PUBLIC_*`: se lee en el lugar, sin
// copiar process.env a otra variable. Los tipos de Node (vienen con Vitest) lo tipan como string.
const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
const supabaseUrl = rawSupabaseUrl?.replace(/\/+$/, '');

function isValidSupabaseUrl(value: string | undefined): value is string {
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const supabaseConfigurationError = !isValidSupabaseUrl(supabaseUrl)
  ? 'Falta EXPO_PUBLIC_SUPABASE_URL o no contiene una URL HTTP(S) válida.'
  : !supabaseAnonKey
    ? 'Falta EXPO_PUBLIC_SUPABASE_ANON_KEY.'
    : null;

const secureSessionStorage = {
  getItem: (key: string) => secureStore.getItem(key),
  setItem: (key: string, value: string) => secureStore.setItem(key, value),
  removeItem: (key: string) => secureStore.removeItem(key),
};

export const supabase: SupabaseClient | null =
  isValidSupabaseUrl(supabaseUrl) && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          storage: secureSessionStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;

export const syncEndpoint = supabaseUrl ? `${supabaseUrl}/functions/v1/sync` : null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(supabaseConfigurationError ?? 'Supabase no está configurado.');
  }

  return supabase;
}

/**
 * Llama una RPC y tipa su resultado. Sin tipos generados de la base, supabase-js devuelve `any`:
 * aquí se declara la forma esperada en vez de leer campos de un `any`.
 */
export async function callRpc<T>(
  fn: string,
  args?: Record<string, unknown>
): Promise<{ data: T | null; error: PostgrestError | null }> {
  const response = await getSupabaseClient().rpc(fn, args);
  return { data: response.data as T | null, error: response.error };
}
