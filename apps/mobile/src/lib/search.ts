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
