import type { UserProfile } from '@turnos/core';
import { TABLES } from '@turnos/models';

import { database } from './memoryDatabase';

export const BUSINESS_ID = 'b0000000-0000-4000-8000-000000000001';
export const ANA = 'a0000000-0000-4000-8000-000000000001';
export const BETO = 'a0000000-0000-4000-8000-000000000009';
export const CLARA = 'c0000000-0000-4000-8000-000000000001';
export const CORTE = 'e0000000-0000-4000-8000-000000000001';
export const COLOR = 'e0000000-0000-4000-8000-000000000002';

export const owner: UserProfile = {
  id: 'u0000000-0000-4000-8000-000000000001',
  business_id: BUSINESS_ID,
  role: 'owner',
  email: 'owner@test.local',
  updated_at: 0,
  sync_version: 1,
};

export const worker: UserProfile = {
  id: 'u0000000-0000-4000-8000-000000000002',
  business_id: BUSINESS_ID,
  role: 'worker',
  worker_id: ANA,
  email: 'ana@test.local',
  updated_at: 0,
  sync_version: 1,
};

/** Fila "ya sincronizada": así llega del pull, con el id del servidor. */
function synced(id: string, fields: Record<string, unknown>) {
  return { id, _status: 'synced', _changed: '', updated_at: 0, sync_version: 1, ...fields };
}

/** Negocio en ARS con Ana (40 %), Beto (10 %), la clienta Clara y dos servicios (Corte 30 min, Color 60 min). */
export async function seedBusiness(): Promise<void> {
  await database.write(async () => {
    const rows = [
      [TABLES.BUSINESS_CONFIG, synced(BUSINESS_ID, { name: 'Salón', base_currency: 'ARS', timezone: 'UTC' })],
      [TABLES.WORKERS, synced(ANA, {
        business_id: BUSINESS_ID, name: 'Ana', commission_type: 'percentage', commission_value: 40,
        is_active: true, is_deleted: false,
      })],
      [TABLES.WORKERS, synced(BETO, {
        business_id: BUSINESS_ID, name: 'Beto', commission_type: 'percentage', commission_value: 10,
        is_active: true, is_deleted: false,
      })],
      [TABLES.CLIENTS, synced(CLARA, { business_id: BUSINESS_ID, name: 'Clara', is_deleted: false })],
      [TABLES.SERVICES, synced(CORTE, {
        business_id: BUSINESS_ID, name: 'Corte', duration_minutes: 30, default_price_amount: 500000,
        default_price_currency: 'ARS', is_active: true, is_deleted: false,
      })],
      [TABLES.SERVICES, synced(COLOR, {
        business_id: BUSINESS_ID, name: 'Color', duration_minutes: 60, default_price_amount: 900000,
        default_price_currency: 'ARS', is_active: true, is_deleted: false,
      })],
    ] as const;
    await database.batch(
      ...rows.map(([table, raw]) => database.get(table).prepareCreateFromDirtyRaw(raw)),
    );
  });
}
