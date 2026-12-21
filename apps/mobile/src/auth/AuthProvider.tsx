import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import type { UserProfile } from '@turnos/core';
import { AppState, type AppStateStatus } from 'react-native';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { clearLocalDatabaseForSignOut, prepareLocalDatabaseForUser } from '../database';
import { SyncSessionExpiredError, synchronizeWithServer } from '../database/sync';
import {
  getSupabaseClient,
  supabase,
  supabaseConfigurationError,
  syncEndpoint,
} from '../lib/supabase';
import {
  bootstrapOwnerBusiness,
  clearCachedProfile,
  fetchOwnProfile,
  type OwnerBootstrapInput,
} from './profile';

export type AuthStatus =
  | 'loading'
  | 'configuration-error'
  | 'signed-out'
  | 'needs-bootstrap'
  | 'ready'
  | 'error';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

type AuthState = {
  status: AuthStatus;
  session: Session | null;
  profile: UserProfile | null;
  errorMessage: string | null;
};

type SignUpResult = {
  requiresEmailConfirmation: boolean;
};

type AuthContextValue = AuthState & {
  syncStatus: SyncStatus;
  syncErrorMessage: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  /** `fullName` se guarda en los metadatos de la cuenta (no hay columna de nombre en el perfil). */
  signUp: (email: string, password: string, fullName?: string) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  completeOwnerBootstrap: (input: OwnerBootstrapInput) => Promise<void>;
  syncNow: () => Promise<void>;
  retry: () => Promise<void>;
};

// Mínimo entre la última sincronización y el pull al volver a primer plano.
const AUTO_SYNC_MIN_INTERVAL_MS = 10_000;
// Pull periódico con la app abierta. La navegación NO sincroniza: así cambiar de pantalla nunca
// dispara un sync (antes cada listado lo pedía al recibir el foco).
const PERIODIC_SYNC_INTERVAL_MS = 120_000;
// Cada cuánto se revisa si ya toca el pull periódico; mide desde el último sync de cualquier origen.
const PERIODIC_SYNC_CHECK_MS = 15_000;

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Token vigente para el sync, leído del cliente de Supabase y no del estado de React: al volver de
 * segundo plano el estado puede tener un token vencido (F4). `getSession` renueva solo si venció;
 * `refreshSession` fuerza la renovación tras un 401. Sin red se informa como falta de conexión. Si
 * la renovación es rechazada, Supabase cierra la sesión (SIGNED_OUT), la app vuelve al login y la
 * base local se conserva: el mismo usuario la recupera al volver a entrar.
 */
