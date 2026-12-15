/**
 * Importación de contactos del teléfono (F12). Puro: recibe lo que devuelve la agenda del
 * dispositivo (expo-contacts) y arma las opciones del selector.
 *
 * - Una opción por teléfono distinto de cada contacto (antes solo el primero).
 * - El mismo contacto repetido (cuenta Google + SIM, otro formato del número, con y sin código
 *   de país) aparece una sola vez, prefiriendo el número con código de país.
 * - Nunca se inventa el código de país: no hay forma segura de deducirlo. La UI avisa con
 *   hasCountryCode cuando falta (WhatsApp lo necesita).
 */

export type DeviceContact = {
  id?: string;
  name?: string;
  phoneNumbers?: { number?: string }[];
};

export type ContactChoice = {
  /** Clave única y estable de la opción. */
  value: string;
  name: string;
  /** Teléfono tal como está en la agenda. */
  phone: string;
};

/** Mínimo de dígitos para considerar que un número es el otro con prefijo de país. */
const MIN_LOCAL_DIGITS = 7;

/** Nombre comparable: sin tildes, sin mayúsculas y con espacios colapsados. */
function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function digitsOf(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** True si el teléfono está escrito con código de país (+…). */
export function hasCountryCode(phone: string): boolean {
  return phone.trim().startsWith('+');
}

function samePhone(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.length >= MIN_LOCAL_DIGITS && longer.endsWith(shorter);
}

/** Entre dos versiones del mismo número: con código de país, si no la más completa. */
function preferred(current: ContactChoice, candidate: ContactChoice): ContactChoice {
  const currentPlus = hasCountryCode(current.phone);
  const candidatePlus = hasCountryCode(candidate.phone);
  if (candidatePlus !== currentPlus) return candidatePlus ? candidate : current;
  return digitsOf(candidate.phone).length > digitsOf(current.phone).length ? candidate : current;
}

export function buildContactChoices(contacts: DeviceContact[]): ContactChoice[] {
  // Por nombre comparable, las opciones ya aceptadas en orden de aparición.
  const groups = new Map<string, ContactChoice[]>();

  for (const contact of contacts) {
    const name = contact.name?.trim();
    if (!name) continue;
    const key = nameKey(name);
    const group = groups.get(key) ?? [];

    for (const entry of contact.phoneNumbers ?? []) {
      const phone = entry.number?.trim();
      const digits = phone ? digitsOf(phone) : '';
      if (!phone || digits.length === 0) continue;

      const candidate: ContactChoice = { value: `${key}|${digits}`, name, phone };
      const index = group.findIndex((c) => samePhone(digitsOf(c.phone), digits));
      if (index === -1) {
        group.push(candidate);
      } else {
        const kept = preferred(group[index], candidate);
        group[index] = { ...kept, value: `${key}|${digitsOf(kept.phone)}` };
      }
    }

    if (group.length > 0) groups.set(key, group);
  }

  // Orden por nombre sin depender de Intl (Hermes puede no tener ICU completo).
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap(([, group]) => group);
}
