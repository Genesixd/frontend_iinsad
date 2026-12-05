// Conexión con M03 (`apps/evaluacion` del backend). Quién puede actuar y en qué turno lo decide el servidor.
import { apiDownload, apiRequest, fetchAllPages } from './http'
import type { PersonSummary } from './projects'
import type { Page } from './users'

export type Stage = 'AREA' | 'CTC'
export type Result = 'CONFORME' | 'APROBADO' | 'OBSERVADO' | 'NO_APROBADO'
export type ReviewState =
  'REVISION_AREA' | 'CORRECCION_AREA' | 'REVISION_CTC' | 'CORRECCION_CTC' | 'PENDIENTE_ACTA' | 'RESUELTA'
export type AvalType = 'CTC' | 'HCF' | 'ETICO'

export type PendingReview = {
  proyecto: number
  codigo: string | null
  titulo: string
  unidad_codigo: string
  unidad_nombre: string
  investigador_principal: string | null
  etapa: Stage
  estado_revision: ReviewState
  version: number
  numero_version: number
  enviada_en: string
  designacion: number | null
}

export type ObservationResponse = {
  id: number
  observacion: number
  numero_respuesta: number
  respuesta: string
  version_propuesta: number
  numero_version: number
  presentada_en: string | null
  creado_en: string
}

export type Observation = {
  id: number
  numero_punto: number
  punto_observado: string
  descripcion: string
  plazo_subsanacion: string | null
  resuelta_en: string | null
  pendiente_de_respuesta: boolean
  respuestas: ObservationResponse[]
}

export type Evaluation = {
  id: number
  etapa: Stage
  resultado: Result
  fundamento: string
  emitida_en: string
  version_propuesta: number
  numero_version: number
  /** Nulo si este usuario no puede saber quién revisó. */
  revisor: string | null
  observaciones: Observation[]
}

export type EvaluationPermissions = {
  designar: boolean
  evaluar: Stage | null
  responder: boolean
  registrar_aval: boolean
}

export type Expedient = {
  proyecto: number
  estado_revision: ReviewState | null
  version_en_revision: { id: number; numero_version: number; titulo: string; enviada_en: string } | null
  permisos: EvaluationPermissions
  evaluaciones: Evaluation[]
}

export type Designation = {
  id: number
  etapa: Stage
  persona: PersonSummary
  vigente_desde: string
  vigente_hasta: string | null
  sustituida_en: string | null
  designacion_anterior: number | null
  motivo: string
  creado_en: string
  habilitada: boolean
}

export type Aval = {
  id: number
  tipo: AvalType
  numero_incorporacion: number
  numero_resolucion: string
  fecha_emision: string
  organo_emisor: string
  referencia_expediente: string
  observaciones: string
  nombre_original: string
  tamano_bytes: number
  sha256: string
  creado_en: string
}

const project = (id: number) => `/evaluacion/proyectos/${id}/`
const json = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) })

export function fetchPending(token: string, { page, etapa }: { page: number; etapa: Stage }) {
  return apiRequest<Page<PendingReview>>(`/evaluacion/pendientes/?${new URLSearchParams({ page: String(page), etapa })}`, {}, token)
}

export function fetchToDesignate(token: string, { page }: { page: number }) {
  return apiRequest<Page<PendingReview>>(`/evaluacion/por-designar/?page=${page}`, {}, token)
}

export function fetchExpedient(token: string, id: number) {
  return apiRequest<Expedient>(project(id), {}, token)
}

export type DecisionInput = {
  version: number
  resultado: Result
  fundamento: string
  observaciones: Array<{ punto_observado: string; descripcion: string; plazo_subsanacion: string | null }>
}

export function emitDecision(token: string, id: number, data: DecisionInput) {
  return apiRequest<Evaluation>(`${project(id)}evaluaciones/`, json('POST', data), token)
}

export function respondObservation(token: string, id: number, observation: number, respuesta: string) {
  return apiRequest<ObservationResponse>(`${project(id)}observaciones/${observation}/respuesta/`, json('POST', { respuesta }), token)
}

export function fetchDesignations(token: string, id: number) {
  return fetchAllPages<Designation>(`${project(id)}designaciones/`, {}, token)
}

export function fetchCandidates(token: string, id: number, etapa: Stage) {
  return fetchAllPages<PersonSummary>(`${project(id)}candidatos/`, { etapa }, token)
}

export function designateReviewer(token: string, id: number, data: { persona: number; etapa: Stage; vigente_hasta: string | null }) {
  return apiRequest<Designation>(`${project(id)}designaciones/`, json('POST', data), token)
}

export function substituteReviewer(token: string, id: number, designation: number, data: { persona: number; motivo: string }) {
  return apiRequest<Designation>(`${project(id)}designaciones/${designation}/sustituir/`, json('POST', data), token)
}

export function fetchAvales(token: string, id: number) {
  return fetchAllPages<Aval>(`${project(id)}avales/`, {}, token)
}

export type AvalInput = {
  tipo: AvalType
  numero_resolucion: string
  fecha_emision: string
  organo_emisor: string
  referencia_expediente: string
  observaciones: string
  archivo: File
}

export function registerAval(token: string, id: number, data: AvalInput) {
  const body = new FormData()
  for (const [key, value] of Object.entries(data)) body.append(key, value)
  return apiRequest<Aval>(`${project(id)}avales/`, { method: 'POST', body }, token)
}

export function downloadAval(token: string, id: number, aval: number) {
  return apiDownload(`${project(id)}avales/${aval}/archivo/`, token)
}
