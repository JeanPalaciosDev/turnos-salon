import { logger } from '@nozbe/watermelondb/utils/common';
import { vi } from 'vitest';

// Sin los mensajes de LokiJS en cada reinicio de la base.
logger.silence();

// Base en memoria en lugar de SQLite: usa src/database/__mocks__/database.ts.
vi.mock('../database/database');

// Node ya trae crypto.getRandomValues; el polyfill de React Native no hace falta.
vi.mock('react-native-get-random-values', () => ({}));

// Sin red: las RPC online se reemplazan en cada test que las use.
vi.mock('../lib/supabase', () => ({
  getSupabaseClient: vi.fn(() => {
    throw new Error('Sin Supabase en los tests: mockea la RPC que necesites.');
  }),
  callRpc: vi.fn(),
}));