async function getSyncAccessToken(forceRefresh: boolean): Promise<string> {
  const auth = getSupabaseClient().auth;
  const { data, error } = forceRefresh ? await auth.refreshSession() : await auth.getSession();

  if (!error && data.session?.access_token) {
    return data.session.access_token;
  }
  if (error && isAuthRetryableFetchError(error)) {
    throw new Error('Sin conexión con el servidor. Los cambios se enviarán cuando haya red.');
  }
  throw new SyncSessionExpiredError();
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [authState, setAuthState] = useState<AuthState>({
    status: supabase ? 'loading' : 'configuration-error',
    session: null,
    profile: null,
    errorMessage: supabaseConfigurationError,
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const resolutionVersion = useRef(0);
  const lastSyncStartedAt = useRef(0);
  // Syncs en curso. Varios pedidos seguidos se ven como UNO: 'syncing' al arrancar el primero y el
  // resultado del último al terminar todos (antes el primero marcaba 'synced' con otro en curso).
  const activeSyncs = useRef(0);

  const resolveSession = useCallback(async (nextSession: Session | null): Promise<void> => {
    const currentVersion = ++resolutionVersion.current;

    if (!nextSession) {
      setAuthState({
        status: 'signed-out',
        session: null,
        profile: null,
        errorMessage: null,
      });
      setSyncStatus('idle');
      setSyncErrorMessage(null);
      return;
    }

    setAuthState((current) => ({
      status:
        current.status === 'ready' && current.profile?.id === nextSession.user.id
          ? 'ready'
          : 'loading',
      session: nextSession,
      profile: current.profile?.id === nextSession.user.id ? current.profile : null,
      errorMessage: null,
    }));

    try {
      const profile = await fetchOwnProfile(nextSession.user.id);

      if (currentVersion !== resolutionVersion.current) {
        return;
      }

      if (!profile) {
        setAuthState({
          status: 'needs-bootstrap',
          session: nextSession,
          profile: null,
          errorMessage: null,
        });
        return;
      }

      await prepareLocalDatabaseForUser(profile);

      if (currentVersion !== resolutionVersion.current) {
        return;
      }

      setAuthState({
        status: 'ready',
        session: nextSession,
        profile,
        errorMessage: null,
      });
    } catch (error) {
      if (currentVersion !== resolutionVersion.current) {
        return;
      }

      setAuthState({
        status: 'error',
        session: nextSession,
        profile: null,
        errorMessage: getErrorMessage(error, 'No se pudo restaurar la sesión.'),
      });
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    const client = getSupabaseClient();
    const { data: authSubscription } = client.auth.onAuthStateChange((_event, nextSession) => {
      // Supabase recomienda no ejecutar otras llamadas del cliente dentro del callback.
      setTimeout(() => {
        void resolveSession(nextSession);
      }, 0);
    });

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) {
          setAuthState({
            status: 'error',
            session: null,
            profile: null,
            errorMessage: `No se pudo restaurar la sesión: ${error.message}`,
          });
          return;
        }

        return resolveSession(data.session);
      })
      .catch((error: unknown) => {
        setAuthState({
          status: 'error',
          session: null,
          profile: null,
          errorMessage: getErrorMessage(error, 'No se pudo restaurar la sesión.'),
        });
      });

    return () => {
      authSubscription.subscription.unsubscribe();
    };
  }, [resolveSession]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    const client = getSupabaseClient();
    const updateAutoRefresh = (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        void client.auth.startAutoRefresh();
      } else {
        void client.auth.stopAutoRefresh();
      }
    };

    void client.auth.startAutoRefresh();
    const appStateSubscription = AppState.addEventListener('change', updateAutoRefresh);

    return () => {
      appStateSubscription.remove();
      void client.auth.stopAutoRefresh();
    };
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    const userId = authState.session?.user.id;

    try {
      // Sin red, auth.signOut() ya borró la sesión local pero devuelve un error de red.
      // Ese error no debe impedir limpiar el dispositivo: los datos del salón y el perfil
      // guardado no pueden quedar en el teléfono con la sesión cerrada.
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) {
        console.warn('auth.signOut devolvió un error; se limpia el dispositivo igual', error.message);
      }
    } finally {
      if (userId) {
        await clearCachedProfile(userId);
      }

      await clearLocalDatabaseForSignOut();
      setSyncStatus('idle');
      setSyncErrorMessage(null);
    }
  }, [authState.session]);

  const syncNow = useCallback(async (): Promise<void> => {
    const session = authState.session;
    const profile = authState.profile;

    if (!session || !profile) {
      return;
    }

    if (!syncEndpoint) {
      setSyncStatus('error');
      setSyncErrorMessage('No se pudo determinar la URL de la Edge Function de sincronización.');
      return;
    }

    lastSyncStartedAt.current = Date.now();
    activeSyncs.current += 1;
    if (activeSyncs.current === 1) {
      setSyncStatus('syncing');
    }

    let outcome: SyncStatus = 'synced';
    let outcomeMessage: string | null = null;

    try {
      const refreshedProfile = await fetchOwnProfile(session.user.id);

      if (!refreshedProfile) {
        // Un trabajador desvinculado pierde su perfil: cerramos sesión y se limpian sus datos locales.
        if (profile.role === 'worker') {
          outcome = 'idle';
          await signOut();
          return;
        }
        throw new Error('La cuenta ya no pertenece a un negocio.');
      }

      await prepareLocalDatabaseForUser(refreshedProfile);

      const scopeChanged =
        refreshedProfile.id !== profile.id ||
        refreshedProfile.business_id !== profile.business_id ||
        refreshedProfile.role !== profile.role ||
        (refreshedProfile.worker_id ?? null) !== (profile.worker_id ?? null);

      if (scopeChanged) {
        setAuthState((current) =>
          current.session?.user.id === session.user.id
            ? {
                ...current,
                profile: refreshedProfile,
              }
            : current
        );
      }

      await synchronizeWithServer({
        endpoint: syncEndpoint,
        getAccessToken: getSyncAccessToken,
      });
    } catch (error) {
      outcome = 'error';
      outcomeMessage = getErrorMessage(error, 'No se pudo sincronizar la base local.');
    } finally {
      activeSyncs.current -= 1;
      // Los syncs se ejecutan en cola (sync.ts): el último en terminar refleja el estado real.
      if (activeSyncs.current === 0) {
        setSyncStatus(outcome);
        setSyncErrorMessage(outcomeMessage);
      }
    }
  }, [authState.profile, authState.session, signOut]);

  // Los efectos automáticos usan siempre el syncNow vigente, pero NO se disparan cuando su
  // identidad cambia: cambia con cada sesión nueva (p. ej. al renovar el token) y eso lanzaba
  // syncs de más. Este efecto va antes que los que leen la referencia.
  const syncNowRef = useRef(syncNow);
  useEffect(() => {
    syncNowRef.current = syncNow;
  }, [syncNow]);

  // Ámbito de los datos: sincroniza al quedar lista la sesión o si cambia cuenta, negocio, rol o
  // trabajador. La renovación del token o un perfil idéntico recién descargado no lo cambian.
  const scopeProfile = authState.profile;
  const syncScopeKey =
    authState.status === 'ready' && scopeProfile
      ? [
          scopeProfile.id,
          scopeProfile.business_id,
          scopeProfile.role,
          scopeProfile.worker_id ?? '',
        ].join('|')
      : null;

  useEffect(() => {
    if (syncScopeKey) {
      void syncNowRef.current();
    }
  }, [syncScopeKey]);

  // Al volver a primer plano se pide un pull, salvo que haya habido uno hace muy poco.
  useEffect(() => {
    if (!syncScopeKey) {
      return;
    }
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (
        nextAppState === 'active' &&
        Date.now() - lastSyncStartedAt.current >= AUTO_SYNC_MIN_INTERVAL_MS
      ) {
        void syncNowRef.current();
      }
    });
    return () => subscription.remove();
  }, [syncScopeKey]);

  // Pull periódico con la app en primer plano, contado desde el último sync de cualquier origen
  // (guardar algo o recargar a mano lo posterga).
  useEffect(() => {
    if (!syncScopeKey) {
      return;
    }
    const timer = setInterval(() => {
      if (
        AppState.currentState === 'active' &&
        Date.now() - lastSyncStartedAt.current >= PERIODIC_SYNC_INTERVAL_MS
      ) {
        void syncNowRef.current();
      }
    }, PERIODIC_SYNC_CHECK_MS);
    return () => clearInterval(timer);
  }, [syncScopeKey]);

  const signIn = useCallback(async (email: string, password: string): Promise<void> => {
    const { error } = await getSupabaseClient().auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName?: string): Promise<SignUpResult> => {
    const name = fullName?.trim();
    const { data, error } = await getSupabaseClient().auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: name ? { data: { full_name: name } } : undefined,
    });

    if (error) {
      throw new Error(error.message);
    }

    return { requiresEmailConfirmation: data.session === null };
    },
    []
  );

  const completeOwnerBootstrap = useCallback(
    async (input: OwnerBootstrapInput): Promise<void> => {
      await bootstrapOwnerBusiness(input);
      const { data, error } = await getSupabaseClient().auth.getSession();

      if (error) {
        throw new Error(`El salón se creó, pero no se pudo refrescar la sesión: ${error.message}`);
      }

      await resolveSession(data.session);
    },
    [resolveSession]
  );

  const retry = useCallback(async (): Promise<void> => {
    if (!supabase) {
      return;
    }

    const { data, error } = await getSupabaseClient().auth.getSession();

    if (error) {
      setAuthState({
        status: 'error',
        session: null,
        profile: null,
        errorMessage: `No se pudo restaurar la sesión: ${error.message}`,
      });
      return;
    }

    await resolveSession(data.session);
  }, [resolveSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...authState,
      syncStatus,
      syncErrorMessage,
      signIn,
      signUp,
      signOut,
      completeOwnerBootstrap,
      syncNow,
      retry,
    }),
    [
      authState,
      completeOwnerBootstrap,
      retry,
      signIn,
      signOut,
      signUp,
      syncErrorMessage,
      syncNow,
      syncStatus,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }

  return context;
}
