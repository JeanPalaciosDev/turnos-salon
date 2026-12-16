 import { useEffect, useState } from 'react';
import type { UserProfile } from '@turnos/core';
import { TABLES } from '@turnos/models';

import { database } from '../database';
import type { BusinessConfigModel } from '../database';

function readTimezone(record: BusinessConfigModel): string | undefined {
  const timezone = record._getRaw('timezone');
  return typeof timezone === 'string' && timezone.trim().length > 0
    ? timezone
    : undefined;
}

function readCommissionsEnabled(record: BusinessConfigModel): boolean {
  return record._getRaw('commissions_enabled') === true;
}

/**
 * Observa de forma reactiva la zona horaria del negocio. Emite undefined hasta
 * que el primer pull trae business_config, y se actualiza si la fila cambia.
 */
export function useBusinessTimezone(profile: UserProfile | null): string | undefined {
  const [timezone, setTimezone] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!profile) {
      setTimezone(undefined);
      return;
    }

    let active = true;
    const subscription = database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .findAndObserve(profile.business_id)
      .subscribe({
        next: (record) => {
          if (active) {
            setTimezone(record ? readTimezone(record) : undefined);
          }
        },
        error: () => {
          if (active) {
            setTimezone(undefined);
          }
        },
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [profile?.business_id, profile]);

  return timezone;
}

/**
 * Observa de forma reactiva si el negocio usa el sistema de comisiones
 * (business_config.commissions_enabled). Emite false hasta que el primer pull
 * trae business_config, que es el comportamiento seguro: la feature es opcional
 * y está apagada por defecto. La UI de comisiones y dashboard se muestra solo
 * cuando esto es true.
 */
export function useCommissionsEnabled(profile: UserProfile | null): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!profile) {
      setEnabled(false);
      return;
    }

    let active = true;
    const subscription = database
      .get<BusinessConfigModel>(TABLES.BUSINESS_CONFIG)
      .findAndObserve(profile.business_id)
      .subscribe({
        next: (record) => {
          if (active) {
            setEnabled(record ? readCommissionsEnabled(record) : false);
          }
        },
        error: () => {
          if (active) {
            setEnabled(false);
          }
        },
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [profile?.business_id, profile]);

  return enabled;
}
