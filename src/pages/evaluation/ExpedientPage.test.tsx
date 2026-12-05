import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Aval, Designation, Evaluation, EvaluationPermissions, Expedient } from '../../api/evaluation'
import type { ProjectDetail } from '../../api/projects'
import { AuthContext, type AuthContextValue, type Session } from '../../auth/auth-context'
import type { RoleCode } from '../../config/roles'
import { mockFetch, type Call } from '../../test/mockFetch'
import { NO_PERMISSIONS, page, project, sentVersion } from '../../test/projects'
import { ExpedientPage } from './ExpedientPage'

const NONE: EvaluationPermissions = { designar: false, evaluar: null, responder: false, registrar_aval: false }

const expedient = (extra: Partial<Expedient> = {}): Expedient => ({
  proyecto: 7, estado_revision: 'REVISION_AREA',
  version_en_revision: { id: 11, numero_version: 1, titulo: 'Chagas en el valle', enviada_en: '2026-12-01T12:00:00Z' },
  permisos: NONE, evaluaciones: [], ...extra,
})

const observed: Evaluation = {
  id: 1, etapa: 'AREA', resultado: 'OBSERVADO', fundamento: '', emitida_en: '2026-12-02T12:00:00Z', version_propuesta: 11,
  numero_version: 1, revisor: null,
  observaciones: [{
    id: 5, numero_punto: 1, punto_observado: 'Metodología', descripcion: 'Falta justificar la muestra.',
    plazo_subsanacion: null, resuelta_en: null, pendiente_de_respuesta: true, respuestas: [],
  }],
}

const aval: Aval = {
  id: 3, tipo: 'CTC', numero_incorporacion: 1, numero_resolucion: 'RES-01', fecha_emision: '2026-01-15',
  organo_emisor: 'Comité', referencia_expediente: '', observaciones: '', nombre_original: 'res.pdf', tamano_bytes: 2048,
  sha256: 'a', creado_en: '2026-12-02T12:00:00Z',
}

type Server = {
  data?: Expedient
  detail?: ProjectDetail
  avales?: Aval[]
  designations?: Designation[]
  write?: (call: Call) => { status?: number; body?: unknown }
}

function server({ data = expedient(), detail, avales = [], designations = [], write }: Server = {}) {
  const current = detail ?? project({ estado_propuesta: 'EN_REVISION' }, [sentVersion()])
  return mockFetch(call => {
    if (call.method !== 'GET') return write?.(call) ?? { status: 201 }
    if (call.url.includes('/avales/')) return { body: page(avales) }
    if (call.url.includes('/designaciones/')) return { body: page(designations) }
    if (call.url.includes('/candidatos/')) return { body: page([{ id: 42, nombre_completo: 'Rosa Rojas' }]) }
    if (call.url.includes('/evaluacion/proyectos/')) return { body: data }
    return { body: current }
  })
}

function renderPage(role: RoleCode, module: '/proyectos' | '/evaluaciones' = '/evaluaciones') {
  const session: Session = {
    profile: { id: 1, email: 'x@iinsad.test', persona: null, roles: [role], asignaciones: [] },
    roles: [role], activeRole: role, token: 'tok', demo: false,
  }
  const value: AuthContextValue = { session, signIn: vi.fn(), signInDemo: vi.fn(), setActiveRole: vi.fn(), signOut: vi.fn() }
  return render(<AuthContext.Provider value={value}>
    <MemoryRouter initialEntries={[`${module}/7${module === '/proyectos' ? '/revision' : ''}`]}>
      <Routes>
        <Route path="/evaluaciones/:id" element={<ExpedientPage module="/evaluaciones"/>}/>
        <Route path="/proyectos/:id/revision" element={<ExpedientPage module="/proyectos"/>}/>
      </Routes>
    </MemoryRouter>
  </AuthContext.Provider>)
}

const writes = (calls: Call[]) => calls.filter(call => call.method !== 'GET')
const region = (name: string) => within(screen.getByRole('region', { name }))
const ready = () => screen.findByRole('region', { name: 'Decisiones y observaciones' })

