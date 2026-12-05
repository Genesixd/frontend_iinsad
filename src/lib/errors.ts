import { ApiError } from '../api/http'

/** Mensajes para mostrar de un fallo: los errores por campo si los hay; si no, el mensaje general. */
export function messagesFrom(failure: unknown): string[] {
  if (failure instanceof ApiError && Object.keys(failure.fields).length > 0) return Object.values(failure.fields).flat()
  return [failure instanceof Error ? failure.message : 'No se pudo completar la acción.']
}
