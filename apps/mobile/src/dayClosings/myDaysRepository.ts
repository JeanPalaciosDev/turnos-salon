import { Q } from '@nozbe/watermelondb';
import { canViewOwnDayClosings, type UserProfile } from '@turnos/core';
import { TABLES } from '@turnos/models';

import { database, type DayClosingLineModel } from '../database';

/**
 * "Mis días" del trabajador (spec cierre-del-dia, fase 2, R7). Lee sus propias líneas de los días
 * cerrados. El aislamiento real lo hace el servidor: el pull del trabajador trae solo sus líneas,
 * sin lo cobrado, y nunca los cierres; aquí además se filtra por su worker_id.
 */
export function observeMyDayClosingLines(profile: UserProfile, startIso: string, endIso: string) {
  if (!canViewOwnDayClosings(profile) || !profile.worker_id) {
    throw new Error('Solo un trabajador con su cuenta vinculada ve "Mis días".');
  }

  return database
    .get<DayClosingLineModel>(TABLES.DAY_CLOSING_LINES)
    .query(
      Q.where('business_id', profile.business_id),
      Q.where('worker_id', profile.worker_id),
      Q.where('is_deleted', false),
      Q.where('closing_date', Q.gte(startIso)),
      Q.where('closing_date', Q.lte(endIso)),
      Q.sortBy('closing_date', Q.desc)
    )
    .observe();
}