describe('ExpedientPage: decisión', () => {
  it('el revisor en turno observa y envía la versión exacta', async () => {
    const calls = server({ data: expedient({ permisos: { ...NONE, evaluar: 'AREA' } }) })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    renderPage('RESPONSABLE_UNIDAD')
    await ready()
    const form = region('Emitir decisión')
    // El área no aprueba ni rechaza.
    expect(form.getAllByRole('option').map(option => option.textContent)).toEqual(['Elige…', 'Conforme', 'Observado'])
    await user.selectOptions(form.getByLabelText('Resultado'), 'OBSERVADO')
    await user.click(form.getByRole('button', { name: 'Emitir decisión' }))
    expect(form.getByRole('alert')).toHaveTextContent('Completa el punto y la descripción')
    expect(writes(calls)).toHaveLength(0)

    await user.type(form.getByLabelText('Punto observado'), 'Metodología')
    await user.type(form.getByLabelText('Descripción'), 'Falta la muestra.')
    await user.click(form.getByRole('button', { name: 'Emitir decisión' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]).toMatchObject({
      url: '/api/v1/evaluacion/proyectos/7/evaluaciones/',
      body: { version: 11, resultado: 'OBSERVADO', observaciones: [{ punto_observado: 'Metodología', descripcion: 'Falta la muestra.', plazo_subsanacion: null }] },
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Decisión «Observado» emitida')
  })

  it('el CTC no aprueba sin fundamento al rechazar y puede cancelar la confirmación', async () => {
    const calls = server({ data: expedient({ estado_revision: 'REVISION_CTC', permisos: { ...NONE, evaluar: 'CTC' } }) })
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = userEvent.setup()
    renderPage('CTC')
    await ready()
    const form = region('Emitir decisión')
    await user.selectOptions(form.getByLabelText('Resultado'), 'NO_APROBADO')
    await user.click(form.getByRole('button', { name: 'Emitir decisión' }))
    expect(form.getByRole('alert')).toHaveTextContent('Fundamenta por qué no se aprueba.')
    await user.type(form.getByLabelText('Fundamento'), 'No es viable.')
    await user.click(form.getByRole('button', { name: 'Emitir decisión' }))
    expect(writes(calls)).toHaveLength(0)
  })

  it('sin turno no hay formulario de decisión', async () => {
    server()
    renderPage('RESPONSABLE_UNIDAD')
    await ready()
    expect(screen.queryByRole('region', { name: 'Emitir decisión' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Revisores designados' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Versión enviada' })).toHaveTextContent('Resumen enviado')
  })
})

describe('ExpedientPage: observaciones y respuestas', () => {
  it('sin versión de corrección ofrece crearla', async () => {
    const detail = project({ permisos: { ...NO_PERMISSIONS, crear_version: true } }, [sentVersion()])
    const calls = server({ detail, data: expedient({ estado_revision: 'CORRECCION_AREA', evaluaciones: [observed] }) })
    const user = userEvent.setup()
    renderPage('INVESTIGADOR', '/proyectos')
    await ready()
    expect(screen.queryByLabelText('Respuesta a la observación 1')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear corrección' }))
    await waitFor(() => expect(writes(calls)[0]?.url).toBe('/api/v1/proyectos/7/propuestas/'))
  })

  it('el investigador principal responde', async () => {
    const calls = server({ data: expedient({ estado_revision: 'CORRECCION_AREA', evaluaciones: [observed], permisos: { ...NONE, responder: true } }) })
    const user = userEvent.setup()
    renderPage('INVESTIGADOR', '/proyectos')
    await ready()
    await user.click(screen.getByRole('button', { name: 'Guardar respuesta' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe la respuesta.')
    await user.type(screen.getByLabelText('Respuesta a la observación 1'), 'Se justificó.')
    await user.click(screen.getByRole('button', { name: 'Guardar respuesta' }))
    await waitFor(() => expect(writes(calls)[0]).toMatchObject({
      url: '/api/v1/evaluacion/proyectos/7/observaciones/5/respuesta/', body: { respuesta: 'Se justificó.' },
    }))
  })
})

describe('ExpedientPage: designación y avales', () => {
  it('Dirección designa a un candidato', async () => {
    const calls = server({ data: expedient({ permisos: { ...NONE, designar: true } }) })
    const user = userEvent.setup()
    renderPage('DIRECCION')
    await ready()
    const form = within(await screen.findByRole('form', { name: 'Designar revisor' }))
    await form.findByRole('option', { name: 'Rosa Rojas' })
    await user.selectOptions(form.getByLabelText('Persona'), '42')
    await user.click(form.getByRole('button', { name: 'Designar' }))
    await waitFor(() => expect(writes(calls)[0]).toMatchObject({
      url: '/api/v1/evaluacion/proyectos/7/designaciones/', body: { persona: 42, etapa: 'AREA', vigente_hasta: null },
    }))
  })

  it('Dirección registra un aval en PDF como formulario multiparte', async () => {
    const calls = server({ data: expedient({ permisos: { ...NONE, registrar_aval: true } }) })
    const user = userEvent.setup()
    renderPage('DIRECCION')
    await ready()
    const form = within(screen.getByRole('form', { name: 'Registrar aval' }))
    await user.click(form.getByRole('button', { name: 'Registrar aval' }))
    expect(form.getByRole('alert')).toHaveTextContent('Elige el archivo PDF del aval.')
    expect(writes(calls)).toHaveLength(0)

    await user.type(form.getByLabelText('Número de resolución o documento'), 'RES-01')
    await user.type(form.getByLabelText('Órgano emisor'), 'Comité')
    await user.type(form.getByLabelText('Fecha de emisión'), '2026-01-15')
    await user.upload(form.getByLabelText('Archivo PDF (hasta 10 MB)'), new File(['%PDF-'], 'res.pdf', { type: 'application/pdf' }))
    await user.click(form.getByRole('button', { name: 'Registrar aval' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]?.url).toBe('/api/v1/evaluacion/proyectos/7/avales/')
    // El navegador pone el Content-Type con su separador: fijarlo a mano rompería la subida.
    expect(writes(calls)[0]?.headers.has('Content-Type')).toBe(false)
    expect(await screen.findByText('Aval registrado.')).toBeInTheDocument()
  })

  it('otros roles consultan los avales sin registrar y ven que no están verificados', async () => {
    server({ avales: [aval], data: expedient({ permisos: { ...NONE, registrar_aval: true } }) })
    renderPage('INVESTIGADOR', '/proyectos')
    await ready()
    expect(await screen.findByRole('button', { name: 'Descargar res.pdf' })).toBeInTheDocument()
    expect(screen.getByText(/Registro documental sin verificar/)).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Registrar aval' })).not.toBeInTheDocument()
  })
})

const designation = (extra: Partial<Designation> = {}): Designation => ({
  id: 1, etapa: 'AREA', persona: { id: 42, nombre_completo: 'Rosa Rojas' }, vigente_desde: '2026-12-01', vigente_hasta: null,
  sustituida_en: null, designacion_anterior: null, motivo: '', creado_en: '2026-12-01T12:00:00Z', habilitada: true, ...extra,
})

const PEOPLE = [{ id: 42, nombre_completo: 'Rosa Rojas' }, { id: 43, nombre_completo: 'Luis Lima' }]

/** Como `server`, con dos candidatos y una lista de designaciones que cambia al escribir. */
function designationServer(write: (call: Call, rows: Designation[]) => { status?: number; body?: unknown }) {
  const rows = [designation()]
  const detail = project({ estado_propuesta: 'EN_REVISION' }, [sentVersion()])
  return mockFetch(call => {
    if (call.method !== 'GET') return write(call, rows)
    if (call.url.includes('/avales/')) return { body: page([]) }
    if (call.url.includes('/designaciones/')) return { body: page([...rows]) }
    if (call.url.includes('/candidatos/')) return { body: page(PEOPLE) }
    if (call.url.includes('/evaluacion/proyectos/')) return { body: expedient({ permisos: { ...NONE, designar: true } }) }
    return { body: detail }
  })
}

async function openDesignations() {
  const user = userEvent.setup()
  renderPage('DIRECCION')
  await ready()
  await screen.findByRole('button', { name: 'Sustituir a Rosa Rojas' })
  return user
}

const options = (form: HTMLElement) =>
  within(within(form).getByLabelText('Persona')).getAllByRole('option').map(option => option.textContent)

async function substitute(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Sustituir a Rosa Rojas' }))
  const form = within(screen.getByRole('form', { name: 'Sustituir revisor' }))
  await form.findByRole('option', { name: 'Luis Lima' })
  await user.selectOptions(form.getByLabelText('Persona'), '43')
  await user.type(form.getByLabelText('Motivo'), 'Está de viaje.')
  await user.click(form.getByRole('button', { name: 'Sustituir' }))
}

describe('ExpedientPage: designaciones', () => {
  it('sustituye a un revisor y actualiza la lista', async () => {
    const calls = designationServer((_call, rows) => {
      rows.splice(0, 1, designation({ sustituida_en: '2026-12-04T12:00:00Z' }),
        designation({ id: 2, persona: { id: 43, nombre_completo: 'Luis Lima' }, motivo: 'Está de viaje.' }))
      return { status: 201 }
    })
    const user = await openDesignations()
    await substitute(user)
    await waitFor(() => expect(writes(calls)[0]).toMatchObject({
      url: '/api/v1/evaluacion/proyectos/7/designaciones/1/sustituir/', body: { persona: 43, motivo: 'Está de viaje.' },
    }))
    expect(await screen.findByRole('button', { name: 'Sustituir a Luis Lima' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sustituir a Rosa Rojas' })).not.toBeInTheDocument()
    expect(region('Revisores designados').getByText('Sustituida')).toBeInTheDocument()
    expect(screen.getByText('Revisor sustituido.')).toBeInTheDocument()
  })

  it('muestra el error del servidor al sustituir y conserva la lista', async () => {
    designationServer(() => ({ status: 400, body: { persona: ['Ya está designada para esta etapa.'] } }))
    const user = await openDesignations()
    await substitute(user)
    const form = within(screen.getByRole('form', { name: 'Sustituir revisor' }))
    expect(await form.findByRole('alert')).toHaveTextContent('Ya está designada para esta etapa.')
    expect(screen.getByRole('button', { name: 'Sustituir a Rosa Rojas' })).toBeInTheDocument()
  })

  it('no ofrece a quien ya está designado en la etapa elegida', async () => {
    designationServer(() => ({ status: 201 }))
    const user = await openDesignations()
    const form = screen.getByRole('form', { name: 'Designar revisor' })
    await within(form).findByRole('option', { name: 'Luis Lima' })
    expect(options(form)).toEqual(['Elige…', 'Luis Lima'])
    await user.selectOptions(within(form).getByLabelText('Etapa'), 'CTC')
    await within(form).findByRole('option', { name: 'Rosa Rojas' })
    expect(options(form)).toEqual(['Elige…', 'Rosa Rojas', 'Luis Lima'])
  })

  it('al cambiar de etapa limpia el error', async () => {
    designationServer(() => ({ status: 201 }))
    const user = await openDesignations()
    const form = within(screen.getByRole('form', { name: 'Designar revisor' }))
    await user.click(form.getByRole('button', { name: 'Designar' }))
    expect(form.getByRole('alert')).toHaveTextContent('Elige a la persona.')
    await user.selectOptions(form.getByLabelText('Etapa'), 'CTC')
    expect(form.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ExpedientPage: descarga de avales', () => {
  it('si el archivo no está disponible lo explica sin romper la página', async () => {
    const detail = project({ estado_propuesta: 'EN_REVISION' }, [sentVersion()])
    mockFetch(call => {
      if (call.url.includes('/archivo/')) return { status: 404, body: { detail: 'El archivo de este aval no está disponible.' } }
      if (call.url.includes('/avales/')) return { body: page([aval]) }
      if (call.url.includes('/evaluacion/proyectos/')) return { body: expedient() }
      return { body: detail }
    })
    const user = userEvent.setup()
    renderPage('INVESTIGADOR', '/proyectos')
    await ready()
    await user.click(await screen.findByRole('button', { name: 'Descargar res.pdf' }))
    expect(await region('Avales registrados').findByRole('alert')).toHaveTextContent('El archivo de este aval no está disponible.')
    expect(screen.getByRole('button', { name: 'Descargar res.pdf' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Versión enviada' })).toBeInTheDocument()
  })
})

describe('ExpedientPage: acceso', () => {
  it('un proyecto que no se puede ver se explica sin datos', async () => {
    mockFetch(() => ({ status: 404, body: { detail: 'No encontrado.' } }))
    renderPage('CTC')
    expect(await screen.findByRole('alert')).toHaveTextContent('no existe o no tienes permiso')
  })

  it('el investigador no entra por Evaluaciones', () => {
    const calls = server()
    renderPage('INVESTIGADOR')
    expect(screen.getByText('Acceso restringido')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })
})
