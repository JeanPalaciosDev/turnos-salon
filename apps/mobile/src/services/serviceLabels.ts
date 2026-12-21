import { isFlexibleDuration, UNSET_PRICE_AMOUNT } from '@turnos/core';

import { formatMoney } from '../lib/money';

/** "45 min", o "Duración libre" si el servicio no tiene duración fija (00033). */
export function serviceDurationLabel(durationMinutes: number): string {
  return isFlexibleDuration(durationMinutes) ? 'Duración libre' : `${durationMinutes} min`;
}

/** "$45,00 USD", o "Precio a definir" si el precio se fija al cobrar (00033). */
export function servicePriceLabel(amount: number, currency: string): string {
  return amount === UNSET_PRICE_AMOUNT ? 'Precio a definir' : formatMoney(amount, currency);
}
