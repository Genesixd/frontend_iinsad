// Textos y validación de M03. La validación solo anticipa la respuesta: Django vuelve a comprobar.
import type { AvalType, Designation, Result, ReviewState, Stage } from '../api/evaluation'

export const STAGE_LABELS: Record<Stage, string> = { AREA: 'Revisión del área', CTC: 'Dictamen del CTC' }

export const RESULT_LABELS: Record<Result, string> = {
  CONFORME: 'Conforme', APROBADO: 'Aprobado', OBSERVADO: 'Observado', NO_APROBADO: 'No aprobado',
}

export const RESULT_TAGS: Record<Result, string> = {
  CONFORME: 'tag-positive', APROBADO: 'tag-positive', OBSERVADO: 'tag-warning', NO_APROBADO: 'tag-negative',
}

/** Qué puede decidir cada etapa (igual que `RESULTADOS_POR_ETAPA` del backend). */
export const RESULTS_BY_STAGE: Record<Stage, Result[]> = {
  AREA: ['CONFORME', 'OBSERVADO'],
  CTC: ['APROBADO', 'OBSERVADO', 'NO_APROBADO'],
}

export const REVIEW_STATE_LABELS: Record<ReviewState, string> = {
  REVISION_AREA: 'En revisión del área',
  CORRECCION_AREA: 'Observada por el área',
  REVISION_CTC: 'En revisión del CTC',
  CORRECCION_CTC: 'Observada por el CTC',
  PENDIENTE_ACTA: 'Dictamen emitido, pendiente de acta',
  RESUELTA: 'Resuelta',
}

export const REVIEW_STATE_TAGS: Record<ReviewState, string> = {
  REVISION_AREA: 'tag-info', CORRECCION_AREA: 'tag-warning', REVISION_CTC: 'tag-info', CORRECCION_CTC: 'tag-warning',
  PENDIENTE_ACTA: 'tag-muted', RESUELTA: 'tag-positive',
}

export const AVAL_LABELS: Record<AvalType, string> = {
  CTC: 'Aval del CTC', HCF: 'Aval del HCF', ETICO: 'Respaldo ético',
}

export const POINT_MAX = 300
export const AVAL_MAX_BYTES = 10 * 1024 * 1024

/** Hoy en Bolivia, como AAAA-MM-DD. */
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(now)

/**
 * Personas que el servidor rechazaría por estar ya designadas en la etapa. Una designación vencida se
 * puede renovar al designar, pero no sirve como reemplazo al sustituir.
 */
export function takenReviewers(designations: Designation[], stage: Stage, replacing: boolean): Set<number> {
  const taken = designations.filter(row => row.etapa === stage && !row.sustituida_en
    && (replacing || !row.vigente_hasta || row.vigente_hasta >= today()))
  return new Set(taken.map(row => row.persona.id))
}

export type ObservationForm = { punto_observado: string; descripcion: string; plazo_subsanacion: string }

export const emptyObservation = (): ObservationForm => ({ punto_observado: '', descripcion: '', plazo_subsanacion: '' })

export function validateDecision(result: Result | '', reason: string, observations: ObservationForm[]): string[] {
  if (!result) return ['Elige el resultado.']
  const errors: string[] = []
  if (result === 'NO_APROBADO' && !reason.trim()) errors.push('Fundamenta por qué no se aprueba.')
  if (result !== 'OBSERVADO') return errors
  if (observations.length === 0) errors.push('Registra al menos una observación.')
  observations.forEach((observation, index) => {
    if (!observation.punto_observado.trim() || !observation.descripcion.trim()) {
      errors.push(`Completa el punto y la descripción de la observación ${index + 1}.`)
    }
    if (observation.plazo_subsanacion && observation.plazo_subsanacion < today()) {
      errors.push(`El plazo de la observación ${index + 1} no puede estar en el pasado.`)
    }
  })
  return errors
}

export function validateAvalFile(file: File | null): string | null {
  if (!file) return 'Elige el archivo PDF del aval.'
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Solo se admiten archivos PDF.'
  if (file.size > AVAL_MAX_BYTES) return 'El archivo supera 10 MB.'
  if (file.size === 0) return 'El archivo está vacío.'
  return null
}

export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
