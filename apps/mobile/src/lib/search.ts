/** Texto sin tildes ni mayúsculas, para comparar búsquedas ("José" encuentra "jose"). */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** true si `text` contiene la búsqueda `query` (vacía = todo coincide). */
export function matchesSearch(text: string, query: string): boolean {
  const term = normalizeSearch(query.trim());
  return term === '' || normalizeSearch(text).includes(term);
}

/**
 * true si la búsqueda coincide con el nombre o con el teléfono. El teléfono se compara solo por
 * dígitos ("11 2345" encuentra "11-2345-6789"), y únicamente si lo escrito incluye algún número,
 * para que una búsqueda de letras no coincida con todos los teléfonos.
 */
export function matchesNameOrPhone(name: string, phone: string | undefined, query: string): boolean {
  if (matchesSearch(name, query)) return true;
  const digits = query.replace(/\D/g, '');
  return digits !== '' && !!phone && phone.replace(/\D/g, '').includes(digits);
}
