/**
 * Error de validación de un formulario: un mensaje por problema, para mostrarlos por separado.
 * Cada repositorio declara su subclase (ClientValidationError, ServiceValidationError…).
 */
export class ValidationError extends Error {
  constructor(
    readonly messages: string[],
    separator = '\n'
  ) {
    super(messages.join(separator));
    this.name = 'ValidationError';
  }
}

/** Mensajes para mostrar en un formulario a partir de cualquier error. */
export function errorMessages(error: unknown, fallback: string): string[] {
  if (error instanceof ValidationError) return error.messages;
  return [error instanceof Error ? error.message : fallback];
}
