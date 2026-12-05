import { describe, expect, it } from 'vitest'
import type { Designation } from '../api/evaluation'
import {
  AVAL_MAX_BYTES, emptyObservation, formatSize, takenReviewers, today, validateAvalFile, validateDecision,
} from './evaluation'

const filled = { punto_observado: 'P', descripcion: 'D', plazo_subsanacion: '' }

describe('validateDecision', () => {
  it('exige resultado, observaciones al observar y fundamento al no aprobar', () => {
    expect(validateDecision('', '', [])).toEqual(['Elige el resultado.'])
    expect(validateDecision('OBSERVADO', '', [])).toEqual(['Registra al menos una observación.'])
    expect(validateDecision('OBSERVADO', '', [emptyObservation()])[0]).toContain('observación 1')
    expect(validateDecision('NO_APROBADO', '  ', [])).toEqual(['Fundamenta por qué no se aprueba.'])
    expect(validateDecision('CONFORME', '', [emptyObservation()])).toEqual([])
    expect(validateDecision('OBSERVADO', '', [filled])).toEqual([])
  })

  it('el plazo no puede estar en el pasado', () => {
    expect(validateDecision('OBSERVADO', '', [{ ...filled, plazo_subsanacion: '2000-01-01' }])[0]).toContain('pasado')
  })
})

describe('validateAvalFile', () => {
  const file = (name: string, size: number) => Object.defineProperty(new File(['x'], name), 'size', { value: size })

  it('solo PDF, con contenido y hasta el límite', () => {
    expect(validateAvalFile(null)).toContain('Elige')
    expect(validateAvalFile(file('a.docx', 10))).toContain('PDF')
    expect(validateAvalFile(file('a.pdf', 0))).toContain('vacío')
    expect(validateAvalFile(file('a.pdf', AVAL_MAX_BYTES + 1))).toContain('10 MB')
    expect(validateAvalFile(file('A.PDF', AVAL_MAX_BYTES))).toBeNull()
  })
})

describe('formatos', () => {
  it('tamaños legibles', () => {
    expect(formatSize(1)).toBe('1 KB')
    expect(formatSize(2 * 1024 * 1024)).toBe('2.0 MB')
  })

  it('hoy se calcula en la hora de Bolivia', () => {
    expect(today(new Date('2026-12-04T02:00:00Z'))).toBe('2026-12-03')
  })
})

describe('takenReviewers', () => {
  const row = (id: number, extra: Partial<Designation> = {}): Designation => ({
    id, etapa: 'AREA', persona: { id, nombre_completo: `P${id}` }, vigente_desde: '2000-01-01', vigente_hasta: null,
    sustituida_en: null, designacion_anterior: null, motivo: '', creado_en: '2000-01-01T00:00:00Z', habilitada: true, ...extra,
  })
  const rows = [row(1), row(2, { etapa: 'CTC' }), row(3, { sustituida_en: '2000-02-01T00:00:00Z' }), row(4, { vigente_hasta: '2000-03-01' })]

  it('una vencida se puede renovar al designar, pero no usarse como reemplazo', () => {
    expect([...takenReviewers(rows, 'AREA', false)]).toEqual([1])
    expect([...takenReviewers(rows, 'AREA', true)]).toEqual([1, 4])
  })
})
