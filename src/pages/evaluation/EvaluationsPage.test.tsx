import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue, type Session } from '../../auth/auth-context'
import type { RoleCode } from '../../config/roles'
import { mockFetch } from '../../test/mockFetch'
import { page } from '../../test/projects'
import { EvaluationsPage } from './EvaluationsPage'

const row = {
  proyecto: 7, codigo: null, titulo: 'Chagas en el valle', unidad_codigo: 'EC', unidad_nombre: 'Epidemiología Clínica',
  investigador_principal: 'Ana Quispe', etapa: 'AREA', estado_revision: 'REVISION_AREA', version: 11, numero_version: 2,
  enviada_en: '2026-12-01T12:00:00Z', designacion: 1,
}

function renderPage(role: RoleCode, demo = false) {
  const session: Session = {
    profile: { id: 1, email: 'x@iinsad.test', persona: null, roles: [role], asignaciones: [] },
    roles: [role], activeRole: role, token: demo ? null : 'tok', demo,
  }
  const value: AuthContextValue = { session, signIn: vi.fn(), signInDemo: vi.fn(), setActiveRole: vi.fn(), signOut: vi.fn() }
  return render(<AuthContext.Provider value={value}><MemoryRouter><EvaluationsPage/></MemoryRouter></AuthContext.Provider>)
}

describe('EvaluationsPage', () => {
  it.each([
    ['RESPONSABLE_UNIDAD', 'Bandeja de la unidad', '/api/v1/evaluacion/pendientes/?page=1&etapa=AREA', 'Revisar'],
    ['CTC', 'Bandeja del CTC', '/api/v1/evaluacion/pendientes/?page=1&etapa=CTC', 'Evaluar'],
    ['DIRECCION', 'Propuestas por designar', '/api/v1/evaluacion/por-designar/?page=1', 'Designar'],
  ] as const)('%s tiene su propia bandeja', async (role, title, url, action) => {
    const calls = mockFetch(() => ({ body: page([row]) }))
    renderPage(role)
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: `${action} Chagas en el valle` })).toHaveAttribute('href', '/evaluaciones/7')
    expect(calls[0]?.url).toBe(url)
    expect(calls[0]?.headers.get('Authorization')).toBe('Bearer tok')
  })

  it('bandeja vacía', async () => {
    mockFetch(() => ({ body: page([]) }))
    renderPage('CTC')
    expect(await screen.findByText('No tienes propuestas esperando tu dictamen.')).toBeInTheDocument()
  })

  it('muestra el error del servidor', async () => {
    mockFetch(() => ({ status: 403, body: { detail: 'No tiene permiso.' } }))
    renderPage('RESPONSABLE_UNIDAD')
    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso.')
  })

  it.each(['INVESTIGADOR', 'ADMIN_TECNICO'] as const)('%s no tiene bandeja ni consulta nada', role => {
    const calls = mockFetch(() => ({ body: page([]) }))
    renderPage(role)
    expect(screen.getByText('Acceso restringido')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('en modo demostración no llama a Django', () => {
    const calls = mockFetch(() => ({ body: page([]) }))
    renderPage('CTC', true)
    expect(screen.getByText('Requiere una cuenta')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })
})
